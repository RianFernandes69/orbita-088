
/* =========================================================
   ÓRBITA 088 — V8.4.1
   SISTEMA PRINCIPAL
   ========================================================= */

'use strict';

/* =========================================================
   01. CONFIGURAÇÕES
   ========================================================= */

const MODO_DEMO = false;
const WHATSAPP = '5588996344919';

const CHAVE_CARRINHO = 'orbita088-carrinho-v841';
const LIMITE_OBSERVACAO = 500;
const LIMITE_QUANTIDADE = 99;

const $ = seletor => document.querySelector(seletor);
const $$ = seletor => [...document.querySelectorAll(seletor)];

const reduz = matchMedia('(prefers-reduced-motion: reduce)').matches;
const mediaCarrinho = matchMedia('(max-width: 1100px)');

let topo;
let hero;
let botaoVoltarTopo;
let proximoId = 1;

const carrinho = new Map();

const catalogo = typeof CARDAPIO !== 'undefined'
    ? CARDAPIO
    : [];


/* =========================================================
   02. FUNÇÕES AUXILIARES
   ========================================================= */

const formatarMoeda = valor => Number(valor).toLocaleString(
    'pt-BR',
    {
        style: 'currency',
        currency: 'BRL'
    }
);

const esc = texto => String(texto ?? '').replace(
    /[&<>"']/g,
    caractere => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    }[caractere])
);

const icone = nome => `
    <svg class="ic" aria-hidden="true">
        <use href="#i-${nome}"/>
    </svg>
`;

const normalizarBusca = texto => String(texto || '')
    .toLocaleLowerCase('pt-BR')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

const porBase = id => catalogo.find(
    produto => produto.id === Number(id)
);

const comportamentoRolagem = () =>
    reduz ? 'auto' : 'smooth';

function whatsappConfigurado() {
    return /^55\d{10,11}$/.test(WHATSAPP);
}

function variante(produto, item) {

    if (!produto) return null;

    if (!produto.opcoes) return produto;

    return produto.opcoes.find(opcao =>
        opcao.id === item.opcaoId &&
        (
            !produto.agrupado ||
            opcao.grupo === item.grupo
        )
    ) || null;
}

function nomeProdutoCompleto(produto) {

    const categoria = normalizarBusca(produto.cat);

    if (categoria === 'adicionais para hamburgueres') {
        return `${produto.nome} (adicional para hambúrguer)`;
    }

    if (categoria === 'adicionais para sanduiches') {
        return `${produto.nome} (adicional para sanduíche)`;
    }

    return produto.nome;
}


/* =========================================================
   03. OBSERVAÇÕES INDIVIDUAIS
   ========================================================= */

const CATEGORIAS_COM_OBSERVACAO = new Set([
    'hamburgueres',
    'sanduiches',
    'sucos'
]);

function aceitaObservacao(produto) {

    if (!produto) return false;

    return CATEGORIAS_COM_OBSERVACAO.has(
        normalizarBusca(produto.cat)
    );
}

function exemploObservacao(produto) {

    if (normalizarBusca(produto.cat) === 'sucos') {
        return 'Ex.: com açúcar ou sem açúcar';
    }

    return 'Ex.: retirar salada, mais maionese';
}


/* =========================================================
   04. CATEGORIAS
   ========================================================= */

const categoriasCardapio = [
    ...new Set(
        catalogo.map(produto => produto.cat).filter(Boolean)
    )
].filter(
    categoria => normalizarBusca(categoria) !== 'todos'
);

const categoriaInicial = categoriasCardapio.find(
    categoria => normalizarBusca(categoria) === 'hamburgueres'
) || categoriasCardapio[0] || '';

const filtro = {
    cat: categoriaInicial,
    q: ''
};

const icCat = {
    'Hambúrgueres': 'burger',
    'Entradas': 'bolt',
    'Sanduíches': 'layers',
    'Bebidas': 'bolt',
    'Refrigerantes': 'bolt',
    'Sucos': 'leaf',
    'Sobremesas': 'star',
    'Adicionais para hambúrgueres': 'layers',
    'Adicionais para sanduíches': 'layers'
};


/* =========================================================
   05. PERSISTÊNCIA DO CARRINHO
   ========================================================= */

function salvarCarrinho() {

    try {

        localStorage.setItem(
            CHAVE_CARRINHO,
            JSON.stringify({
                itens: [...carrinho]
            })
        );

    } catch (erro) {
        console.warn('Erro ao salvar o carrinho.', erro);
    }
}

