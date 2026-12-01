
/* =========================================================
   ÓRBITA 088 — V8.6.1
   SCRIPT PRINCIPAL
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

const $ = seletor => document.querySelector(seletor);
const $$ = seletor => [...document.querySelectorAll(seletor)];

const reduz = matchMedia('(prefers-reduced-motion: reduce)').matches;
const mediaCarrinho = matchMedia('(max-width: 1100px)');

let topo, hero, botaoVoltarTopo;
let proximoId = 1;
let ticking = false;

const carrinho = new Map();
const catalogo = typeof CARDAPIO !== 'undefined' ? CARDAPIO : [];

const formatadorHorario = new Intl.DateTimeFormat('pt-BR', {
    timeZone: FUNCIONAMENTO.fusoHorario,
    hour: '2-digit',
    hourCycle: 'h23'
});

/* 02. FUNÇÕES AUXILIARES */

const formatarMoeda = valor =>
    Number(valor).toLocaleString('pt-BR', {
        style: 'currency', currency: 'BRL'
    });

const esc = texto =>
    String(texto ?? '').replace(/[&<>"']/g, c => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;',
        '"': '&quot;', "'": '&#39;'
    }[c]));

const icone = nome =>
    `<svg class="ic" aria-hidden="true"><use href="#i-${nome}"/></svg>`;

const normalizarBusca = texto =>
    String(texto || '').toLocaleLowerCase('pt-BR')
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '');

const porBase = id => catalogo.find(p => p.id === Number(id));
const comportamentoRolagem = () => reduz ? 'auto' : 'smooth';
const whatsappConfigurado = () => /^55\d{10,11}$/.test(WHATSAPP);
const valorCampo = seletor => $(seletor)?.value.trim() || '';

const possuiChave = (objeto, chave) =>
    Object.prototype.hasOwnProperty.call(objeto, chave);

function definirTexto(seletor, texto) {
    const elemento = $(seletor);

    if (elemento && elemento.textContent !== String(texto)) {
        elemento.textContent = texto;
    }
}

function definirOculto(seletor, oculto) {
    const elemento = $(seletor);
    if (elemento) elemento.hidden = oculto;
}

