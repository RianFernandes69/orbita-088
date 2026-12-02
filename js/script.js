/* =========================================================
   ÓRBITA 088 — V8.8.1 | SCRIPT PRINCIPAL
   ========================================================= */

'use strict';

/* 01. CONFIGURAÇÕES */

const MODO_DEMO = false;
const WHATSAPP = '5588996344919';
const CHAVE_CARRINHO = 'orbita088-carrinho-v841';
const LIMITE_OBSERVACAO = 500;
const LIMITE_QUANTIDADE = 99;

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

const REGIOES_ENTREGA = Object.freeze({
    centro: 'Centro',
    proximos: 'Bairros próximos',
    distantes: 'Bairros distantes',
    outros: 'Outras localidades de Tianguá'
});

const FORMAS_PAGAMENTO = Object.freeze({
    pix: 'Pix',
    credito: 'Cartão de crédito',
    debito: 'Cartão de débito',
    dinheiro: 'Dinheiro'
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
const catalogo = typeof CARDAPIO !== 'undefined' ? CARDAPIO : [];

const formatadorHorario = new Intl.DateTimeFormat('pt-BR', {
    timeZone: FUNCIONAMENTO.fusoHorario,
    hour: '2-digit',
    hourCycle: 'h23'
});

const formatadorMoeda = new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL'
});

const formatadorDinheiro = new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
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
const produtosCarrinho = new Map([...catalogo, ...ADICIONAIS_AVULSOS].map((p) => [p.id, p]));
const produtoDoItem = (item) => produtosCarrinho.get(item.produtoId);
const adicionaisDisponiveis = (p) => ADICIONAIS_POR_CATEGORIA[p?.cat] || [];
const adicionaisSelecionados = (p, ids) =>
    Array.isArray(ids) ? adicionaisDisponiveis(p).filter((adicional) => ids.includes(adicional.id)) : [];
const emCentavos = (preco) => Math.round(preco * 100);
const adicionaisCentavos = (p, item) =>
    adicionaisSelecionados(p, item.adicionais).reduce((total, adicional) => total + emCentavos(adicional.preco), 0);
const comportamentoRolagem = () => (reduz ? 'auto' : 'smooth');
const whatsappConfigurado = () => /^55\d{10,11}$/.test(WHATSAPP);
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

function salvarCarrinho() {
    try {
        localStorage.setItem(CHAVE_CARRINHO, JSON.stringify({ itens: [...carrinho] }));
    } catch (erro) {
        console.warn('Erro ao salvar o carrinho.', erro);
    }
}

function restaurarCarrinho() {
    carrinho.clear();
    proximoId = 1;

    try {
        const dados = JSON.parse(localStorage.getItem(CHAVE_CARRINHO) || '{}') || {};
        const registros = Array.isArray(dados.itens) ? dados.itens : [];

        for (const registro of registros) {
            if (!Array.isArray(registro)) continue;

            const [id, item] = registro;
            if (!item) continue;

            const p = produtosCarrinho.get(Number(item.produtoId));

            if (
                !p ||
                !Number.isSafeInteger(id) ||
                id < 1 ||
                !Number.isSafeInteger(item.quantidade) ||
                item.quantidade < 1 ||
                item.quantidade > LIMITE_QUANTIDADE
            )
                continue;

            let grupo = '',
                opcaoId = p.id;

            if (p.agrupado) {
                grupo = p.opcoes.some((o) => o.grupo === item.grupo) ? item.grupo : '';
                opcaoId = p.opcoes.find((o) => o.id === item.opcaoId && o.grupo === grupo)?.id ?? null;
            } else if (p.opcoes) {
                opcaoId = p.opcoes.find((o) => o.id === item.opcaoId)?.id ?? null;
            }

            carrinho.set(id, {
                produtoId: p.id,
                quantidade: item.quantidade,
                opcaoId,
                grupo,
                adicionais: adicionaisSelecionados(p, item.adicionais).map((adicional) => adicional.id),
                observacao: aceitaObservacao(p) ? String(item.observacao || '').slice(0, LIMITE_OBSERVACAO) : ''
            });

            proximoId = Math.max(proximoId, id + 1);
        }
    } catch (erro) {
        console.warn('Erro ao restaurar o carrinho.', erro);
        carrinho.clear();
        proximoId = 1;
    }
}