function restaurarCarrinho() {

    carrinho.clear();
    proximoId = 1;

    try {

        const dados = JSON.parse(
            localStorage.getItem(CHAVE_CARRINHO) || '{}'
        ) || {};

        const registros = Array.isArray(dados.itens)
            ? dados.itens
            : [];

        for (const registro of registros) {

            if (!Array.isArray(registro)) continue;

            const [id, item] = registro;

            if (!item) continue;

            const produto = porBase(item.produtoId);

            if (
                !produto ||
                !Number.isSafeInteger(id) ||
                id < 1 ||
                !Number.isSafeInteger(item.quantidade) ||
                item.quantidade < 1 ||
                item.quantidade > LIMITE_QUANTIDADE
            ) {
                continue;
            }

            let grupo = '';
            let opcaoId = produto.id;

            if (produto.agrupado) {

                grupo = produto.opcoes.some(
                    opcao => opcao.grupo === item.grupo
                ) ? item.grupo : '';

                opcaoId = produto.opcoes.find(
                    opcao =>
                        opcao.id === item.opcaoId &&
                        opcao.grupo === grupo
                )?.id ?? null;

            } else if (produto.opcoes) {

                opcaoId = produto.opcoes.find(
                    opcao => opcao.id === item.opcaoId
                )?.id ?? produto.opcoes[0]?.id ?? null;
            }

            const observacao = aceitaObservacao(produto)
                ? String(item.observacao || '').slice(
                    0, LIMITE_OBSERVACAO
                )
                : '';

            carrinho.set(id, {
                produtoId: produto.id,
                quantidade: item.quantidade,
                opcaoId,
                grupo,
                observacao
            });

            proximoId = Math.max(proximoId, id + 1);
        }

    } catch (erro) {

        console.warn('Erro ao restaurar o carrinho.', erro);

        carrinho.clear();
        proximoId = 1;
    }
}


/* =========================================================
   06. RENDERIZAÇÃO DO CARDÁPIO
   ========================================================= */

function renderizarCardapio() {

    const grid = $('#grid');

    if (!grid) return;

    grid.innerHTML = catalogo.map((produto, indice) => {

        const precoInicial = Math.min(
            ...(produto.opcoes || [produto]).map(
                opcao => opcao.preco
            )
        );

        const descricao = produto.desc ||
            'Imagem ilustrativa. Consulte os detalhes com a hamburgueria.';

        const termos = normalizarBusca([
            produto.nome,
            produto.cat,
            produto.desc || '',
            ...(produto.opcoes || []).map(
                opcao => [
                    opcao.opcao || '',
                    opcao.grupo || '',
                    opcao.volume || ''
                ].join(' ')
            )
        ].join(' '));

        return `
            <article
                class="card reveal"
                data-cat="${esc(produto.cat)}"
                data-nome="${esc(termos)}"
                style="--d:${(indice % 4) * .08}s"
            >

                <div class="foto">
                    <img
                        src="${esc(produto.img || IMG_PADRAO)}"
                        alt="Imagem ilustrativa de ${esc(produto.nome)}"
                        loading="lazy"
                        decoding="async"
                    >
                </div>

                <h3>${esc(produto.nome)}</h3>

                <p class="descricao">
                    ${esc(descricao)}
                </p>

                <div class="rodape-card">

                    <div class="preco">
                        ${produto.opcoes
                            ? '<small>A partir de </small>'
                            : ''
                        }

                        ${formatarMoeda(precoInicial)}
                    </div>

                    <button
                        type="button"
                        class="adicionar-carrinho"
                        data-id="${produto.id}"
                        aria-label="Adicionar ${esc(produto.nome)} ao carrinho"
                    >
                        ${icone('cart')}
                        Adicionar
                    </button>

                </div>

            </article>
        `;

    }).join('');
}


/* =========================================================
   07. RENDERIZAÇÃO DAS CATEGORIAS
   ========================================================= */

function renderizarCategorias() {

    const chips = $('#chips');

    if (!chips) return;

    chips.innerHTML = categoriasCardapio.map(
        categoria => `
            <button
                type="button"
                class="chip"
                data-cat="${esc(categoria)}"
                aria-pressed="${categoria === filtro.cat}"
            >
                ${icone(icCat[categoria] || 'burger')}
                ${esc(categoria)}
            </button>
        `
    ).join('');
}


/* =========================================================
   08. FILTROS E BUSCA GLOBAL
   ========================================================= */

function aplicarFiltro() {

    let quantidadeVisivel = 0;

    const buscando = filtro.q.length > 0;

    $$('#grid .card').forEach(card => {

        const categoriaValida =
            buscando || card.dataset.cat === filtro.cat;

        const buscaValida =
            card.dataset.nome.includes(filtro.q);

        const visivel = categoriaValida && buscaValida;

        card.hidden = !visivel;

        if (visivel) {

            quantidadeVisivel++;
            card.classList.add('vis');
        }
    });

    $$('#chips .chip').forEach(chip => {

        chip.setAttribute(
            'aria-pressed',
            String(
                !buscando &&
                chip.dataset.cat === filtro.cat
            )
        );
    });

    if ($('#nada')) {
        $('#nada').hidden = quantidadeVisivel > 0;
    }

    alinharCarrinho();
}

function rolarParaCardapio() {

    $('#cardapio')?.scrollIntoView({
        behavior: comportamentoRolagem(),
        block: 'start'
    });
}