function variante(produto, item) {
    if (!produto) return null;
    if (!produto.opcoes) return produto;

    return produto.opcoes.find(o =>
        o.id === item.opcaoId &&
        (!produto.agrupado || o.grupo === item.grupo)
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

/* 03. OBSERVAÇÕES INDIVIDUAIS */

const CATEGORIAS_COM_OBSERVACAO = new Set([
    'hamburgueres', 'sanduiches', 'sucos'
]);

function aceitaObservacao(produto) {
    return !!produto &&
        CATEGORIAS_COM_OBSERVACAO.has(normalizarBusca(produto.cat));
}

function exemploObservacao(produto) {
    return normalizarBusca(produto.cat) === 'sucos'
        ? 'Ex.: com açúcar ou sem açúcar'
        : 'Ex.: retirar salada, mais maionese';
}

/* 04. CATEGORIAS E FILTROS */

const categoriasCardapio = [
    ...new Set(catalogo.map(p => p.cat).filter(Boolean))
].filter(c => normalizarBusca(c) !== 'todos');

const categoriaInicial =
    categoriasCardapio.find(c => normalizarBusca(c) === 'hamburgueres') ||
    categoriasCardapio[0] || '';

const filtro = { cat: categoriaInicial, q: '' };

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

/* 05. PERSISTÊNCIA DO CARRINHO */

function salvarCarrinho() {
    try {
        localStorage.setItem(
            CHAVE_CARRINHO,
            JSON.stringify({ itens: [...carrinho] })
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

        const registros = Array.isArray(dados.itens) ? dados.itens : [];

        for (const registro of registros) {
            if (!Array.isArray(registro)) continue;

            const [id, item] = registro;
            if (!item) continue;

            const produto = porBase(item.produtoId);

            if (
                !produto ||
                !Number.isSafeInteger(id) || id < 1 ||
                !Number.isSafeInteger(item.quantidade) ||
                item.quantidade < 1 ||
                item.quantidade > LIMITE_QUANTIDADE
            ) continue;

            let grupo = '';
            let opcaoId = produto.id;

            if (produto.agrupado) {
                grupo = produto.opcoes.some(o => o.grupo === item.grupo)
                    ? item.grupo : '';

                opcaoId = produto.opcoes.find(o =>
                    o.id === item.opcaoId && o.grupo === grupo
                )?.id ?? null;

            } else if (produto.opcoes) {
                opcaoId =
                    produto.opcoes.find(o => o.id === item.opcaoId)?.id ??
                    produto.opcoes[0]?.id ?? null;
            }

            carrinho.set(id, {
                produtoId: produto.id,
                quantidade: item.quantidade,
                opcaoId,
                grupo,
                observacao: aceitaObservacao(produto)
                    ? String(item.observacao || '').slice(0, LIMITE_OBSERVACAO)
                    : ''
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

    grid.innerHTML = catalogo.map((produto, indice) => {
        const precoInicial = Math.min(
            ...(produto.opcoes || [produto]).map(o => o.preco)
        );

        const descricao = produto.desc ||
            'Imagem ilustrativa. Consulte os detalhes com a hamburgueria.';

        const termos = normalizarBusca([
            produto.nome, produto.cat, produto.desc || '',
            ...(produto.opcoes || []).map(o =>
                [o.opcao || '', o.grupo || '', o.volume || ''].join(' ')
            )
        ].join(' '));

        return `
            <article class="card reveal"
                     data-cat="${esc(produto.cat)}"
                     data-nome="${esc(termos)}"
                     style="--d:${(indice % 4) * .08}s">

                <div class="foto">
                    <img src="${esc(produto.img || IMG_PADRAO)}"
                         alt="Imagem ilustrativa de ${esc(produto.nome)}"
                         loading="lazy" decoding="async">
                </div>

                <h3>${esc(produto.nome)}</h3>
                <p class="descricao">${esc(descricao)}</p>

                <div class="rodape-card">
                    <div class="preco">
                        ${produto.opcoes ? '<small>A partir de </small>' : ''}
                        ${formatarMoeda(precoInicial)}
                    </div>

                    <button type="button" class="adicionar-carrinho"
                            data-id="${produto.id}"
                            aria-label="Adicionar ${esc(produto.nome)} ao carrinho">
                        ${icone('cart')} Adicionar
                    </button>
                </div>
            </article>
        `;
    }).join('');
}

function renderizarCategorias() {
    const chips = $('#chips');
    if (!chips) return;

    chips.innerHTML = categoriasCardapio.map(categoria => `
        <button type="button" class="chip"
                data-cat="${esc(categoria)}"
                aria-pressed="${categoria === filtro.cat}">
            ${icone(icCat[categoria] || 'burger')}
            ${esc(categoria)}
        </button>
    `).join('');
}

/* 07. FILTROS E BUSCA */

function aplicarFiltro() {
    let quantidadeVisivel = 0;
    const buscando = filtro.q.length > 0;

    $$('#grid .card').forEach(card => {
        const visivel =
            (buscando || card.dataset.cat === filtro.cat) &&
            card.dataset.nome.includes(filtro.q);

        card.hidden = !visivel;

        if (visivel) {
            quantidadeVisivel++;
            card.classList.add('vis');
        }
    });

    $$('#chips .chip').forEach(chip => {
        chip.setAttribute('aria-pressed',
            String(!buscando && chip.dataset.cat === filtro.cat));
    });

    definirOculto('#nada', quantidadeVisivel > 0);
    alinharCarrinho();
}

function rolarParaCardapio() {
    $('#cardapio')?.scrollIntoView({
        behavior: comportamentoRolagem(), block: 'start'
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

        if ($('#busca-in')) $('#busca-in').value = '';

        aplicarFiltro();

        const chips = $('#chips');
        const area = chips.getBoundingClientRect();
        const posicao = botao.getBoundingClientRect();

        if (posicao.left < area.left || posicao.right > area.right) {
            chips.scrollBy({
                left: posicao.left - area.left -
                    (area.width - posicao.width) / 2,
                behavior: comportamentoRolagem()
            });
        }

        if (estavaFixa) rolarParaCardapio();
    });
}

function iniciarBusca() {
    const botao = $('#busca-btn');
    const caixa = $('#busca');
    const campo = $('#busca-in');

    if (!botao || !caixa || !campo) return;

    botao.addEventListener('click', () => {
        caixa.hidden = !caixa.hidden;
        botao.setAttribute('aria-expanded', String(!caixa.hidden));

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
        filtro.q = normalizarBusca(evento.target.value.trim());
        aplicarFiltro();

        if (filtro.q) rolarParaCardapio();
    });
}

/* 08. VARIAÇÕES DOS PRODUTOS */

function opcoesAgrupadas(produto, item, id) {
    const grupos = [...new Set(produto.opcoes.map(o => o.grupo))];
    const volumes = produto.opcoes.filter(o => o.grupo === item.grupo);

    return `
        <label class="opcao-carrinho">
            ${esc(produto.rotulo || 'Marca / sabor')}

            <select data-grupo-carrinho="${id}">
                <option value="">Selecione</option>

                ${grupos.map(grupo => `
                    <option value="${esc(grupo)}"
                            ${grupo === item.grupo ? 'selected' : ''}>
                        ${esc(grupo)}
                    </option>
                `).join('')}
            </select>
        </label>

        <label class="opcao-carrinho">
            Tamanho / volume

            <select data-opcao-carrinho="${id}"
                    ${volumes.length ? '' : 'disabled'}>

                <option value="">Selecione</option>

                ${volumes.map(o => `
                    <option value="${o.id}"
                            ${o.id === item.opcaoId ? 'selected' : ''}>
                        ${esc(o.volume)} — ${formatarMoeda(o.preco)}
                    </option>
                `).join('')}
            </select>
        </label>
    `;
}

function opcoesSimples(produto, item, id) {
    return `
        <label class="opcao-carrinho">
            ${esc(produto.rotulo || 'Opção')}

            <select data-opcao-carrinho="${id}">
                ${produto.opcoes.map(o => `
                    <option value="${o.id}"
                            ${o.id === item.opcaoId ? 'selected' : ''}>
                        ${esc(o.opcao)} — ${formatarMoeda(o.preco)}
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

function campoObservacao(produto, item, id) {
    if (!aceitaObservacao(produto)) return '';

    return `
        <label class="observacao-item">
            Observações (opcional)

            <textarea rows="2"
                      maxlength="${LIMITE_OBSERVACAO}"
                      data-obs-item="${id}"
                      placeholder="${esc(exemploObservacao(produto))}">${esc(item.observacao || '')}</textarea>
        </label>
    `;
}

/* 09. RESUMO DO CARRINHO */

function resumoCarrinho() {
    let totalCentavos = 0;
    let qtd = 0;
    let pendente = false;

    for (const item of carrinho.values()) {
        const produto = porBase(item.produtoId);
        const escolha = variante(produto, item);

        qtd += item.quantidade;

        if (escolha) {
            totalCentavos += Math.round(escolha.preco * 100) *
                item.quantidade;
        } else {
            pendente = true;
        }
    }

    return { total: totalCentavos / 100, qtd, pendente };
}

/* =========================================================
   10. VALIDAÇÃO DA CIDADE — V8.6.1
   ========================================================= */

function obterModalidade() {
    return $('input[name="modalidade"]:checked')?.value === 'retirada'
        ? 'retirada' : 'entrega';
}

function obterCidade() {
    return valorCampo('#cliente-cidade');
}

function cidadeAtendida() {
    return possuiChave(CIDADES_ATENDIDAS, obterCidade());
}

function cidadeNaoAtendida() {
    return obterModalidade() === 'entrega' &&
        obterCidade() !== '' && !cidadeAtendida();
}

function obterTaxaEntrega() {
    if (obterModalidade() === 'retirada') return 0;
    if (!cidadeAtendida()) return undefined;

    const regiao = valorCampo('#regiao-entrega');

    return possuiChave(TAXAS_ENTREGA, regiao)
        ? TAXAS_ENTREGA[regiao]
        : undefined;
}

/* 11. DADOS DO PEDIDO */

function obterDadosPedido() {
    return {
        nome: valorCampo('#cliente-nome'),
        modalidade: obterModalidade(),
        cidade: obterCidade(),
        regiao: valorCampo('#regiao-entrega'),
        rua: valorCampo('#cliente-rua'),
        numero: valorCampo('#cliente-numero'),
        bairro: valorCampo('#cliente-bairro'),
        referencia: valorCampo('#cliente-referencia'),
        taxa: obterTaxaEntrega()
    };
}

function validarDadosPedido(exibirAviso = false) {
    const dados = obterDadosPedido();

    const campos = [
        ['#cliente-nome', dados.nome, 'Informe seu nome.']
    ];

    if (dados.modalidade === 'entrega') {
        campos.push(
            ['#cliente-cidade',
                possuiChave(CIDADES_ATENDIDAS, dados.cidade),
                dados.cidade
                    ? 'Realizamos entregas exclusivamente em Tianguá.'
                    : 'Selecione sua cidade.'],

            ['#regiao-entrega',
                possuiChave(TAXAS_ENTREGA, dados.regiao),
                'Selecione sua região de entrega.'],

            ['#cliente-rua', dados.rua,
                'Informe sua rua ou avenida.'],

            ['#cliente-numero', dados.numero,
                'Informe o número ou digite S/N.'],

            ['#cliente-bairro', dados.bairro,
                'Informe seu bairro.']
        );
    }

    for (const [seletor, valor, mensagem] of campos) {
        if (!valor) {
            if (exibirAviso) {
                aviso(mensagem);

                const campo = $(seletor);
                campo?.setAttribute('aria-invalid', 'true');
                campo?.focus();
            }

            return false;
        }
    }

    return true;
}

/* 12. CONTROLE DA CIDADE E ENDEREÇO */

function atualizarCidade() {
    const entrega = obterModalidade() === 'entrega';
    const atendida = entrega && cidadeAtendida();
    const naoAtendida = cidadeNaoAtendida();

    definirOculto('#status-cidade', !atendida);
    definirOculto('#aviso-cidade', !naoAtendida);
    definirOculto('#campos-endereco', !atendida);

    const cidade = $('#cliente-cidade');

    if (cidade) {
        cidade.disabled = !entrega;
        cidade.required = entrega;

        cidade.setAttribute(
            'aria-invalid', String(naoAtendida)
        );
    }

    $$('#campos-endereco input, #campos-endereco select')
        .forEach(campo => {
            campo.disabled = !atendida;

            campo.required =
                atendida && campo.id !== 'cliente-referencia';

            if (!atendida) {
                campo.removeAttribute('aria-invalid');
            }
        });

    atualizarResumoPedido();
    atualizarFuncionamento();
}

function limparEndereco() {
    $$('#campos-endereco input').forEach(campo => {
        campo.value = '';
        campo.removeAttribute('aria-invalid');
    });

    const regiao = $('#regiao-entrega');

    if (regiao) {
        regiao.value = '';
        regiao.removeAttribute('aria-invalid');
    }
}

/* 13. ENTREGA E RETIRADA */

function atualizarModalidade() {
    const entrega = obterModalidade() === 'entrega';

    definirOculto('#dados-entrega', !entrega);
    definirOculto('#dados-retirada', entrega);

    atualizarCidade();
}

function escolherRetirada() {
    const retirada = $('input[name="modalidade"][value="retirada"]');

    if (retirada) {
        retirada.checked = true;
        atualizarModalidade();

        retirada.focus({ preventScroll: true });

        pulsar($('#total'));
        aviso('Retirada no estabelecimento selecionada.');
    }
}

/* 14. RESUMO FINANCEIRO */

function atualizarResumoPedido() {
    const { total, qtd, pendente } = resumoCarrinho();
    const modalidade = obterModalidade();
    const taxa = obterTaxaEntrega();
    const indisponivel = cidadeNaoAtendida();

    definirOculto('#dados-pedido', qtd === 0);
    definirOculto('#resumo-pedido', qtd === 0);

    definirTexto('#subtotal-produtos', formatarMoeda(total));

    let textoTaxa = 'A selecionar';

    if (modalidade === 'retirada') {
        textoTaxa = 'Grátis';

    } else if (indisponivel) {
        textoTaxa = 'Indisponível';

    } else if (taxa === null) {
        textoTaxa = 'A consultar';

    } else if (typeof taxa === 'number') {
        textoTaxa = formatarMoeda(taxa);
    }

    definirTexto('#taxa-entrega', textoTaxa);

    const elementoTaxa = $('#taxa-entrega');

    if (elementoTaxa) {
        elementoTaxa.classList.toggle('indisponivel', indisponivel);
        elementoTaxa.classList.toggle('consultar', taxa === null);
        elementoTaxa.classList.toggle('gratis', modalidade === 'retirada');
    }

    const totalFinal = qtd > 0
        ? (Math.round(total * 100) + Math.round((taxa ?? 0) * 100)) / 100
        : 0;

    let rotulo = 'Total:';
    let valorTotal = formatarMoeda(totalFinal);

    if (qtd > 0 && indisponivel) {
        rotulo = 'Total:';
        valorTotal = '—';

    } else if (pendente) {
        rotulo = 'Total parcial:';

    } else if (qtd > 0 && modalidade === 'entrega' && taxa == null) {
        rotulo = 'Total sem entrega:';

    } else if (qtd > 0 && modalidade === 'entrega') {
        rotulo = 'Total estimado:';
    }

    definirTexto('#rotulo-total', rotulo);
    definirTexto('#total', valorTotal);

    $('#total')?.classList.toggle(
        'indisponivel', qtd > 0 && indisponivel
    );
}

/* 15. LIMPEZA E EVENTOS DOS DADOS */

function limparDadosPedido() {
    $$('#dados-pedido input[type="text"]').forEach(campo => {
        campo.value = '';
        campo.removeAttribute('aria-invalid');
    });

    if ($('#cliente-cidade')) {
        $('#cliente-cidade').value = '';
    }

    limparEndereco();

    const entrega = $('input[name="modalidade"][value="entrega"]');

    if (entrega) entrega.checked = true;

    atualizarModalidade();
}

function iniciarDadosPedido() {
    $$('#dados-pedido input[name="modalidade"]').forEach(campo => {
        campo.addEventListener('change', () => {
            atualizarModalidade();
            pulsar($('#total'));
        });
    });

    $('#cliente-cidade')?.addEventListener('change', () => {
        limparEndereco();
        atualizarCidade();
        pulsar($('#total'));
    });

    $('#regiao-entrega')?.addEventListener('change', evento => {
        evento.target.removeAttribute('aria-invalid');

        atualizarResumoPedido();
        atualizarFuncionamento();
        pulsar($('#total'));
    });

    $('#alternar-retirada')?.addEventListener(
        'click', escolherRetirada
    );

    $$('#dados-pedido input[type="text"]').forEach(campo => {
        campo.addEventListener('input', () => {
            if (campo.value.trim()) {
                campo.removeAttribute('aria-invalid');
            }

            atualizarFuncionamento();
        });
    });

    atualizarModalidade();
}

/* 16. RENDERIZAÇÃO DO CARRINHO */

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

            <img src="${esc(produto.img || IMG_PADRAO)}" alt="">

            <div class="item-info">
                <b>${esc(nome)}</b>

                ${opcoesDoItem(produto, item, id)}
                ${campoObservacao(produto, item, id)}

                <small>Quantidade: ${item.quantidade}</small>

                <span class="vl ${escolha ? '' : 'pendente'}">
                    ${subtotal}
                </span>
            </div>

            <div class="ctl">
                <button type="button" data-menos="${id}"
                        aria-label="Diminuir ${esc(nome)}">−</button>

                <button type="button" data-mais="${id}"
                        aria-label="Aumentar ${esc(nome)}"
                        ${item.quantidade >= LIMITE_QUANTIDADE ? 'disabled' : ''}>
                    +
                </button>

                <button type="button" class="remover-item"
                        data-id="${id}"
                        aria-label="Remover ${esc(nome)}">
                    ${icone('trash')}
                </button>
            </div>
        </li>
    `;
}

function atualizarCarrinho() {
    const { qtd } = resumoCarrinho();
    const lista = $('#itens');

    if (lista) {
        lista.innerHTML = [...carrinho].map(
            ([id, item]) => renderizarItemCarrinho(id, item)
        ).join('');
    }

    definirTexto('#badge', qtd);
    definirTexto('#cnt', qtd);
    definirOculto('#vazio', qtd > 0);

    if ($('#limpar')) $('#limpar').disabled = qtd === 0;

    atualizarResumoPedido();
    atualizarFuncionamento();
    salvarCarrinho();
}

/* 17. AGRUPAMENTO DOS ITENS */

function agruparItensCompativeis() {
    const registros = [...carrinho];

    for (let i = 0; i < registros.length; i++) {
        const [idA, a] = registros[i];

        if (!carrinho.has(idA)) continue;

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

/* 18. AÇÕES DO CARRINHO */

function adicionar(produtoId) {
    const produto = porBase(produtoId);
    if (!produto) return;

    const opcaoInicial = produto.agrupado
        ? null : produto.opcoes?.[0]?.id ?? produto.id;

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

function mudar(id, delta) {
    id = Number(id);

    const item = carrinho.get(id);
    if (!item) return;

    const quantidade = Math.min(
        LIMITE_QUANTIDADE, item.quantidade + delta
    );

    if (quantidade <= 0) {
        carrinho.delete(id);
    } else {
        item.quantidade = quantidade;
    }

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

/* 19. VARIAÇÕES E OBSERVAÇÕES */

function alterarOpcao(evento) {
    const grupo = evento.target.closest('[data-grupo-carrinho]');
    const select = evento.target.closest('[data-opcao-carrinho]');

    if (!grupo && !select) return;

    const id = Number(grupo
        ? grupo.dataset.grupoCarrinho
        : select.dataset.opcaoCarrinho);

    const item = carrinho.get(id);
    if (!item) return;

    const produto = porBase(item.produtoId);
    if (!produto?.opcoes) return;

    if (grupo) {
        if (!produto.agrupado) return;

        const valido = !grupo.value ||
            produto.opcoes.some(o => o.grupo === grupo.value);

        if (!valido) return;

        item.grupo = grupo.value;
        item.opcaoId = null;

    } else {
        const escolha = produto.opcoes.find(o =>
            select.value !== '' &&
            o.id === Number(select.value) &&
            (!produto.agrupado || o.grupo === item.grupo)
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

    $(`[${atributo}="${id}"]`)?.focus({ preventScroll: true });
}

function alterarObservacao(evento) {
    const campo = evento.target.closest('[data-obs-item]');
    if (!campo) return;

    const item = carrinho.get(Number(campo.dataset.obsItem));
    if (!item) return;

    const produto = porBase(item.produtoId);
    if (!aceitaObservacao(produto)) return;

    item.observacao = campo.value.slice(0, LIMITE_OBSERVACAO);
    salvarCarrinho();
}

/* 20. FEEDBACK VISUAL */

function aviso(mensagem) {
    const toast = $('#toast');
    const texto = $('#toast-txt');

    if (!toast || !texto) return;

    texto.textContent = mensagem;

    toast.classList.remove('on');
    void toast.offsetWidth;
    toast.classList.add('on');

    clearTimeout(aviso.timer);

    aviso.timer = setTimeout(() => {
        toast.classList.remove('on');
    }, 1800);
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

    const animacao = ponto.animate([
        { transform: `translate(${x0}px, ${y0}px)` },

        {
            transform: `translate(${meioX}px, ${meioY}px) scale(1.2)`,
            offset: .5
        },

        {
            transform: `translate(${x1}px, ${y1}px) scale(.3)`,
            opacity: .4
        }
    ], {
        duration: 650,
        easing: 'cubic-bezier(.5,0,.3,1)'
    });

    animacao.onfinish = () => {
        ponto.remove();
        pulsar($('#badge'));
    };

    animacao.oncancel = () => ponto.remove();
}

/* 21. EVENTOS DO CARRINHO */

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

    $('#limpar')?.addEventListener('click', limparCarrinho);
    $('#itens')?.addEventListener('change', alterarOpcao);
    $('#itens')?.addEventListener('input', alterarObservacao);
}

/* 22. HORÁRIO DE FUNCIONAMENTO */

function obterHoraLocal(data = new Date()) {
    return Number(formatadorHorario.format(data));
}

function lojaAberta(data = new Date()) {
    const hora = obterHoraLocal(data);

    return hora >= FUNCIONAMENTO.abertura ||
        hora < FUNCIONAMENTO.fechamento;
}

function atualizarFuncionamento() {
    const aberto = lojaAberta();
    const { qtd, pendente } = resumoCarrinho();

    const entrega = obterModalidade() === 'entrega';
    const cidadeValida = !entrega || cidadeAtendida();
    const indisponivel = cidadeNaoAtendida();
    const dadosValidos = qtd > 0 && validarDadosPedido();

    const status = $('#status-funcionamento');
    const finalizar = $('#finalizar');
    const pedirHero = $('#pedir-hero');
    const demo = $('#demo');

    if (status) {
        status.classList.toggle('aberto', aberto);
        status.classList.toggle('fechado', !aberto);
    }

    definirTexto('#status-texto',
        aberto ? 'Aberto agora' : 'Fechado');

    definirTexto('#status-horario',
        aberto ? 'Até às 02h' : 'Abre às 18h');

    document.body.classList.toggle('loja-fechada', !aberto);

    definirOculto('#aviso-funcionamento', aberto);

    /* Finalização do pedido */

    if (finalizar) {
        finalizar.disabled =
            !aberto ||
            MODO_DEMO ||
            !whatsappConfigurado() ||
            qtd === 0 ||
            pendente ||
            !cidadeValida ||
            !dadosValidos;

        finalizar.classList.toggle('fechado', !aberto);

        finalizar.classList.toggle(
            'cidade-invalida', qtd > 0 && indisponivel
        );

        finalizar.setAttribute(
            'aria-disabled', String(finalizar.disabled)
        );

        let estado = 'aberto';
        let conteudo = `${icone('wa')} Finalizar pedido no WhatsApp`;

        if (!aberto) {
            estado = 'fechado';
            conteudo = `${icone('clock')} Pedidos indisponíveis`;

        } else if (qtd > 0 && indisponivel) {
            estado = 'cidade-invalida';
            conteudo = `${icone('alert')} Entrega indisponível`;
        }

        if (finalizar.dataset.estado !== estado) {
            finalizar.innerHTML = conteudo;
            finalizar.dataset.estado = estado;
        }
    }

    /* Botão principal */

    if (pedirHero) {
        pedirHero.disabled =
            !aberto || MODO_DEMO || !whatsappConfigurado();

        const estado = aberto ? 'aberto' : 'fechado';

        if (pedirHero.dataset.estado !== estado) {
            pedirHero.innerHTML = aberto
                ? `${icone('wa')} Pedir pelo WhatsApp`
                : `${icone('clock')} Fechado no momento`;

            pedirHero.dataset.estado = estado;
        }
    }

    /* Mensagens auxiliares */

    if (demo) {
        let mensagem = '';

        if (MODO_DEMO) {
            mensagem = 'Modo demonstração: envio desativado.';

        } else if (!whatsappConfigurado()) {
            mensagem = 'Número de WhatsApp não configurado.';

        } else if (qtd > 0 && indisponivel) {
            mensagem = 'Escolha retirada ou uma cidade atendida.';

        } else if (pendente) {
            mensagem = 'Selecione todas as opções dos produtos.';

        } else if (aberto && qtd > 0 && entrega && !obterCidade()) {
            mensagem = 'Selecione sua cidade para continuar.';

        } else if (aberto && qtd > 0 && !dadosValidos) {
            mensagem = 'Preencha os dados do pedido para finalizar.';
        }

        demo.hidden = !mensagem;
        definirTexto('#demo', mensagem);
    }
}

function iniciarFuncionamento() {
    atualizarFuncionamento();

    setInterval(atualizarFuncionamento, 1000);

    document.addEventListener('visibilitychange', () => {
        if (!document.hidden) atualizarFuncionamento();
    });

    window.addEventListener('focus', atualizarFuncionamento);
}

/* =========================================================
   23. MENSAGEM DO WHATSAPP — V8.6.1
   ========================================================= */

function mensagemPedido() {
    const { total, qtd, pendente } = resumoCarrinho();

    if (!qtd || pendente || !validarDadosPedido()) return null;

    const dados = obterDadosPedido();
    const separador = '━━━━━━━━━━━━━━━━';

    const mensagem = [
        '*ÓRBITA 088 | HAMBURGUERIA*',
        '*NOVO PEDIDO*',
        '',
        separador,
        '',
        '*DADOS DO CLIENTE*',
        '',
        `Nome: ${dados.nome}`,
        `Modalidade: ${dados.modalidade === 'entrega' ? 'Entrega' : 'Retirada'}`
    ];

    /* Endereço */

    if (dados.modalidade === 'entrega') {
        if (!possuiChave(CIDADES_ATENDIDAS, dados.cidade)) {
            return null;
        }

        mensagem.push(
            `Cidade: ${CIDADES_ATENDIDAS[dados.cidade]}`,
            `Região: ${REGIOES_ENTREGA[dados.regiao]}`,
            `Rua: ${dados.rua}`,
            `Número: ${dados.numero}`,
            `Bairro: ${dados.bairro}`
        );

        if (dados.referencia) {
            mensagem.push(`Referência: ${dados.referencia}`);
        }
    } else {
        mensagem.push(
            'Retirada no estabelecimento.',
            'Local: Tianguá — CE'
        );
    }

    mensagem.push('', separador, '', '*ITENS DO PEDIDO*', '');

    let indice = 0;
    let possuiObservacoes = false;

    for (const item of carrinho.values()) {
        const produto = porBase(item.produtoId);
        const escolha = variante(produto, item);

        if (!produto || !escolha) return null;

        indice++;

        const nome = nomeProdutoCompleto(produto);
        const subtotal = formatarMoeda(escolha.preco * item.quantidade);

        mensagem.push(
            `*${indice}. ${nome}*`,
            `Quantidade: ${item.quantidade}x`
        );

        if (produto.agrupado) {
            if (escolha.grupo) {
                mensagem.push(
                    `${produto.rotulo || 'Marca / sabor'}: ${escolha.grupo}`
                );
            }

            if (escolha.volume) {
                mensagem.push(`Tamanho / volume: ${escolha.volume}`);
            }

        } else if (produto.opcoes) {
            mensagem.push(
                `${produto.rotulo || 'Opção'}: ${escolha.opcao || escolha.nome}`
            );
        }

        if (item.quantidade > 1) {
            mensagem.push(
                `Valor unitário: ${formatarMoeda(escolha.preco)}`,
                `Subtotal: ${subtotal}`
            );
        } else {
            mensagem.push(`Valor: ${subtotal}`);
        }

        if (aceitaObservacao(produto) && item.observacao.trim()) {
            mensagem.push(`Observação: ${item.observacao.trim()}`);
            possuiObservacoes = true;
        }

        mensagem.push('');
    }

    /* Resumo financeiro */

    mensagem.push(
        separador,
        '',
        '*RESUMO DO PEDIDO*',
        '',
        `Quantidade de itens: ${qtd}`,
        `Subtotal dos produtos: ${formatarMoeda(total)}`
    );

    if (dados.modalidade === 'retirada') {
        mensagem.push(
            'Taxa de entrega: Grátis',
            '',
            `*TOTAL DO PEDIDO: ${formatarMoeda(total)}*`
        );

    } else if (dados.taxa === null) {
        mensagem.push(
            'Taxa de entrega: A consultar',
            '',
            `*TOTAL SEM ENTREGA: ${formatarMoeda(total)}*`,
            '_Taxa de entrega pendente de confirmação._'
        );

    } else {
        if (typeof dados.taxa !== 'number') return null;

        const totalFinal =
            (Math.round(total * 100) + Math.round(dados.taxa * 100)) / 100;

        mensagem.push(
            `Taxa estimada de entrega: ${formatarMoeda(dados.taxa)}`,
            '',
            `*TOTAL ESTIMADO: ${formatarMoeda(totalFinal)}*`,
            '_Taxa de entrega sujeita à confirmação._'
        );
    }

    mensagem.push('');

    if (possuiObservacoes) {
        mensagem.push(
            '_Adicionais que alterem o valor estão sujeitos à confirmação._',
            ''
        );
    }

    mensagem.push(
        separador,
        '',
        'Obrigado por escolher a Órbita 088!'
    );

    return mensagem.join('\n');
}

/* 24. ENVIO PELO WHATSAPP */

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

    const texto = typeof mensagem.toWellFormed === 'function'
        ? mensagem.toWellFormed() : mensagem;

    const url = `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(texto)}`;

    window.open(url, '_blank', 'noopener,noreferrer');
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

        if (!validarDadosPedido(true)) return;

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
        if (!lojaAberta()) {
            atualizarFuncionamento();
            return;
        }

        rolarParaCardapio();
    });
}

/* 25. ALINHAMENTO AUTOMÁTICO */

function alinharCarrinho() {
    if (mediaCarrinho.matches) return;

    const cardapio = $('#cardapio');
    const grid = $('#grid');

    if (!cardapio || !grid) return;

    const distancia = Math.max(0, Math.round(
        grid.getBoundingClientRect().top -
        cardapio.getBoundingClientRect().top
    ));

    document.documentElement.style.setProperty(
        '--alinhamento-carrinho', `${distancia}px`
    );
}

function iniciarAlinhamento() {
    alinharCarrinho();

    window.addEventListener('resize', alinharCarrinho, { passive: true });

    document.fonts?.ready.then(alinharCarrinho);

    if (typeof ResizeObserver !== 'undefined') {
        const observador = new ResizeObserver(alinharCarrinho);

        const titulo = $('.sec-h');
        const categorias = $('.categorias-fixas');

        if (titulo) observador.observe(titulo);
        if (categorias) observador.observe(categorias);
    }
}

/* 26. CARRINHO MOBILE */

function gaveta(abrir) {
    const elemento = $('#carrinho');
    const overlay = $('#overlay');

    if (!elemento || !overlay) return;

    const aberto = abrir && mediaCarrinho.matches;
    const estavaAberto = elemento.classList.contains('aberto');

    elemento.classList.toggle('aberto', aberto);
    overlay.hidden = !aberto;

    document.body.classList.toggle('carrinho-aberto', aberto);

    $('#abrir-carrinho')?.setAttribute(
        'aria-expanded', String(aberto)
    );

    if (aberto) {
        menu(false);
        $('#fechar-carrinho')?.focus({ preventScroll: true });

    } else if (estavaAberto) {
        $('#abrir-carrinho')?.focus({ preventScroll: true });
    }

    atualizarBotaoTopo();
}

function iniciarGaveta() {
    $('#abrir-carrinho')?.addEventListener('click', () => {
        if (mediaCarrinho.matches) {
            gaveta(true);
        } else {
            $('#carrinho')?.scrollIntoView({
                behavior: comportamentoRolagem(), block: 'center'
            });
        }
    });

    $('#fechar-carrinho')?.addEventListener('click', () => gaveta(false));
    $('#overlay')?.addEventListener('click', () => gaveta(false));

    const verificarTela = evento => {
        if (!evento.matches) {
            gaveta(false);
            alinharCarrinho();
        }

        atualizarBotaoTopo();
    };

    if (typeof mediaCarrinho.addEventListener === 'function') {
        mediaCarrinho.addEventListener('change', verificarTela);
    } else {
        mediaCarrinho.addListener(verificarTela);
    }
}

/* 27. MENU MOBILE */

function menu(abrir) {
    $('#nav')?.classList.toggle('aberto', abrir);

    $('#menu-btn')?.setAttribute(
        'aria-expanded', String(abrir)
    );
}

function iniciarMenu() {
    $('#menu-btn')?.addEventListener('click', () => {
        menu(!$('#nav')?.classList.contains('aberto'));
    });

    $$('#nav a').forEach(link => {
        link.addEventListener('click', () => menu(false));
    });

    document.addEventListener('keydown', evento => {
        if (evento.key === 'Escape') {
            gaveta(false);
            menu(false);
        }
    });
}

/* 28. VOLTAR AO TOPO */

function atualizarBotaoTopo() {
    if (!botaoVoltarTopo) return;

    const aberto = mediaCarrinho.matches &&
        $('#carrinho')?.classList.contains('aberto');

    botaoVoltarTopo.hidden = window.scrollY <= 400 || aberto;
}

function iniciarBotaoTopo() {
    botaoVoltarTopo?.addEventListener('click', () => {
        window.scrollTo({
            top: 0, behavior: comportamentoRolagem()
        });
    });

    atualizarBotaoTopo();
}

/* 29. CABEÇALHO DINÂMICO */

function atualizarAlturaCabecalho() {
    if (!topo) return;

    const altura = Math.round(topo.getBoundingClientRect().height);

    document.documentElement.style.setProperty(
        '--altura-cabecalho-total', `${altura}px`
    );

    alinharCarrinho();
}

function iniciarAlturaCabecalho() {
    atualizarAlturaCabecalho();

    window.addEventListener(
        'resize', atualizarAlturaCabecalho, { passive: true }
    );

    if (topo && typeof ResizeObserver !== 'undefined') {
        const observador = new ResizeObserver(atualizarAlturaCabecalho);
        observador.observe(topo);
    }
}

/* 30. ANIMAÇÕES DE ENTRADA */

function iniciarAnimacoes() {
    const elementos = $$('.reveal');

    if (reduz || typeof IntersectionObserver === 'undefined') {
        elementos.forEach(elemento => elemento.classList.add('vis'));
        return;
    }

    const observador = new IntersectionObserver(registros => {
        registros.forEach(registro => {
            if (!registro.isIntersecting) return;

            registro.target.classList.add('vis');
            observador.unobserve(registro.target);
        });
    }, { threshold: .08 });

    elementos.forEach(elemento => {
        if (!elemento.classList.contains('vis')) {
            observador.observe(elemento);
        }
    });
}

/* 31. NAVEGAÇÃO ATIVA */

function atualizarNavegacao() {
    const links = $$('#nav a');
    let secaoAtual = 'inicio';

    const limite = (topo?.offsetHeight || 74) + 40;

    for (const link of links) {
        const secao = document.getElementById(link.hash.slice(1));

        if (secao && secao.getBoundingClientRect().top <= limite) {
            secaoAtual = secao.id;
        }
    }

    if (window.scrollY + window.innerHeight >=
        document.documentElement.scrollHeight - 5) {
        secaoAtual = 'contato';
    }

    links.forEach(link => {
        link.classList.toggle('ativo', link.hash === `#${secaoAtual}`);
    });
}

/* 32. CONTROLE DE SCROLL */

function onScroll() {
    if (ticking) return;

    ticking = true;

    requestAnimationFrame(() => {
        const posicao = window.scrollY;

        topo?.classList.toggle('rolou', posicao > 20);

        if (hero && !reduz) {
            hero.style.setProperty(
                '--sy', String(Math.min(posicao, window.innerHeight))
            );
        }

        atualizarBotaoTopo();
        atualizarNavegacao();

        ticking = false;
    });
}

/* 33. PARALLAX */

function iniciarParallax() {
    if (!hero || reduz || !matchMedia('(hover: hover)').matches) return;

    hero.addEventListener('pointermove', evento => {
        if (evento.pointerType !== 'mouse') return;

        const posicao = evento.clientX / window.innerWidth - .5;

        hero.style.setProperty('--px', posicao.toFixed(3));
    });

    hero.addEventListener('pointerleave', () => {
        hero.style.setProperty('--px', '0');
    });
}

/* 34. JANELA DE DETALHES */

function iniciarDetalhes() {
    const dialog = $('#detalhes-dialog');
    if (!dialog) return;

    $('#fechar-detalhes')?.addEventListener('click', () => dialog.close());

    dialog.addEventListener('click', evento => {
        if (evento.target !== dialog) return;

        const area = dialog.getBoundingClientRect();

        const fora =
            evento.clientX < area.left ||
            evento.clientX > area.right ||
            evento.clientY < area.top ||
            evento.clientY > area.bottom;

        if (fora) dialog.close();
    });
}

/* 35. INICIALIZAÇÃO */

function iniciarSistema() {
    topo = $('#topo');
    hero = $('#inicio');
    botaoVoltarTopo = $('#voltar-topo');

    if (!catalogo.length) {
        console.error('Catálogo de produtos não encontrado.');
        definirOculto('#erro-cardapio', false);
        return;
    }

    /* Restaurar e renderizar */

    restaurarCarrinho();
    agruparItensCompativeis();

    renderizarCardapio();
    renderizarCategorias();
    aplicarFiltro();

    /* Eventos */

    iniciarEventosCarrinho();
    iniciarWhatsApp();
    iniciarCategorias();
    iniciarBusca();
    iniciarGaveta();
    iniciarMenu();
    iniciarBotaoTopo();
    iniciarDetalhes();
    iniciarDadosPedido();

    atualizarCarrinho();

    /* Efeitos visuais */

    document.documentElement.classList.add('js');

    if (reduz) $('.orbit-fx')?.pauseAnimations?.();

    iniciarAnimacoes();
    iniciarAlturaCabecalho();
    iniciarAlinhamento();
    iniciarParallax();
    iniciarFuncionamento();

    window.addEventListener('scroll', onScroll, { passive: true });

    onScroll();

    console.info('Órbita 088 V8.6.1 — Sistema inicializado.');
}

/* 36. BOOT */

if (document.readyState === 'loading') {
    document.addEventListener(
        'DOMContentLoaded', iniciarSistema, { once: true }
    );
} else {
    iniciarSistema();
}

/* =========================================================
   FIM DO SCRIPT — ÓRBITA 088 V8.6.1
   ========================================================= */
