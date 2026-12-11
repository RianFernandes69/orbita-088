/* ÓRBITA DO HAMBÚRGUER */

const CICLO_MS = 5000;
const LIMITE_SUSPENSAO_MS = 1000;
const NS = 'http://www.w3.org/2000/svg';

// Reproduz no SVG o retângulo pintado por object-fit e object-position.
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
    const trajeto = svg.querySelector('#orbit-track');
    const camada = svg.querySelector('.orbit-light');

    function criar(tag, atributos, grupo = camada) {
        const no = document.createElementNS(NS, tag);
        no.setAttribute('opacity', '0');
        for (const [nome, valor] of Object.entries(atributos)) no.setAttribute(nome, valor);
        return grupo.appendChild(no);
    }

    animarOrbita(svg, criarFitaEnergetica(criar, trajeto, trajeto.getTotalLength()));
}

function criarFitaEnergetica(criar, trajeto, comprimento) {
    // Amostra posições e normais uma vez para evitar leituras de geometria durante a animação.
    const total = 320;
    const pontos = Array.from({ length: total }, (_, i) => trajeto.getPointAtLength((i * comprimento) / total));
    const normais = pontos.map((_, i) => {
        const anterior = pontos[(i + total - 1) % total];
        const proximo = pontos[(i + 1) % total];
        const dx = proximo.x - anterior.x;
        const dy = proximo.y - anterior.y;
        const norma = Math.hypot(dx, dy);
        return { x: -dy / norma, y: dx / norma };
    });

    function amostrarFeixe(segmentos) {
        return Array.from({ length: segmentos + 1 }, (_, i) => {
            const t = i / segmentos;
            // A cauda cresce aos poucos. A ponta cai mais depressa depois do núcleo.
            return { t, perfil: Math.sin(Math.PI * t ** 2) ** 0.9 };
        });
    }
    const amostrasPrincipais = amostrarFeixe(32);
    const perfisPrincipais = [
        { fase: 0.018, extensao: 0.24, largura: 2.8, afastamento: 0, cor: '#FFF8DF' },
        { fase: 0.072, extensao: 0.27, largura: 1.85, afastamento: 4.8, cor: '#FFE3A1' },
        { fase: 0.13, extensao: 0.23, largura: 1.45, afastamento: -4.4, cor: '#FFD080' }
    ];
    const perfisOndas = [
        { fase: 0.29, extensao: 0.24, largura: 1.28, afastamento: 0, cor: '#FFD391' },
        { fase: 0.45, extensao: 0.24, largura: 1.05, afastamento: 0, cor: '#FFC477' },
        { fase: 0.61, extensao: 0.23, largura: 1.24, afastamento: 0, cor: '#FFCC84' },
        { fase: 0.77, extensao: 0.24, largura: 1.12, afastamento: 0, cor: '#FFC87A' }
    ];
    const amostrasOndas = amostrarFeixe(16);
    // As ondas são pintadas primeiro para que os feixes principais dominem na sobreposição.
    const filamentos = [...perfisOndas, ...perfisPrincipais].map((perfil, i) => {
        const secundaria = i < perfisOndas.length;
        const id = secundaria ? `orbit-onda-${i}` : `orbit-luz-${i - perfisOndas.length}`;
        const gradiente = criar(
            'linearGradient',
            { id, gradientUnits: 'userSpaceOnUse', opacity: 1 },
            trajeto.parentElement
        );
        for (const [offset, cor, opacidade] of [
            [0, '#CB5B22', 0],
            [0.24, '#F5953C', 0.36],
            [0.55, '#FFBD65', 0.79],
            [0.8, perfil.cor, 1],
            [0.94, '#FFBA5C', 0.63],
            [1, '#F28B37', 0]
        ]) {
            criar('stop', { offset, 'stop-color': cor, 'stop-opacity': opacidade, opacity: 1 }, gradiente);
        }

        const no = criar('path', {
            class: secundaria ? 'orbit-onda' : 'orbit-filamento',
            fill: `url(#${id})`,
            stroke: `url(#${id})`,
            'stroke-width': secundaria ? 5 : 8,
            'stroke-opacity': 0.215,
            'stroke-linejoin': 'round',
            'paint-order': 'stroke'
        });
        return { ...perfil, no, gradiente, secundaria };
    });

    return (tempo) => {
        const volta = (tempo / CICLO_MS) % 1;
        for (const { fase, extensao, largura, afastamento, no, gradiente, secundaria } of filamentos) {
            const pulso = (volta + fase) * 2 * Math.PI;
            const frente = volta + fase + 0.009 * Math.sin(pulso * 2);
            const comprimentoFeixe = extensao * (1 + 0.09 * Math.cos(pulso * 2));
            const espessura = largura * 1.85 * (1 + 0.22 * Math.sin(pulso * 3));
            const esquerda = [];
            const direita = [];
            const amostras = secundaria ? amostrasOndas : amostrasPrincipais;
            for (const { t, perfil } of amostras) {
                const indice = (1 + frente - comprimentoFeixe * (1 - t)) * total;
                const inteiro = Math.floor(indice);
                const a = inteiro % total;
                const b = (a + 1) % total;
                const fracao = indice - inteiro;
                const nx = normais[a].x + (normais[b].x - normais[a].x) * fracao;
                const ny = normais[a].y + (normais[b].y - normais[a].y) * fracao;
                const desvio = (afastamento * Math.cos(pulso + t * 5) + 2.4 * Math.sin(pulso * 2 + t * 10)) * perfil;
                const x = pontos[a].x + (pontos[b].x - pontos[a].x) * fracao + nx * desvio;
                const y = pontos[a].y + (pontos[b].y - pontos[a].y) * fracao + ny * desvio;
                const meiaLargura = espessura * perfil * (0.8 + 0.2 * Math.cos(pulso * 2 + t * 13));
                esquerda.push(`${(x + nx * meiaLargura).toFixed(1)} ${(y + ny * meiaLargura).toFixed(1)}`);
                direita.push(`${(x - nx * meiaLargura).toFixed(1)} ${(y - ny * meiaLargura).toFixed(1)}`);
                if (t === 0) {
                    gradiente.setAttribute('x1', x);
                    gradiente.setAttribute('y1', y);
                }
                if (t === 1) {
                    gradiente.setAttribute('x2', x);
                    gradiente.setAttribute('y2', y);
                }
            }
            no.setAttribute('d', `M${esquerda.join('L')}L${direita.reverse().join('L')}Z`);
            const brilho = Math.sin(pulso * 2 + fase * 8);
            const intensidade = secundaria ? 0.55 + 0.055 * brilho : 0.78 + 0.18 * brilho;
            // Reduz o ganho nos picos para manter a variação sem saturar a opacidade.
            const ganho = 1 + 0.15 * (1 - intensidade ** 5);
            no.setAttribute('opacity', intensidade * ganho);
        }
    };
}

function animarOrbita(svg, desenhar) {
    const reducao = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    let ultimo;
    let tempo = 0;
    let visivel = true;

    function atualizar(agora) {
        const delta = agora - (ultimo ?? agora);
        if (delta >= 0 && delta < LIMITE_SUSPENSAO_MS) tempo += delta;
        ultimo = agora;
        desenhar(tempo);
        frame = requestAnimationFrame(atualizar);
    }

    function sincronizar() {
        cancelAnimationFrame(frame);
        ultimo = undefined;
        if (!reducao.matches && visivel && !document.hidden) frame = requestAnimationFrame(atualizar);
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