function iniciarCategorias() {

    $('#chips')?.addEventListener('click', evento => {

        const botao = evento.target.closest('.chip');

        if (!botao) return;

        const barra = $('.categorias-fixas');
        const altura = topo?.offsetHeight || 74;

        const estavaFixa = barra &&
            barra.getBoundingClientRect().top <= altura + 2;

        filtro.cat = botao.dataset.cat;
        filtro.q = '';

        if ($('#busca-in')) {
            $('#busca-in').value = '';
        }

        aplicarFiltro();

        const chips = $('#chips');
        const area = chips.getBoundingClientRect();
        const posicao = botao.getBoundingClientRect();

        if (
            posicao.left < area.left ||
            posicao.right > area.right
        ) {

            chips.scrollBy({
                left:
                    posicao.left -
                    area.left -
                    (area.width - posicao.width) / 2,

                behavior: comportamentoRolagem()
            });
        }

        if (estavaFixa) {
            rolarParaCardapio();
        }
    });
}

function iniciarBusca() {

    const botao = $('#busca-btn');
    const caixa = $('#busca');
    const campo = $('#busca-in');

    if (!botao || !caixa || !campo) return;

    botao.addEventListener('click', () => {

        caixa.hidden = !caixa.hidden;

        botao.setAttribute(
            'aria-expanded',
            String(!caixa.hidden)
        );

        if (!caixa.hidden) {

            campo.focus();

        } else {

            campo.value = '';
            filtro.q = '';

            aplicarFiltro();
        }

        atualizarAlturaCabecalho();
    });

    campo.addEventListener('input', evento => {

        filtro.q = normalizarBusca(
            evento.target.value.trim()
        );

        aplicarFiltro();

        if (filtro.q) {
            rolarParaCardapio();
        }
    });
}


/* =========================================================
   09. VARIAÇÕES AGRUPADAS
   ========================================================= */

function opcoesAgrupadas(produto, item, id) {

    const grupos = [
        ...new Set(
            produto.opcoes.map(opcao => opcao.grupo)
        )
    ];

    const volumes = produto.opcoes.filter(
        opcao => opcao.grupo === item.grupo
    );

    return `
        <label class="opcao-carrinho">

            ${esc(produto.rotulo || 'Marca / sabor')}

            <select data-grupo-carrinho="${id}">

                <option value="">Selecione</option>

                ${grupos.map(grupo => `
                    <option
                        value="${esc(grupo)}"
                        ${grupo === item.grupo ? 'selected' : ''}
                    >
                        ${esc(grupo)}
                    </option>
                `).join('')}

            </select>

        </label>

        <label class="opcao-carrinho">

            Tamanho / volume

            <select
                data-opcao-carrinho="${id}"
                ${volumes.length ? '' : 'disabled'}
            >

                <option value="">Selecione</option>

                ${volumes.map(opcao => `
                    <option
                        value="${opcao.id}"
                        ${opcao.id === item.opcaoId ? 'selected' : ''}
                    >
                        ${esc(opcao.volume)}
                        — ${formatarMoeda(opcao.preco)}
                    </option>
                `).join('')}

            </select>

        </label>
    `;
}


/* =========================================================
   10. VARIAÇÕES SIMPLES
   ========================================================= */

function opcoesSimples(produto, item, id) {

    return `
        <label class="opcao-carrinho">

            ${esc(produto.rotulo || 'Opção')}

            <select data-opcao-carrinho="${id}">

                ${produto.opcoes.map(opcao => `
                    <option
                        value="${opcao.id}"
                        ${opcao.id === item.opcaoId ? 'selected' : ''}
                    >
                        ${esc(opcao.opcao)}
                        — ${formatarMoeda(opcao.preco)}
                    </option>
                `).join('')}

            </select>

        </label>
    `;
}

function opcoesDoItem(produto, item, id) {

    if (!produto.opcoes) return '';

    return produto.agrupado
        ? opcoesAgrupadas(produto, item, id)
        : opcoesSimples(produto, item, id);
}


/* =========================================================
   11. CAMPO DE OBSERVAÇÕES
   ========================================================= */

function campoObservacao(produto, item, id) {

    if (!aceitaObservacao(produto)) return '';

    return `
        <label class="observacao-item">

            Observações (opcional)

            <textarea
                rows="2"
                maxlength="${LIMITE_OBSERVACAO}"
                data-obs-item="${id}"
                placeholder="${esc(exemploObservacao(produto))}"
            >${esc(item.observacao || '')}</textarea>

        </label>
    `;
}


/* =========================================================
   12. CÁLCULO DO CARRINHO
   ========================================================= */

function resumoCarrinho() {

    let totalCentavos = 0;
    let qtd = 0;
    let pendente = false;

    for (const item of carrinho.values()) {

        const produto = porBase(item.produtoId);
        const escolha = variante(produto, item);

        qtd += item.quantidade;

        if (escolha) {

            totalCentavos +=
                Math.round(escolha.preco * 100) *
                item.quantidade;

        } else {

            pendente = true;
        }
    }

    return {
        total: totalCentavos / 100,
        qtd,
        pendente
    };
}


/* =========================================================
   13. RENDERIZAÇÃO DOS ITENS DO CARRINHO
   ========================================================= */

