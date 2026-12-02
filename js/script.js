/* =========================================================
   ÓRBITA 088 — V8.11.3 | SCRIPT PRINCIPAL
   ========================================================= */

'use strict';

/* 01. CONFIGURAÇÕES */

const MODO_DEMO = false;
const WHATSAPP = '5588996344919';
const CHAVE_CARRINHO = 'orbita088-carrinho-v841';
const LIMITE_OBSERVACAO = 500;
const LIMITE_QUANTIDADE = 99;
const LIMITE_ID_CARRINHO = Number.MAX_SAFE_INTEGER - 1_000_000;
const LIMITE_DINHEIRO_CENTAVOS = 100_000;

const FUNCIONAMENTO = Object.freeze({
    abertura: 18,
    fechamento: 2,
    fusoHorario: 'America/Fortaleza'
});

const CIDADES_ATENDIDAS = Object.freeze({
    tiangua: 'Tianguá — CE'
});

const TAXAS_ENTREGA = Object.freeze({
    centro: 5,
    proximos: 7,
    distantes: 10,
    outros: null
});

const FORMAS_PAGAMENTO = Object.freeze({
    pix: 'Pix',
    credito: 'Cartão de crédito',
    debito: 'Cartão de débito',
    dinheiro: 'Dinheiro'
});

const ORIENTACOES_PAGAMENTO = Object.freeze({
    pix: 'A hamburgueria informa os dados do Pix pelo WhatsApp.',
    credito: 'Pague no crédito ao receber ou retirar o pedido.',
    debito: 'Pague no débito ao receber ou retirar o pedido.',
    dinheiro: 'Pague em dinheiro ao receber ou retirar o pedido.'
});

