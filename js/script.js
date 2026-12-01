/* =========================================================
   ÓRBITA 088 — V8.3.3
   SCRIPT PRINCIPAL

   Cardápio por categorias
   Busca global
   Carrinho de compras
   Personalização dos pedidos
   Persistência local
   Integração com WhatsApp
   Animações e navegação
   ========================================================= */


/* =========================================================
   01. CONFIGURAÇÕES GERAIS
   ========================================================= */

const MODO_DEMO = true;

const WHATSAPP = '5588992581447';

const CHAVE_CARRINHO = 'orbita088-carrinho-v8';

const LIMITE_OBSERVACAO = 500;
const LIMITE_QUANTIDADE = 99;

const $ = seletor => document.querySelector(seletor);

const reduz = matchMedia(
    '(prefers-reduced-motion: reduce)'
).matches;

const mediaCarrinho = matchMedia(
    '(max-width: 1100px)'
);

const topo = $('#topo');
const hero = $('#inicio');
const botaoVoltarTopo = $('#voltar-topo');

document.documentElement.classList.add('js');

if (reduz) {
    $('.orbit-fx')?.pauseAnimations?.();
}


/* =========================================================
   02. FUNÇÕES AUXILIARES
   ========================================================= */

const formatarMoeda = valor => valor.toLocaleString(
    'pt-BR',
    {
        style: 'currency',
        currency: 'BRL'
    }
);