function renderizarItemCarrinho(id, item) {

    const produto = porBase(item.produtoId);

    if (!produto) return '';

    const escolha = variante(produto, item);
    const nome = nomeProdutoCompleto(produto);

    const subtotal = escolha
        ? formatarMoeda(escolha.preco * item.quantidade)
        : 'Selecione as opções';

    return `
        <li class="item" data-id="${id}">

            <img
                src="${esc(produto.img || IMG_PADRAO)}"
                alt=""
            >

            <div class="item-info">

                <b>${esc(nome)}</b>

                ${opcoesDoItem(produto, item, id)}

                ${campoObservacao(produto, item, id)}

                <small>
                    Quantidade: ${item.quantidade}
                </small>

                <span class="vl ${escolha ? '' : 'pendente'}">
                    ${subtotal}
                </span>

            </div>

            <div class="ctl">

                <button
                    type="button"
                    data-menos="${id}"
                    aria-label="Diminuir ${esc(nome)}"
                >
                    −
                </button>

                <button
                    type="button"
                    data-mais="${id}"
                    aria-label="Aumentar ${esc(nome)}"
                    ${item.quantidade >= LIMITE_QUANTIDADE
                        ? 'disabled'
                        : ''
                    }
                >
                    +
                </button>

                <button
                    type="button"
                    class="remover-item"
                    data-id="${id}"
                    aria-label="Remover ${esc(nome)}"
                >
                    ${icone('trash')}
                </button>

            </div>

        </li>
    `;
}


/* =========================================================
   14. ATUALIZAÇÃO DO CARRINHO
   ========================================================= */

function atualizarCarrinho() {

    const { total, qtd, pendente } = resumoCarrinho();

    const lista = $('#itens');

    if (lista) {

        lista.innerHTML = [...carrinho].map(
            ([id, item]) => renderizarItemCarrinho(id, item)
        ).join('');
    }

    const totalElemento = $('#total');

    if (totalElemento) {

        totalElemento.textContent = formatarMoeda(total);

        if (totalElemento.previousElementSibling) {

            totalElemento.previousElementSibling.textContent =
                pendente ? 'Total parcial:' : 'Total:';
        }
    }

    if ($('#badge')) {
        $('#badge').textContent = qtd;
    }

    if ($('#cnt')) {
        $('#cnt').textContent = qtd;
    }

    if ($('#vazio')) {
        $('#vazio').hidden = qtd > 0;
    }

    if ($('#limpar')) {
        $('#limpar').disabled = qtd === 0;
    }

    const finalizar = $('#finalizar');

    if (finalizar) {

        finalizar.disabled =
            MODO_DEMO ||
            !whatsappConfigurado() ||
            qtd === 0 ||
            pendente;

        finalizar.setAttribute(
            'aria-disabled',
            String(finalizar.disabled)
        );
    }

    const demo = $('#demo');

    if (demo) {

        let mensagem = '';

        if (pendente) {

            mensagem =
                'Selecione todas as opções dos produtos para concluir.';

        } else if (MODO_DEMO) {

            mensagem = 'Modo demonstração: envio desativado.';

        } else if (!whatsappConfigurado()) {

            mensagem = 'Número de WhatsApp não configurado.';
        }

        demo.hidden = !mensagem;
        demo.textContent = mensagem;
    }

    salvarCarrinho();
}


/* =========================================================
   15. AGRUPAMENTO DE PRODUTOS IGUAIS
   ========================================================= */

function agruparItensCompativeis() {

    const registros = [...carrinho];

    for (let i = 0; i < registros.length; i++) {

        const [idA, itemA] = registros[i];

        if (!carrinho.has(idA)) continue;

        for (let j = i + 1; j < registros.length; j++) {

            const [idB, itemB] = registros[j];

            if (!carrinho.has(idB)) continue;

            const iguais =
                itemA.produtoId === itemB.produtoId &&
                itemA.opcaoId === itemB.opcaoId &&
                itemA.grupo === itemB.grupo &&
                itemA.observacao.trim() ===
                    itemB.observacao.trim();

            if (!iguais) continue;

            const quantidade =
                itemA.quantidade + itemB.quantidade;

            if (quantidade > LIMITE_QUANTIDADE) {
                continue;
            }

            itemA.quantidade = quantidade;

            carrinho.delete(idB);
        }
    }
}


/* =========================================================
   16. ADICIONAR PRODUTOS
   ========================================================= */

function adicionar(produtoId) {

    const produto = porBase(produtoId);

    if (!produto) return;

    const opcaoInicial = produto.agrupado
        ? null
        : produto.opcoes?.[0]?.id ?? produto.id;

    const existente = [...carrinho.values()].find(item =>
        item.produtoId === produto.id &&
        item.opcaoId === opcaoInicial &&
        !item.grupo &&
        !item.observacao.trim()
    );

    if (existente) {

        if (existente.quantidade >= LIMITE_QUANTIDADE) {

            aviso('Limite de quantidade atingido.');

            return;
        }

        existente.quantidade++;

    } else {

        carrinho.set(proximoId++, {
            produtoId: produto.id,
            quantidade: 1,
            opcaoId: opcaoInicial,
            grupo: '',
            observacao: ''
        });
    }

    atualizarComFeedback();
}


/* =========================================================
   17. ALTERAR QUANTIDADE
   ========================================================= */

function mudar(id, delta) {

    id = Number(id);

    const item = carrinho.get(id);

    if (!item) return;

    const quantidade = Math.min(
        LIMITE_QUANTIDADE,
        item.quantidade + delta
    );

    if (quantidade <= 0) {

        carrinho.delete(id);

    } else {

        item.quantidade = quantidade;
    }

    atualizarComFeedback();
}


