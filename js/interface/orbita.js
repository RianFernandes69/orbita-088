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

export async function iniciarOrbita(svg) {
    if (!svg) return;
    let imagem = svg.previousElementSibling;
    let variante = new URLSearchParams(window.location.search).get('orbita');
    const camada = svg.querySelector('.orbit-light');
    let baseAnel = camada;
    if (
        [
            'fluxo-v2',
            'fluxo-v3',
            'fluxo-v4',
            'fluxo-v5',
            'fluxo-v6',
            'fluxo-v7',
            'fluxo-v8',
            'fluxo-v9',
            'fluxo-v10',
            'fluxo-v11',
            'fluxo-v12',
            'fluxo-v13'
        ].includes(variante)
    ) {
        const foto = imagem.cloneNode();
        foto.removeAttribute('srcset');
        foto.src = 'images/v811/hero-burger-sem-anel.webp';
        try {
            await foto.decode();
            imagem.replaceWith(foto);
            imagem = foto;
            svg.classList.add('orbit-fx--redesenhada');
            if (
                [
                    'fluxo-v5',
                    'fluxo-v6',
                    'fluxo-v7',
                    'fluxo-v8',
                    'fluxo-v9',
                    'fluxo-v10',
                    'fluxo-v11',
                    'fluxo-v12',
                    'fluxo-v13'
                ].includes(variante)
            ) {
                svg.classList.add('orbit-fx--volumetrica');
            }
            camada.setAttribute('clip-path', 'url(#burger-occlusion-v2)');
            baseAnel = camada.cloneNode();
            baseAnel.removeAttribute('class');
            camada.before(baseAnel);
        } catch {
            variante = 'fluxo';
        }
    }
    const ciclosFita = { 'fluxo-v9': 7000, 'fluxo-v10': 5000, 'fluxo-v11': 5000, 'fluxo-v12': 5000, 'fluxo-v13': 5000 };
    const cicloFita = Object.hasOwn(ciclosFita, variante) ? ciclosFita[variante] : undefined;
    const fitaReforcada = variante === 'fluxo-v8' || cicloFita !== undefined;
    const fita = variante === 'fluxo-v7' || fitaReforcada;
    const intenso = variante === 'fluxo-v6';
    const volumetrico = variante === 'fluxo-v5' || intenso;
    const cinematografico = variante === 'fluxo-v4';
    const fluxoV3 = variante === 'fluxo-v3';
    const redesenhada = variante === 'fluxo-v2' || fluxoV3 || cinematografico || volumetrico || fita;
    alinharImagem(svg, imagem);
    const trajeto = svg.querySelector(redesenhada ? '#orbit-track-v2' : '#orbit-track');
    const href = `#${trajeto.id}`;
    const comprimento = trajeto.getTotalLength();

    function criar(tag, attrs, grupo = camada) {
        const node = document.createElementNS(NS, tag);
        node.setAttribute('opacity', '0');
        for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
        return grupo.appendChild(node);
    }

    if (fita) {
        const cicloMs = cicloFita ?? ORBITA.cicloMs / ORBITA.velocidade;
        const residual = variante === 'fluxo-v11';
        const luzReforcada = variante === 'fluxo-v13';
        const ondas = variante === 'fluxo-v12' || luzReforcada;
        animarOrbita(
            svg,
            criarFitaEnergetica(criar, trajeto, comprimento, baseAnel, {
                reforcada: fitaReforcada,
                cicloMs,
                residual,
                ondas,
                luzReforcada
            })
        );
        return;
    }

    if (volumetrico) {
        animarOrbita(svg, criarFluxoVolumetrico(criar, trajeto, comprimento, baseAnel, intenso));
        return;
    }

    if (cinematografico) {
        const atualizar = criarFilamentos(criar, href, comprimento, baseAnel);
        animarOrbita(svg, atualizar);
        return;
    }

    const plasma = variante === 'plasma';
    const fluxo = variante === 'fluxo' || redesenhada;
    const passo = plasma ? comprimento / 4 : comprimento;
    const correntes = [];
    if (plasma || fluxo) {
        const faixa = { href, fill: 'none', 'stroke-linecap': 'round', class: `orbit-${variante}` };
        const base = fluxoV3
            ? [
                  ['#F57325', 16, 0.065],
                  ['#FF8F32', 9, 0.16],
                  ['#FFAB46', 4.5, 0.52],
                  ['#FFDFA0', 1.8, 0.96]
              ]
            : redesenhada
              ? [
                    ['#FF7E23', 7, 0.19],
                    ['#FFA040', 3.5, 0.58],
                    ['#FFD589', 1.5, 0.9]
                ]
              : plasma
                ? [
                      ['#A84912', 6, 0.21],
                      ['#C9651A', 2.2, 0.52]
                  ]
                : [
                      ['#FF8A24', 5, 0.14],
                      ['#FFC076', 1.65, 0.36]
                  ];
        for (const [cor, largura, opacidade] of base) {
            criar('use', { ...faixa, stroke: cor, 'stroke-width': largura, opacity: opacidade }, baseAnel);
        }

        // No fluxo, os traços mais intensos ocupam comprimentos menores no mesmo feixe.
        const tracos = fluxoV3
            ? [
                  ['#FF822C', 15, 0.43, 0.22],
                  ['#FFAA4D', 7.5, 0.32, 0.38],
                  ['#FFD187', 3.5, 0.22, 0.66],
                  ['#FFF0CA', 1.8, 0.075, 0.9]
              ]
            : plasma
              ? [
                    ['#FF8A24', 7.2, 0.44, 0.19],
                    ['#F3D58A', 2.8, 0.33, 0.68],
                    ['#FFF3DB', 1.4, 0.13, 0.74]
                ]
              : [
                    ['#FF8A24', 7, 0.45, 0.15],
                    ['#FFA542', 3.8, 0.36, 0.27],
                    ['#FFC56B', 2.4, 0.27, 0.36],
                    ['#FFE3A7', 1.25, 0.15, 0.6]
                ];
        for (const [cor, largura, extensao, opacidade] of tracos) {
            const trecho = passo * extensao;
            const inicio = plasma ? trecho : (trecho - passo * 0.64) / 2;
            correntes.push({
                inicio,
                corrente: criar('use', {
                    ...faixa,
                    stroke: cor,
                    'stroke-width': largura,
                    'stroke-dasharray': `${trecho} ${passo - trecho}`,
                    'stroke-dashoffset': inicio,
                    opacity: opacidade
                })
            });
        }
    }

    const reflexo = criar('use', {
        href,
        fill: 'none',
        stroke: '#F3B467',
        'stroke-width': 2.1,
        'stroke-linecap': 'round',
        'stroke-dasharray': `50 ${comprimento - 50}`
    });
    const rastro = Array.from({ length: ORBITA.rastros }, (_, i) =>
        criar('circle', { r: (fluxoV3 ? 3.5 : 3.2) - i * 0.28, fill: fluxoV3 ? '#FFD28A' : '#FFAA62' })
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

    animarOrbita(svg, desenhar);

    function desenhar(tempo) {
        // Começa na parte dianteira, já fora da oclusão da folha.
        const percurso = 56 + (tempo * ORBITA.velocidade * comprimento) / ORBITA.cicloMs;
        const distancia = percurso % comprimento;
        const centro = ponto(distancia);
        const pulso = (1 + Math.sin(tempo / 230)) / 2;
        const fase = (tempo % 1600) / 1600;
        if (correntes.length) {
            const faseCorrente = plasma ? (percurso * 0.75) % passo : distancia;
            for (const { corrente, inicio } of correntes) {
                corrente.setAttribute('stroke-dashoffset', inicio - faseCorrente);
            }
        }
        reflexo.setAttribute('stroke-dashoffset', 50 - distancia);
        reflexo.setAttribute('opacity', ORBITA.intensidade * (0.4 + pulso * 0.2));
        rastro.forEach((no, i) =>
            exibir(no, ponto(distancia - (i + 1) * 7), ORBITA.intensidade * ((fluxoV3 ? 0.66 : 0.54) - i * 0.06))
        );
        particulas.forEach((no, i) => {
            const pos = ponto(distancia + (i - 2) * 36);
            if (!fluxo) pos.y += Math.sin(tempo / (520 + i * 170) + i * 2) * (6 + i * 2);
            exibir(no, pos, ORBITA.intensidade * ((fluxoV3 ? 0.22 : 0.17) + 0.16 * Math.sin(tempo / 480 + i)));
        });
        exibir(halo, centro, ORBITA.intensidade * (0.63 + pulso * 0.25), 25 + pulso * 6);
        exibir(onda, centro, ORBITA.intensidade * (1 - fase) * 0.3, 7 + fase * 17);
        exibir(nucleo, centro, 1);
    }
}

function criarFilamentos(criar, href, comprimento, baseAnel) {
    const feixes = [
        { escala: 0.958, largura: 1.05, cor: '#E58A3E', extensao: 0.27, fase: 0.22 },
        { escala: 1, largura: 1.8, cor: '#FFD28B', extensao: 0.41, fase: 0.02 },
        { escala: 1.042, largura: 0.95, cor: '#FFB25F', extensao: 0.32, fase: 0.73 }
    ].map(({ escala, largura, cor, extensao, fase }) => {
        // As três linhas são cópias concêntricas do caminho fechado do V2.
        const faixa = {
            href,
            fill: 'none',
            'stroke-linecap': 'round',
            transform: `translate(358 228) scale(${escala}) translate(-358 -228)`
        };
        criar(
            'use',
            {
                ...faixa,
                class: 'orbit-v4-filamento',
                stroke: cor,
                'stroke-width': largura,
                opacity: 0.53
            },
            baseAnel
        );
        const grupo = criar('g', { class: 'orbit-v4-feixe' });
        const camadas = [
            [1, largura * 5, '#FF8F3E', 0.23],
            [0.78, largura * 2.4, cor, 0.54],
            [0.52, largura * 1.15, '#FFE4AE', 0.87]
        ].map(([fracao, espessura, tinta, opacidade]) => {
            const trecho = comprimento * extensao * fracao;
            const no = criar(
                'use',
                {
                    ...faixa,
                    stroke: tinta,
                    'stroke-width': espessura,
                    'stroke-dasharray': `${trecho} ${comprimento - trecho}`,
                    opacity: opacidade
                },
                grupo
            );
            return { no, inicio: trecho / 2 - comprimento * fase };
        });
        return { grupo, camadas, fase };
    });

    return (tempo) => {
        const volta = ((tempo * ORBITA.velocidade) / ORBITA.cicloMs) % 1;
        const deslocamento = volta * comprimento;
        for (const { grupo, camadas, fase } of feixes) {
            grupo.setAttribute('opacity', 0.85 + 0.15 * Math.cos((volta + fase) * 2 * Math.PI));
            for (const { no, inicio } of camadas) {
                no.setAttribute('stroke-dashoffset', inicio - deslocamento);
            }
        }
    };
}

function criarFitaEnergetica(
    criar,
    trajeto,
    comprimento,
    baseAnel,
    { reforcada, cicloMs, residual, ondas, luzReforcada }
) {
    const classe = reforcada ? 'orbit-v8' : 'orbit-v7';
    const escalaLargura = reforcada ? 1.85 : 1;
    if (!residual) {
        criar(
            'use',
            {
                href: `#${trajeto.id}`,
                class: `${classe}-base`,
                fill: 'none',
                stroke: 'url(#orbit-volume-v5)',
                'stroke-width': reforcada ? 2.6 : 1.9,
                opacity: reforcada ? 0.56 : 0.44
            },
            baseAnel
        );
    }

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

    const pulsarResidual = residual
        ? criarEnergiaResidual(criar, pontos, normais, trajeto.parentElement, baseAnel)
        : null;

    function amostrarFeixe(segmentos) {
        return Array.from({ length: segmentos + 1 }, (_, i) => {
            const t = i / segmentos;
            // A cauda cresce aos poucos. A ponta cai mais depressa depois do núcleo.
            return { t, perfil: Math.sin(Math.PI * t ** 2) ** 0.9 };
        });
    }
    const amostrasPrincipais = amostrarFeixe(32);
    const perfisPrincipais = [
        { fase: 0.018, extensao: 0.24, largura: 2.8, afastamento: 0, cor: '#FFF5D7' },
        { fase: 0.072, extensao: 0.27, largura: 1.85, afastamento: 4.8, cor: '#FFE3A1' },
        { fase: 0.13, extensao: 0.23, largura: 1.45, afastamento: -4.4, cor: '#FFD080' }
    ];
    const perfisOndas = ondas
        ? [
              { fase: 0.29, extensao: 0.24, largura: 1.28, afastamento: 0, cor: '#FFD391' },
              { fase: 0.45, extensao: 0.24, largura: 1.05, afastamento: 0, cor: '#FFC477' },
              { fase: 0.61, extensao: 0.23, largura: 1.24, afastamento: 0, cor: '#FFCC84' },
              { fase: 0.77, extensao: 0.24, largura: 1.12, afastamento: 0, cor: '#FFC87A' }
          ]
        : [];
    const amostrasOndas = ondas ? amostrarFeixe(16) : null;
    // As ondas são pintadas primeiro para que os feixes principais dominem na sobreposição.
    const filamentos = [...perfisOndas, ...perfisPrincipais].map((perfil, i) => {
        const secundaria = i < perfisOndas.length;
        const id = secundaria ? `orbit-v12-onda-${i}` : `${classe}-luz-${i - perfisOndas.length}`;
        const gradiente = criar(
            'linearGradient',
            { id, gradientUnits: 'userSpaceOnUse', opacity: 1 },
            trajeto.parentElement
        );
        for (const [offset, cor, opacidade] of [
            [0, '#CB5B22', 0],
            [0.24, '#F5953C', 0.36],
            [0.55, '#FFBD65', luzReforcada ? 0.79 : 0.76],
            [0.8, luzReforcada && i === perfisOndas.length ? '#FFF8DF' : perfil.cor, 1],
            [0.94, '#FFBA5C', 0.63],
            [1, '#F28B37', 0]
        ]) {
            criar('stop', { offset, 'stop-color': cor, 'stop-opacity': opacidade, opacity: 1 }, gradiente);
        }

        const no = criar('path', {
            class: secundaria ? 'orbit-v12-onda' : `${classe}-filamento`,
            fill: `url(#${id})`,
            stroke: `url(#${id})`,
            'stroke-width': secundaria ? 5 : reforcada ? 8 : 5,
            'stroke-opacity': (reforcada ? 0.2 : 0.15) * (luzReforcada ? 1.075 : 1),
            'stroke-linejoin': 'round',
            'paint-order': 'stroke'
        });
        return { ...perfil, no, gradiente, secundaria };
    });

    return (tempo) => {
        const volta = (tempo / cicloMs) % 1;
        pulsarResidual?.(volta);
        for (const { fase, extensao, largura, afastamento, no, gradiente, secundaria } of filamentos) {
            const pulso = (volta + fase) * 2 * Math.PI;
            const frente = volta + fase + 0.009 * Math.sin(pulso * 2);
            const comprimentoFeixe = extensao * (1 + 0.09 * Math.cos(pulso * 2));
            const espessura = largura * escalaLargura * (1 + 0.22 * Math.sin(pulso * 3));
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
            const ganho = luzReforcada ? 1 + 0.15 * (1 - intensidade ** 5) : 1;
            no.setAttribute('opacity', intensidade * ganho);
        }
    };
}

function criarEnergiaResidual(criar, pontos, normais, defs, baseAnel) {
    // Um único contorno contínuo, com largura variável e sem traços paralelos.
    const bordas = [[], []];
    for (let i = 0; i < pontos.length; i += 2) {
        const fase = (i / pontos.length) * 2 * Math.PI;
        const largura = 1.9 + 0.55 * Math.sin(fase * 3 + 0.5) + 0.35 * Math.cos(fase * 7);
        const { x, y } = pontos[i];
        const normal = normais[i];
        bordas[0].push(`${(x + normal.x * largura).toFixed(1)} ${(y + normal.y * largura).toFixed(1)}`);
        bordas[1].push(`${(x - normal.x * largura).toFixed(1)} ${(y - normal.y * largura).toFixed(1)}`);
    }

    const id = 'orbit-v11-energia';
    const gradiente = criar(
        'linearGradient',
        { id, gradientUnits: 'userSpaceOnUse', x1: 0, x2: 715, opacity: 1 },
        defs
    );
    const pontosLuz = [
        [0, '#D6833B', 0.3],
        [0.17, '#FFC477', 0.38],
        [0.34, '#F4A453', 0.32],
        [0.53, '#FFD091', 0.4],
        [0.71, '#F3A454', 0.33],
        [0.87, '#FFC77E', 0.39],
        [1, '#E29B54', 0.33]
    ].map(([offset, cor, intensidade]) => ({
        offset,
        intensidade,
        no: criar('stop', { offset, 'stop-color': cor, 'stop-opacity': intensidade, opacity: 1 }, gradiente)
    }));
    criar(
        'path',
        {
            class: 'orbit-v11-residual',
            d: bordas.map((borda) => `M${borda.join('L')}Z`).join(' '),
            'fill-rule': 'evenodd',
            fill: `url(#${id})`,
            opacity: 1
        },
        baseAnel
    );

    return (volta) => {
        for (const { no, offset, intensidade } of pontosLuz) {
            const pulso = 0.028 * Math.sin((volta * 8 - offset * 2) * 2 * Math.PI);
            no.setAttribute('stop-opacity', intensidade + pulso);
        }
    };
}

function criarFluxoVolumetrico(criar, trajeto, comprimento, baseAnel, intenso) {
    // Amostra a curva uma vez. As bordas seguem sua normal e fecham na mesma fase.
    const total = 256;
    const pontos = Array.from({ length: total }, (_, i) => trajeto.getPointAtLength((i * comprimento) / total));
    const perfil = pontos.map(({ x, y }, i) => {
        const anterior = pontos[(i + total - 1) % total];
        const proximo = pontos[(i + 1) % total];
        const dx = proximo.x - anterior.x;
        const dy = proximo.y - anterior.y;
        const tangente = Math.hypot(dx, dy);
        const fase = (i * 2 * Math.PI) / total;
        const largura = 3.05 + 0.76 * Math.sin(fase * 3 + 0.4) + 0.37 * Math.sin(fase * 7);
        return { x, y, nx: (-dy / tangente) * largura, ny: (dx / tangente) * largura };
    });

    function contorno(escala) {
        return [escala, -escala]
            .map((lado) => {
                const borda = perfil.map(
                    ({ x, y, nx, ny }) => `${(x + nx * lado).toFixed(2)} ${(y + ny * lado).toFixed(2)}`
                );
                return `M${borda.join(' L')} Z`;
            })
            .join(' ');
    }

    const atributos = { 'fill-rule': 'evenodd' };
    const espessura = intenso ? 2 : 1;
    const forma = contorno(1.3 * espessura);
    criar(
        'path',
        {
            ...atributos,
            d: contorno(2.1 * espessura),
            fill: intenso ? '#FF8A30' : '#E56C23',
            opacity: intenso ? 0.32 : 0.11
        },
        baseAnel
    );
    criar(
        'path',
        {
            ...atributos,
            d: forma,
            fill: 'url(#orbit-volume-v5)',
            class: 'orbit-v5-faixa',
            opacity: intenso ? 0.92 : 0.68
        },
        baseAnel
    );
    criar(
        'path',
        {
            ...atributos,
            d: contorno(0.39 * espessura),
            fill: intenso ? '#FFF1CE' : '#FFD597',
            opacity: intenso ? 0.9 : 0.63
        },
        baseAnel
    );

    const defs = trajeto.parentElement;
    const recorte = criar(
        'clipPath',
        { id: 'orbit-volume-clip-v5', clipPathUnits: 'userSpaceOnUse', opacity: 1 },
        defs
    );
    criar('path', { d: forma, 'clip-rule': 'evenodd', opacity: 1 }, recorte);
    const corrente = criar('g', { 'clip-path': 'url(#orbit-volume-clip-v5)', class: 'orbit-v5-corrente' });
    const perfilFeixes = intenso
        ? [
              [0.4, 13, '#FF8E32', 0.52, 0.04],
              [0.32, 9, '#FFB34F', 0.74, 0.065],
              [0.23, 5.5, '#FFDB90', 0.92, 0.09],
              [0.15, 2.8, '#FFFAEC', 1, 0.115],
              [0.18, 7.5, '#FFAA49', 0.68, 0.68],
              [0.09, 3, '#FFF2C7', 0.94, 0.705]
          ]
        : [
              [0.49, 14, '#F98536', 0.24, 0.04],
              [0.4, 10, '#FFA94E', 0.44, 0.065],
              [0.3, 5.6, '#FFD184', 0.58, 0.09],
              [0.2, 2.8, '#FFF3D0', 0.92, 0.115],
              [0.18, 8.5, '#F4A651', 0.34, 0.68],
              [0.09, 2.5, '#FFE2A6', 0.57, 0.705]
          ];
    const feixes = perfilFeixes.map(([fracao, largura, cor, opacidade, fase]) => {
        const trecho = comprimento * fracao;
        const no = criar(
            'use',
            {
                href: `#${trajeto.id}`,
                fill: 'none',
                stroke: cor,
                'stroke-width': largura * espessura,
                'stroke-linecap': 'round',
                'stroke-dasharray': `${trecho} ${comprimento - trecho}`,
                opacity: opacidade
            },
            corrente
        );
        return { no, inicio: -comprimento * fase };
    });

    return (tempo) => {
        const volta = ((tempo * ORBITA.velocidade) / ORBITA.cicloMs) % 1;
        corrente.setAttribute('opacity', 0.85 + 0.13 * Math.sin(volta * 2 * Math.PI));
        for (const { no, inicio } of feixes) no.setAttribute('stroke-dashoffset', inicio - volta * comprimento);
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
        if (delta < LIMITE_SUSPENSAO_MS) tempo += delta;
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
