/* IMPORTAÇÕES */

import { $, comportamentoRolagem, definirOculto, icone } from './dom.js';
import { IMAGENS_OTIMIZADAS, IMG_PADRAO } from '../catalogo.js';
import { INTERFACE } from '../config.js';
import { catalogo, catalogoPublicado } from '../catalogo.js';
import { esc, normalizarBusca } from '../util.js';
import { formatarMoeda } from '../monetario.js';

export const imagemProduto = (p) => {
    const caminho = p.img || '';
    if (p.publicado && /^\/api\/v1\/catalog\/images\/[a-z0-9/%_.-]+$/i.test(caminho)) return caminho;
    return /^images\/(?:[\p{L}\p{N}_-]+\/)*[\p{L}\p{N}_.-]+\.(?:png|jpe?g|webp)$/iu.test(caminho)
        ? caminho
        : IMG_PADRAO;
};

function imagemCard(p) {
    const original = imagemProduto(p);
    const variantes = IMAGENS_OTIMIZADAS[original] || [];
    const [src, largura, altura] = variantes.at(-1) || [original];
    const srcset = variantes.map(([caminho, w]) => `${caminho} ${w}w`).join(', ');
    return `src="${esc(src)}" ${
        variantes.length
            ? `srcset="${esc(srcset)}"
        sizes="(max-width: 360px) calc(100vw - 44px), (max-width: 520px) 44vw, (max-width: 1100px) 31vw, 280px"
        width="${largura}" height="${altura}"`
            : ''
    }`;
}
const categoriasCardapio = [...new Set(catalogo.map((p) => p.cat).filter(Boolean))].filter(
    (c) => normalizarBusca(c) !== 'todos'
);

const categoriaInicial =
    categoriasCardapio.find((c) => normalizarBusca(c) === 'hamburgueres') || categoriasCardapio[0] || '';

const filtro = { cat: categoriaInicial, q: '' };

const icCat = {
    Hambúrgueres: 'cat-burger',
    Entradas: 'cat-fries',
    Sanduíches: 'cat-sandwich',
    Bebidas: 'cat-drink',
    Refrigerantes: 'cat-drink',
    Sucos: 'cat-juice',
    Sobremesas: 'cat-ice-cream',
    Combos: 'cat-burger'
};
/* RENDERIZAÇÃO DO CARDÁPIO */

export function renderizarCardapio() {
    const grid = $('#grid');
    if (!grid) return;
    if (catalogoPublicado?.offline && catalogoPublicado.snapshot) {
        const status = document.createElement('p');
        status.className = 'nada';
        status.textContent = 'Exibindo o último cardápio disponível. Os itens serão validados antes do envio.';
        grid.before(status);
    }

    grid.innerHTML = catalogo
        .map((p) => {
            const preco = Math.min(...(p.opcoes || [p]).map((o) => o.preco));
            const descricao = p.desc || 'Imagem ilustrativa. Consulte os detalhes com a hamburgueria.';

            const termos = normalizarBusca(
                [
                    p.nome,
                    p.cat,
                    p.desc || '',
                    ...(p.opcoes || []).map((o) => [o.opcao || '', o.grupo || '', o.volume || ''].join(' '))
                ].join(' ')
            );

            return `
            <article class="card reveal" data-cat="${esc(p.cat)}"
                     data-nome="${esc(termos)}">
                <div class="foto">
                    <img ${imagemCard(p)} alt="" loading="lazy" decoding="async">
                </div>
                <h3>${esc(p.nome)}</h3>
                <p class="descricao">${esc(descricao)}</p>
                <div class="rodape-card">
                    <div class="preco">
                        ${p.opcoes ? '<small>A partir de </small>' : ''}
                        ${formatarMoeda(preco)}
                    </div>
                    <button type="button" class="adicionar-carrinho"
                            data-id="${p.id}" data-nome-produto="${esc(p.nome)}" aria-label="Adicionar ${esc(p.nome)} ao carrinho">
                        ${icone('cart')} Adicionar
                    </button>
                </div>
            </article>`;
        })
        .join('');
    for (const imagem of grid.querySelectorAll('img')) {
        imagem.addEventListener(
            'error',
            () => {
                imagem.removeAttribute('srcset');
                imagem.src = IMG_PADRAO;
            },
            { once: true }
        );
    }
    [...grid.children].forEach((card, i) => card.style.setProperty('--d', `${(i % 4) * 0.08}s`));
}

export function renderizarCategorias() {
    const chips = $('#chips');
    if (!chips) return;

    chips.innerHTML = categoriasCardapio
        .map(
            (cat) => `
        <button type="button" class="chip" data-cat="${esc(cat)}"
                aria-pressed="${cat === filtro.cat}">
            ${icone(icCat[cat] || 'cat-burger')} ${esc(cat)}
        </button>`
        )
        .join('');
}

/* FILTROS E BUSCA */

export function aplicarFiltro() {
    let quantidade = 0;
    const buscando = filtro.q.length > 0;

    for (const card of $('#grid')?.children || []) {
        const visivel = (buscando || card.dataset.cat === filtro.cat) && card.dataset.nome.includes(filtro.q);

        card.hidden = !visivel;

        if (visivel) {
            quantidade++;
            card.classList.add('vis');
        }
    }

    for (const chip of $('#chips')?.children || []) {
        const pressionado = String(!buscando && chip.dataset.cat === filtro.cat);
        if (chip.getAttribute('aria-pressed') !== pressionado) chip.setAttribute('aria-pressed', pressionado);
    }

    const semResultados = quantidade === 0 && catalogo.length > 0;
    definirOculto('#nada', !semResultados);
    const status = $('#status-busca');
    if (status) status.textContent = semResultados ? 'Nenhum produto encontrado.' : '';
}

export function rolarParaCardapio() {
    $('#cardapio')?.scrollIntoView({
        behavior: comportamentoRolagem(),
        block: 'start'
    });
}

export function iniciarCategorias() {
    $('#chips')?.addEventListener('click', (e) => {
        const botao = e.target.closest('.chip');
        if (!botao) return;

        const barra = $('.categorias-fixas');
        const fixa =
            barra && barra.getBoundingClientRect().top <= ($('#topo')?.offsetHeight || INTERFACE.alturaCabecalho) + 2;

        filtro.cat = botao.dataset.cat;
        filtro.q = '';
        if ($('#busca-in')) $('#busca-in').value = '';

        aplicarFiltro();

        const chips = $('#chips');
        const area = chips.getBoundingClientRect();
        const pos = botao.getBoundingClientRect();

        if (pos.left < area.left || pos.right > area.right) {
            chips.scrollBy({
                left: pos.left - area.left - (area.width - pos.width) / 2,
                behavior: comportamentoRolagem()
            });
        }

        if (fixa) rolarParaCardapio();
    });
}

export function iniciarBusca(atualizarAlturaCabecalho) {
    const botao = $('#busca-btn'),
        caixa = $('#busca'),
        campo = $('#busca-in');
    if (!botao || !caixa || !campo) return;

    botao.addEventListener('click', () => {
        caixa.hidden = !caixa.hidden;
        botao.setAttribute('aria-expanded', String(!caixa.hidden));

        if (!caixa.hidden) campo.focus();
        else {
            campo.value = '';
            filtro.q = '';
            aplicarFiltro();
        }

        atualizarAlturaCabecalho();
    });

    campo.addEventListener('input', (e) => {
        filtro.q = normalizarBusca(e.target.value.trim());
        aplicarFiltro();
        if (filtro.q) rolarParaCardapio();
    });
}