/* =========================================================
   18. REMOVER E LIMPAR PRODUTOS
   ========================================================= */

function remover(id) {

    carrinho.delete(Number(id));

    atualizarComFeedback();

    aviso('Produto removido do carrinho.');
}

function limparCarrinho() {

    carrinho.clear();

    proximoId = 1;

    atualizarComFeedback();

    aviso('Carrinho limpo com sucesso.');
}


/* =========================================================
   19. ALTERAR VARIAÇÕES
   ========================================================= */

function alterarOpcao(evento) {

    const grupo = evento.target.closest(
        '[data-grupo-carrinho]'
    );

    const select = evento.target.closest(
        '[data-opcao-carrinho]'
    );

    if (!grupo && !select) return;

    const id = Number(
        grupo
            ? grupo.dataset.grupoCarrinho
            : select.dataset.opcaoCarrinho
    );

    const item = carrinho.get(id);

    if (!item) return;

    const produto = porBase(item.produtoId);

    if (!produto?.opcoes) return;

    if (grupo) {

        if (!produto.agrupado) return;

        const valido =
            !grupo.value ||
            produto.opcoes.some(
                opcao => opcao.grupo === grupo.value
            );

        if (!valido) return;

        item.grupo = grupo.value;
        item.opcaoId = null;

    } else {

        const escolha = produto.opcoes.find(opcao =>
            select.value !== '' &&
            opcao.id === Number(select.value) &&
            (
                !produto.agrupado ||
                opcao.grupo === item.grupo
            )
        );

        if (!escolha && !produto.agrupado) return;

        item.opcaoId = escolha?.id ?? null;
    }

    agruparItensCompativeis();

    atualizarCarrinho();

    pulsar($('#total'));

    const atributo = grupo
        ? 'data-grupo-carrinho'
        : 'data-opcao-carrinho';

    $(`[${atributo}="${id}"]`)?.focus({
        preventScroll: true
    });
}


/* =========================================================
   20. ALTERAR OBSERVAÇÃO
   ========================================================= */

function alterarObservacao(evento) {

    const campo = evento.target.closest('[data-obs-item]');

    if (!campo) return;

    const item = carrinho.get(
        Number(campo.dataset.obsItem)
    );

    if (!item) return;

    const produto = porBase(item.produtoId);

    if (!aceitaObservacao(produto)) return;

    item.observacao = campo.value.slice(
        0,
        LIMITE_OBSERVACAO
    );

    salvarCarrinho();
}


/* =========================================================
   21. NOTIFICAÇÕES
   ========================================================= */

function aviso(mensagem) {

    const toast = $('#toast');
    const texto = $('#toast-txt');

    if (!toast || !texto) return;

    texto.textContent = mensagem;

    toast.classList.remove('on');

    void toast.offsetWidth;

    toast.classList.add('on');

    clearTimeout(aviso.timer);

    aviso.timer = setTimeout(
        () => toast.classList.remove('on'),
        1800
    );
}

function pulsar(elemento) {

    if (!elemento || reduz) return;

    elemento.classList.remove('pulso');

    void elemento.offsetWidth;

    elemento.classList.add('pulso');
}

function atualizarComFeedback() {

    atualizarCarrinho();

    pulsar($('#badge'));

    pulsar($('#total'));
}


/* =========================================================
   22. FEEDBACK AO ADICIONAR
   ========================================================= */

function feedbackAdd(botao) {

    if (!botao) return;

    botao.classList.add('ok');

    botao.innerHTML = `
        ${icone('cart')}
        Adicionado!
    `;

    clearTimeout(botao.feedbackTimer);

    botao.feedbackTimer = setTimeout(() => {

        botao.classList.remove('ok');

        botao.innerHTML = `
            ${icone('cart')}
            Adicionar
        `;

    }, 1100);

    aviso('Missão cumprida! Produto adicionado.');

    if (!reduz) {

        animarProduto(botao);
    }
}


/* =========================================================
   23. ANIMAÇÃO ATÉ O CARRINHO
   ========================================================= */

function animarProduto(botao) {

    const destino = $('#abrir-carrinho');

    if (!destino) return;

    const origem = botao.getBoundingClientRect();
    const alvo = destino.getBoundingClientRect();

    const ponto = document.createElement('i');

    ponto.className = 'fly';

    document.body.appendChild(ponto);

    if (typeof ponto.animate !== 'function') {

        ponto.remove();

        return;
    }

    const x0 = origem.left + origem.width / 2;
    const y0 = origem.top + origem.height / 2;

    const x1 = alvo.left + alvo.width / 2;
    const y1 = alvo.top + alvo.height / 2;

    const meioX = (x0 + x1) / 2;
    const meioY = Math.min(y0, y1) - 80;

    const animacao = ponto.animate(
        [
            {
                transform:
                    `translate(${x0}px, ${y0}px)`
            },
            {
                transform:
                    `translate(${meioX}px, ${meioY}px) scale(1.2)`,
                offset: .5
            },
            {
                transform:
                    `translate(${x1}px, ${y1}px) scale(.3)`,
                opacity: .4
            }
        ],
        {
            duration: 650,
            easing: 'cubic-bezier(.5,0,.3,1)'
        }
    );

    animacao.onfinish = () => {

        ponto.remove();

        pulsar($('#badge'));
    };

    animacao.oncancel = () => ponto.remove();
}