const REGRAS_CAMPOS = Object.freeze({
    'cliente-nome': {
        regex: /^[\p{L}\p{M}]+(?:[ '’\-]+[\p{L}\p{M}]+)*$/u,
        min: 2,
        max: 100,
        erro: 'Informe um nome válido, sem números ou símbolos.'
    },
    'cliente-rua': {
        regex: /^(?=.*\p{L})[\p{L}\p{M}\p{N} .,'’/ºª°()\-]+$/u,
        min: 2,
        max: 150,
        erro: 'Informe uma rua ou avenida válida.'
    },
    'cliente-numero': {
        regex: /^(?:\d+ ?[a-zA-Z]?|s\/n)$/i,
        min: 1,
        max: 20,
        erro: 'Informe um número válido, como 125, 125A ou S/N.'
    },
    'cliente-bairro': {
        regex: /^(?=.*\p{L})[\p{L}\p{M}\p{N} .,'’/ºª°()\-]+$/u,
        min: 2,
        max: 100,
        erro: 'Informe um bairro válido.'
    },
    'cliente-referencia': {
        regex: /^[\p{L}\p{M}\p{N} .,'’/ºª°()!?&:;\-]+$/u,
        min: 0,
        max: 200,
        opcional: true,
        erro: 'Informe um ponto de referência válido.'
    }
});

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];

const reduz = matchMedia('(prefers-reduced-motion: reduce)').matches;
const mediaFinalizacao = matchMedia('(max-width: 860px)');
const mediaCarrinho = matchMedia('(max-width: 1100px)');

let topo, hero, botaoVoltarTopo;
let proximoId = 1,
    ticking = false;

const carrinho = new Map();
const catalogo = typeof CARDAPIO !== 'undefined' && Array.isArray(CARDAPIO) ? CARDAPIO : [];
const adicionaisAvulsos = typeof ADICIONAIS_AVULSOS !== 'undefined' ? ADICIONAIS_AVULSOS : [];
const adicionaisPorCategoria = typeof ADICIONAIS_POR_CATEGORIA !== 'undefined' ? ADICIONAIS_POR_CATEGORIA : {};

const formatadorHorario = new Intl.DateTimeFormat('pt-BR', {
    timeZone: FUNCIONAMENTO.fusoHorario,
    hour: '2-digit',
    hourCycle: 'h23'
});

const formatadorMoeda = new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL'
});

/* 02. FUNÇÕES AUXILIARES */

const formatarMoeda = (valor) => formatadorMoeda.format(Number(valor));

const esc = (texto) =>
    String(texto ?? '').replace(
        /[&<>"']/g,
        (c) =>
            ({
                '&': '&amp;',
                '<': '&lt;',
                '>': '&gt;',
                '"': '&quot;',
                "'": '&#39;'
            })[c]
    );

const imagemProduto = (p) => {
    const caminho = p.img || '';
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

const icone = (nome) => `<svg class="ic" aria-hidden="true"><use href="#i-${nome}"/></svg>`;

const normalizarBusca = (texto) =>
    String(texto || '')
        .toLocaleLowerCase('pt-BR')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');

const normalizarCampo = (valor) =>
    String(valor || '')
        .normalize('NFC')
        .trim()
        .replace(/ {2,}/g, ' ');

const porBase = (id) => catalogo.find((p) => p.id === Number(id));
const produtosCarrinho = new Map([...catalogo, ...adicionaisAvulsos].map((p) => [p.id, p]));
const produtoDoItem = (item) => produtosCarrinho.get(item.produtoId);
const quantidadeValida = (qtd) => Number.isSafeInteger(qtd) && qtd >= 1 && qtd <= LIMITE_QUANTIDADE;
const adicionaisDisponiveis = (p) => adicionaisPorCategoria[p?.cat] || [];
const adicionaisSelecionados = (p, ids) =>
    Array.isArray(ids) ? adicionaisDisponiveis(p).filter((a) => ids.includes(a.id) && precoValido(a.preco)) : [];
const emCentavos = (preco) => Math.round(preco * 100);
const precoValido = (preco) => Number.isFinite(preco) && preco >= 0 && Number.isSafeInteger(emCentavos(preco));
const adicionaisCentavos = (p, item) =>
    adicionaisSelecionados(p, item.adicionais).reduce((total, adicional) => total + emCentavos(adicional.preco), 0);
const comportamentoRolagem = () => (reduz ? 'auto' : 'smooth');
const whatsappConfigurado = () =>
    typeof WHATSAPP === 'string' && /^55[1-9][0-9]{9,10}$/.test(WHATSAPP) && WHATSAPP === WHATSAPP.trim();
const valorCampo = (s) => $(s)?.value.trim() || '';
const possuiChave = (obj, chave) => Object.prototype.hasOwnProperty.call(obj, chave);

function definirTexto(s, texto) {
    const el = $(s);
    if (el && el.textContent !== String(texto)) el.textContent = texto;
}

function definirOculto(s, oculto) {
    const el = $(s);
    if (el && el.hidden !== oculto) el.hidden = oculto;
}

function variante(p, item) {
    if (!p) return null;
    if (!p.opcoes) return p;

    return p.opcoes.find((o) => o.id === item.opcaoId && (!p.agrupado || o.grupo === item.grupo)) || null;
}

function nomeProdutoCompleto(p) {
    const cat = normalizarBusca(p.cat);

    if (cat === 'adicionais para hamburgueres') return `${p.nome} (adicional para hambúrguer)`;

    if (cat === 'adicionais para sanduiches') return `${p.nome} (adicional para sanduíche)`;

    return p.nome;
}

/* 03. OBSERVAÇÕES DOS PRODUTOS */

const CATEGORIAS_COM_OBSERVACAO = new Set(['hamburgueres', 'sanduiches', 'sucos']);

const aceitaObservacao = (p) => !!p && CATEGORIAS_COM_OBSERVACAO.has(normalizarBusca(p.cat));

const exemploObservacao = (p) =>
    normalizarBusca(p.cat) === 'sucos' ? 'Ex.: com açúcar ou sem açúcar' : 'Ex.: retirar salada, mais maionese';

/* 04. CATEGORIAS */

const categoriasCardapio = [...new Set(catalogo.map((p) => p.cat).filter(Boolean))].filter(
    (c) => normalizarBusca(c) !== 'todos'
);

const categoriaInicial =
    categoriasCardapio.find((c) => normalizarBusca(c) === 'hamburgueres') || categoriasCardapio[0] || '';

const filtro = { cat: categoriaInicial, q: '' };

const icCat = {
    Hambúrgueres: 'burger',
    Entradas: 'bolt',
    Sanduíches: 'layers',
    Bebidas: 'bolt',
    Refrigerantes: 'bolt',
    Sucos: 'leaf',
    Sobremesas: 'star'
};

/* 05. PERSISTÊNCIA DO CARRINHO */

const CHAVE_RECUPERACAO = `${CHAVE_CARRINHO}-recuperacao`;
let ultimoCarrinhoLido;
let carrinhoEmMemoria = false;
let revisaoCarrinho = 0;
let filaCarrinho = Promise.resolve();
let acoesPendentes = 0;
let bancoCarrinho;

const diagnosticosEmitidos = new Set();

function registrarFalha(codigo) {
    if (diagnosticosEmitidos.has(codigo)) return;
    diagnosticosEmitidos.add(codigo);
    console.warn(`Órbita 088: ${codigo}`);
}

function avisarArmazenamento(mensagem) {
    definirTexto('#estado-armazenamento', mensagem);
    definirOculto('#estado-armazenamento', false);
}

function usarCarrinhoEmMemoria(codigo) {
    registrarFalha(codigo);
    carrinhoEmMemoria = true;
    avisarArmazenamento('Carrinho disponível nesta aba. As alterações poderão ser perdidas ao atualizar a página.');
}

function lerCarrinhoSalvo() {
    try {
        return localStorage.getItem(CHAVE_CARRINHO);
    } catch {
        usarCarrinhoEmMemoria('leitura-armazenamento');
        return undefined;
    }
}

function restaurarCarrinho(bruto) {
    if (carrinhoEmMemoria || bruto === undefined) return false;

    if (bruto === ultimoCarrinhoLido) return false;

    let dados;
    try {
        dados = bruto === null ? { itens: [] } : JSON.parse(bruto);
    } catch {
        dados = null;
    }

    const revisao = Number.isSafeInteger(dados?.revisao) && dados.revisao >= 0 ? dados.revisao : 0;
    if (Array.isArray(dados?.itens) && revisao < revisaoCarrinho) return false;

    ultimoCarrinhoLido = bruto;
    if (!Array.isArray(dados?.itens)) {
        registrarFalha('carrinho-ilegivel');
        avisarArmazenamento('O carrinho salvo está ilegível. As escolhas disponíveis serão recuperadas.');
        return false;
    }

    revisaoCarrinho = revisao;
    const restaurados = new Map();
    let houveAjustes = false;
    let seguinte =
        Number.isSafeInteger(dados.proximoId) && dados.proximoId >= 1 && dados.proximoId < LIMITE_ID_CARRINHO
            ? dados.proximoId
            : 1;
    for (const registro of dados.itens) {
        if (!Array.isArray(registro)) {
            houveAjustes = true;
            continue;
        }
        const [id, item] = registro;
        const produtoId = item?.produtoId;
        const idProduto = typeof produtoId === 'string' && /^\d+$/.test(produtoId) ? Number(produtoId) : produtoId;
        const p = Number.isSafeInteger(idProduto) ? produtosCarrinho.get(idProduto) : null;
        if (
            !p ||
            !Number.isSafeInteger(id) ||
            id < 1 ||
            id >= LIMITE_ID_CARRINHO ||
            restaurados.has(id) ||
            !quantidadeValida(item.quantidade)
        ) {
            houveAjustes = true;
            continue;
        }

        const grupo = p.agrupado && p.opcoes.some((o) => o.grupo === item.grupo) ? item.grupo : '';
        const opcaoId = p.opcoes
            ? (p.opcoes.find((o) => o.id === item.opcaoId && precoValido(o.preco) && (!p.agrupado || o.grupo === grupo))
                  ?.id ?? null)
            : p.id;
        const adicionais = adicionaisSelecionados(p, item.adicionais).map((adicional) => adicional.id);
        const observacao =
            aceitaObservacao(p) && typeof item.observacao === 'string'
                ? item.observacao.slice(0, LIMITE_OBSERVACAO)
                : '';

        if (
            (item.adicionais != null &&
                (!Array.isArray(item.adicionais) || item.adicionais.length !== adicionais.length)) ||
            (item.opcaoId != null && opcaoId !== item.opcaoId) ||
            (item.grupo && item.grupo !== grupo) ||
            (item.observacao && item.observacao !== observacao)
        )
            houveAjustes = true;

        restaurados.set(id, { produtoId: p.id, quantidade: item.quantidade, opcaoId, grupo, adicionais, observacao });
        seguinte = Math.max(seguinte, id + 1);
    }

    carrinho.clear();
    proximoId = seguinte;
    for (const [id, item] of restaurados) {
        carrinho.set(id, item);
        if (!aceitaObservacao(produtoDoItem(item))) continue;

        // A personalização de uma linha antiga se aplicava a todas as suas unidades.
        const quantidade = item.quantidade;
        item.quantidade = 1;
        for (let i = 1; i < quantidade; i++) {
            carrinho.set(proximoId++, { ...item, adicionais: [...item.adicionais] });
        }
    }

    if (houveAjustes) {
        registrarFalha('registros-carrinho-incompativeis');
        avisarArmazenamento('Algumas escolhas salvas precisam de revisão. Os itens válidos foram recuperados.');
    }
    return true;
}

function serializarCarrinho(revisao) {
    const itens = [...carrinho].map(([id, { produtoId, quantidade, opcaoId, grupo, adicionais, observacao }]) => [
        id,
        { produtoId, quantidade, opcaoId, grupo, adicionais, observacao }
    ]);
    return JSON.stringify({ itens, proximoId, revisao });
}

function salvarCarrinho() {
    if (carrinhoEmMemoria) return;
    try {
        const bruto = serializarCarrinho(revisaoCarrinho + 1);
        localStorage.setItem(CHAVE_CARRINHO, bruto);
        ultimoCarrinhoLido = bruto;
        revisaoCarrinho++;
        return bruto;
    } catch {
        usarCarrinhoEmMemoria('gravacao-armazenamento');
    }
}

function abrirBancoCarrinho() {
    bancoCarrinho ??= new Promise((resolve, reject) => {
        const pedido = indexedDB.open(CHAVE_CARRINHO, 1);
        pedido.onupgradeneeded = () => pedido.result.createObjectStore('estado');
        pedido.onsuccess = () => resolve(pedido.result);
        pedido.onerror = () => reject(pedido.error);
        pedido.onblocked = () => reject(new Error('Armazenamento do carrinho bloqueado.'));
    });
    return bancoCarrinho;
}

// A leitura e a gravação da revisão acontecem na mesma transação, inclusive entre abas.
async function transacaoCarrinho(executar) {
    const banco = await abrirBancoCarrinho();
    return new Promise((resolve, reject) => {
        const transacao = banco.transaction('estado', 'readwrite');
        const estado = transacao.objectStore('estado');
        const leitura = estado.get(CHAVE_CARRINHO);
        leitura.onsuccess = () => {
            const local = lerCarrinhoSalvo();
            try {
                if (carrinhoEmMemoria) {
                    executar?.();
                    return;
                }

                const precisaRenderizar = restaurarCarrinho(local);
                const bancoAtualizado = restaurarCarrinho(leitura.result);
                if (precisaRenderizar || bancoAtualizado) atualizarCarrinho();

                const canonico = serializarCarrinho(revisaoCarrinho);
                const dadosExistentes = local !== null || leitura.result !== undefined;
                const precisaNormalizar = dadosExistentes && (local !== canonico || leitura.result !== canonico);
                if ((executar && executar() !== false) || precisaNormalizar) {
                    const salvo = salvarCarrinho();
                    if (salvo) estado.put(salvo, CHAVE_CARRINHO);
                }

                // Versões antigas guardavam cópias brutas, inclusive de registros incompatíveis.
                localStorage.removeItem(CHAVE_RECUPERACAO);
            } catch (erro) {
                reject(erro);
                transacao.abort();
            }
        };
        transacao.oncomplete = resolve;
        transacao.onabort = () => reject(transacao.error);
    });
}

function alterarCarrinho(operacao) {
    acoesPendentes++;
    filaCarrinho = filaCarrinho
        .then(async () => {
            if (carrinhoEmMemoria) {
                operacao();
                return;
            }

            let executou = false;
            try {
                await transacaoCarrinho(() => {
                    executou = true;
                    return operacao();
                });
            } catch {
                usarCarrinhoEmMemoria('transacao-carrinho');
                if (!executou) operacao();
            }
        })
        .catch(() => {
            registrarFalha('alteracao-carrinho');
            atualizarCarrinho();
            aviso('Não foi possível aplicar a alteração do carrinho. Tente novamente.');
        })
        .finally(() => acoesPendentes--);
}

function sincronizarCarrinho(bruto) {
    if (restaurarCarrinho(bruto)) atualizarCarrinho();
}

function recusarAlteracao(mensagem) {
    atualizarCarrinho();
    aviso(mensagem);
    return false;
}

function conflitoCarrinho() {
    return recusarAlteracao('O carrinho mudou em outra aba. Revise a alteração e tente novamente.');
}

/* 06. RENDERIZAÇÃO DO CARDÁPIO */

function renderizarCardapio() {
    const grid = $('#grid');
    if (!grid) return;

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
    [...grid.children].forEach((card, i) => card.style.setProperty('--d', `${(i % 4) * 0.08}s`));
}

function renderizarCategorias() {
    const chips = $('#chips');
    if (!chips) return;

    chips.innerHTML = categoriasCardapio
        .map(
            (cat) => `
        <button type="button" class="chip" data-cat="${esc(cat)}"
                aria-pressed="${cat === filtro.cat}">
            ${icone(icCat[cat] || 'burger')} ${esc(cat)}
        </button>`
        )
        .join('');
}

/* 07. FILTROS E BUSCA */

function aplicarFiltro() {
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

    definirOculto('#nada', quantidade > 0);
}

function rolarParaCardapio() {
    $('#cardapio')?.scrollIntoView({
        behavior: comportamentoRolagem(),
        block: 'start'
    });
}

function iniciarCategorias() {
    $('#chips')?.addEventListener('click', (e) => {
        const botao = e.target.closest('.chip');
        if (!botao) return;

        const barra = $('.categorias-fixas');
        const fixa = barra && barra.getBoundingClientRect().top <= (topo?.offsetHeight || 74) + 2;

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

function iniciarBusca() {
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

/* 08. VARIAÇÕES DOS PRODUTOS */

function opcoesAgrupadas(p, item, id) {
    const grupos = [...new Set(p.opcoes.map((o) => o.grupo))];
    const volumes = p.opcoes.filter((o) => o.grupo === item.grupo);

    return `
        <label class="opcao-carrinho">
            ${esc(p.rotulo || 'Marca / sabor')}
            <select data-grupo-carrinho="${id}" ${item.grupo ? '' : `aria-invalid="true" aria-describedby="opcao-pendente-${id}"`}>
                <option value="">Selecione</option>
                ${grupos
                    .map(
                        (g) => `
                    <option value="${esc(g)}" ${g === item.grupo ? 'selected' : ''}>
                        ${esc(g)}
                    </option>`
                    )
                    .join('')}
            </select>
        </label>
        <label class="opcao-carrinho">
            Tamanho / volume
            <select data-opcao-carrinho="${id}" ${volumes.length ? (item.opcaoId === null ? `aria-invalid="true" aria-describedby="opcao-pendente-${id}"` : '') : 'disabled'}>
                <option value="">Selecione</option>
                ${volumes
                    .map(
                        (o) => `
                    <option value="${o.id}" ${o.id === item.opcaoId ? 'selected' : ''}>
                        ${esc(o.volume)} — ${formatarMoeda(o.preco)}
                    </option>`
                    )
                    .join('')}
            </select>
        </label>`;
}

function opcoesSimples(p, item, id) {
    return `
        <label class="opcao-carrinho">
            ${esc(p.rotulo || 'Opção')}
            <select data-opcao-carrinho="${id}" ${item.opcaoId === null ? `aria-invalid="true" aria-describedby="opcao-pendente-${id}"` : ''}>
                <option value="" disabled ${item.opcaoId === null ? 'selected' : ''}>Selecione</option>
                ${p.opcoes
                    .map(
                        (o) => `
                    <option value="${o.id}" ${o.id === item.opcaoId ? 'selected' : ''}>
                        ${esc(o.opcao)} — ${formatarMoeda(o.preco)}
                    </option>`
                    )
                    .join('')}
            </select>
        </label>`;
}

function opcoesDoItem(p, item, id) {
    if (!p.opcoes) return '';
    return p.agrupado ? opcoesAgrupadas(p, item, id) : opcoesSimples(p, item, id);
}

function campoObservacao(p, item, id) {
    if (!aceitaObservacao(p)) return '';

    return `
        <label class="observacao-item">
            Observações (opcional)
            <textarea rows="2" maxlength="${LIMITE_OBSERVACAO}"
                      data-obs-item="${id}" aria-describedby="obs-privacidade-${id}"
                      placeholder="${esc(exemploObservacao(p))}"></textarea>
            <small id="obs-privacidade-${id}">Use apenas instruções sobre o item. Evite dados pessoais.</small>
        </label>`;
}

function resumoAdicionais(p, item) {
    return adicionaisSelecionados(p, item.adicionais)
        .map((adicional) => adicional.nome)
        .join(', ');
}

function dadosAdicionais(p, item) {
    const qtd = item.adicionais.length;
    return `${qtd} ${qtd === 1 ? 'selecionado' : 'selecionados'} · ${formatarMoeda(adicionaisCentavos(p, item) / 100)} por unidade`;
}

function opcoesAdicionais(p, item, id, expandido, numero) {
    const adicionais = adicionaisDisponiveis(p);
    if (!adicionais.length && !numero) return '';

    const resumo = resumoAdicionais(p, item);
    const titulo = adicionais.length ? 'Personalizar adicionais' : 'Editar observações';

    return `
        <div class="adicionais-item">
            <button type="button" class="alternar-adicionais" data-alternar-adicionais="${id}"
                    aria-expanded="${expandido}" aria-controls="adicionais-${id}">
                ${numero ? `Unidade ${numero} — ` : ''}${titulo} <span aria-hidden="true">⌄</span>
            </button>
            <div class="painel-adicionais" id="adicionais-${id}" ${expandido ? '' : 'inert'}>
                <div class="painel-adicionais-conteudo">
                    ${
                        adicionais.length
                            ? `<fieldset>
                        <legend>Adicionais por unidade</legend>
                        <p class="adicionais-dica" id="adicionais-dica-${id}">Deslize para ver mais adicionais</p>
                        <div class="adicionais-lista" role="group" tabindex="0" aria-label="Lista de adicionais"
                             aria-describedby="adicionais-dica-${id}">
                            ${adicionais
                                .map(
                                    ({ id: adicionalId, nome, preco }) => `
                                <label class="adicional-item">
                                    <input type="checkbox" data-item-adicional="${id}" value="${adicionalId}"
                                           ${item.adicionais.includes(adicionalId) ? 'checked' : ''}>
                                    <span class="adicional-controle" aria-hidden="true"></span>
                                    <span>${esc(nome)}</span>
                                    <span class="adicional-preco">+ ${formatarMoeda(preco)}</span>
                                </label>`
                                )
                                .join('')}
                        </div>
                    </fieldset>`
                            : ''
                    }
                    ${numero ? campoObservacao(p, item, id) : ''}
                    <div class="adicionais-rodape">
                        ${adicionais.length ? `<p class="adicionais-total" role="status">${dadosAdicionais(p, item)}</p>` : ''}
                        <button type="button" class="confirmar-adicionais" data-confirmar-adicionais>
                            ${adicionais.length ? 'Confirmar adicionais' : 'Confirmar observações'}
                        </button>
                    </div>
                </div>
            </div>
            ${
                numero
                    ? `
                <p class="unidade-resumo">
                    <span data-resumo-unidade="${id}"></span>
                    <strong data-preco-unidade>${formatarMoeda(precoUnidade(p, item, variante(p, item)) / 100)}</strong>
                </p>`
                    : `<p class="adicionais-resumo" ${resumo ? '' : 'hidden'}>Adicionais: <span>${esc(resumo)}</span></p>`
            }
        </div>`;
}

/* 09. RESUMO DO CARRINHO */

function resumoCarrinho() {
    let totalCentavos = 0,
        qtd = 0,
        pendente = false,
        invalido = false;

    for (const item of carrinho.values()) {
        const p = produtoDoItem(item);
        if (
            !p ||
            !quantidadeValida(item.quantidade) ||
            !Array.isArray(item.adicionais) ||
            adicionaisSelecionados(p, item.adicionais).length !== item.adicionais.length
        ) {
            invalido = true;
            continue;
        }
        const escolha = variante(p, item);
        qtd += item.quantidade;
        totalCentavos += precoUnidade(p, item, escolha) * item.quantidade;
        if (!escolha || !precoValido(escolha.preco)) pendente = true;
    }

    return { subtotalCentavos: totalCentavos, qtd, pendente, invalido };
}

/* 10. CIDADE, ENTREGA E RETIRADA */

const obterModalidade = () => ($('input[name="modalidade"]:checked')?.value === 'retirada' ? 'retirada' : 'entrega');

const obterCidade = () => valorCampo('#cliente-cidade');
const cidadeAtendida = () => possuiChave(CIDADES_ATENDIDAS, obterCidade());

const cidadeNaoAtendida = () => obterModalidade() === 'entrega' && obterCidade() !== '' && !cidadeAtendida();

function obterTaxaEntrega() {
    if (obterModalidade() === 'retirada') return 0;
    if (!cidadeAtendida()) return undefined;

    const regiao = valorCampo('#regiao-entrega');
    return possuiChave(TAXAS_ENTREGA, regiao) ? TAXAS_ENTREGA[regiao] : undefined;
}

function obterDadosPedido() {
    const nome = normalizarCampo(valorCampo('#cliente-nome'));
    const modalidade = obterModalidade();
    if (modalidade === 'retirada') return { nome, modalidade, taxa: 0 };

    return {
        nome,
        modalidade,
        cidade: obterCidade(),
        regiao: valorCampo('#regiao-entrega'),
        rua: normalizarCampo(valorCampo('#cliente-rua')),
        numero: normalizarCampo(valorCampo('#cliente-numero')).toUpperCase(),
        bairro: normalizarCampo(valorCampo('#cliente-bairro')),
        referencia: normalizarCampo(valorCampo('#cliente-referencia')),
        taxa: obterTaxaEntrega()
    };
}

/* 11. VALIDAÇÃO DOS CAMPOS — V8.7.1 */

function erroCampo(id) {
    const campo = document.getElementById(id);
    const regra = REGRAS_CAMPOS[id];

    if (!campo) return 'Campo indisponível. Atualize a página.';
    if (id === 'cliente-cidade') return cidadeAtendida() ? '' : 'Selecione Tianguá para entrega.';
    if (id === 'regiao-entrega')
        return possuiChave(TAXAS_ENTREGA, campo.value) ? '' : 'Selecione sua região de entrega.';
    if (!regra) return '';

    const valor = normalizarCampo(campo.value);

    if (!valor) return regra.opcional ? '' : 'Preencha este campo.';

    if (valor.length < regra.min || valor.length > regra.max || !regra.regex.test(valor)) return regra.erro;

    return '';
}

function exibirErroCampo(id, erro = '') {
    const campo = document.getElementById(id);
    if (!campo) return;

    const label = campo.closest('.campo-pedido');
    if (!label) return;

    let mensagem = document.getElementById(`${id}-erro`);

    if (!mensagem && erro) {
        mensagem = document.createElement('small');
        mensagem.id = `${id}-erro`;
        mensagem.className = 'erro-campo';
        mensagem.setAttribute('aria-live', 'polite');
        label.appendChild(mensagem);

        const descricoes = (campo.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean);

        campo.setAttribute('aria-describedby', [...new Set([...descricoes, mensagem.id])].join(' '));
    }

    if (mensagem) {
        if (mensagem.textContent !== erro) mensagem.textContent = erro;
        mensagem.hidden = !erro;
    }

    if (erro) campo.setAttribute('aria-invalid', 'true');
    else campo.removeAttribute('aria-invalid');
}

function errosDadosPedido() {
    const d = obterDadosPedido();
    const campos = [['cliente-nome', erroCampo('cliente-nome')]];

    if (d.modalidade === 'entrega') {
        campos.push(['cliente-cidade', erroCampo('cliente-cidade')], ['regiao-entrega', erroCampo('regiao-entrega')]);

        for (const id of ['cliente-rua', 'cliente-numero', 'cliente-bairro', 'cliente-referencia']) {
            campos.push([id, erroCampo(id)]);
        }
    }

    return campos.filter(([, erro]) => !!erro);
}

function validarDadosPedido(exibirAviso = false) {
    const erros = errosDadosPedido();

    if (erros.length && exibirAviso) {
        erros.forEach(([id, erro]) => exibirErroCampo(id, erro));
        const [id, mensagem] = erros[0];
        aviso(mensagem);
        document.getElementById(id)?.focus();
    }

    return erros.length === 0;
}

function iniciarValidacaoCampos() {
    Object.keys(REGRAS_CAMPOS).forEach((id) => {
        const campo = document.getElementById(id);
        if (!campo) return;

        campo.addEventListener('input', (e) => {
            if (campo.disabled || e.isComposing) return;
            exibirErroCampo(id, erroCampo(id));
            atualizarFuncionamento();
        });

        campo.addEventListener('compositionend', () => {
            if (campo.disabled) return;
            exibirErroCampo(id, erroCampo(id));
            atualizarFuncionamento();
        });

        campo.addEventListener('blur', () => {
            if (campo.disabled || !carrinho.size) return;

            campo.value = normalizarCampo(campo.value);

            if (id === 'cliente-numero') campo.value = campo.value.toUpperCase();

            exibirErroCampo(id, erroCampo(id));
            atualizarFuncionamento();
        });
    });
}

/* 12. CONTROLE DO ENDEREÇO */

function atualizarCidade() {
    const entrega = obterModalidade() === 'entrega';
    const atendida = entrega && cidadeAtendida();
    const invalida = cidadeNaoAtendida();

    definirOculto('#status-cidade', !atendida);
    definirOculto('#aviso-cidade', !invalida);
    definirOculto('#campos-endereco', !atendida);

    const cidade = $('#cliente-cidade');

    if (cidade) {
        cidade.disabled = !entrega;
        cidade.required = entrega;
        cidade.setAttribute('aria-invalid', String(invalida));
    }

    $$('#campos-endereco input, #campos-endereco select').forEach((campo) => {
        campo.disabled = !atendida;
        campo.required = atendida && campo.id !== 'cliente-referencia';

        if (!atendida) exibirErroCampo(campo.id);
        else if (campo.value.trim() && possuiChave(REGRAS_CAMPOS, campo.id))
            exibirErroCampo(campo.id, erroCampo(campo.id));
    });

    atualizarResumoPedido();
    atualizarFuncionamento();
}

function atualizarModalidade() {
    const entrega = obterModalidade() === 'entrega';
    definirOculto('#dados-entrega', !entrega);
    definirOculto('#dados-retirada', entrega);

    if (!entrega) {
        const cidade = $('#cliente-cidade');
        if (cidade) cidade.value = '';
        limparEndereco();
        exibirErroCampo('cliente-cidade');
    }

    atualizarCidade();
}

function escolherRetirada() {
    const retirada = $('input[name="modalidade"][value="retirada"]');
    if (!retirada) return;

    retirada.checked = true;
    atualizarModalidade();
    retirada.focus({ preventScroll: true });
    pulsar($('#total'));
    aviso('Retirada no estabelecimento selecionada.');
}

function limparEndereco() {
    $$('#campos-endereco input, #campos-endereco select').forEach((campo) => {
        campo.value = '';
        exibirErroCampo(campo.id);
    });
}

/* 13. DADOS FINANCEIROS */

function obterFinanceiro() {
    const { subtotalCentavos, qtd, pendente, invalido } = resumoCarrinho();
    const taxa = obterTaxaEntrega();
    const taxaConhecida = typeof taxa === 'number';

    return {
        qtd,
        pendente: pendente || invalido,
        taxa,
        taxaConhecida,
        subtotalCentavos,
        totalCentavos: subtotalCentavos + (taxaConhecida ? emCentavos(taxa) : 0)
    };
}

function atualizarResumoPedido() {
    const f = obterFinanceiro();
    const retirada = obterModalidade() === 'retirada';
    const invalida = cidadeNaoAtendida();

    definirOculto('#dados-pedido', !f.qtd);
    definirOculto('#resumo-pedido', !f.qtd);
    definirTexto('#subtotal-produtos', formatarMoeda(f.subtotalCentavos / 100));

    const textoTaxa = retirada
        ? 'Grátis'
        : invalida
          ? 'Indisponível'
          : f.taxa === null
            ? 'A consultar'
            : f.taxaConhecida
              ? formatarMoeda(f.taxa)
              : 'A selecionar';

    definirTexto('#taxa-entrega', textoTaxa);

    const taxa = $('#taxa-entrega');
    taxa?.classList.toggle('indisponivel', invalida);
    taxa?.classList.toggle('consultar', f.taxa === null);
    taxa?.classList.toggle('gratis', retirada);

    let rotulo = 'Total:';
    let valor = formatarMoeda(f.qtd ? f.totalCentavos / 100 : 0);

    if (f.qtd && invalida) valor = '—';
    else if (f.pendente) rotulo = 'Total parcial:';
    else if (f.qtd && !retirada) rotulo = f.taxaConhecida ? 'Total estimado:' : 'Total sem entrega:';

    definirTexto('#rotulo-total', rotulo);
    definirTexto('#total', valor);
    $('#total')?.classList.toggle('indisponivel', f.qtd > 0 && invalida);

    atualizarResumoPagamento();
    atualizarFinalizacaoMobile();
}

/* 14. FORMATAÇÃO MONETÁRIA — V8.11 */

function extrairCentavosDinheiro(valor) {
    const texto = valor.trim().replace(/^R\$\s*/i, '');
    const brasileiro = /^(\d+|\d{1,3}(?:\.\d{3})+),(\d{1,2})$/.exec(texto);
    const simples = /^(\d+)(?:\.(\d{1,2}))?$/.exec(texto);
    const partes = brasileiro || simples;
    if (!partes) return null;

    return partes[1].replace(/\./g, '') + (partes[2] || '').padEnd(2, '0');
}

function validarValorDinheiro(valor) {
    if (!valor.trim()) return { valor: null, erro: 'Informe quanto vai entregar em dinheiro.' };

    const digitos = extrairCentavosDinheiro(valor);
    const erroFormato = 'Informe um valor válido em dinheiro.';
    if (digitos === null || formatarCentavosDigitados(digitos) !== valor) {
        return { valor: null, erro: erroFormato };
    }

    const centavos = Number(digitos);
    if (centavos > LIMITE_DINHEIRO_CENTAVOS) {
        return {
            valor: null,
            erro: `O valor em dinheiro deve ser de até ${formatarMoeda(LIMITE_DINHEIRO_CENTAVOS / 100)}.`
        };
    }
    if (!Number.isSafeInteger(centavos) || centavos <= 0) return { valor: null, erro: erroFormato };

    return { valor: centavos, erro: '' };
}

function formatarCentavosDigitados(digitos) {
    if (!digitos) return '';

    // Mantém todos os dígitos, inclusive quando o valor ultrapassa o limite.
    const numero = digitos.replace(/^0+/, '').padStart(3, '0');
    const inteiro = numero.slice(0, -2);
    const primeiroGrupo = inteiro.length % 3 || 3;
    const grupos = [inteiro.slice(0, primeiroGrupo), ...(inteiro.slice(primeiroGrupo).match(/\d{3}/g) || [])];
    return `${grupos.join('.')},${numero.slice(-2)}`;
}

function editarMascaraDinheiro(campo, insercao, tipo) {
    const inicio = campo.selectionStart;
    const fim = campo.selectionEnd;
    const texto = campo.value;

    if ((inicio !== 0 || fim !== texto.length) && texto && !/^\d+(?:\.\d{3})*,\d{2}$/.test(texto)) {
        return false;
    }

    let esquerda = texto.slice(0, inicio).replace(/\D/g, '');
    let direita = texto.slice(fim).replace(/\D/g, '');

    if (inicio === fim) {
        if (tipo === 'deleteContentBackward') esquerda = esquerda.slice(0, -1);
        if (tipo === 'deleteContentForward') direita = direita.slice(1);
    }

    const digitos = esquerda + insercao + direita;
    campo.value = tipo.startsWith('delete') && !/[1-9]/.test(digitos) ? '' : formatarCentavosDigitados(digitos);

    let cursor = campo.value.length;
    let digitosADireita = direita.length;
    while (cursor > 0 && digitosADireita > 0) {
        cursor--;
        if (/\d/.test(campo.value[cursor])) digitosADireita--;
    }
    campo.setSelectionRange(cursor, cursor);
    return true;
}

let textoTrocoAceito = '';

function limparValorTroco() {
    textoTrocoAceito = '';
    const campo = $('#valor-troco');
    if (campo) campo.value = '';
}

function iniciarMascaraDinheiro(campo) {
    let selecaoNativa;

    const atualizar = () => {
        textoTrocoAceito = campo.value;
        atualizarResumoPagamento();
        atualizarFuncionamento();
    };

    campo.addEventListener('beforeinput', (e) => {
        selecaoNativa = [campo.selectionStart, campo.selectionEnd];
        if (!e.cancelable || e.isComposing) return;

        const digitando = /^\d+$/.test(e.data || '');
        const apagando = ['deleteContentBackward', 'deleteContentForward', 'deleteByCut'].includes(e.inputType);
        if (e.inputType.startsWith('insert') && e.data !== null && !digitando) {
            selecaoNativa = undefined;
            e.preventDefault();
            return;
        }

        if ((digitando || apagando) && editarMascaraDinheiro(campo, digitando ? e.data : '', e.inputType)) {
            selecaoNativa = undefined;
            e.preventDefault();
            atualizar();
        }
    });

    campo.addEventListener('paste', (e) => {
        if (!e.clipboardData) return;
        e.preventDefault();

        const texto = e.clipboardData.getData('text').trim();
        if (!texto) return;
        const numerico = /^\d+$/.test(texto);
        const digitos = numerico ? texto : extrairCentavosDinheiro(texto);
        if (digitos === null) {
            aviso('Cole um valor válido em dinheiro.');
            return;
        }

        if (!numerico || !editarMascaraDinheiro(campo, digitos, 'insertFromPaste')) {
            campo.value = formatarCentavosDigitados(digitos);
        }
        atualizar();
    });

    const validarEdicaoNativa = (e) => {
        const anterior = textoTrocoAceito;
        const atual = campo.value;
        const selecao = selecaoNativa;
        selecaoNativa = undefined;
        if (atual === anterior) return;

        // Compara antes e depois quando o navegador não permite cancelar a edição.
        let inicio = 0;
        while (inicio < anterior.length && inicio < atual.length && anterior[inicio] === atual[inicio]) inicio++;

        let fimAntes = anterior.length;
        let fimDepois = atual.length;
        while (fimAntes > inicio && fimDepois > inicio && anterior[fimAntes - 1] === atual[fimDepois - 1]) {
            fimAntes--;
            fimDepois--;
        }

        const insercao = atual.slice(inicio, fimDepois);
        campo.value = anterior;
        if (/^\d*$/.test(insercao) && (e.data == null || /^\d+$/.test(e.data))) {
            const tipo = e.inputType || (insercao ? 'insertText' : 'deleteContentBackward');
            const apagarComCursor =
                !insercao &&
                selecao &&
                selecao[0] === selecao[1] &&
                ['deleteContentBackward', 'deleteContentForward'].includes(tipo);
            campo.setSelectionRange(...(apagarComCursor ? selecao : [inicio, fimAntes]));
            editarMascaraDinheiro(campo, insercao, tipo);
        } else {
            campo.setSelectionRange(...(selecao || [inicio, inicio]));
        }
        atualizar();
    };

    campo.addEventListener('input', validarEdicaoNativa);
    campo.addEventListener('compositionend', validarEdicaoNativa);
}

/* 15. FORMAS DE PAGAMENTO */

const obterPagamento = () => $('input[name="pagamento"]:checked')?.value || '';
const obterOpcaoTroco = () => $('input[name="precisa-troco"]:checked')?.value || '';

function obterDadosPagamento() {
    const forma = obterPagamento(),
        precisaTroco = obterOpcaoTroco();
    const { valor, erro: erroValor } = validarValorDinheiro($('#valor-troco')?.value || '');
    const financeiro = obterFinanceiro();

    const troco =
        valor !== null && financeiro.taxaConhecida && !financeiro.pendente ? valor - financeiro.totalCentavos : null;

    return { forma, precisaTroco, valor, erroValor, troco, financeiro };
}

function erroPagamento() {
    const d = obterDadosPagamento();

    if (!possuiChave(FORMAS_PAGAMENTO, d.forma)) return 'Selecione uma forma de pagamento.';

    if (d.forma !== 'dinheiro') return '';

    if (!['sim', 'nao'].includes(d.precisaTroco)) return 'Informe se precisa de troco.';

    if (d.precisaTroco === 'sim') {
        if (d.erroValor) return d.erroValor;

        if (d.valor < d.financeiro.totalCentavos) return 'O dinheiro informado não cobre o pedido.';
    }

    return '';
}

function validarPagamento(exibirAviso = false) {
    const erro = erroPagamento();
    if (erro && exibirAviso) aviso(erro);
    return !erro;
}

/* 16. DEMONSTRATIVO DO TROCO — V8.11 */

function atualizarResumoPagamento() {
    const d = obterDadosPagamento(),
        f = d.financeiro;
    const campo = $('#valor-troco');
    const ativo = f.qtd > 0 && d.forma === 'dinheiro' && d.precisaTroco === 'sim';

    definirOculto('#dados-pagamento', !f.qtd);
    definirOculto('#resumo-pagamento', !f.qtd || !d.forma);
    definirTexto('#pagamento-selecionado', FORMAS_PAGAMENTO[d.forma] || 'A selecionar');
    definirOculto('#erro-forma-pagamento', !f.qtd || possuiChave(FORMAS_PAGAMENTO, d.forma));
    definirOculto('#erro-opcao-troco', !f.qtd || d.forma !== 'dinheiro' || ['sim', 'nao'].includes(d.precisaTroco));

    let erro = '',
        mostrarTroco = false,
        mostrarAviso = false;

    if (ativo) {
        if (d.erroValor) {
            erro = d.erroValor;
        } else if (d.valor < f.totalCentavos) {
            erro = `Valor insuficiente. Faltam ${formatarMoeda((f.totalCentavos - d.valor) / 100)}.`;
        } else if (!f.taxaConhecida || f.pendente) {
            mostrarAviso = true;
        } else {
            mostrarTroco = true;
            definirTexto('#troco-valor-entregue', formatarMoeda(d.valor / 100));
            definirTexto('#troco-valor-pedido', formatarMoeda(f.totalCentavos / 100));
            definirTexto('#troco-calculado', formatarMoeda(d.troco / 100));
        }
    }

    definirOculto('#resultado-troco', !mostrarTroco);
    definirOculto('#erro-troco', !erro);
    definirOculto('#aviso-troco', !mostrarAviso);
    definirTexto('#erro-troco-texto', erro);
    campo?.setAttribute('aria-invalid', String(Boolean(erro)));
}

function atualizarPagamento() {
    const forma = obterPagamento();
    const dinheiro = forma === 'dinheiro';
    const troco = dinheiro && obterOpcaoTroco() === 'sim';

    const orientacao = possuiChave(ORIENTACOES_PAGAMENTO, forma) ? ORIENTACOES_PAGAMENTO[forma] : '';
    definirOculto('#info-pagamento', !orientacao);
    definirTexto('#info-pagamento', orientacao);
    definirOculto('#dados-dinheiro', !dinheiro);
    definirOculto('#campos-troco', !troco);

    $$('input[name="precisa-troco"]').forEach((campo) => {
        campo.disabled = !dinheiro;
        campo.required = dinheiro;
    });

    const valor = $('#valor-troco');

    if (valor) {
        valor.disabled = !troco;
        valor.required = troco;
    }

    atualizarResumoPagamento();
    atualizarFuncionamento();
}

function limparPagamento() {
    $$('input[name="pagamento"], input[name="precisa-troco"]').forEach((campo) => (campo.checked = false));

    limparValorTroco();

    atualizarPagamento();
}

/* 17. EVENTOS DE PAGAMENTO */

function iniciarPagamento() {
    $$('input[name="pagamento"]').forEach((campo) => {
        campo.addEventListener('change', () => {
            if (obterPagamento() !== 'dinheiro') {
                $$('input[name="precisa-troco"]').forEach((r) => (r.checked = false));
                limparValorTroco();
            }
            atualizarPagamento();
        });
    });

    $$('input[name="precisa-troco"]').forEach((campo) => {
        campo.addEventListener('change', () => {
            if (obterOpcaoTroco() === 'nao') limparValorTroco();

            atualizarPagamento();
        });
    });

    const campo = $('#valor-troco');
    if (campo) iniciarMascaraDinheiro(campo);

    atualizarPagamento();
}

/* 18. EVENTOS E LIMPEZA DOS DADOS */

function limparDadosPedido() {
    $$('#dados-pedido input[type="text"], #dados-pedido select').forEach((campo) => {
        campo.value = '';
        exibirErroCampo(campo.id);
    });

    const entrega = $('input[name="modalidade"][value="entrega"]');
    if (entrega) entrega.checked = true;

    limparPagamento();
    atualizarModalidade();
}

function iniciarDadosPedido() {
    $$('input[name="modalidade"]').forEach((campo) => {
        campo.addEventListener('change', () => {
            atualizarModalidade();
            pulsar($('#total'));
        });
    });

    $('#cliente-cidade')?.addEventListener('change', () => {
        limparEndereco();
        exibirErroCampo('cliente-cidade');
        atualizarCidade();
        exibirErroCampo('cliente-cidade', erroCampo('cliente-cidade'));
        pulsar($('#total'));
    });

    $('#regiao-entrega')?.addEventListener('change', () => {
        exibirErroCampo('regiao-entrega', erroCampo('regiao-entrega'));
        atualizarResumoPedido();
        atualizarFuncionamento();
        pulsar($('#total'));
    });

    for (const id of ['cliente-cidade', 'regiao-entrega']) {
        document.getElementById(id)?.addEventListener('blur', (e) => {
            if (!e.target.disabled && carrinho.size) exibirErroCampo(id, erroCampo(id));
        });
    }

    $('#alternar-retirada')?.addEventListener('click', escolherRetirada);

    iniciarValidacaoCampos();
    atualizarModalidade();
}

/* 19. RENDERIZAÇÃO DO CARRINHO */

function precoUnidade(p, item, escolha) {
    return (precoValido(escolha?.preco) ? emCentavos(escolha.preco) : 0) + adicionaisCentavos(p, item);
}

function subtotalGrupo(p, registros, escolha) {
    if (!escolha) return 'Selecione as opções';
    if (!precoValido(escolha.preco)) return 'Preço indisponível';

    const centavos = registros.reduce((total, [, item]) => total + precoUnidade(p, item, escolha) * item.quantidade, 0);
    return formatarMoeda(centavos / 100);
}

function descreverUnidade(p, item) {
    const adicionais = adicionaisSelecionados(p, item.adicionais)
        .map((a) => `${a.nome} (+ ${formatarMoeda(a.preco)})`)
        .join(', ');
    const observacao = item.observacao.trim();
    const resumo = adicionais || (adicionaisDisponiveis(p).length ? 'Sem adicionais' : '');
    if (!observacao) return resumo || 'Sem observações';

    return resumo ? `${resumo} · Obs.: ${observacao}` : `Obs.: ${observacao}`;
}

function renderizarItemCarrinho(registros, expandidos, unidadesAbertas) {
    const [id, item] = registros[0];
    const p = produtoDoItem(item);
    if (!p) {
        return `<li class="item" data-id="${id}">
            <p class="erro-campo">Produto indisponível. Retire-o para continuar.</p>
            <button type="button" class="remover-item" data-id="${id}">Retirar item</button>
        </li>`;
    }
    const escolha = variante(p, item);
    const nome = nomeProdutoCompleto(p);
    const quantidade = quantidadeGrupo(registros);
    const varias = aceitaObservacao(p) && registros.length > 1;
    const unidadesExpandidas = registros.some(([chave]) => unidadesAbertas.has(chave) || expandidos.has(chave));

    return `
        <li class="item" data-id="${id}" data-grupo-item="${esc(chaveGrupo(item))}">
            <img src="${esc(IMAGENS_OTIMIZADAS[imagemProduto(p)]?.[0][0] || imagemProduto(p))}"
                 alt="" width="42" height="42" loading="lazy" decoding="async">
            <div class="item-info">
                <b>${esc(nome)}</b>
                ${opcoesDoItem(p, item, id)}
                ${varias ? '' : campoObservacao(p, item, id)}
                <small>Quantidade: ${quantidade}</small>
                <span id="opcao-pendente-${id}" class="vl ${escolha ? '' : 'pendente'}">${subtotalGrupo(p, registros, escolha)}</span>
            </div>
            <div class="ctl">
                <button type="button" data-menos="${id}"
                        aria-label="Diminuir ${esc(nome)}">−</button>
                <button type="button" data-mais="${id}" aria-label="Aumentar ${esc(nome)}"
                        ${quantidade >= LIMITE_QUANTIDADE ? 'disabled' : ''}>+</button>
                <button type="button" class="remover-item" data-id="${id}"
                        aria-label="Remover ${esc(nome)}">${icone('trash')}</button>
            </div>
            ${
                varias
                    ? `
                <div class="unidades-item">
                    <button type="button" class="alternar-adicionais" data-personalizar-unidades="${id}"
                            aria-expanded="${unidadesExpandidas}" aria-controls="unidades-${id}">
                        Personalizar unidades <span aria-hidden="true">⌄</span>
                    </button>
                    <div class="painel-adicionais" id="unidades-${id}" ${unidadesExpandidas ? '' : 'inert'}>
                        <div class="painel-adicionais-conteudo unidades-lista">
                            ${registros.map(([chave, unidade], i) => opcoesAdicionais(p, unidade, chave, expandidos.has(chave), i + 1)).join('')}
                        </div>
                    </div>
                </div>
                ${seletorRemocao(registros)}`
                    : opcoesAdicionais(p, item, id, expandidos.has(id))
            }
        </li>`;
}

function seletorRemocao(registros) {
    const id = registros[0][0];
    return `
        <div class="remocao-unidade" hidden>
            <label class="opcao-carrinho">
                Qual unidade deseja remover?
                <select data-escolher-remocao="${id}">
                    ${registros.map(([chave]) => `<option value="${chave}"></option>`).join('')}
                </select>
            </label>
            <button type="button" class="confirmar-adicionais" data-remover-unidade disabled>Remover unidade</button>
            <button type="button" class="confirmar-adicionais" data-cancelar-remocao>Cancelar</button>
        </div>`;
}

function atualizarCarrinho() {
    const { qtd } = resumoCarrinho(),
        lista = $('#itens');

    if (lista) {
        const expandidos = new Set(
            [...lista.querySelectorAll('[data-alternar-adicionais][aria-expanded="true"]')].map((botao) =>
                Number(botao.dataset.alternarAdicionais)
            )
        );
        const unidadesAbertas = new Set(
            [
                ...lista.querySelectorAll('.unidades-item > .painel-adicionais:not([inert]) [data-alternar-adicionais]')
            ].map((botao) => Number(botao.dataset.alternarAdicionais))
        );
        const ativo = document.activeElement;
        const linha = ativo?.closest('#itens li.item');
        lista.innerHTML = [...gruposCarrinho().values()]
            .map((registros) => renderizarItemCarrinho(registros, expandidos, unidadesAbertas))
            .join('');
        for (const campo of lista.querySelectorAll('[data-obs-item]')) {
            campo.value = carrinho.get(Number(campo.dataset.obsItem)).observacao;
        }
        for (const resumo of lista.querySelectorAll('[data-resumo-unidade]')) {
            const item = carrinho.get(Number(resumo.dataset.resumoUnidade));
            resumo.textContent = descreverUnidade(produtoDoItem(item), item);
        }

        if (linha) {
            const registro = carrinho.get(Number(linha.dataset.id));
            const chave = registro ? chaveGrupo(registro) : linha.dataset.grupoItem;
            const novaLinha = lista.querySelector(`li[data-grupo-item="${CSS.escape(chave)}"]`);
            const controle =
                novaLinha &&
                [...novaLinha.querySelectorAll('button, select, textarea, input')].find(
                    (el) =>
                        !el.disabled &&
                        !el.closest('[hidden], [inert]') &&
                        el.className === ativo.className &&
                        JSON.stringify(el.dataset) === JSON.stringify(ativo.dataset) &&
                        (el.type !== 'checkbox' || el.value === ativo.value)
                );
            (
                controle ||
                novaLinha?.querySelector('[data-menos]') ||
                lista.querySelector('[data-menos]') ||
                (mediaCarrinho.matches ? $('#fechar-carrinho') : $('#abrir-carrinho'))
            )?.focus({ preventScroll: true });
        }
    }

    definirOculto('#confirmacao-atendimento', !qtd);
    definirOculto('#aviso-privacidade-pedido', !qtd);
    definirOculto('#preparar-sem-url', !qtd);
    definirTexto('#badge', qtd);
    definirTexto('#cnt', qtd);
    const textoItens = qtd === 1 ? '1 item no carrinho' : `${qtd} itens no carrinho`;
    definirTexto('#status-itens', textoItens);
    $('#abrir-carrinho')?.setAttribute('aria-label', `Abrir carrinho, ${textoItens}`);
    definirOculto('#vazio', qtd > 0);

    atualizarResumoPedido();
    atualizarFuncionamento();
}

/* 20. AGRUPAMENTO DOS ITENS */

const chaveGrupo = (item) => JSON.stringify([item.produtoId, item.grupo, item.opcaoId]);
const chavePersonalizacao = (item) => JSON.stringify([[...item.adicionais].sort(), item.observacao.trim()]);
const quantidadeGrupo = (registros) => registros.reduce((qtd, [, item]) => qtd + item.quantidade, 0);
const personalizacoesDiferentes = (registros) =>
    registros.some(([, item]) => chavePersonalizacao(item) !== chavePersonalizacao(registros[0][1]));

function gruposCarrinho() {
    const grupos = new Map();
    for (const registro of carrinho) {
        const chave = chaveGrupo(registro[1]);
        if (!grupos.has(chave)) grupos.set(chave, []);
        grupos.get(chave).push(registro);
    }
    return grupos;
}

function adicionarUnidade(item) {
    const registros = gruposCarrinho().get(chaveGrupo(item)) || [];
    if (quantidadeGrupo(registros) >= LIMITE_QUANTIDADE) {
        aviso('Limite de quantidade atingido.');
        return false;
    }

    const existente = !aceitaObservacao(produtoDoItem(item)) && registros[0]?.[1];
    if (existente) existente.quantidade++;
    else carrinho.set(proximoId++, { ...item, quantidade: 1, adicionais: [], observacao: '' });

    atualizarComFeedback();
}

/* 21. AÇÕES DO CARRINHO */

function adicionar(produtoId) {
    const p = porBase(produtoId);
    if (!p) return recusarAlteracao('Este produto está indisponível. Escolha outro.');

    return adicionarUnidade({ produtoId: p.id, opcaoId: p.agrupado ? null : (p.opcoes?.[0]?.id ?? p.id), grupo: '' });
}

function encerrarRemocao() {
    if (!carrinho.size) limparDadosPedido();
    atualizarComFeedback();
}

function mudar(id, delta, botao) {
    const item = carrinho.get(Number(id));
    if (!item || !quantidadeValida(item.quantidade) || ![-1, 1].includes(delta)) {
        return recusarAlteracao('Quantidade inválida. Revise este item no carrinho.');
    }
    if (delta > 0) {
        return adicionarUnidade(item);
    }

    const registros = gruposCarrinho().get(chaveGrupo(item));
    if (personalizacoesDiferentes(registros)) {
        abrirRemocao(botao);
        return false;
    }

    const [chave, ultimo] = registros.at(-1);
    if (ultimo.quantidade > 1) ultimo.quantidade--;
    else carrinho.delete(chave);
    encerrarRemocao();
}

let origemRemocao;

function abrirRemocao(botao) {
    const seletor = botao.closest('.item').querySelector('.remocao-unidade');
    $$('.remocao-unidade:not([hidden])').forEach((painel) => {
        painel.hidden = true;
    });
    origemRemocao = botao;
    const select = seletor.querySelector('select');
    [...select.options].forEach((opcao, i) => {
        const item = carrinho.get(Number(opcao.value));
        opcao.textContent = `Unidade ${i + 1} — ${descreverUnidade(produtoDoItem(item), item)}`;
    });
    select.selectedIndex = -1;
    seletor.querySelector('[data-remover-unidade]').disabled = true;
    seletor.hidden = false;
    select.focus();
}

function remover(id, botao) {
    const item = carrinho.get(Number(id));
    if (!item) return;

    const registros = gruposCarrinho().get(chaveGrupo(item));
    if (personalizacoesDiferentes(registros)) {
        abrirRemocao(botao);
        return false;
    }

    for (const [chave] of registros) carrinho.delete(chave);
    encerrarRemocao();
    aviso('Produto removido do carrinho.');
}

function limparCarrinho() {
    carrinho.clear();

    limparDadosPedido();
    limparPedidoPreparado();
    rascunhosEmConflito.clear();
    $('#observacao-conflito').value = '';
    definirOculto('#conflito-observacao', true);
    atualizarComFeedback();
    aviso('Carrinho e dados deste pedido limpos nesta página.');
}

/* 22. VARIAÇÕES E OBSERVAÇÕES */

function alterarOpcao(grupo, select, valor) {
    if (!grupo && !select) return;

    const id = Number(grupo ? grupo.dataset.grupoCarrinho : select.dataset.opcaoCarrinho);
    const item = carrinho.get(id);
    if (!item) return;

    const p = produtoDoItem(item);
    if (!p?.opcoes) return recusarAlteracao('As opções deste produto estão indisponíveis.');

    const registros = gruposCarrinho().get(chaveGrupo(item));
    let dados;

    if (grupo) {
        if (!p.agrupado || (valor && !p.opcoes.some((o) => o.grupo === valor))) {
            return recusarAlteracao('Esta opção está indisponível. Escolha outra.');
        }
        dados = { grupo: valor, opcaoId: null };
    } else {
        const escolha = p.opcoes.find(
            (o) => valor !== '' && o.id === Number(valor) && (!p.agrupado || o.grupo === item.grupo)
        );
        if (!escolha && (valor || !p.agrupado)) {
            return recusarAlteracao('Esta opção está indisponível. Escolha outra.');
        }
        dados = { opcaoId: escolha?.id ?? null };
    }

    const destino = gruposCarrinho().get(chaveGrupo({ ...item, ...dados }));
    if (destino && destino[0][0] !== id && quantidadeGrupo(destino) + quantidadeGrupo(registros) > LIMITE_QUANTIDADE) {
        atualizarCarrinho();
        aviso('Limite de quantidade atingido.');
        return;
    }

    for (const [, unidade] of registros) Object.assign(unidade, dados);
    atualizarCarrinho();
    pulsar($('#total'));

    const atributo = grupo ? 'data-grupo-carrinho' : 'data-opcao-carrinho';
    $(`[${atributo}="${id}"]`)?.focus({ preventScroll: true });
}

const observacoesPendentes = new WeakMap();
const rascunhosEmConflito = new Map();

function alterarObservacao(e) {
    const campo = e.target.closest('[data-obs-item]');
    if (!campo) return;

    const id = Number(campo.dataset.obsItem);
    const anterior = observacoesPendentes.get(campo) ?? carrinho.get(id)?.observacao;
    const texto = campo.value.slice(0, LIMITE_OBSERVACAO);
    observacoesPendentes.set(campo, texto);
    alterarCarrinho(() => {
        const item = carrinho.get(id);
        if (
            !item ||
            !aceitaObservacao(produtoDoItem(item)) ||
            (item.observacao !== anterior && item.observacao !== texto)
        ) {
            conflitoCarrinho();
            // Exibe o rascunho em conflito para o usuário poder recuperá-lo.
            rascunhosEmConflito.set(id, texto);
            $('#observacao-conflito').value = [...rascunhosEmConflito.values()].join('\n\n');
            definirOculto('#conflito-observacao', false);
            return false;
        }

        item.observacao = texto;
        if (mensagemPreparada && prepararMensagemPedido() !== mensagemPreparada) limparPedidoPreparado();
        const atual = $(`[data-obs-item="${id}"]`);
        if (atual && atual !== campo && !observacoesPendentes.has(atual)) atual.value = texto;
        const resumo = atual?.closest('.adicionais-item')?.querySelector('[data-resumo-unidade]');
        if (resumo) resumo.textContent = descreverUnidade(produtoDoItem(item), item);
        return true;
    });
}

/* 23. FEEDBACK VISUAL */

function aviso(mensagem) {
    const toast = $('#toast'),
        texto = $('#toast-txt');
    if (!toast || !texto) return;

    texto.textContent = mensagem;
    toast.classList.remove('on');
    void toast.offsetWidth;
    toast.classList.add('on');

    clearTimeout(aviso.timer);
    aviso.timer = setTimeout(() => toast.classList.remove('on'), 1800);
}

function pulsar(el) {
    if (!el || reduz) return;

    el.classList.remove('pulso');
    void el.offsetWidth;
    el.classList.add('pulso');
}

function atualizarComFeedback() {
    atualizarCarrinho();
    pulsar($('#badge'));
    pulsar($('#total'));
}

function feedbackAdd(botao) {
    if (!botao) return;

    botao.classList.add('ok');
    const nome = botao.dataset.nomeProduto;
    botao.setAttribute('aria-label', `Adicionado: ${nome}`);
    botao.innerHTML = `${icone('cart')} Adicionado!`;

    clearTimeout(botao.feedbackTimer);

    botao.feedbackTimer = setTimeout(() => {
        botao.classList.remove('ok');
        botao.setAttribute('aria-label', `Adicionar ${nome} ao carrinho`);
        botao.innerHTML = `${icone('cart')} Adicionar`;
    }, 1100);

    aviso('Missão cumprida! Produto adicionado.');
    if (!reduz) animarProduto(botao);
}

function animarProduto(botao) {
    const destino = $('#abrir-carrinho');
    if (!destino) return;

    const a = botao.getBoundingClientRect(),
        b = destino.getBoundingClientRect();
    const ponto = document.createElement('i');

    ponto.className = 'fly';
    document.body.appendChild(ponto);

    if (typeof ponto.animate !== 'function') {
        ponto.remove();
        return;
    }

    const x0 = a.left + a.width / 2,
        y0 = a.top + a.height / 2;
    const x1 = b.left + b.width / 2,
        y1 = b.top + b.height / 2;

    const animacao = ponto.animate(
        [
            { transform: `translate(${x0}px, ${y0}px)` },
            {
                transform: `translate(${(x0 + x1) / 2}px, ${Math.min(y0, y1) - 80}px) scale(1.2)`,
                offset: 0.5
            },
            { transform: `translate(${x1}px, ${y1}px) scale(.3)`, opacity: 0.4 }
        ],
        { duration: 650, easing: 'cubic-bezier(.5,0,.3,1)' }
    );

    animacao.onfinish = () => {
        ponto.remove();
        pulsar($('#badge'));
    };

    animacao.oncancel = () => ponto.remove();
}

/* 24. EVENTOS DO CARRINHO */

function alternarPainel(botao, expandido) {
    botao.setAttribute('aria-expanded', String(expandido));
    document.getElementById(botao.getAttribute('aria-controls')).inert = !expandido;
}

function estadoGrupo(id) {
    const item = carrinho.get(id);
    return item ? JSON.stringify(gruposCarrinho().get(chaveGrupo(item))) : null;
}

function iniciarEventosCarrinho() {
    window.addEventListener('storage', (e) => {
        if (!carrinhoEmMemoria && e.key === CHAVE_CARRINHO) sincronizarCarrinho(e.newValue);
    });

    document.addEventListener('click', (e) => {
        const botao = e.target.closest('button');
        if (!botao || botao.disabled) return;

        if (botao.classList.contains('adicionar-carrinho')) {
            const id = Number(botao.dataset.id);
            alterarCarrinho(() => {
                if (adicionar(id) === false) return false;
                feedbackAdd(botao);
                pulsar($('.finalizacao-mobile-conteudo'));
            });
            return;
        }

        const { mais, menos } = botao.dataset;
        const removerGrupo = botao.classList.contains('remover-item');
        if (!removerGrupo && mais === undefined && menos === undefined) return;

        const id = Number(mais ?? menos ?? botao.dataset.id);
        const estado = estadoGrupo(id);
        const chave = carrinho.has(id) ? chaveGrupo(carrinho.get(id)) : null;
        alterarCarrinho(() => {
            const atual = carrinho.get(id);
            if (!atual || (mais === undefined ? estado !== estadoGrupo(id) : chave !== chaveGrupo(atual))) {
                return conflitoCarrinho();
            }
            const controle = botao.isConnected
                ? botao
                : $(removerGrupo ? `.remover-item[data-id="${id}"]` : `[data-menos="${id}"]`);
            return removerGrupo ? remover(id, controle) : mudar(id, mais === undefined ? -1 : 1, controle);
        });
    });

    $('#limpar')?.addEventListener('click', () => {
        const anterior = JSON.stringify([...carrinho]);
        alterarCarrinho(() => (anterior === JSON.stringify([...carrinho]) ? limparCarrinho() : conflitoCarrinho()));
    });
    $('#dispensar-conflito')?.addEventListener('click', () => {
        rascunhosEmConflito.clear();
        $('#observacao-conflito').value = '';
        definirOculto('#conflito-observacao', true);
    });
    $('#itens')?.addEventListener('click', (e) => {
        const removerUnidade = e.target.closest('[data-remover-unidade]');
        const cancelar = e.target.closest('[data-cancelar-remocao]');
        if (removerUnidade || cancelar) {
            const painel = e.target.closest('.remocao-unidade');
            const id = Number(painel.querySelector('select').value);
            painel.hidden = true;
            origemRemocao?.focus();
            if (removerUnidade) {
                const anterior = JSON.stringify(carrinho.get(id));
                alterarCarrinho(() => {
                    if (!carrinho.has(id) || JSON.stringify(carrinho.get(id)) !== anterior) return conflitoCarrinho();
                    carrinho.delete(id);
                    encerrarRemocao();
                    aviso('Unidade removida do carrinho.');
                });
            }
            return;
        }

        const confirmar = e.target.closest('[data-confirmar-adicionais]');
        const botao = confirmar
            ? confirmar.closest('.adicionais-item').querySelector('[data-alternar-adicionais]')
            : e.target.closest('[data-alternar-adicionais], [data-personalizar-unidades]');
        if (!botao) return;

        const expandido = !confirmar && botao.getAttribute('aria-expanded') !== 'true';
        if (confirmar) botao.focus();
        if (expandido && botao.hasAttribute('data-alternar-adicionais')) {
            for (const outro of $$('[data-alternar-adicionais][aria-expanded="true"]')) {
                if (outro !== botao) alternarPainel(outro, false);
            }
        }
        if (!expandido && botao.hasAttribute('data-personalizar-unidades')) {
            const painel = document.getElementById(botao.getAttribute('aria-controls'));
            painel
                .querySelectorAll('[data-alternar-adicionais][aria-expanded="true"]')
                .forEach((outro) => alternarPainel(outro, false));
        }
        alternarPainel(botao, expandido);
    });

    $('#itens')?.addEventListener('change', (e) => {
        if (e.target.matches('[data-escolher-remocao]')) {
            e.target.closest('.remocao-unidade').querySelector('[data-remover-unidade]').disabled = !e.target.value;
            return;
        }

        const campo = e.target.closest('[data-item-adicional]');
        if (!campo) {
            const grupo = e.target.closest('[data-grupo-carrinho]');
            const select = e.target.closest('[data-opcao-carrinho]');
            if (!grupo && !select) return;

            const id = Number(grupo ? grupo.dataset.grupoCarrinho : select.dataset.opcaoCarrinho);
            const anterior = estadoGrupo(id);
            const valor = e.target.value;
            alterarCarrinho(() =>
                anterior === estadoGrupo(id) ? alterarOpcao(grupo, select, valor) : conflitoCarrinho()
            );
            return;
        }

        const id = Number(campo.dataset.itemAdicional);
        const adicionalId = Number(campo.value);
        const selecionado = campo.checked;
        alterarCarrinho(() => {
            const item = carrinho.get(id);
            if (!item) return conflitoCarrinho();
            if (!adicionaisDisponiveis(produtoDoItem(item)).some((a) => a.id === adicionalId)) {
                return recusarAlteracao('Este adicional não está disponível para o produto.');
            }

            const p = produtoDoItem(item);
            const ids = selecionado
                ? [...item.adicionais, adicionalId]
                : item.adicionais.filter((id) => id !== adicionalId);
            item.adicionais = adicionaisSelecionados(p, ids).map((adicional) => adicional.id);
            const atual = $(`[data-item-adicional="${id}"][value="${adicionalId}"]`);
            if (!atual) {
                atualizarCarrinho();
                return;
            }
            atual.checked = selecionado;
            const linha = atual.closest('.item');
            const secao = atual.closest('.adicionais-item');
            const resumo = secao.querySelector('.adicionais-resumo');
            if (resumo) {
                const nomes = resumoAdicionais(p, item);
                resumo.querySelector('span').textContent = nomes;
                resumo.hidden = !nomes;
            } else {
                secao.querySelector('[data-resumo-unidade]').textContent = descreverUnidade(p, item);
                secao.querySelector('[data-preco-unidade]').textContent = formatarMoeda(
                    precoUnidade(p, item, variante(p, item)) / 100
                );
            }

            secao.querySelector('.adicionais-total').textContent = dadosAdicionais(p, item);
            linha.querySelector('.vl').textContent = subtotalGrupo(
                p,
                gruposCarrinho().get(chaveGrupo(item)),
                variante(p, item)
            );
            atualizarResumoPedido();
            atualizarFuncionamento();
            pulsar($('#total'));
        });
    });
    $('#itens')?.addEventListener('input', alterarObservacao);
}

/* 25. HORÁRIO DE FUNCIONAMENTO */

const obterHoraLocal = (data = new Date()) => Number(formatadorHorario.format(data));

function lojaAberta(data = new Date()) {
    const hora = obterHoraLocal(data);
    return hora >= FUNCIONAMENTO.abertura || hora < FUNCIONAMENTO.fechamento;
}

function atualizarFuncionamento() {
    const aberto = lojaAberta();
    const { qtd, pendente, invalido } = resumoCarrinho();

    const entrega = obterModalidade() === 'entrega';
    const cidadeValida = !entrega || cidadeAtendida();
    const invalida = cidadeNaoAtendida();
    const dadosValidos = qtd > 0 && validarDadosPedido();
    const pagamentoValido = qtd > 0 && validarPagamento();

    const status = $('#status-funcionamento');
    const finalizar = $('#finalizar'),
        pedirHero = $('#pedir-hero');

    status?.classList.toggle('aberto', aberto);
    status?.classList.toggle('fechado', !aberto);

    definirTexto('#status-texto', aberto ? 'Aberto agora' : 'Fechado');
    definirTexto('#status-horario', aberto ? 'Até às 02h' : 'Abre às 18h');

    document.body.classList.toggle('loja-fechada', !aberto);
    definirOculto('#aviso-funcionamento', aberto);
    const finalizarMobile = $('#finalizar-mobile');
    if (finalizarMobile?.getAttribute('aria-disabled') !== String(!aberto)) {
        finalizarMobile?.setAttribute('aria-disabled', String(!aberto));
    }
    definirOculto('#finalizacao-aviso', aberto);

    if (finalizar) {
        finalizar.disabled =
            !aberto ||
            MODO_DEMO ||
            !whatsappConfigurado() ||
            !qtd ||
            pendente ||
            invalido ||
            !cidadeValida ||
            !dadosValidos ||
            !pagamentoValido;

        finalizar.classList.toggle('fechado', !aberto);
        finalizar.classList.toggle('cidade-invalida', qtd > 0 && invalida);
        finalizar.classList.toggle('pagamento-invalido', dadosValidos && !pagamentoValido);
        finalizar.setAttribute('aria-disabled', String(finalizar.disabled));
        $('#preparar-sem-url').disabled = finalizar.disabled;

        const estado = !aberto ? 'fechado' : qtd && invalida ? 'cidade-invalida' : 'aberto';

        if (finalizar.dataset.estado !== estado) {
            finalizar.innerHTML =
                estado === 'fechado'
                    ? `${icone('clock')} Pedidos indisponíveis`
                    : estado === 'cidade-invalida'
                      ? `${icone('alert')} Entrega indisponível`
                      : `${icone('wa')} Finalizar pedido no WhatsApp`;

            finalizar.dataset.estado = estado;
        }
    }

    if (pedirHero) {
        pedirHero.disabled = !aberto || MODO_DEMO || !whatsappConfigurado();

        const estado = aberto ? 'aberto' : 'fechado';

        if (pedirHero.dataset.estado !== estado) {
            pedirHero.innerHTML = aberto
                ? `${icone('wa')} Pedir pelo WhatsApp`
                : `${icone('clock')} Fechado no momento`;

            pedirHero.dataset.estado = estado;
        }
    }

    let mensagem = '';

    if (MODO_DEMO) mensagem = 'Modo demonstração: envio desativado.';
    else if (!whatsappConfigurado()) mensagem = 'Número de WhatsApp não configurado.';
    else if (qtd && invalida) mensagem = 'Escolha retirada ou uma cidade atendida.';
    else if (invalido) mensagem = 'Revise os itens indisponíveis ou inválidos no carrinho.';
    else if (pendente) mensagem = 'Selecione todas as opções dos produtos.';
    else if (aberto && qtd && entrega && !obterCidade()) mensagem = 'Selecione sua cidade para continuar.';
    else if (aberto && qtd && !dadosValidos) mensagem = 'Preencha ou corrija os dados do pedido.';

    definirOculto('#demo', !mensagem);
    definirTexto('#demo', mensagem);
    if (mensagemPreparada && (!aberto || prepararMensagemPedido() !== mensagemPreparada)) limparPedidoPreparado();
}

function iniciarFuncionamento() {
    atualizarFuncionamento();
    setInterval(() => {
        if (document.body.classList.contains('loja-fechada') === lojaAberta()) atualizarFuncionamento();
    }, 1000);

    document.addEventListener('visibilitychange', () => {
        if (!document.hidden) atualizarFuncionamento();
    });

    window.addEventListener('focus', atualizarFuncionamento);
}

/* 26. MENSAGEM DO PAGAMENTO */

function mensagemPagamento() {
    const d = obterDadosPagamento();

    const linhas = ['*FORMA DE PAGAMENTO*', '', `Pagamento: ${FORMAS_PAGAMENTO[d.forma]}`];

    if (d.forma === 'pix') {
        linhas.push('Dados do Pix a informar pelo WhatsApp.');
    } else if (['credito', 'debito'].includes(d.forma)) {
        linhas.push('Pagamento no recebimento ou retirada.');
    } else if (d.forma === 'dinheiro') {
        if (d.precisaTroco === 'nao') {
            linhas.push('Precisa de troco: Não');

            if (!d.financeiro.taxaConhecida) linhas.push('Valor exato sujeito à confirmação do total.');
        } else {
            linhas.push(
                'Precisa de troco: Sim',
                `Valor entregue: ${formatarMoeda(d.valor / 100)}`,
                d.troco !== null
                    ? `Troco estimado: ${formatarMoeda(d.troco / 100)}`
                    : 'Troco sujeito à confirmação do valor final.'
            );
        }
    }

    return linhas;
}

/* 27. MENSAGEM COMPLETA DO PEDIDO */

function mensagemPedido() {
    const { subtotalCentavos, qtd, pendente, invalido } = resumoCarrinho();

    if (!qtd || pendente || invalido || !validarDadosPedido() || !validarPagamento()) return null;

    const d = obterDadosPedido(),
        sep = '━━━━━━━━━━━━━━━━';

    const msg = [
        '*ÓRBITA 088 | HAMBURGUERIA*',
        '*NOVO PEDIDO*',
        '',
        sep,
        '',
        '*DADOS DO CLIENTE*',
        '',
        `Nome: ${d.nome}`,
        `Modalidade: ${d.modalidade === 'entrega' ? 'Entrega' : 'Retirada'}`
    ];

    if (d.modalidade === 'entrega') {
        if (!possuiChave(CIDADES_ATENDIDAS, d.cidade)) return null;

        msg.push(
            `Cidade: ${CIDADES_ATENDIDAS[d.cidade]}`,
            `Rua: ${d.rua}`,
            `Número: ${d.numero}`,
            `Bairro: ${d.bairro}`
        );

        if (d.referencia) msg.push(`Referência: ${d.referencia}`);
    } else {
        msg.push('Retirada no estabelecimento.');
    }

    msg.push('', sep, '', '*ITENS DO PEDIDO*', '');

    let indice = 0,
        possuiObservacoes = false;

    for (const registros of gruposCarrinho().values()) {
        const item = registros[0][1];
        const p = produtoDoItem(item);
        const escolha = variante(p, item);
        if (!p || !escolha) return null;

        msg.push(`*${++indice}. ${nomeProdutoCompleto(p)}*`, `Quantidade: ${quantidadeGrupo(registros)}x`);

        if (p.agrupado) {
            if (escolha.grupo) msg.push(`${p.rotulo || 'Marca / sabor'}: ${escolha.grupo}`);
            if (escolha.volume) msg.push(`Tamanho / volume: ${escolha.volume}`);
        } else if (p.opcoes) {
            msg.push(`${p.rotulo || 'Opção'}: ${escolha.opcao || escolha.nome}`);
        }

        const porPersonalizacao = new Map();
        registros.forEach(([, unidade], i) => {
            const chave = chavePersonalizacao(unidade);
            if (!porPersonalizacao.has(chave)) porPersonalizacao.set(chave, { unidade, numeros: [] });
            porPersonalizacao.get(chave).numeros.push(i + 1);
        });

        for (const { unidade, numeros } of porPersonalizacao.values()) {
            if (registros.length > 1 && aceitaObservacao(p)) {
                const rotulo = numeros.length === 1 ? 'Unidade' : 'Unidades';
                msg.push(
                    `${rotulo} ${numeros.join(', ')} — ${formatarMoeda(precoUnidade(p, unidade, escolha) / 100)} por unidade`
                );
            }

            const adicionais = adicionaisSelecionados(p, unidade.adicionais);
            for (const adicional of adicionais) {
                msg.push(`+ ${adicional.nome}: ${formatarMoeda(adicional.preco)} por unidade`);
            }
            if (aceitaObservacao(p) && unidade.observacao.trim()) {
                msg.push(`Observação: ${unidade.observacao.trim()}`);
                possuiObservacoes = true;
            } else if (porPersonalizacao.size > 1 && !adicionais.length) {
                msg.push('Sem personalizações');
            }
        }

        if (!aceitaObservacao(p) && quantidadeGrupo(registros) > 1) {
            msg.push(`Valor unitário: ${formatarMoeda(precoUnidade(p, item, escolha) / 100)}`);
        }
        msg.push(`Subtotal: ${subtotalGrupo(p, registros, escolha)}`, '');
    }

    msg.push(
        sep,
        '',
        '*RESUMO DO PEDIDO*',
        '',
        `Quantidade de itens: ${qtd}`,
        `Subtotal dos produtos: ${formatarMoeda(subtotalCentavos / 100)}`
    );

    if (d.modalidade === 'retirada') {
        msg.push('Taxa de entrega: Grátis', '', `*TOTAL DO PEDIDO: ${formatarMoeda(subtotalCentavos / 100)}*`);
    } else if (d.taxa === null) {
        msg.push(
            'Taxa de entrega: A consultar',
            '',
            `*TOTAL SEM ENTREGA: ${formatarMoeda(subtotalCentavos / 100)}*`,
            '_Taxa de entrega pendente de confirmação._'
        );
    } else {
        if (typeof d.taxa !== 'number') return null;

        msg.push(
            `Taxa estimada de entrega: ${formatarMoeda(d.taxa)}`,
            '',
            `*TOTAL ESTIMADO: ${formatarMoeda(obterFinanceiro().totalCentavos / 100)}*`,
            '_Taxa de entrega sujeita à confirmação._'
        );
    }

    msg.push('');

    if (possuiObservacoes) msg.push('_Adicionais que alterem o valor estão sujeitos à confirmação._', '');

    msg.push(sep, '', ...mensagemPagamento(), '', sep, '', 'Obrigado por escolher a Órbita 088!');

    return msg.join('\n');
}

/* 28. ENVIO PELO WHATSAPP */

function prepararMensagemPedido() {
    try {
        return mensagemPedido() || '';
    } catch {
        registrarFalha('preparacao-pedido');
        return '';
    }
}

let mensagemPreparada = '';

function limparPedidoPreparado() {
    mensagemPreparada = '';
    $('#texto-pedido').value = '';
    definirTexto('#estado-copia', '');
    $('#estado-copia')?.removeAttribute('data-resultado');
    definirOculto('#copia-manual', true);
    definirOculto('#pedido-preparado', true);
}

function criarUrlWhatsApp(mensagem = '') {
    if (!whatsappConfigurado() || typeof mensagem !== 'string') return null;

    const url = new URL('https://wa.me/');
    url.pathname = WHATSAPP;
    if (mensagem) url.searchParams.set('text', mensagem);
    return url.href;
}

function abrirWhatsApp(mensagem) {
    let janela;
    try {
        const destino = criarUrlWhatsApp(mensagem);
        if (!destino) return false;

        janela = window.open('about:blank', '_blank');
        if (!janela || janela.closed) return false;

        // Desvincula a janela antes de navegar para o serviço externo.
        janela.opener = null;
        janela.location.replace(destino);
        return true;
    } catch {
        registrarFalha('abertura-whatsapp');
        try {
            janela?.close();
        } catch {
            registrarFalha('fechamento-janela-whatsapp');
        }
        return false;
    }
}

function pedidoAtual() {
    if (acoesPendentes) {
        aviso('Aguarde a atualização do carrinho e tente novamente.');
        return '';
    }

    sincronizarCarrinho(lerCarrinhoSalvo());
    if (!lojaAberta() || MODO_DEMO || !whatsappConfigurado()) {
        aviso('Revise o carrinho e a disponibilidade da loja antes de preparar o pedido.');
        return '';
    }
    if (!validarDadosPedido(true) || !validarPagamento(true)) return '';

    const mensagem = prepararMensagemPedido();
    if (!mensagem) aviso('Não foi possível preparar o pedido. Revise os itens e tente novamente.');
    return mensagem;
}

function pedidoPreparadoAtual() {
    const preparada = mensagemPreparada;
    if (!preparada) return '';
    if (preparada === pedidoAtual()) return preparada;

    limparPedidoPreparado();
    $('#finalizar')?.focus();
    aviso('O pedido mudou. Revise os dados e prepare a mensagem novamente.');
    return '';
}

function tentarAbrirWhatsApp(mensagem) {
    const abriu = abrirWhatsApp(mensagem);
    definirTexto(
        '#estado-pedido',
        abriu
            ? 'Pedido preparado. A abertura no WhatsApp foi solicitada. Envie a mensagem na conversa para pedir a confirmação.'
            : 'Pedido preparado. Não foi possível abrir o WhatsApp. Tente novamente ou copie o pedido.'
    );
}

function iniciarWhatsApp() {
    const preparar = (preencher) => {
        const mensagem = pedidoAtual();
        if (!mensagem) return;

        limparPedidoPreparado();
        mensagemPreparada = mensagem;
        definirOculto('#pedido-preparado', false);
        definirOculto('#reabrir-whatsapp', !preencher);
        if (preencher) tentarAbrirWhatsApp(mensagem);
        else definirTexto('#estado-pedido', 'Pedido preparado. Copie o texto e abra a conversa sem preencher.');
        $('#estado-pedido').focus();
    };
    $('#finalizar')?.addEventListener('click', () => preparar(true));
    $('#preparar-sem-url')?.addEventListener('click', () => preparar(false));
    $('#whatsapp-sem-texto')?.addEventListener('click', () => {
        if (!pedidoPreparadoAtual()) return;
        definirTexto(
            '#estado-pedido',
            abrirWhatsApp('')
                ? 'A abertura da conversa sem texto foi solicitada. Cole o pedido no WhatsApp para enviar.'
                : 'Não foi possível abrir o WhatsApp. Copie o pedido e abra a conversa pelo aplicativo.'
        );
    });

    $('#reabrir-whatsapp')?.addEventListener('click', () => {
        const mensagem = pedidoPreparadoAtual();
        if (mensagem) tentarAbrirWhatsApp(mensagem);
    });

    $('#copiar-pedido')?.addEventListener('click', async () => {
        const mensagem = pedidoPreparadoAtual();
        if (!mensagem) return;

        try {
            await navigator.clipboard.writeText(mensagem);
            if (mensagem !== mensagemPreparada) return;
            $('#estado-copia').dataset.resultado = 'sucesso';
            definirTexto('#estado-copia', 'Pedido copiado.');
            definirOculto('#copia-manual', true);
            $('#texto-pedido').value = '';
        } catch {
            registrarFalha('copia-pedido');
            if (mensagem !== mensagemPreparada) return;
            $('#estado-copia').dataset.resultado = 'aviso';
            definirTexto('#estado-copia', 'Não foi possível copiar automaticamente. Selecione e copie o texto abaixo.');
            const campo = $('#texto-pedido');
            campo.value = mensagem;
            definirOculto('#copia-manual', false);
            campo.focus();
            campo.select();
        }
    });

    $('#pedir-hero')?.addEventListener('click', () => {
        if (!lojaAberta()) atualizarFuncionamento();
        else rolarParaCardapio();
    });
}

/* 29. ALINHAMENTO AUTOMÁTICO */

function alinharCarrinho() {
    if (mediaCarrinho.matches) return;

    const cardapio = $('#cardapio'),
        grid = $('#grid');
    if (!cardapio || !grid) return;

    const distancia = Math.max(0, Math.round(grid.getBoundingClientRect().top - cardapio.getBoundingClientRect().top));

    document.documentElement.style.setProperty('--alinhamento-carrinho', `${distancia}px`);
}

function iniciarAlinhamento() {
    alinharCarrinho();

    window.addEventListener('resize', alinharCarrinho, { passive: true });
    document.fonts?.ready?.then(alinharCarrinho);

    if (typeof ResizeObserver !== 'undefined') {
        const observador = new ResizeObserver(alinharCarrinho);

        [$('.sec-h'), $('.categorias-fixas')].filter(Boolean).forEach((el) => observador.observe(el));
    }
}

/* 30. CARRINHO MOBILE */

function atualizarFinalizacaoMobile() {
    const barra = $('#finalizacao-mobile');
    if (!barra) return;

    const { qtd, subtotalCentavos, pendente } = resumoCarrinho();
    const visivel = mediaFinalizacao.matches && !!qtd && !document.body.classList.contains('carrinho-aberto');
    const subtotal = `${pendente ? 'Parcial: ' : ''}${formatarMoeda(subtotalCentavos / 100)}`;
    const valorMudou = $('#finalizacao-subtotal').textContent !== subtotal;

    definirTexto('#finalizacao-quantidade', `${qtd} ${qtd === 1 ? 'produto' : 'produtos'}`);
    definirTexto('#finalizacao-subtotal', subtotal);
    barra.inert = !visivel;
    barra.classList.toggle('visivel', visivel);
    document.body.classList.toggle('com-finalizacao-mobile', visivel);
    if (visivel && valorMudou) pulsar($('#finalizacao-subtotal'));
}

function iniciarFinalizacaoMobile() {
    const barra = $('#finalizacao-mobile');
    if (!barra) return;

    new ResizeObserver(() => {
        document.body.style.setProperty('--altura-finalizacao', `${barra.offsetHeight}px`);
    }).observe(barra);

    mediaFinalizacao.addEventListener('change', atualizarFinalizacaoMobile);

    $('#finalizar-mobile')?.addEventListener('click', () => {
        if (!lojaAberta()) {
            atualizarFuncionamento();
            aviso('Loja fechada. Pedidos das 18h às 02h.');
            return;
        }
        if (!carrinho.size) return;

        gaveta(true, $('#finalizar-mobile'));
        const primeiraPendencia = $('#itens .vl.pendente')?.closest('.item')?.querySelector('select:not(:disabled)');
        const destino = primeiraPendencia || $('#titulo-dados-pedido');
        destino?.focus({ preventScroll: true });
        destino?.scrollIntoView({ block: 'start', behavior: comportamentoRolagem() });
    });
}

let retornoFocoCarrinho;
const fundoDaGaveta = new Set();

function alternarFundoDaGaveta(gaveta, overlay, aberto) {
    if (!aberto) {
        for (const elemento of fundoDaGaveta) elemento.inert = false;
        fundoDaGaveta.clear();
        return;
    }

    for (let nivel = gaveta; nivel.parentElement && nivel !== document.body; nivel = nivel.parentElement) {
        for (const irmao of nivel.parentElement.children) {
            if (irmao === nivel || irmao === overlay || irmao.id === 'toast' || irmao.inert) continue;
            irmao.inert = true;
            fundoDaGaveta.add(irmao);
        }
    }
}

function gaveta(abrir, origem = $('#abrir-carrinho')) {
    const el = $('#carrinho'),
        overlay = $('#overlay');
    if (!el || !overlay) return;

    const aberto = abrir && mediaCarrinho.matches;
    const estavaAberto = el.classList.contains('aberto');

    el.classList.toggle('aberto', aberto);
    el.inert = mediaCarrinho.matches && !aberto;
    if (aberto) {
        el.setAttribute('role', 'dialog');
        el.setAttribute('aria-modal', 'true');
        el.setAttribute('aria-labelledby', 'titulo-carrinho');
    } else {
        el.removeAttribute('role');
        el.removeAttribute('aria-modal');
        el.removeAttribute('aria-labelledby');
    }
    overlay.hidden = !aberto;
    if (aberto !== estavaAberto) alternarFundoDaGaveta(el, overlay, aberto);

    document.body.classList.toggle('carrinho-aberto', aberto);
    $('#abrir-carrinho')?.setAttribute('aria-expanded', String(aberto));

    atualizarFinalizacaoMobile();

    if (aberto) {
        if (!estavaAberto) {
            retornoFocoCarrinho = origem;
            el.scrollTop = 0;
        }
        menu(false);
        $('#fechar-carrinho')?.focus({ preventScroll: true });
    } else if (estavaAberto) {
        const retorno =
            retornoFocoCarrinho?.getClientRects().length && !retornoFocoCarrinho.closest('[inert]')
                ? retornoFocoCarrinho
                : $('#abrir-carrinho');
        retorno?.focus({ preventScroll: true });
    }

    atualizarBotaoTopo();
}

function iniciarGaveta() {
    $('#abrir-carrinho')?.addEventListener('click', () => {
        if (mediaCarrinho.matches) gaveta(true);
        else
            $('#carrinho')?.scrollIntoView({
                behavior: comportamentoRolagem(),
                block: 'center'
            });
    });

    $('#fechar-carrinho')?.addEventListener('click', () => gaveta(false));
    $('#overlay')?.addEventListener('click', () => gaveta(false));

    const gavetaCarrinho = $('#carrinho');
    gavetaCarrinho?.addEventListener('keydown', (e) => {
        if (e.key !== 'Tab' || !gavetaCarrinho.classList.contains('aberto')) return;

        const controles = [
            ...gavetaCarrinho.querySelectorAll('a[href], button, input, select, textarea, [tabindex]')
        ].filter(
            (el) => el.tabIndex >= 0 && !el.matches(':disabled') && !el.closest('[inert]') && el.getClientRects().length
        );
        const primeiro = controles[0];
        const ultimo = controles.at(-1);

        if (!primeiro || e.target === gavetaCarrinho || (e.shiftKey ? e.target === primeiro : e.target === ultimo)) {
            e.preventDefault();
            (e.shiftKey ? ultimo || gavetaCarrinho : primeiro || gavetaCarrinho).focus();
        }
    });

    const verificarTela = (e) => {
        gaveta(false);
        if (!e.matches) alinharCarrinho();
    };
    verificarTela(mediaCarrinho);

    if (mediaCarrinho.addEventListener) mediaCarrinho.addEventListener('change', verificarTela);
    else mediaCarrinho.addListener(verificarTela);
}

/* 31. MENU MOBILE */

function menu(abrir) {
    $('#nav')?.classList.toggle('aberto', abrir);
    $('#menu-btn')?.setAttribute('aria-expanded', String(abrir));
}

function iniciarMenu() {
    $('#menu-btn')?.addEventListener('click', () => menu(!$('#nav')?.classList.contains('aberto')));

    $$('#nav a').forEach((link) => link.addEventListener('click', () => menu(false)));

    document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape' || e.defaultPrevented) return;
        if ($('#carrinho')?.classList.contains('aberto')) gaveta(false);
        else if ($('#nav')?.classList.contains('aberto')) {
            menu(false);
            $('#menu-btn')?.focus();
        }
    });
}

/* 32. VOLTAR AO TOPO */

function atualizarBotaoTopo() {
    if (!botaoVoltarTopo) return;

    const aberto = mediaCarrinho.matches && $('#carrinho')?.classList.contains('aberto');
    botaoVoltarTopo.hidden = window.scrollY <= 400 || aberto;
}

function iniciarBotaoTopo() {
    botaoVoltarTopo?.addEventListener('click', () => window.scrollTo({ top: 0, behavior: comportamentoRolagem() }));

    atualizarBotaoTopo();
}

/* 33. CABEÇALHO DINÂMICO */

function atualizarAlturaCabecalho() {
    if (!topo) return;

    const altura = Math.round(topo.getBoundingClientRect().height);

    document.documentElement.style.setProperty('--altura-cabecalho-total', `${altura}px`);
    alinharCarrinho();
}

function iniciarAlturaCabecalho() {
    atualizarAlturaCabecalho();
    window.addEventListener('resize', atualizarAlturaCabecalho, { passive: true });

    if (topo && typeof ResizeObserver !== 'undefined') new ResizeObserver(atualizarAlturaCabecalho).observe(topo);
}

/* 34. ANIMAÇÕES DE ENTRADA */

function iniciarAnimacoes() {
    const elementos = $$('.reveal');

    if (reduz || typeof IntersectionObserver === 'undefined') {
        elementos.forEach((el) => el.classList.add('vis'));
        return;
    }

    const observador = new IntersectionObserver(
        (registros) => {
            registros.forEach((r) => {
                if (!r.isIntersecting) return;
                r.target.classList.add('vis');
                observador.unobserve(r.target);
            });
        },
        { threshold: 0.08 }
    );

    elementos.forEach((el) => {
        if (!el.classList.contains('vis')) observador.observe(el);
    });
}

/* 35. NAVEGAÇÃO E SCROLL */

let secoesNavegacao;
let secaoAtiva;

function atualizarNavegacao() {
    secoesNavegacao ??= $$('#nav a').map((link) => [link, document.getElementById(link.hash.slice(1))]);
    let atual = 'inicio';
    const limite = (topo?.offsetHeight || 74) + 40;

    for (const [, secao] of secoesNavegacao) {
        if (secao && secao.getBoundingClientRect().top <= limite) atual = secao.id;
    }

    if (window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 5) atual = 'contato';
    if (secaoAtiva === atual) return;

    secaoAtiva = atual;
    for (const [link] of secoesNavegacao) {
        const selecionado = link.hash === `#${atual}`;
        link.classList.toggle('ativo', selecionado);
        if (selecionado) link.setAttribute('aria-current', 'location');
        else link.removeAttribute('aria-current');
    }
}

function onScroll() {
    if (ticking) return;
    ticking = true;

    requestAnimationFrame(() => {
        const posicao = window.scrollY;
        topo?.classList.toggle('rolou', posicao > 20);

        if (hero && !reduz) hero.style.setProperty('--sy', String(Math.min(posicao, window.innerHeight)));

        atualizarBotaoTopo();
        atualizarNavegacao();
        ticking = false;
    });
}

/* 36. PARALLAX */

function iniciarParallax() {
    if (!hero || reduz || !matchMedia('(hover: hover)').matches) return;

    hero.addEventListener('pointermove', (e) => {
        if (e.pointerType !== 'mouse') return;
        hero.style.setProperty('--px', (e.clientX / window.innerWidth - 0.5).toFixed(3));
    });

    hero.addEventListener('pointerleave', () => hero.style.setProperty('--px', '0'));
}

/* 37. JANELA DE DETALHES */

function iniciarDetalhes() {
    const dialog = $('#detalhes-dialog');
    if (!dialog) return;

    $('#fechar-detalhes')?.addEventListener('click', () => dialog.close());

    dialog.addEventListener('click', (e) => {
        if (e.target !== dialog) return;

        const a = dialog.getBoundingClientRect();

        if (e.clientX < a.left || e.clientX > a.right || e.clientY < a.top || e.clientY > a.bottom) dialog.close();
    });
}

/* 38. INICIALIZAÇÃO */

function iniciarSistema() {
    topo = $('#topo');
    hero = $('#inicio');
    botaoVoltarTopo = $('#voltar-topo');

    if (!catalogo.length) {
        registrarFalha('catalogo-indisponivel');
        definirOculto('#erro-cardapio', false);
        return;
    }

    // Restaurar e renderizar
    restaurarCarrinho(lerCarrinhoSalvo());
    if (!carrinhoEmMemoria) {
        acoesPendentes++;
        filaCarrinho = transacaoCarrinho()
            .catch(() => usarCarrinhoEmMemoria('abertura-carrinho'))
            .finally(() => acoesPendentes--);
    }
    renderizarCardapio();
    renderizarCategorias();
    aplicarFiltro();

    // Eventos
    iniciarEventosCarrinho();
    iniciarWhatsApp();
    iniciarCategorias();
    iniciarBusca();
    iniciarGaveta();
    iniciarFinalizacaoMobile();
    iniciarMenu();
    iniciarBotaoTopo();
    iniciarDetalhes();
    iniciarDadosPedido();
    iniciarPagamento();

    atualizarCarrinho();

    // Efeitos visuais
    document.documentElement.classList.add('js');

    if (reduz) $('.orbit-fx')?.pauseAnimations?.();

    iniciarAnimacoes();
    iniciarAlturaCabecalho();
    iniciarAlinhamento();
    iniciarParallax();
    iniciarFuncionamento();

    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    console.info('Órbita 088 V8.11.3 — Sistema inicializado.');
}

/* 39. BOOT */

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciarSistema, { once: true });
else iniciarSistema();

/* =========================================================
   FIM DO SCRIPT — ÓRBITA 088 V8.11.3 | RF.dev
   ========================================================= */
