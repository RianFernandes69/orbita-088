/* ÓRBITA DO HAMBÚRGUER */

const ORBITA = Object.freeze({ velocidade: 1.3, intensidade: 0.72, cicloMs: 11000, rastros: 8 });
const LIMITE_SUSPENSAO_MS = 1000;
const NS = 'http://www.w3.org/2000/svg';

// Reproduz no SVG o retângulo pintado por object-fit e object-position.
// As versões WebP têm proporções ligeiramente diferentes por arredondamento.
function alinharImagem(svg, imagem) {
    const base = svg.viewBox.baseVal;
    const larguraOriginal = base.width;
    const alturaOriginal = base.height;
    function ajustar() {
        const { naturalWidth, naturalHeight } = imagem;
        const estilo = getComputedStyle(imagem);
        const largura = parseFloat(estilo.width);
        const altura = parseFloat(estilo.height);
        if (!naturalWidth || !largura || !altura) return;

        const ajuste = estilo.objectFit === 'contain' ? Math.min : Math.max;
        const escala = ajuste(largura / naturalWidth, altura / naturalHeight);
        const larguraPintada = naturalWidth * escala;
        const alturaPintada = naturalHeight * escala;
        const [px, py] = estilo.objectPosition.split(' ').map(parseFloat);
        const sx = larguraOriginal / larguraPintada;
        const sy = alturaOriginal / alturaPintada;
        svg.setAttribute(
            'viewBox',
            [
                ((larguraPintada - largura) * px * sx) / 100,
                ((alturaPintada - altura) * py * sy) / 100,
                largura * sx,
                altura * sy
            ].join(' ')
        );
    }

    new ResizeObserver(ajustar).observe(imagem);
    imagem.addEventListener('load', ajustar);
    ajustar();
}

export function iniciarOrbita(svg) {
    if (!svg) return;
    alinharImagem(svg, svg.previousElementSibling);
    const reducao = window.matchMedia('(prefers-reduced-motion: reduce)');
    const trajeto = svg.querySelector('#orbit-track');
    const comprimento = trajeto.getTotalLength();
    const camada = svg.querySelector('.orbit-light');

    function criar(tag, attrs) {
        const node = document.createElementNS(NS, tag);
        node.setAttribute('opacity', '0');
        for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
        return camada.appendChild(node);
    }

    const passoPlasma = comprimento / 4;
    const correntes = [];
    if (new URLSearchParams(window.location.search).get('orbita') === 'plasma') {
        const faixa = { href: '#orbit-track', fill: 'none', 'stroke-linecap': 'round', class: 'orbit-plasma' };
        criar('use', { ...faixa, stroke: '#A84912', 'stroke-width': 6, opacity: 0.21 });
        criar('use', { ...faixa, stroke: '#C9651A', 'stroke-width': 2.2, opacity: 0.52 });

        // Quatro correntes distribuídas pelo anel, cada uma com halo, faixa e um pico curto.
        for (const [cor, largura, extensao, opacidade] of [
            ['#FF8A24', 7.2, 0.44, 0.19],
            ['#F3D58A', 2.8, 0.33, 0.68],
            ['#FFF3DB', 1.4, 0.13, 0.74]
        ]) {
            const trecho = passoPlasma * extensao;
            correntes.push({
                inicio: trecho,
                corrente: criar('use', {
                    ...faixa,
                    stroke: cor,
                    'stroke-width': largura,
                    'stroke-dasharray': `${trecho} ${passoPlasma - trecho}`,
                    'stroke-dashoffset': trecho,
                    opacity: opacidade
                })
            });
        }
    }

    const reflexo = criar('use', {
        href: '#orbit-track',
        fill: 'none',
        stroke: '#F3B467',
        'stroke-width': 2.1,
        'stroke-linecap': 'round',
        'stroke-dasharray': `50 ${comprimento - 50}`
    });
    const rastro = Array.from({ length: ORBITA.rastros }, (_, i) =>
        criar('circle', { r: 3.2 - i * 0.28, fill: '#FFAA62' })
    );
    const particulas = Array.from({ length: 4 }, (_, i) =>
        criar('circle', { r: 0.9 + (i % 3) * 0.35, fill: '#FFE2A6' })
    );
    const halo = criar('circle', { fill: 'url(#spark-glow)' });
    const onda = criar('circle', { fill: 'none', stroke: '#F3B467', 'stroke-width': 0.8 });
    const nucleo = criar('circle', { class: 'orbit-core', r: 4.7, fill: '#FFF3CF' });

    function ponto(distancia) {
        return trajeto.getPointAtLength(((distancia % comprimento) + comprimento) % comprimento);
    }

    function exibir(no, pos, opacidade, raio) {
        no.setAttribute('cx', pos.x);
        no.setAttribute('cy', pos.y);
        no.setAttribute('opacity', opacidade);
        if (raio !== undefined) no.setAttribute('r', raio);
    }

    let frame = 0;
    let ultimo;
    let tempo = 0;
    let visivel = true;

    function desenhar(agora) {
        const delta = agora - (ultimo ?? agora);
        if (delta < LIMITE_SUSPENSAO_MS) tempo += delta;
        ultimo = agora;
        // Começa na parte dianteira, já fora da oclusão da folha.
        const percurso = 56 + (tempo * ORBITA.velocidade * comprimento) / ORBITA.cicloMs;
        const distancia = percurso % comprimento;
        const centro = ponto(distancia);
        const pulso = (1 + Math.sin(tempo / 230)) / 2;
        const fase = (tempo % 1600) / 1600;
        if (correntes.length) {
            const fasePlasma = (percurso * 0.75) % passoPlasma;
            for (const { corrente, inicio } of correntes) {
                corrente.setAttribute('stroke-dashoffset', inicio - fasePlasma);
            }
        }
        reflexo.setAttribute('stroke-dashoffset', 50 - distancia);
        reflexo.setAttribute('opacity', ORBITA.intensidade * (0.4 + pulso * 0.2));
        rastro.forEach((no, i) => exibir(no, ponto(distancia - (i + 1) * 7), ORBITA.intensidade * (0.54 - i * 0.06)));
        particulas.forEach((no, i) => {
            const pos = ponto(distancia + (i - 2) * 36);
            pos.y += Math.sin(tempo / (520 + i * 170) + i * 2) * (6 + i * 2);
            exibir(no, pos, ORBITA.intensidade * (0.17 + 0.16 * Math.sin(tempo / 480 + i)));
        });
        exibir(halo, centro, ORBITA.intensidade * (0.63 + pulso * 0.25), 25 + pulso * 6);
        exibir(onda, centro, ORBITA.intensidade * (1 - fase) * 0.3, 7 + fase * 17);
        exibir(nucleo, centro, 1);
        frame = requestAnimationFrame(desenhar);
    }

    function sincronizar() {
        cancelAnimationFrame(frame);
        ultimo = undefined;
        if (!reducao.matches && visivel && !document.hidden) frame = requestAnimationFrame(desenhar);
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