/* =========================================================
   24. EVENTOS DO CARRINHO
   ========================================================= */

function iniciarEventosCarrinho() {

    document.addEventListener('click', evento => {

        const botao = evento.target.closest('button');

        if (!botao || botao.disabled) return;

        if (botao.classList.contains('adicionar-carrinho')) {

            const produto = porBase(botao.dataset.id);

            if (!produto) return;

            const quantidadeAnterior = resumoCarrinho().qtd;

            adicionar(produto.id);

            if (resumoCarrinho().qtd > quantidadeAnterior) {
                feedbackAdd(botao);
            }

            return;
        }

        if (botao.classList.contains('remover-item')) {

            remover(botao.dataset.id);

            return;
        }

        if (botao.hasAttribute('data-mais')) {

            mudar(botao.dataset.mais, 1);

            return;
        }

        if (botao.hasAttribute('data-menos')) {

            mudar(botao.dataset.menos, -1);
        }
    });

    $('#limpar')?.addEventListener(
        'click',
        limparCarrinho
    );

    $('#itens')?.addEventListener(
        'change',
        alterarOpcao
    );

    $('#itens')?.addEventListener(
        'input',
        alterarObservacao
    );
}


/* =========================================================
   25. MENSAGEM DO WHATSAPP
   ========================================================= */

function mensagemPedido() {

    const { total, qtd, pendente } = resumoCarrinho();

    if (!qtd || pendente) return null;

    const separador = '━━━━━━━━━━━━━━━━';

    const mensagem = [
        '*ÓRBITA 088 | HAMBURGUERIA*',
        '*NOVO PEDIDO*',
        '',
        separador,
        '',
        '*ITENS DO PEDIDO*',
        ''
    ];

    let indice = 0;
    let possuiObservacoes = false;

    for (const item of carrinho.values()) {

        const produto = porBase(item.produtoId);
        const escolha = variante(produto, item);

        if (!produto || !escolha) return null;

        indice++;

        const nome = nomeProdutoCompleto(produto);

        const subtotal = formatarMoeda(
            escolha.preco * item.quantidade
        );

        mensagem.push(
            `*${indice}. ${nome}*`,
            `Quantidade: ${item.quantidade}x`
        );

        // Marca, sabor e volume.

        if (produto.agrupado) {

            if (escolha.grupo) {

                mensagem.push(
                    `${produto.rotulo || 'Marca / sabor'}: ${escolha.grupo}`
                );
            }

            if (escolha.volume) {

                mensagem.push(
                    `Tamanho / volume: ${escolha.volume}`
                );
            }

        } else if (produto.opcoes) {

            mensagem.push(
                `${produto.rotulo || 'Opção'}: ${escolha.opcao || escolha.nome}`
            );
        }

        // Valores.

        if (item.quantidade > 1) {

            mensagem.push(
                `Valor unitário: ${formatarMoeda(escolha.preco)}`,
                `Subtotal: ${subtotal}`
            );

        } else {

            mensagem.push(`Valor: ${subtotal}`);
        }

        // Observações individuais.

        if (
            aceitaObservacao(produto) &&
            item.observacao.trim()
        ) {

            mensagem.push(
                `Observação: ${item.observacao.trim()}`
            );

            possuiObservacoes = true;
        }

        mensagem.push('');
    }

    mensagem.push(
        separador,
        '',
        `Quantidade de itens: ${qtd}`,
        '',
        `*TOTAL DO PEDIDO: ${formatarMoeda(total)}*`,
        ''
    );

    if (possuiObservacoes) {

        mensagem.push(
            '_Adicionais que alterem o valor estão sujeitos à confirmação._',
            ''
        );
    }

    mensagem.push(
        'Obrigado por escolher a Órbita 088!'
    );

    return mensagem.join('\n');
}


/* =========================================================
   26. FINALIZAÇÃO PELO WHATSAPP
   ========================================================= */

function abrirWhatsApp(mensagem) {

    if (MODO_DEMO) {

        aviso('Modo demonstração: envio desativado.');

        return;
    }

    if (!whatsappConfigurado()) {

        aviso('Número de WhatsApp não configurado.');

        return;
    }

    if (!mensagem) return;

    const texto = typeof mensagem.toWellFormed === 'function'
        ? mensagem.toWellFormed()
        : mensagem;

    const url =
        `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(texto)}`;

    window.open(
        url,
        '_blank',
        'noopener,noreferrer'
    );
}

function iniciarWhatsApp() {

    $('#finalizar')?.addEventListener('click', () => {

        agruparItensCompativeis();

        atualizarCarrinho();

        const mensagem = mensagemPedido();

        if (!mensagem) {

            aviso('Adicione produtos e selecione todas as opções.');

            return;
        }

        abrirWhatsApp(mensagem);
    });

    $('#pedir-hero')?.addEventListener('click', () => {

        abrirWhatsApp(
            'Olá! Gostaria de fazer um pedido na Órbita 088.'
        );
    });
}