/* 06. RENDERIZAÇÃO DO CARDÁPIO */

function renderizarCardapio() {
    const grid = $('#grid');
    if (!grid) return;

    grid.innerHTML = catalogo
        .map((p, i) => {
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
                     data-nome="${esc(termos)}" style="--d:${(i % 4) * 0.08}s">
                <div class="foto">
                    <img src="${esc(p.img || IMG_PADRAO)}"
                         alt="Imagem ilustrativa de ${esc(p.nome)}"
                         loading="lazy" decoding="async">
                </div>
                <h3>${esc(p.nome)}</h3>
                <p class="descricao">${esc(descricao)}</p>
                <div class="rodape-card">
                    <div class="preco">
                        ${p.opcoes ? '<small>A partir de </small>' : ''}
                        ${formatarMoeda(preco)}
                    </div>
                    <button type="button" class="adicionar-carrinho"
                            data-id="${p.id}" aria-label="Adicionar ${esc(p.nome)} ao carrinho">
                        ${icone('cart')} Adicionar
                    </button>
                </div>
            </article>`;
        })
        .join('');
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

    $$('#grid .card').forEach((card) => {
        const visivel = (buscando || card.dataset.cat === filtro.cat) && card.dataset.nome.includes(filtro.q);

        card.hidden = !visivel;

        if (visivel) {
            quantidade++;
            card.classList.add('vis');
        }
    });

    $$('#chips .chip').forEach((chip) =>
        chip.setAttribute('aria-pressed', String(!buscando && chip.dataset.cat === filtro.cat))
    );

    definirOculto('#nada', quantidade > 0);
    alinharCarrinho();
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
            <select data-grupo-carrinho="${id}">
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
            <select data-opcao-carrinho="${id}" ${volumes.length ? '' : 'disabled'}>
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
            <select data-opcao-carrinho="${id}">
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
                      data-obs-item="${id}"
                      placeholder="${esc(exemploObservacao(p))}">${esc(item.observacao || '')}</textarea>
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

function opcoesAdicionais(p, item, id, expandido) {
    const adicionais = adicionaisDisponiveis(p);
    if (!adicionais.length) return '';

    const resumo = resumoAdicionais(p, item);

    return `
        <div class="adicionais-item">
            <button type="button" class="alternar-adicionais" data-alternar-adicionais="${id}"
                    aria-expanded="${expandido}" aria-controls="adicionais-${id}">
                Personalizar adicionais <span aria-hidden="true">⌄</span>
            </button>
            <div class="painel-adicionais" id="adicionais-${id}" ${expandido ? '' : 'inert'}>
                <div class="painel-adicionais-conteudo">
                    <fieldset>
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
                    </fieldset>
                    <div class="adicionais-rodape">
                        <p class="adicionais-total" role="status">${dadosAdicionais(p, item)}</p>
                        <button type="button" class="confirmar-adicionais" data-confirmar-adicionais>
                            Confirmar adicionais
                        </button>
                    </div>
                </div>
            </div>
            <p class="adicionais-resumo" ${resumo ? '' : 'hidden'}>Adicionais: <span>${esc(resumo)}</span></p>
        </div>`;
}

/* 09. RESUMO DO CARRINHO */

function resumoCarrinho() {
    let totalCentavos = 0,
        qtd = 0,
        pendente = false;

    for (const item of carrinho.values()) {
        const p = produtoDoItem(item);
        const escolha = variante(p, item);
        qtd += item.quantidade;
        totalCentavos += (adicionaisCentavos(p, item) + (escolha ? emCentavos(escolha.preco) : 0)) * item.quantidade;
        if (!escolha) pendente = true;
    }

    return { subtotalCentavos: totalCentavos, qtd, pendente };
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
    return {
        nome: normalizarCampo(valorCampo('#cliente-nome')),
        modalidade: obterModalidade(),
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

    if (!regra) return '';
    if (!campo) return 'Campo indisponível. Atualize a página.';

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
        campos.push(
            ['cliente-cidade', cidadeAtendida() ? '' : 'Selecione Tianguá para entrega.'],
            ['regiao-entrega', possuiChave(TAXAS_ENTREGA, d.regiao) ? '' : 'Selecione sua região de entrega.']
        );

        for (const id of ['cliente-rua', 'cliente-numero', 'cliente-bairro', 'cliente-referencia']) {
            campos.push([id, erroCampo(id)]);
        }
    }

    return campos.filter(([, erro]) => !!erro);
}

function validarDadosPedido(exibirAviso = false) {
    const erros = errosDadosPedido();

    if (erros.length && exibirAviso) {
        const [id, mensagem] = erros[0];
        exibirErroCampo(id, mensagem);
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

    if (!entrega) exibirErroCampo('cliente-cidade');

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
    const { subtotalCentavos, qtd, pendente } = resumoCarrinho();
    const taxa = obterTaxaEntrega();
    const taxaConhecida = typeof taxa === 'number';

    return {
        qtd,
        pendente,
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

/* 14. FORMATAÇÃO MONETÁRIA — V8.7.1 */

function converterDinheiro(valor) {
    const texto = String(valor || '').trim();

    if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+),\d{2}$/.test(texto)) return null;

    const [reais, fracao] = texto.replace(/\./g, '').split(',');
    const centavos = Number(reais) * 100 + Number(fracao);

    return Number.isSafeInteger(centavos) && centavos > 0 ? centavos : null;
}

function formatarCampoDinheiro(campo) {
    const texto = campo.value;

    if (/[^\d.,]/.test(texto)) {
        return false;
    }

    const digitos = texto.replace(/\D/g, '').replace(/^0+(?=\d)/, '');

    if (digitos.length > 10) return false;

    campo.value = digitos ? formatadorDinheiro.format(Number(digitos) / 100) : '';

    try {
        campo.setSelectionRange(campo.value.length, campo.value.length);
    } catch {}

    return true;
}

/* 15. FORMAS DE PAGAMENTO */

const obterPagamento = () => $('input[name="pagamento"]:checked')?.value || '';
const obterOpcaoTroco = () => $('input[name="precisa-troco"]:checked')?.value || '';

function obterDadosPagamento() {
    const forma = obterPagamento(),
        precisaTroco = obterOpcaoTroco();
    const valor = converterDinheiro(valorCampo('#valor-troco'));
    const financeiro = obterFinanceiro();

    const troco =
        valor !== null && financeiro.taxaConhecida && !financeiro.pendente ? valor - financeiro.totalCentavos : null;

    return { forma, precisaTroco, valor, troco, financeiro };
}

function erroPagamento() {
    const d = obterDadosPagamento();

    if (!possuiChave(FORMAS_PAGAMENTO, d.forma)) return 'Selecione uma forma de pagamento.';

    if (d.forma !== 'dinheiro') return '';

    if (!['sim', 'nao'].includes(d.precisaTroco)) return 'Informe se precisa de troco.';

    if (d.precisaTroco === 'sim') {
        if (d.valor === null) return 'Informe um valor válido em dinheiro.';

        if (d.valor < d.financeiro.totalCentavos) return 'O dinheiro informado não cobre o pedido.';
    }

    return '';
}

function validarPagamento(exibirAviso = false) {
    const erro = erroPagamento();
    if (erro && exibirAviso) aviso(erro);
    return !erro;
}

/* 16. DEMONSTRATIVO DO TROCO — V8.7.1 */

function atualizarResumoPagamento() {
    const d = obterDadosPagamento(),
        f = d.financeiro;
    const campo = $('#valor-troco');
    const ativo = f.qtd > 0 && d.forma === 'dinheiro' && d.precisaTroco === 'sim';

    definirOculto('#dados-pagamento', !f.qtd);
    definirOculto('#resumo-pagamento', !f.qtd || !d.forma);
    definirTexto('#pagamento-selecionado', FORMAS_PAGAMENTO[d.forma] || 'A selecionar');

    let erro = '',
        mostrarTroco = false,
        mostrarAviso = false;

    if (ativo && valorCampo('#valor-troco')) {
        if (d.valor === null) {
            erro = 'Informe um valor válido em dinheiro.';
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

    if (campo) {
        if (erro) campo.setAttribute('aria-invalid', 'true');
        else campo.removeAttribute('aria-invalid');
    }
}

function atualizarPagamento() {
    const forma = obterPagamento();
    const dinheiro = forma === 'dinheiro';
    const troco = dinheiro && obterOpcaoTroco() === 'sim';

    definirOculto('#info-pix', forma !== 'pix');
    definirOculto('#info-cartao', !['credito', 'debito'].includes(forma));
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

    if ($('#valor-troco')) $('#valor-troco').value = '';

    atualizarPagamento();
}

/* 17. EVENTOS DE PAGAMENTO */

function iniciarPagamento() {
    $$('input[name="pagamento"]').forEach((campo) => {
        campo.addEventListener('change', () => {
            if (obterPagamento() !== 'dinheiro') {
                $$('input[name="precisa-troco"]').forEach((r) => (r.checked = false));
                if ($('#valor-troco')) $('#valor-troco').value = '';
            }
            atualizarPagamento();
        });
    });

    $$('input[name="precisa-troco"]').forEach((campo) => {
        campo.addEventListener('change', () => {
            if (obterOpcaoTroco() === 'nao' && $('#valor-troco')) $('#valor-troco').value = '';

            atualizarPagamento();
        });
    });

    const campo = $('#valor-troco');

    if (campo) {
        campo.addEventListener('beforeinput', (e) => {
            if (e.data && /[^\d.,]/.test(e.data) && e.cancelable) {
                e.preventDefault();
                aviso('Digite apenas números para informar o troco.');
            }
        });

        campo.addEventListener('input', (e) => {
            if (e.isComposing) return;

            formatarCampoDinheiro(campo);
            atualizarResumoPagamento();
            atualizarFuncionamento();
        });

        campo.addEventListener('compositionend', () => {
            formatarCampoDinheiro(campo);
            atualizarResumoPagamento();
            atualizarFuncionamento();
        });
    }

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
        pulsar($('#total'));
    });

    $('#regiao-entrega')?.addEventListener('change', () => {
        exibirErroCampo('regiao-entrega');
        atualizarResumoPedido();
        atualizarFuncionamento();
        pulsar($('#total'));
    });

    $('#alternar-retirada')?.addEventListener('click', escolherRetirada);

    iniciarValidacaoCampos();
    atualizarModalidade();
}

/* 19. RENDERIZAÇÃO DO CARRINHO */

function subtotalItem(p, item, escolha) {
    if (!escolha) return 'Selecione as opções';

    const unitario = emCentavos(escolha.preco) + adicionaisCentavos(p, item);
    return formatarMoeda((unitario * item.quantidade) / 100);
}

function renderizarItemCarrinho(id, item, expandido) {
    const p = produtoDoItem(item);
    if (!p) return '';

    const escolha = variante(p, item),
        nome = nomeProdutoCompleto(p);
    return `
        <li class="item" data-id="${id}">
            <img src="${esc(p.img || IMG_PADRAO)}" alt="">
            <div class="item-info">
                <b>${esc(nome)}</b>
                ${opcoesDoItem(p, item, id)}
                ${campoObservacao(p, item, id)}
                <small>Quantidade: ${item.quantidade}</small>
                <span class="vl ${escolha ? '' : 'pendente'}">${subtotalItem(p, item, escolha)}</span>
            </div>
            <div class="ctl">
                <button type="button" data-menos="${id}"
                        aria-label="Diminuir ${esc(nome)}">−</button>
                <button type="button" data-mais="${id}" aria-label="Aumentar ${esc(nome)}"
                        ${item.quantidade >= LIMITE_QUANTIDADE ? 'disabled' : ''}>+</button>
                <button type="button" class="remover-item" data-id="${id}"
                        aria-label="Remover ${esc(nome)}">${icone('trash')}</button>
            </div>
            ${opcoesAdicionais(p, item, id, expandido)}
        </li>`;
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
        const ativo = document.activeElement;
        const linha = ativo?.closest('#itens li.item');
        lista.innerHTML = [...carrinho]
            .map(([id, item]) => renderizarItemCarrinho(id, item, expandidos.has(id)))
            .join('');

        if (linha) {
            const novaLinha = lista.querySelector(`li[data-id="${linha.dataset.id}"]`);
            const controle =
                novaLinha &&
                [...novaLinha.querySelectorAll('button, select, textarea, input')].find(
                    (el) =>
                        !el.disabled &&
                        el.className === ativo.className &&
                        Object.keys(el.dataset).join() === Object.keys(ativo.dataset).join() &&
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

    definirTexto('#badge', qtd);
    definirTexto('#cnt', qtd);
    definirOculto('#vazio', qtd > 0);

    if ($('#limpar')) $('#limpar').disabled = !qtd;

    atualizarResumoPedido();
    atualizarFuncionamento();
    salvarCarrinho();
}

/* 20. AGRUPAMENTO DOS ITENS */

function agruparItensCompativeis() {
    const registros = [...carrinho];

    for (let i = 0; i < registros.length; i++) {
        const [idA, a] = registros[i];
        if (!carrinho.has(idA) || adicionaisDisponiveis(produtoDoItem(a)).length) continue;

        for (let j = i + 1; j < registros.length; j++) {
            const [idB, b] = registros[j];
            if (!carrinho.has(idB)) continue;

            const iguais =
                a.produtoId === b.produtoId &&
                a.opcaoId === b.opcaoId &&
                a.grupo === b.grupo &&
                a.observacao.trim() === b.observacao.trim();

            const quantidade = a.quantidade + b.quantidade;

            if (!iguais || quantidade > LIMITE_QUANTIDADE) continue;

            a.quantidade = quantidade;
            carrinho.delete(idB);
        }
    }
}

/* 21. AÇÕES DO CARRINHO */

function adicionar(produtoId) {
    const p = porBase(produtoId);
    if (!p) return;

    const opcaoId = p.agrupado ? null : (p.opcoes?.[0]?.id ?? p.id);

    const existente =
        !adicionaisDisponiveis(p).length &&
        [...carrinho.values()].find(
            (item) => item.produtoId === p.id && item.opcaoId === opcaoId && !item.grupo && !item.observacao.trim()
        );

    if (existente) {
        if (existente.quantidade >= LIMITE_QUANTIDADE) {
            aviso('Limite de quantidade atingido.');
            return;
        }

        existente.quantidade++;
    } else {
        carrinho.set(proximoId++, {
            produtoId: p.id,
            quantidade: 1,
            opcaoId,
            grupo: '',
            adicionais: [],
            observacao: ''
        });
    }

    atualizarComFeedback();
}

function mudar(id, delta) {
    id = Number(id);
    const item = carrinho.get(id);
    if (!item) return;

    const quantidade = Math.min(LIMITE_QUANTIDADE, item.quantidade + delta);

    if (quantidade <= 0) carrinho.delete(id);
    else item.quantidade = quantidade;

    if (!carrinho.size) limparDadosPedido();

    atualizarComFeedback();
}

function remover(id) {
    carrinho.delete(Number(id));
    if (!carrinho.size) limparDadosPedido();

    atualizarComFeedback();
    aviso('Produto removido do carrinho.');
}

function limparCarrinho() {
    carrinho.clear();
    proximoId = 1;

    limparDadosPedido();
    atualizarComFeedback();
    aviso('Carrinho limpo com sucesso.');
}

/* 22. VARIAÇÕES E OBSERVAÇÕES */

function alterarOpcao(e) {
    const grupo = e.target.closest('[data-grupo-carrinho]');
    const select = e.target.closest('[data-opcao-carrinho]');
    if (!grupo && !select) return;

    const id = Number(grupo ? grupo.dataset.grupoCarrinho : select.dataset.opcaoCarrinho);
    const item = carrinho.get(id);
    if (!item) return;

    const p = produtoDoItem(item);
    if (!p?.opcoes) return;

    if (grupo) {
        if (!p.agrupado || (grupo.value && !p.opcoes.some((o) => o.grupo === grupo.value))) return;

        item.grupo = grupo.value;
        item.opcaoId = null;
    } else {
        const escolha = p.opcoes.find(
            (o) => select.value !== '' && o.id === Number(select.value) && (!p.agrupado || o.grupo === item.grupo)
        );

        if (!escolha && !p.agrupado) return;
        item.opcaoId = escolha?.id ?? null;
    }

    agruparItensCompativeis();
    atualizarCarrinho();
    pulsar($('#total'));

    const atributo = grupo ? 'data-grupo-carrinho' : 'data-opcao-carrinho';
    $(`[${atributo}="${id}"]`)?.focus({ preventScroll: true });
}

function alterarObservacao(e) {
    const campo = e.target.closest('[data-obs-item]');
    if (!campo) return;

    const item = carrinho.get(Number(campo.dataset.obsItem));
    if (!item || !aceitaObservacao(produtoDoItem(item))) return;

    item.observacao = campo.value.slice(0, LIMITE_OBSERVACAO);
    salvarCarrinho();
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
    botao.innerHTML = `${icone('cart')} Adicionado!`;

    clearTimeout(botao.feedbackTimer);

    botao.feedbackTimer = setTimeout(() => {
        botao.classList.remove('ok');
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

function iniciarEventosCarrinho() {
    document.addEventListener('click', (e) => {
        const botao = e.target.closest('button');
        if (!botao || botao.disabled) return;

        if (botao.classList.contains('adicionar-carrinho')) {
            const p = porBase(botao.dataset.id);
            if (!p) return;

            const anterior = resumoCarrinho().qtd;
            adicionar(p.id);

            if (resumoCarrinho().qtd > anterior) {
                feedbackAdd(botao);
                pulsar($('.finalizacao-mobile-conteudo'));
            }
        } else if (botao.classList.contains('remover-item')) {
            remover(botao.dataset.id);
        } else if (botao.hasAttribute('data-mais')) {
            mudar(botao.dataset.mais, 1);
        } else if (botao.hasAttribute('data-menos')) {
            mudar(botao.dataset.menos, -1);
        }
    });

    $('#limpar')?.addEventListener('click', limparCarrinho);
    $('#itens')?.addEventListener('click', (e) => {
        const confirmar = e.target.closest('[data-confirmar-adicionais]');
        const botao = confirmar
            ? confirmar.closest('.adicionais-item').querySelector('[data-alternar-adicionais]')
            : e.target.closest('[data-alternar-adicionais]');
        if (!botao) return;

        const expandido = !confirmar && botao.getAttribute('aria-expanded') !== 'true';
        if (confirmar) botao.focus();
        botao.setAttribute('aria-expanded', String(expandido));
        document.getElementById(botao.getAttribute('aria-controls')).inert = !expandido;
    });

    $('#itens')?.addEventListener('change', (e) => {
        const campo = e.target.closest('[data-item-adicional]');
        if (!campo) {
            alterarOpcao(e);
            return;
        }

        const item = carrinho.get(Number(campo.dataset.itemAdicional));
        const adicionalId = Number(campo.value);
        if (!item || !adicionaisDisponiveis(produtoDoItem(item)).some((a) => a.id === adicionalId)) return;

        item.adicionais = campo.checked
            ? [...new Set([...item.adicionais, adicionalId])]
            : item.adicionais.filter((id) => id !== adicionalId);

        const p = produtoDoItem(item);
        const linha = campo.closest('.item');
        const resumo = linha.querySelector('.adicionais-resumo');
        const nomes = resumoAdicionais(p, item);
        resumo.querySelector('span').textContent = nomes;
        resumo.hidden = !nomes;
        linha.querySelector('.adicionais-total').textContent = dadosAdicionais(p, item);
        linha.querySelector('.vl').textContent = subtotalItem(p, item, variante(p, item));
        atualizarResumoPedido();
        atualizarFuncionamento();
        salvarCarrinho();
        pulsar($('#total'));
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
    const { qtd, pendente } = resumoCarrinho();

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
            !cidadeValida ||
            !dadosValidos ||
            !pagamentoValido;

        finalizar.classList.toggle('fechado', !aberto);
        finalizar.classList.toggle('cidade-invalida', qtd > 0 && invalida);
        finalizar.classList.toggle('pagamento-invalido', dadosValidos && !pagamentoValido);
        finalizar.setAttribute('aria-disabled', String(finalizar.disabled));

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
    else if (pendente) mensagem = 'Selecione todas as opções dos produtos.';
    else if (aberto && qtd && entrega && !obterCidade()) mensagem = 'Selecione sua cidade para continuar.';
    else if (aberto && qtd && !dadosValidos) mensagem = 'Preencha ou corrija os dados do pedido.';
    else if (aberto && qtd && !pagamentoValido) mensagem = erroPagamento();

    definirOculto('#demo', !mensagem);
    definirTexto('#demo', mensagem);
}

function iniciarFuncionamento() {
    atualizarFuncionamento();
    setInterval(atualizarFuncionamento, 1000);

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
    const { subtotalCentavos, qtd, pendente } = resumoCarrinho();

    if (!qtd || pendente || !validarDadosPedido() || !validarPagamento()) return null;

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
            `Região: ${REGIOES_ENTREGA[d.regiao]}`,
            `Rua: ${d.rua}`,
            `Número: ${d.numero}`,
            `Bairro: ${d.bairro}`
        );

        if (d.referencia) msg.push(`Referência: ${d.referencia}`);
    } else {
        msg.push('Retirada no estabelecimento.', 'Local: Tianguá — CE');
    }

    msg.push('', sep, '', '*ITENS DO PEDIDO*', '');

    let indice = 0,
        possuiObservacoes = false;

    for (const item of carrinho.values()) {
        const p = produtoDoItem(item),
            escolha = variante(p, item);
        if (!p || !escolha) return null;

        const unitario = emCentavos(escolha.preco) + adicionaisCentavos(p, item);
        const subtotal = formatarMoeda((unitario * item.quantidade) / 100);

        msg.push(`*${++indice}. ${nomeProdutoCompleto(p)}*`, `Quantidade: ${item.quantidade}x`);

        if (p.agrupado) {
            if (escolha.grupo) msg.push(`${p.rotulo || 'Marca / sabor'}: ${escolha.grupo}`);
            if (escolha.volume) msg.push(`Tamanho / volume: ${escolha.volume}`);
        } else if (p.opcoes) {
            msg.push(`${p.rotulo || 'Opção'}: ${escolha.opcao || escolha.nome}`);
        }

        for (const adicional of adicionaisSelecionados(p, item.adicionais)) {
            msg.push(`+ ${adicional.nome}: ${formatarMoeda(adicional.preco)} por unidade`);
        }

        if (item.quantidade > 1) {
            msg.push(`Valor unitário: ${formatarMoeda(unitario / 100)}`, `Subtotal: ${subtotal}`);
        } else {
            msg.push(`Valor: ${subtotal}`);
        }

        if (aceitaObservacao(p) && item.observacao.trim()) {
            msg.push(`Observação: ${item.observacao.trim()}`);
            possuiObservacoes = true;
        }

        msg.push('');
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

function abrirWhatsApp(mensagem) {
    if (!lojaAberta()) {
        atualizarFuncionamento();
        aviso('Estamos fechados! Retornaremos às 18h.');
        return;
    }

    if (MODO_DEMO) {
        aviso('Modo demonstração: envio desativado.');
        return;
    }

    if (!whatsappConfigurado()) {
        aviso('Número de WhatsApp não configurado.');
        return;
    }

    if (!mensagem) return;

    const texto = typeof mensagem.toWellFormed === 'function' ? mensagem.toWellFormed() : mensagem;

    window.open(`https://wa.me/${WHATSAPP}?text=${encodeURIComponent(texto)}`, '_blank', 'noopener,noreferrer');
}

function iniciarWhatsApp() {
    $('#finalizar')?.addEventListener('click', () => {
        if (!lojaAberta()) {
            atualizarFuncionamento();
            aviso('Estamos fechados no momento.');
            return;
        }

        if (cidadeNaoAtendida()) {
            aviso('Realizamos entregas exclusivamente em Tianguá.');
            return;
        }

        if (!validarDadosPedido(true) || !validarPagamento(true)) return;

        agruparItensCompativeis();
        atualizarCarrinho();

        const mensagem = mensagemPedido();

        if (!mensagem) {
            aviso('Confira todos os dados do seu pedido.');
            return;
        }

        abrirWhatsApp(mensagem);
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
    } else {
        el.removeAttribute('role');
        el.removeAttribute('aria-modal');
    }
    overlay.hidden = !aberto;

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
        const retorno = retornoFocoCarrinho?.closest('[inert]') ? $('#abrir-carrinho') : retornoFocoCarrinho;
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

        const controles = [...gavetaCarrinho.querySelectorAll('button, input, select, textarea')].filter(
            (el) => !el.matches(':disabled') && !el.closest('[inert]') && el.getClientRects().length
        );
        const primeiro = controles[0];
        const ultimo = controles.at(-1);

        if (e.shiftKey && e.target === primeiro) {
            e.preventDefault();
            ultimo?.focus();
        } else if (!e.shiftKey && e.target === ultimo) {
            e.preventDefault();
            primeiro?.focus();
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
        if (e.key === 'Escape') {
            gaveta(false);
            menu(false);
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

function atualizarNavegacao() {
    const links = $$('#nav a');
    let atual = 'inicio';

    const limite = (topo?.offsetHeight || 74) + 40;

    for (const link of links) {
        const secao = document.getElementById(link.hash.slice(1));

        if (secao && secao.getBoundingClientRect().top <= limite) atual = secao.id;
    }

    if (window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 5) atual = 'contato';

    links.forEach((link) => link.classList.toggle('ativo', link.hash === `#${atual}`));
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
        console.error('Catálogo de produtos não encontrado.');
        definirOculto('#erro-cardapio', false);
        return;
    }

    // Restaurar e renderizar
    restaurarCarrinho();
    agruparItensCompativeis();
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

    console.info('Órbita 088 V8.8.1 — Sistema inicializado.');
}

/* 39. BOOT */

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciarSistema, { once: true });
else iniciarSistema();

/* =========================================================
   FIM DO SCRIPT — ÓRBITA 088 V8.7.1 | RF.dev
   ========================================================= */