const esc = texto => String(texto).replace(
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


const normalizarBusca = texto => String(texto)
    .toLocaleLowerCase('pt-BR')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');


const porBase = id => CARDAPIO.find(
    produto => produto.id === id
);


function variante(produto, item) {

    if (!produto) return null;

    if (!produto.opcoes) {
        return produto;
    }

    return produto.opcoes.find(
        opcao => opcao.id === item.opcaoId
    ) || null;

}


/* =========================================================
   03. CONFIGURAÇÕES DAS OBSERVAÇÕES
   ========================================================= */

// Refrigerantes não possuem observações individuais.

const aceitaObservacao = produto => produto.id !== 300;


function exemploObservacao(produto) {

    if (produto.cat === SUCOS) {

        return 'Ex.: com açúcar ou sem açúcar';

    }

    return 'Ex.: retirar salada, mais maionese';

}


/* =========================================================
   04. ESTADO DO SISTEMA E CATEGORIAS
   ========================================================= */

const carrinho = new Map();

let proximoId = 1;
let observacaoPedido = '';


// Obtém automaticamente as categorias do cardápio.
// Não cria a categoria "Todos".

const categoriasCardapio = [

    ...new Set(

        CARDAPIO.map(
            produto => produto.cat
        ).filter(Boolean)

    )

].filter(
    categoria => normalizarBusca(categoria) !== 'todos'
);


// Define Hambúrgueres como categoria inicial.
// Caso o nome da categoria seja alterado futuramente,
// utiliza a primeira categoria disponível.

const categoriaInicial = categoriasCardapio.find(

    categoria =>
        normalizarBusca(categoria).includes('hamburguer')

) || categoriasCardapio[0] || '';


const filtro = {

    cat: categoriaInicial,

    q: ''

};


/* =========================================================
   05. PERSISTÊNCIA DO CARRINHO
   ========================================================= */

function salvarCarrinho() {

    try {

        localStorage.setItem(

            CHAVE_CARRINHO,

            JSON.stringify({

                itens: [...carrinho],

                observacaoPedido

            })

        );

    } catch (erro) {

        console.warn(
            'Não foi possível salvar o carrinho.',
            erro
        );

    }

}


function restaurarCarrinho() {

    try {

        const dados = JSON.parse(

            localStorage.getItem(CHAVE_CARRINHO) || '{}'

        ) || {};


        observacaoPedido =
            typeof dados.observacaoPedido === 'string'

                ? dados.observacaoPedido.slice(
                    0,
                    LIMITE_OBSERVACAO
                )

                : '';


        const itensSalvos = Array.isArray(dados.itens)

            ? dados.itens

            : [];


        for (const registro of itensSalvos) {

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


            const escolha = variante(produto, item);

            let grupo = '';


            if (produto.agrupado) {

                grupo = escolha?.grupo || (

                    produto.opcoes.some(

                        opcao => opcao.grupo === item.grupo

                    )

                        ? item.grupo

                        : ''

                );

            }


            const opcaoId = escolha?.id ?? (

                produto.agrupado

                    ? null

                    : (
                        produto.opcoes?.[0]?.id ??
                        produto.id
                    )

            );


            const observacao =

                aceitaObservacao(produto) &&

                typeof item.observacao === 'string'

                    ? item.observacao.slice(

                        0,

                        LIMITE_OBSERVACAO

                    )

                    : '';


            carrinho.set(id, {

                produtoId: produto.id,

                quantidade: item.quantidade,

                opcaoId,

                grupo,

                observacao

            });


            proximoId = Math.max(

                proximoId,

                id + 1

            );

        }


        if (!carrinho.size) {

            observacaoPedido = '';

        }

    } catch (erro) {

        console.warn(

            'Não foi possível restaurar o carrinho.',

            erro

        );

    }

}


/* =========================================================
   06. RENDERIZAÇÃO DO CARDÁPIO
   ========================================================= */

function renderizarCardapio() {

    $('#grid').innerHTML = CARDAPIO.map(

        (produto, indice) => {

            const precoInicial = Math.min(

                ...(produto.opcoes || [produto]).map(

                    opcao => opcao.preco

                )

            );


            const descricao = produto.desc ||

                'Imagem ilustrativa. Consulte os detalhes com a hamburgueria.';


            const termosBusca = normalizarBusca([

                produto.nome,

                produto.cat || '',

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

                    data-cat="${esc(produto.cat || '')}"

                    data-nome="${esc(termosBusca)}"

                    style="--d:${(indice % 4) * .08}s"

                    ${produto.cat !== filtro.cat ? 'hidden' : ''}

                >

                    <div class="foto">

                        <img

                            src="${esc(produto.img || IMG_PADRAO)}"

                            alt="Imagem ilustrativa de ${esc(produto.nome)}"

                            loading="lazy"

                            decoding="async"

                        >

                    </div>


                    <h3>

                        ${esc(produto.nome)}

                    </h3>


                    <p class="descricao">

                        ${esc(descricao)}

                    </p>


                    <div class="rodape-card">


                        <div class="preco">

                            ${

                                produto.opcoes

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

        }

    ).join('');

}


/* =========================================================
   07. CATEGORIAS DO CARDÁPIO

   V8.3.3:
   - Categoria Todos removida.
   - Categorias originais preservadas.
   - Hambúrgueres selecionado inicialmente.
   ========================================================= */

const icCat = {

    'Hambúrgueres': 'burger',

    'Entradas': 'bolt',

    'Sanduíches': 'layers',

    'Bebidas': 'bolt',

    'Refrigerantes': 'bolt',

    'Sucos': 'leaf',

    'Sobremesas': 'star',

    'Adicionais': 'layers',

    'Adicionais para hambúrgueres': 'layers',

    'Adicionais para sanduíches': 'layers'

};


function renderizarCategorias() {

    $('#chips').innerHTML = categoriasCardapio.map(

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


    document.querySelectorAll('#grid .card').forEach(card => {

        // Sem pesquisa:
        // exibe somente a categoria selecionada.

        // Durante a pesquisa:
        // permite buscar em todas as categorias.

        const categoriaValida =

            buscando ||

            card.dataset.cat === filtro.cat;


        const buscaValida =

            card.dataset.nome.includes(filtro.q);


        const visivel =

            categoriaValida && buscaValida;


        card.hidden = !visivel;


        if (visivel) {

            quantidadeVisivel++;

            card.classList.add('vis');

        }

    });


    // Atualiza a aparência das categorias.

    document.querySelectorAll('.chip').forEach(chip => {

        chip.setAttribute(

            'aria-pressed',

            String(

                !buscando &&

                chip.dataset.cat === filtro.cat

            )

        );

    });


    // Exibe a mensagem caso não encontre produtos.

    $('#nada').hidden = quantidadeVisivel > 0;

}


/* =========================================================
   09. ROLAGEM ATÉ O CARDÁPIO
   ========================================================= */

function rolarParaCardapio() {

    const alturaCabecalho =

        topo.getBoundingClientRect().height;


    const posicao =

        $('#cardapio').getBoundingClientRect().top +

        window.scrollY -

        alturaCabecalho -

        8;


    window.scrollTo({

        top: Math.max(0, posicao),

        behavior: reduz ? 'auto' : 'smooth'

    });

}


/* =========================================================
   10. NAVEGAÇÃO FIXA DAS CATEGORIAS
   ========================================================= */

function iniciarCategorias() {

    $('#chips').addEventListener('click', evento => {

        const botao = evento.target.closest('.chip');

        if (!botao) return;


        const barra = $('.categorias-fixas');


        const alturaCabecalho =

            topo.getBoundingClientRect().height;


        const estavaFixa = barra &&

            barra.getBoundingClientRect().top <=

                alturaCabecalho + 2;


        // Define a categoria selecionada.

        filtro.cat = botao.dataset.cat;


        // Limpa uma pesquisa anterior.

        filtro.q = '';

        $('#busca-in').value = '';


        // Atualiza os produtos exibidos.

        aplicarFiltro();


        // Mantém o botão selecionado visível
        // na barra horizontal.

        const chips = $('#chips');

        const area = chips.getBoundingClientRect();

        const posicaoBotao = botao.getBoundingClientRect();


        if (

            posicaoBotao.left < area.left ||

            posicaoBotao.right > area.right

        ) {

            chips.scrollBy({

                left:

                    posicaoBotao.left -

                    area.left -

                    (area.width - posicaoBotao.width) / 2,

                behavior: reduz ? 'auto' : 'smooth'

            });

        }


        // Retorna ao início do cardápio quando
        // a barra de categorias estiver fixa.

        if (estavaFixa) {

            rolarParaCardapio();

        }

    });

}


/* =========================================================
   11. SISTEMA DE BUSCA
   ========================================================= */

function iniciarBusca() {

    $('#busca-btn').addEventListener('click', () => {

        const caixaBusca = $('#busca');

        const abrir = caixaBusca.hidden;


        caixaBusca.hidden = !abrir;


        $('#busca-btn').setAttribute(

            'aria-expanded',

            String(abrir)

        );


        if (abrir) {

            $('#busca-in').focus();

        } else {

            $('#busca-in').value = '';

            filtro.q = '';

            aplicarFiltro();

        }

    });


    $('#busca-in').addEventListener('input', evento => {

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
   12. OPÇÕES AGRUPADAS
   REFRIGERANTES E SUCOS
   ========================================================= */

function opcoesAgrupadas(produto, item, id) {

    const grupos = [

        ...new Set(

            produto.opcoes.map(

                opcao => opcao.grupo

            )

        )

    ];


    const volumes = produto.opcoes.filter(

        opcao => opcao.grupo === item.grupo

    );


    return `

        <label class="opcao-carrinho">

            ${esc(produto.rotulo)}


            <select data-grupo-carrinho="${id}">


                <option value="">

                    Selecione

                </option>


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

                <option value="">

                    Selecione

                </option>


                ${volumes.map(opcao => `

                    <option

                        value="${opcao.id}"

                        ${opcao.id === item.opcaoId ? 'selected' : ''}

                    >

                        ${esc(opcao.volume)}

                        —

                        ${formatarMoeda(opcao.preco)}

                    </option>

                `).join('')}

            </select>

        </label>

    `;

}


/* =========================================================
   13. OPÇÕES SIMPLES DOS PRODUTOS
   ========================================================= */

function opcoesSimples(produto, item, id) {

    return `

        <label class="opcao-carrinho">

            ${esc(produto.rotulo)}


            <select data-opcao-carrinho="${id}">


                ${produto.opcoes.map(opcao => `

                    <option

                        value="${opcao.id}"

                        ${opcao.id === item.opcaoId ? 'selected' : ''}

                    >

                        ${esc(opcao.opcao)}

                        —

                        ${formatarMoeda(opcao.preco)}

                    </option>

                `).join('')}

            </select>

        </label>

    `;

}


function opcoesDoItem(produto, item, id) {

    if (!produto.opcoes) {

        return '';

    }


    return produto.agrupado

        ? opcoesAgrupadas(produto, item, id)

        : opcoesSimples(produto, item, id);

}


/* =========================================================
   14. OBSERVAÇÕES INDIVIDUAIS
   ========================================================= */

function campoObservacao(produto, item, id) {

    if (!aceitaObservacao(produto)) {

        return '';

    }


    return `

        <label class="observacao-item">

            Observações (opcional)


            <textarea

                rows="2"

                maxlength="${LIMITE_OBSERVACAO}"

                data-obs-item="${id}"

                placeholder="${esc(exemploObservacao(produto))}"

            >${esc(item.observacao)}</textarea>

        </label>

    `;

}


/* =========================================================
   15. CÁLCULO DO CARRINHO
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

            const precoCentavos =

                Math.round(escolha.preco * 100);


            totalCentavos +=

                precoCentavos * item.quantidade;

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
   16. RENDERIZAÇÃO DOS ITENS DO CARRINHO
   ========================================================= */

function renderizarItemCarrinho(id, item) {

    const produto = porBase(item.produtoId);

    if (!produto) return '';


    const escolhido = variante(produto, item);


    const subtotal = escolhido

        ? formatarMoeda(

            escolhido.preco * item.quantidade

        )

        : 'Selecione as opções';


    return `

        <li class="item" data-id="${id}">


            <img

                src="${esc(produto.img || IMG_PADRAO)}"

                alt=""

            >


            <div class="item-info">


                <b>

                    ${esc(produto.nome)}

                </b>


                ${opcoesDoItem(produto, item, id)}


                ${campoObservacao(produto, item, id)}


                <small>

                    Quantidade: ${item.quantidade}

                </small>


                <span class="vl ${escolhido ? '' : 'pendente'}">

                    ${subtotal}

                </span>

            </div>


            <div class="ctl">


                <button

                    type="button"

                    data-menos="${id}"

                    aria-label="Diminuir ${esc(produto.nome)}"

                >

                    −

                </button>


                <button

                    type="button"

                    data-mais="${id}"

                    aria-label="Aumentar ${esc(produto.nome)}"

                >

                    +

                </button>


                <button

                    type="button"

                    class="remover-item"

                    data-id="${id}"

                    aria-label="Remover ${esc(produto.nome)}"

                >

                    ${icone('trash')}

                </button>

            </div>

        </li>

    `;

}


/* =========================================================
   17. ATUALIZAÇÃO DO CARRINHO
   ========================================================= */

function atualizarCarrinho() {

    const {

        total,

        qtd,

        pendente

    } = resumoCarrinho();


    $('#itens').innerHTML = [...carrinho].map(

        ([id, item]) =>

            renderizarItemCarrinho(id, item)

    ).join('');


    // Valores.

    $('#total').textContent = formatarMoeda(total);


    $('#total').previousElementSibling.textContent =

        pendente ? 'Total parcial:' : 'Total:';


    // Contadores.

    $('#badge').textContent = qtd;

    $('#cnt').textContent = qtd;


    // Estado do carrinho.

    $('#vazio').hidden = qtd > 0;

    $('#observacoes-gerais').hidden = qtd === 0;

    $('#obs-pedido').value = observacaoPedido;

    $('#limpar').disabled = qtd === 0;


    // Finalização.

    const botaoFinalizar = $('#finalizar');


    botaoFinalizar.disabled =

        MODO_DEMO ||

        qtd === 0 ||

        pendente;


    botaoFinalizar.setAttribute(

        'aria-disabled',

        String(botaoFinalizar.disabled)

    );


    // Aviso de demonstração.

    const mensagemDemo = $('#demo');


    mensagemDemo.hidden =

        !MODO_DEMO && !pendente;


    mensagemDemo.textContent = pendente

        ? 'Selecione todas as opções das bebidas para concluir.' +

            (MODO_DEMO ? ' Modo demonstração.' : '')

        : 'Modo demonstração: pedidos reais ainda não são enviados.';


    salvarCarrinho();

}


/* =========================================================
   18. ANIMAÇÃO DOS CONTADORES
   ========================================================= */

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
   19. ADICIONAR PRODUTOS
   ========================================================= */

function adicionar(produtoId) {

    const produto = porBase(produtoId);

    if (!produto) return;


    carrinho.set(proximoId++, {

        produtoId,

        quantidade: 1,

        opcaoId: produto.agrupado

            ? null

            : (produto.opcoes?.[0]?.id ?? produto.id),

        grupo: '',

        observacao: ''

    });


    atualizarComFeedback();

}


/* =========================================================
   20. ALTERAR QUANTIDADE
   ========================================================= */

function mudar(id, delta) {

    const item = carrinho.get(id);

    if (!item) return;


    const quantidade = Math.min(

        LIMITE_QUANTIDADE,

        item.quantidade + delta

    );


    if (quantidade > 0) {

        item.quantidade = quantidade;

    } else {

        carrinho.delete(id);

    }


    if (!carrinho.size) {

        observacaoPedido = '';

    }


    atualizarComFeedback();

}


/* =========================================================
   21. REMOVER E LIMPAR PRODUTOS
   ========================================================= */

function remover(id) {

    carrinho.delete(id);


    if (!carrinho.size) {

        observacaoPedido = '';

    }


    atualizarComFeedback();

}


function limparCarrinho() {

    carrinho.clear();

    observacaoPedido = '';

    atualizarComFeedback();

}


/* =========================================================
   22. ALTERAR MARCA, SABOR E TAMANHO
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


    // Alteração de marca ou sabor.

    if (grupo) {

        const grupoValido =

            !grupo.value ||

            produto.opcoes.some(

                opcao => opcao.grupo === grupo.value

            );


        if (!grupoValido) return;


        item.grupo = grupo.value;

        item.opcaoId = null;

    } else {

        // Alteração de tamanho ou porção.

        const opcao = produto.opcoes.find(

            opcao =>

                opcao.id === Number(select.value) &&

                (

                    !produto.agrupado ||

                    opcao.grupo === item.grupo

                )

        );


        if (!opcao && !produto.agrupado) {

            return;

        }


        item.opcaoId = opcao?.id ?? null;

    }


    atualizarCarrinho();

    pulsar($('#total'));


    // Preserva o foco após atualizar o carrinho.

    const atributo = grupo

        ? 'data-grupo-carrinho'

        : 'data-opcao-carrinho';


    $(`[${atributo}="${id}"]`)?.focus({

        preventScroll: true

    });

}


/* =========================================================
   23. OBSERVAÇÕES INDIVIDUAIS
   ========================================================= */

function alterarObservacao(evento) {

    const campo = evento.target.closest(

        '[data-obs-item]'

    );


    if (!campo) return;


    const id = Number(campo.dataset.obsItem);

    const item = carrinho.get(id);


    if (!item) return;


    const produto = porBase(item.produtoId);


    if (!produto || !aceitaObservacao(produto)) {

        return;

    }


    item.observacao = campo.value.slice(

        0,

        LIMITE_OBSERVACAO

    );


    salvarCarrinho();

}


/* =========================================================
   24. OBSERVAÇÕES GERAIS
   ========================================================= */

function alterarObservacaoGeral(evento) {

    observacaoPedido = evento.target.value.slice(

        0,

        LIMITE_OBSERVACAO

    );


    salvarCarrinho();

}


/* =========================================================
   25. NOTIFICAÇÕES COM O MASCOTE ORBI
   ========================================================= */

function aviso(mensagem) {

    const toast = $('#toast');


    $('#toast-txt').textContent = mensagem;


    toast.classList.remove('on');

    void toast.offsetWidth;

    toast.classList.add('on');


    clearTimeout(aviso.timer);


    aviso.timer = setTimeout(

        () => toast.classList.remove('on'),

        1500

    );

}


/* =========================================================
   26. FEEDBACK AO ADICIONAR PRODUTOS
   ========================================================= */

function feedbackAdd(botao) {

    botao.classList.add('ok');


    const texto = [...botao.childNodes].find(

        elemento =>

            elemento.nodeType === Node.TEXT_NODE &&

            elemento.textContent.trim().length > 0

    );


    if (texto) {

        texto.textContent = ' ✓ Adicionado';

    }


    clearTimeout(botao.feedbackTimer);


    botao.feedbackTimer = setTimeout(() => {

        botao.classList.remove('ok');


        if (texto) {

            texto.textContent = ' Adicionar';

        }

    }, 1100);


    aviso('Missão cumprida! Produto adicionado.');


    if (!reduz) {

        animarProduto(botao);

    }

}


/* =========================================================
   27. ANIMAÇÃO DO PRODUTO ATÉ O CARRINHO
   ========================================================= */

function animarProduto(botao) {

    const origem =

        botao.getBoundingClientRect();


    const destino =

        $('#abrir-carrinho').getBoundingClientRect();


    const ponto = document.createElement('i');

    ponto.className = 'fly';

    document.body.appendChild(ponto);


    if (typeof ponto.animate !== 'function') {

        ponto.remove();

        return;

    }


    const x0 = origem.left + origem.width / 2;

    const y0 = origem.top + origem.height / 2;

    const x1 = destino.left + destino.width / 2;

    const y1 = destino.top + destino.height / 2;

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


    animacao.oncancel = () => {

        ponto.remove();

    };

}


/* =========================================================
   28. EVENTOS DO CARRINHO
   ========================================================= */

function iniciarEventosCarrinho() {

    document.addEventListener('click', evento => {

        const botao = evento.target.closest('button');

        if (!botao) return;


        // Adicionar.

        if (botao.classList.contains('adicionar-carrinho')) {

            adicionar(Number(botao.dataset.id));

            feedbackAdd(botao);

            return;

        }


        // Remover.

        if (botao.classList.contains('remover-item')) {

            remover(Number(botao.dataset.id));

            return;

        }


        // Aumentar quantidade.

        if (botao.dataset.mais) {

            mudar(Number(botao.dataset.mais), 1);

            return;

        }


        // Diminuir quantidade.

        if (botao.dataset.menos) {

            mudar(Number(botao.dataset.menos), -1);

        }

    });


    $('#limpar').addEventListener(

        'click',

        limparCarrinho

    );


    $('#itens').addEventListener(

        'change',

        alterarOpcao

    );


    $('#itens').addEventListener(

        'input',

        alterarObservacao

    );


    $('#obs-pedido').addEventListener(

        'input',

        alterarObservacaoGeral

    );

}


/* =========================================================
   29. GERAR MENSAGEM DO WHATSAPP
   ========================================================= */

function mensagemPedido() {

    const {

        total,

        qtd,

        pendente

    } = resumoCarrinho();


    if (!qtd || pendente) return null;


    const linhas = [...carrinho.values()].map(item => {

        const produto = porBase(item.produtoId);

        const escolha = variante(produto, item);


        const detalhe = produto.opcoes

            ? ` (${escolha.opcao})`

            : '';


        const subtotal = formatarMoeda(

            escolha.preco * item.quantidade

        );


        let linha =

            `${item.quantidade}x ${produto.nome}${detalhe} - ${subtotal}`;


        if (

            aceitaObservacao(produto) &&

            item.observacao.trim()

        ) {

            linha += '\n  Obs.: ' +

                item.observacao.trim();

        }


        return linha;

    });


    const mensagem = [

        'Olá! Quero fazer um pedido:',

        '',

        ...linhas

    ];


    if (observacaoPedido.trim()) {

        mensagem.push(

            '',

            `Observações gerais: ${observacaoPedido.trim()}`

        );

    }


    mensagem.push(

        '',

        `Total: ${formatarMoeda(total)}`

    );


    const possuiObservacoes =

        [...carrinho.values()].some(

            item => item.observacao.trim()

        ) ||

        observacaoPedido.trim();


    if (possuiObservacoes) {

        mensagem.push(

            '',

            'Adicionais solicitados nas observações sujeitos à confirmação.'

        );

    }


    return mensagem.join('\n');

}


/* =========================================================
   30. WHATSAPP E FINALIZAÇÃO
   ========================================================= */

function iniciarWhatsApp() {

    $('#finalizar').addEventListener('click', () => {

        if (MODO_DEMO) return;


        const mensagem = mensagemPedido();

        if (!mensagem) return;


        const url =

            `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(mensagem)}`;


        window.open(

            url,

            '_blank',

            'noopener'

        );

    });


    $('#pedir-hero').addEventListener('click', () => {

        if (MODO_DEMO) {

            aviso(

                'Modo demonstração: pedidos reais ainda não são enviados.'

            );

            return;

        }


        const mensagem =

            'Olá! Gostaria de fazer um pedido na Órbita 088.';


        window.open(

            `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(mensagem)}`,

            '_blank',

            'noopener'

        );

    });

}


/* =========================================================
   31. BOTÃO FLUTUANTE VOLTAR AO TOPO
   ========================================================= */

function atualizarBotaoTopo() {

    if (!botaoVoltarTopo) return;


    const carrinhoAberto =

        mediaCarrinho.matches &&

        $('#carrinho').classList.contains('aberto');


    const exibir =

        window.scrollY > 400 &&

        !carrinhoAberto;


    botaoVoltarTopo.hidden = !exibir;

}


function iniciarBotaoTopo() {

    if (!botaoVoltarTopo) return;


    botaoVoltarTopo.addEventListener('click', () => {

        window.scrollTo({

            top: 0,

            left: 0,

            behavior: reduz ? 'auto' : 'smooth'

        });

    });


    atualizarBotaoTopo();

}


/* =========================================================
   32. GAVETA DO CARRINHO MOBILE
   ========================================================= */

function gaveta(abrir) {

    const aberto = abrir && mediaCarrinho.matches;


    $('#carrinho').classList.toggle(

        'aberto',

        aberto

    );


    $('#overlay').hidden = !aberto;


    $('#abrir-carrinho').setAttribute(

        'aria-expanded',

        String(aberto)

    );


    atualizarBotaoTopo();

}


function iniciarGaveta() {

    $('#abrir-carrinho').addEventListener('click', () => {

        if (mediaCarrinho.matches) {

            gaveta(true);

        } else {

            $('#carrinho').scrollIntoView({

                behavior: reduz ? 'auto' : 'smooth',

                block: 'center'

            });

        }

    });


    $('#fechar-carrinho').addEventListener(

        'click',

        () => gaveta(false)

    );


    $('#overlay').addEventListener(

        'click',

        () => gaveta(false)

    );


    const verificarTela = evento => {

        if (!evento.matches) {

            gaveta(false);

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
   33. MENU MOBILE
   ========================================================= */

function menu(abrir) {

    $('#nav').classList.toggle(

        'aberto',

        abrir

    );


    $('#menu-btn').setAttribute(

        'aria-expanded',

        String(abrir)

    );

}


function iniciarMenu() {

    $('#menu-btn').addEventListener('click', () => {

        const aberto =

            $('#nav').classList.contains('aberto');


        menu(!aberto);

    });


    $('#nav').addEventListener('click', evento => {

        if (evento.target.closest('a')) {

            menu(false);

        }

    });


    document.addEventListener('keydown', evento => {

        if (evento.key === 'Escape') {

            gaveta(false);

            menu(false);

        }

    });

}


/* =========================================================
   34. ANIMAÇÕES DURANTE A ROLAGEM
   ========================================================= */

function iniciarAnimacoes() {

    const elementos =

        document.querySelectorAll('.reveal');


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

            threshold: 0.12

        }

    );


    elementos.forEach(elemento => {

        if (!elemento.classList.contains('vis')) {

            observador.observe(elemento);

        }

    });

}


/* =========================================================
   35. LINK ATIVO DO MENU
   ========================================================= */

function iniciarNavegacaoAtiva() {

    if (typeof IntersectionObserver === 'undefined') {

        return;

    }


    const links = [

        ...document.querySelectorAll('.nav a')

    ];


    const observador = new IntersectionObserver(

        registros => {

            registros.forEach(registro => {

                if (!registro.isIntersecting) return;


                links.forEach(link => {

                    link.classList.toggle(

                        'ativo',

                        link.hash === '#' + registro.target.id

                    );

                });

            });

        },

        {

            rootMargin: '-45% 0px -50% 0px'

        }

    );


    const secoes = [

        'inicio',

        'cardapio',

        'sobre',

        'contato'

    ];


    secoes.forEach(id => {

        const secao = document.getElementById(id);


        if (secao) {

            observador.observe(secao);

        }

    });

}


/* =========================================================
   36. ALTURA DINÂMICA DO CABEÇALHO
   ========================================================= */

function atualizarAlturaCabecalho() {

    const altura =

        topo.getBoundingClientRect().height;


    document.documentElement.style.setProperty(

        '--altura-cabecalho',

        `${altura}px`

    );

}


function iniciarAlturaCabecalho() {

    if (typeof ResizeObserver !== 'undefined') {

        const observador = new ResizeObserver(

            atualizarAlturaCabecalho

        );


        observador.observe(topo);

    } else {

        window.addEventListener(

            'resize',

            atualizarAlturaCabecalho

        );

    }


    atualizarAlturaCabecalho();

}


/* =========================================================
   37. CONTROLE PRINCIPAL DA ROLAGEM
   ========================================================= */

let ticking = false;


function onScroll() {

    if (ticking) return;


    ticking = true;


    requestAnimationFrame(() => {

        const posicao = window.scrollY;


        // Aparência do cabeçalho.

        topo.classList.toggle(

            'rolou',

            posicao > 20

        );


        // Efeito de profundidade do Hero.

        if (!reduz && posicao < innerHeight) {

            hero.style.setProperty(

                '--sy',

                posicao

            );

        }


        // Botão flutuante.

        atualizarBotaoTopo();


        ticking = false;

    });

}


/* =========================================================
   38. EFEITO PARALLAX
   ========================================================= */

function iniciarParallax() {

    if (

        reduz ||

        !matchMedia('(hover: hover)').matches

    ) {

        return;

    }


    hero.addEventListener('pointermove', evento => {

        const posicao =

            (evento.clientX / innerWidth - .5).toFixed(3);


        hero.style.setProperty(

            '--px',

            posicao

        );

    });

}


/* =========================================================
   39. INICIALIZAÇÃO DO SISTEMA
   ========================================================= */

function iniciarSistema() {

    // Botão flutuante.

    iniciarBotaoTopo();


    // Recupera o carrinho.

    restaurarCarrinho();


    // Renderiza os produtos e categorias.

    renderizarCardapio();

    renderizarCategorias();


    // V8.3.3:
    // exibe somente a categoria inicial.

    aplicarFiltro();


    // Atualiza o carrinho.

    atualizarCarrinho();


    // Funcionalidades principais.

    iniciarCategorias();

    iniciarBusca();

    iniciarEventosCarrinho();

    iniciarWhatsApp();

    iniciarGaveta();

    iniciarMenu();


    // Elementos visuais.

    iniciarAnimacoes();

    iniciarNavegacaoAtiva();

    iniciarAlturaCabecalho();

    iniciarParallax();


    // Acompanhamento da rolagem.

    window.addEventListener(

        'scroll',

        onScroll,

        { passive: true }

    );


    onScroll();

}


// Aguarda o carregamento da estrutura HTML.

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
   FIM DO SCRIPT — ÓRBITA 088 V8.3.3
   ========================================================= */