/* =========================================================
   27. ALINHAMENTO AUTOMÁTICO DO CARRINHO
   ========================================================= */

function alinharCarrinho() {

    if (mediaCarrinho.matches) return;

    const cardapio = $('#cardapio');
    const grid = $('#grid');

    if (!cardapio || !grid) return;

    const inicioCardapio =
        cardapio.getBoundingClientRect().top;

    const inicioProdutos =
        grid.getBoundingClientRect().top;

    const distancia = Math.max(
        0,
        Math.round(inicioProdutos - inicioCardapio)
    );

    document.documentElement.style.setProperty(
        '--alinhamento-carrinho',
        `${distancia}px`
    );
}

function iniciarAlinhamento() {

    alinharCarrinho();

    window.addEventListener(
        'resize',
        alinharCarrinho,
        { passive: true }
    );

    if (document.fonts?.ready) {

        document.fonts.ready.then(alinharCarrinho);
    }

    if (typeof ResizeObserver !== 'undefined') {

        const observador = new ResizeObserver(
            alinharCarrinho
        );

        const titulo = $('.sec-h');
        const categorias = $('.categorias-fixas');

        if (titulo) observador.observe(titulo);

        if (categorias) observador.observe(categorias);
    }
}


/* =========================================================
   28. CARRINHO MOBILE
   ========================================================= */

function gaveta(abrir) {

    const elemento = $('#carrinho');
    const overlay = $('#overlay');

    if (!elemento || !overlay) return;

    const aberto = abrir && mediaCarrinho.matches;

    const estavaAberto =
        elemento.classList.contains('aberto');

    elemento.classList.toggle('aberto', aberto);

    overlay.hidden = !aberto;

    document.body.classList.toggle(
        'carrinho-aberto',
        aberto
    );

    $('#abrir-carrinho')?.setAttribute(
        'aria-expanded',
        String(aberto)
    );

    if (aberto) {

        menu(false);

        $('#fechar-carrinho')?.focus({
            preventScroll: true
        });

    } else if (estavaAberto) {

        $('#abrir-carrinho')?.focus({
            preventScroll: true
        });
    }

    atualizarBotaoTopo();
}

function iniciarGaveta() {

    $('#abrir-carrinho')?.addEventListener('click', () => {

        if (mediaCarrinho.matches) {

            gaveta(true);

        } else {

            $('#carrinho')?.scrollIntoView({
                behavior: comportamentoRolagem(),
                block: 'center'
            });
        }
    });

    $('#fechar-carrinho')?.addEventListener(
        'click',
        () => gaveta(false)
    );

    $('#overlay')?.addEventListener(
        'click',
        () => gaveta(false)
    );

    const verificarTela = evento => {

        if (!evento.matches) {

            gaveta(false);

            alinharCarrinho();
        }

        atualizarBotaoTopo();
    };

    if (typeof mediaCarrinho.addEventListener === 'function') {

        mediaCarrinho.addEventListener(
            'change',
            verificarTela
        );

    } else {

        mediaCarrinho.addListener(verificarTela);
    }
}


/* =========================================================
   29. MENU MOBILE
   ========================================================= */

function menu(abrir) {

    $('#nav')?.classList.toggle('aberto', abrir);

    $('#menu-btn')?.setAttribute(
        'aria-expanded',
        String(abrir)
    );
}

function iniciarMenu() {

    $('#menu-btn')?.addEventListener('click', () => {

        const aberto = $('#nav')?.classList.contains('aberto');

        menu(!aberto);
    });

    $$('#nav a').forEach(link => {

        link.addEventListener(
            'click',
            () => menu(false)
        );
    });

    document.addEventListener('keydown', evento => {

        if (evento.key === 'Escape') {

            gaveta(false);

            menu(false);
        }
    });
}


/* =========================================================
   30. BOTÃO VOLTAR AO TOPO
   ========================================================= */

function atualizarBotaoTopo() {

    if (!botaoVoltarTopo) return;

    const aberto =
        mediaCarrinho.matches &&
        $('#carrinho')?.classList.contains('aberto');

    botaoVoltarTopo.hidden =
        window.scrollY <= 400 || aberto;
}

function iniciarBotaoTopo() {

    botaoVoltarTopo?.addEventListener('click', () => {

        window.scrollTo({
            top: 0,
            behavior: comportamentoRolagem()
        });
    });

    atualizarBotaoTopo();
}


/* =========================================================
   31. ALTURA DINÂMICA DO CABEÇALHO
   ========================================================= */

function atualizarAlturaCabecalho() {

    if (!topo) return;

    const altura = Math.round(
        topo.getBoundingClientRect().height
    );

    document.documentElement.style.setProperty(
        '--altura-cabecalho-total',
        `${altura}px`
    );

    alinharCarrinho();
}

function iniciarAlturaCabecalho() {

    atualizarAlturaCabecalho();

    window.addEventListener(
        'resize',
        atualizarAlturaCabecalho,
        { passive: true }
    );

    if (
        topo &&
        typeof ResizeObserver !== 'undefined'
    ) {

        const observador = new ResizeObserver(
            atualizarAlturaCabecalho
        );

        observador.observe(topo);
    }
}


