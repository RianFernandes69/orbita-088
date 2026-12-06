/* ÓRBITA DO HAMBÚRGUER */

const ORBITA = Object.freeze({ velocidade: 1.3, intensidade: 0.72, cicloMs: 11000, rastros: 8 });
const PASSO_AMOSTRA = 2;
const NS = 'http://www.w3.org/2000/svg';

function svgNode(tag, attrs) {
    const node = document.createElementNS(NS, tag);
    node.setAttribute('opacity', '0');
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    return node;
}

export function iniciarOrbita(svg) {
    if (!svg) return;
    const reducao = window.matchMedia('(prefers-reduced-motion: reduce)');
    const frente = amostrar(svg.querySelector('#orbit-track-front'));
    const fundo = amostrar(svg.querySelector('#orbit-track-back'));
    const primeiroTrecho = frente.comprimento;
    const comprimento = primeiroTrecho + fundo.comprimento;
    const camadas = [svg.querySelector('.orbit-front'), svg.querySelector('.orbit-back')];

    function criar(tag, attrs) {
        return camadas.map((camada) => camada.appendChild(svgNode(tag, attrs)));
    }

    const reflexos = criar('path', {
        fill: 'none',
        stroke: '#F3B467',
        'stroke-width': 2.1,
        'stroke-linecap': 'round'
    });
    const rastro = Array.from({ length: ORBITA.rastros }, (_, i) =>
        criar('circle', { r: 3.2 - i * 0.28, fill: '#FFAA62' })
    );
    const particulas = Array.from({ length: 4 }, (_, i) =>
        criar('circle', { r: 0.9 + (i % 3) * 0.35, fill: '#FFE2A6' })
    );
    const halo = criar('circle', { fill: 'url(#spark-glow)' });
    const onda = criar('circle', { fill: 'none', stroke: '#F3B467', 'stroke-width': 0.8 });
    const nucleo = criar('circle', { r: 4.7, fill: '#FFF3CF' });

    function ponto(distancia) {
        const d = ((distancia % comprimento) + comprimento) % comprimento;
        if (d < primeiroTrecho) return { ...interpolar(frente, d), camada: 0 };
        return { ...interpolar(fundo, d - primeiroTrecho), camada: 1 };
    }

    function exibir(nos, pos, opacidade, raio) {
        const visivel = nos[pos.camada];
        if (nos[1 - pos.camada].getAttribute('opacity') !== '0') nos[1 - pos.camada].setAttribute('opacity', 0);
        visivel.setAttribute('cx', pos.x);
        visivel.setAttribute('cy', pos.y);
        visivel.setAttribute('opacity', opacidade);
        if (raio !== undefined) visivel.setAttribute('r', raio);
    }

    let frame = 0;
    let ultimo;
    let tempo = 0;
    let visivel = true;

    function desenhar(agora) {
        if (ultimo !== undefined) tempo += Math.min(agora - ultimo, 80);
        ultimo = agora;
        const distancia = (tempo * ORBITA.velocidade * comprimento) / ORBITA.cicloMs;
        const centro = ponto(distancia);
        const pulso = (1 + Math.sin(tempo / 230)) / 2;
        const fase = (tempo % 1600) / 1600;
        rastro.forEach((nos, i) => exibir(nos, ponto(distancia - (i + 1) * 7), ORBITA.intensidade * (0.54 - i * 0.06)));
        particulas.forEach((nos, i) => {
            const pos = ponto(distancia + (i - 2) * 36);
            pos.y += Math.sin(tempo / (520 + i * 170) + i * 2) * (6 + i * 2);
            exibir(nos, pos, ORBITA.intensidade * (0.17 + 0.16 * Math.sin(tempo / 480 + i)));
        });
        const segmentos = ['', ''];
        let anterior = -1;
        for (let i = 0; i <= 9; i++) {
            const pos = ponto(distancia - 50 + i * 7);
            segmentos[pos.camada] += `${pos.camada === anterior ? 'L' : 'M'}${pos.x} ${pos.y} `;
            anterior = pos.camada;
        }
        reflexos.forEach((nos, i) => {
            nos.setAttribute('d', segmentos[i]);
            nos.setAttribute('opacity', ORBITA.intensidade * (0.4 + pulso * 0.2));
        });
        exibir(halo, centro, ORBITA.intensidade * (0.63 + pulso * 0.25), 25 + pulso * 6);
        exibir(onda, centro, ORBITA.intensidade * (1 - fase) * 0.3, 7 + fase * 17);
        exibir(nucleo, centro, 1);
        frame = requestAnimationFrame(desenhar);
    }

    function sincronizar() {
        cancelAnimationFrame(frame);
        ultimo = undefined;
        if (reducao.matches) {
            for (const camada of camadas) camada.style.visibility = 'hidden';
        } else {
            for (const camada of camadas) camada.style.removeProperty('visibility');
            if (visivel && !document.hidden) frame = requestAnimationFrame(desenhar);
        }
    }

    if ('IntersectionObserver' in window) {
        new IntersectionObserver(([entrada]) => {
            visivel = entrada.isIntersecting;
            sincronizar();
        }).observe(svg);
    }
    document.addEventListener('visibilitychange', sincronizar);
    reducao.addEventListener('change', sincronizar);
    sincronizar();
}

// Mede os caminhos uma vez. O desenho usa o viewBox, inclusive após girar a tela.
function amostrar(trajeto) {
    const comprimento = trajeto.getTotalLength();
    const intervalos = Math.ceil(comprimento / PASSO_AMOSTRA);
    const passo = comprimento / intervalos;
    const pontos = Array.from({ length: intervalos + 1 }, (_, i) =>
        trajeto.getPointAtLength(Math.min(i * passo, comprimento))
    );
    return { comprimento, passo, pontos };
}

function interpolar({ passo, pontos }, distancia) {
    const indice = Math.min(Math.floor(distancia / passo), pontos.length - 2);
    const a = pontos[indice];
    const b = pontos[indice + 1];
    const t = distancia / passo - indice;
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}
