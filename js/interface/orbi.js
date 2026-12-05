// O SVG mantém as duas metades do anel e intercala os efeitos com a arte original.
const orbita = Object.freeze({
    velocidade: 1.3,
    intensidade: 0.82,
    periodoBase: 7800,
    centroX: 200,
    centroY: 250,
    raioX: 172,
    raioY: 46,
    rastro: 7
});
const svgNS = 'http://www.w3.org/2000/svg';
const volta = Math.PI * 2;

function criarLuz(raio, cor) {
    const luz = document.createElementNS(svgNS, 'circle');
    luz.setAttribute('r', raio);
    luz.setAttribute('fill', cor);
    return luz;
}

export function iniciarOrbi(secao) {
    if (!secao) return;

    const cena = secao.querySelector('.orbi-cena');
    const frente = cena.querySelector('.orbi-frente');
    const atras = cena.querySelector('.orbi-atras');
    const reduz = matchMedia('(prefers-reduced-motion: reduce)');
    const cursor = matchMedia('(hover: hover) and (pointer: fine)');
    const rastro = Array.from({ length: orbita.rastro }, (_, i) => criarLuz(2.6 - i * 0.25, '#FF9A36'));
    const halo = criarLuz(15, 'url(#mascote-glow)');
    const reflexo = criarLuz(6.5, 'url(#mascote-glow)');
    const nucleo = criarLuz(4, '#FFE7AB');
    const onda = criarLuz(7, 'none');
    onda.setAttribute('stroke', '#F3D58A');
    onda.setAttribute('stroke-width', '0.7');

    let quadro = 0;
    let anterior;
    let tempo = 0;
    let visivel = false;
    let toque;

    function posicionar(luz, angulo, opacidade) {
        const seno = Math.sin(angulo);
        const camada = seno >= 0 ? frente : atras;
        if (luz.parentNode !== camada) camada.append(luz);
        luz.setAttribute('cx', orbita.centroX + Math.cos(angulo) * orbita.raioX);
        luz.setAttribute('cy', orbita.centroY + seno * orbita.raioY);
        luz.setAttribute('opacity', opacidade * orbita.intensidade);
    }

    function desenhar(agora) {
        if (anterior !== undefined) tempo += agora - anterior;
        anterior = agora;
        const angulo = (tempo * orbita.velocidade * volta) / orbita.periodoBase;
        const pulso = (1 + Math.sin((tempo / 1650) * volta)) / 2;
        const faseOnda = (tempo % 3700) / 3700;
        rastro.forEach((luz, i) => posicionar(luz, angulo - (i + 1) * 0.048, 0.7 * (1 - i / rastro.length)));
        posicionar(reflexo, angulo + 0.065, 0.75);
        halo.setAttribute('r', 13 + pulso * 4);
        posicionar(halo, angulo, 0.7 + pulso * 0.3);
        onda.setAttribute('r', 6 + faseOnda * 24);
        posicionar(onda, angulo, Math.max(0, Math.sin(Math.PI * Math.min(1, faseOnda * 3))) * 0.34);
        posicionar(nucleo, angulo, 0.96);
        quadro = requestAnimationFrame(desenhar);
    }

    function atualizar() {
        const ativo = visivel && !document.hidden && !reduz.matches;
        secao.classList.toggle('orbi-em-movimento', ativo);
        if (ativo && !quadro) quadro = requestAnimationFrame(desenhar);
        if (ativo) return;

        cancelAnimationFrame(quadro);
        quadro = 0;
        anterior = undefined;
        cena.classList.remove('orbi-reage');
        clearTimeout(toque);
        if (reduz.matches) {
            frente.replaceChildren();
            atras.replaceChildren();
        }
    }

    new IntersectionObserver(([entrada]) => {
        visivel = entrada.isIntersecting;
        atualizar();
    }).observe(secao);
    document.addEventListener('visibilitychange', atualizar);
    reduz.addEventListener('change', atualizar);

    cena.addEventListener('pointerenter', () => {
        if (quadro && cursor.matches) cena.classList.add('orbi-reage');
    });
    cena.addEventListener('pointerleave', () => {
        if (cursor.matches) cena.classList.remove('orbi-reage');
    });
    cena.addEventListener('pointerdown', (evento) => {
        if (!quadro || evento.pointerType !== 'touch') return;
        cena.classList.add('orbi-reage');
        clearTimeout(toque);
        toque = setTimeout(() => cena.classList.remove('orbi-reage'), 650);
    });
    cena.addEventListener('pointercancel', () => cena.classList.remove('orbi-reage'));
}