/* =========================================================
   32. ANIMAÇÕES DE ENTRADA
   ========================================================= */

function iniciarAnimacoes() {

    const elementos = $$('.reveal');

    if (
        reduz ||
        typeof IntersectionObserver === 'undefined'
    ) {

        elementos.forEach(
            elemento => elemento.classList.add('vis')
        );

        return;
    }

    const observador = new IntersectionObserver(
        registros => {

            registros.forEach(registro => {

                if (!registro.isIntersecting) return;

                registro.target.classList.add('vis');

                observador.unobserve(registro.target);
            });
        },
        {
            threshold: .08
        }
    );

    elementos.forEach(elemento => {

        if (!elemento.classList.contains('vis')) {

            observador.observe(elemento);
        }
    });
}


/* =========================================================
   33. NAVEGAÇÃO ATIVA
   ========================================================= */

function atualizarNavegacao() {

    const links = $$('#nav a');

    let secaoAtual = 'inicio';

    const limite = (topo?.offsetHeight || 74) + 40;

    for (const link of links) {

        const secao = document.getElementById(
            link.hash.slice(1)
        );

        if (
            secao &&
            secao.getBoundingClientRect().top <= limite
        ) {

            secaoAtual = secao.id;
        }
    }

    if (
        window.scrollY + window.innerHeight >=
        document.documentElement.scrollHeight - 5
    ) {

        secaoAtual = 'contato';
    }

    links.forEach(link => {

        link.classList.toggle(
            'ativo',
            link.hash === `#${secaoAtual}`
        );
    });
}


/* =========================================================
   34. CONTROLE DA ROLAGEM
   ========================================================= */

let ticking = false;

function onScroll() {

    if (ticking) return;

    ticking = true;

    requestAnimationFrame(() => {

        const posicao = window.scrollY;

        topo?.classList.toggle(
            'rolou',
            posicao > 20
        );

        if (hero && !reduz) {

            hero.style.setProperty(
                '--sy',
                String(
                    Math.min(posicao, window.innerHeight)
                )
            );
        }

        atualizarBotaoTopo();

        atualizarNavegacao();

        ticking = false;
    });
}


/* =========================================================
   35. EFEITO PARALLAX
   ========================================================= */

function iniciarParallax() {

    if (
        !hero ||
        reduz ||
        !matchMedia('(hover: hover)').matches
    ) {
        return;
    }

    hero.addEventListener('pointermove', evento => {

        if (evento.pointerType !== 'mouse') return;

        const posicao =
            evento.clientX / window.innerWidth - .5;

        hero.style.setProperty(
            '--px',
            posicao.toFixed(3)
        );
    });

    hero.addEventListener('pointerleave', () => {

        hero.style.setProperty('--px', '0');
    });
}


/* =========================================================
   36. JANELA DE DETALHES
   ========================================================= */

function iniciarDetalhes() {

    const dialog = $('#detalhes-dialog');

    if (!dialog) return;

    $('#fechar-detalhes')?.addEventListener(
        'click',
        () => dialog.close()
    );

    dialog.addEventListener('click', evento => {

        if (evento.target !== dialog) return;

        const area = dialog.getBoundingClientRect();

        const fora =
            evento.clientX < area.left ||
            evento.clientX > area.right ||
            evento.clientY < area.top ||
            evento.clientY > area.bottom;

        if (fora) {

            dialog.close();
        }
    });
}


/* =========================================================
   37. INICIALIZAÇÃO DO SISTEMA
   ========================================================= */

function iniciarSistema() {

    topo = $('#topo');
    hero = $('#inicio');
    botaoVoltarTopo = $('#voltar-topo');

    if (!catalogo.length) {

        console.error('Catálogo de produtos não encontrado.');

        const erro = $('#erro-cardapio');

        if (erro) {

            erro.hidden = false;
        }

        return;
    }

    // Registrar eventos principais.

    iniciarEventosCarrinho();
    iniciarWhatsApp();
    iniciarCategorias();
    iniciarBusca();
    iniciarGaveta();
    iniciarMenu();
    iniciarBotaoTopo();
    iniciarDetalhes();

    // Recuperar carrinho.

    restaurarCarrinho();
    agruparItensCompativeis();

    // Renderizar conteúdo.

    renderizarCardapio();
    renderizarCategorias();
    aplicarFiltro();
    atualizarCarrinho();

    // Ativar animações.

    document.documentElement.classList.add('js');

    if (reduz) {

        $('.orbit-fx')?.pauseAnimations?.();
    }

    iniciarAnimacoes();
    iniciarAlturaCabecalho();
    iniciarAlinhamento();
    iniciarParallax();

    window.addEventListener(
        'scroll',
        onScroll,
        { passive: true }
    );

    onScroll();

    console.info(
        'Órbita 088 V8.4.1 — Sistema inicializado.'
    );
}


/* =========================================================
   38. CARREGAMENTO DO DOCUMENTO
   ========================================================= */

if (document.readyState === 'loading') {

    document.addEventListener(
        'DOMContentLoaded',
        iniciarSistema,
        { once: true }
    );

} else {

    iniciarSistema();
}


/* =========================================================
   FIM DO SCRIPT — ÓRBITA 088 V8.4.1
   ========================================================= */
