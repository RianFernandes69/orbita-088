/* =========================================================
   ÓRBITA 088 — SCRIPT V8.2
   Funcionalidades, carrinho, filtros e animações
   ========================================================= */


/* =========================================================
   01. CONFIGURAÇÕES GERAIS
   ========================================================= */

document.documentElement.classList.add('js');

const MODO_DEMO = true;
const WHATSAPP = '5588992581447';

const $ = (s) => document.querySelector(s);

const reduz = matchMedia(
    '(prefers-reduced-motion:reduce)'
).matches;

if (reduz) {
    document.querySelector('.orbit-fx')?.pauseAnimations();
}


/* =========================================================
   02. FUNÇÕES AUXILIARES
   ========================================================= */

const formatarMoeda = (v) => v.toLocaleString(
    'pt-BR',
    {
        style: 'currency',
        currency: 'BRL'
    }
);


const esc = (t) => String(t).replace(
    /[&<>"']/g,
    (c) => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    }[c])
);


const icone = (n) => `
    <svg class="ic" aria-hidden="true">
        <use href="#i-${n}"/>
    </svg>
`;


/* =========================================================
   03. CONFIGURAÇÕES DO CARRINHO
   ========================================================= */

const CHAVE_CARRINHO = 'orbita088-carrinho-v8';

const carrinho = new Map();

const porBase = id => CARDAPIO.find(
    p => p.id === id
);


const variante = (produto, item) => {

    if (!produto.opcoes) {
        return produto;
    }

    return produto.opcoes.find(
        o => o.id === item.opcaoId
    ) || null;

};


// Refrigerantes não possuem caixa de observações.

const aceitaObservacao = p => p.id !== 300;


// Exemplos personalizados conforme a categoria.

const exemploObservacao = p => {

    if (p.cat === SUCOS) {
        return 'Ex.: com açúcar ou sem açúcar';
    }

    return 'Ex.: retirar salada, mais maionese';

};


let proximoId = 1;

let observacaoPedido = '';


/* =========================================================
   04. PERSISTÊNCIA DO CARRINHO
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

    } catch (_) {}

}


function restaurarCarrinho() {

    try {

        const dados = JSON.parse(
            localStorage.getItem(CHAVE_CARRINHO) || '{}'
        );


        observacaoPedido =
            typeof dados.observacaoPedido === 'string'
                ? dados.observacaoPedido.slice(0, 500)
                : '';


        for (const [id, item] of dados.itens || []) {

            const p = porBase(item.produtoId);


            if (
                !p ||
                !Number.isSafeInteger(id) ||
                id < 1 ||
                !Number.isSafeInteger(item.quantidade) ||
                item.quantidade < 1 ||
                item.quantidade > 99
            ) {
                continue;
            }


            const escolha = variante(p, item);


            const grupo = p.agrupado

                ? (
                    escolha?.grupo ||

                    (
                        p.opcoes.some(
                            o => o.grupo === item.grupo
                        )

                            ? item.grupo

                            : ''
                    )
                )

                : '';


            carrinho.set(id, {

                produtoId: p.id,

                quantidade: item.quantidade,

                opcaoId: escolha?.id ?? null,

                grupo,

                observacao:

                    aceitaObservacao(p) &&

                    typeof item.observacao === 'string'

                        ? item.observacao.slice(0, 500)

                        : ''

            });


            proximoId = Math.max(
                proximoId,
                id + 1
            );

        }

    } catch (_) {}

}


restaurarCarrinho();


/* =========================================================
   05. NORMALIZAÇÃO DA BUSCA
   ========================================================= */

const normalizarBusca = t => String(t)

    .toLocaleLowerCase('pt-BR')

    .normalize('NFD')

    .replace(/[\u0300-\u036f]/g, '');


/* =========================================================
   06. RENDERIZAÇÃO DO CARDÁPIO
   ========================================================= */

$('#grid').innerHTML = CARDAPIO.map((p, i) => {

    const precoInicial = Math.min(

        ...(p.opcoes || [p]).map(
            o => o.preco
        )

    );


    const descricao = p.desc ||

        'Imagem ilustrativa. Consulte os detalhes com a hamburgueria.';


    return `

        <article

            class="card reveal"

            data-cat="${esc(p.cat || '')}"

            data-nome="${esc(

                normalizarBusca([

                    p.nome,

                    ...(p.opcoes || []).map(
                        o => o.opcao
                    )

                ].join(' '))

            )}"

            style="--d:${(i % 4) * .08}s"

        >

            <div class="foto">

                <img

                    src="${esc(p.img || IMG_PADRAO)}"

                    alt="Imagem ilustrativa de ${esc(p.nome)}"

                    loading="lazy"

                    decoding="async"

                >

            </div>


            <h3>${esc(p.nome)}</h3>


            <p class="descricao">

                ${esc(descricao)}

            </p>


            <div class="rodape-card">


                <div class="preco">

                    ${
                        p.opcoes

                            ? '<small>A partir de </small>'

                            : ''
                    }

                    ${formatarMoeda(precoInicial)}

                </div>


                <button

                    type="button"

                    class="adicionar-carrinho"

                    data-id="${p.id}"

                    aria-label="Adicionar ${esc(p.nome)} ao carrinho"

                >

                    ${icone('cart')}

                    Adicionar

                </button>


            </div>


        </article>

    `;

}).join('');


/* =========================================================
   07. CATEGORIAS DO CARDÁPIO
   ========================================================= */

const cats = [

    ...new Set(

        CARDAPIO.map(
            p => p.cat
        ).filter(Boolean)

    )

];


const icCat = {

    'Todos': 'star',

    'Hambúrgueres': 'burger',

    'Entradas': 'bolt',

    'Sanduíches': 'layers',

    'Bebidas': 'bolt',

    'Sucos': 'leaf',

    'Sobremesas': 'star',

    'Adicionais para hambúrgueres': 'layers',

    'Adicionais para sanduíches': 'layers'

};


let filtro = {

    cat: 'Todos',

    q: ''

};


$('#chips').innerHTML = cats.length > 1

    ? ['Todos', ...cats].map(c => `

        <button

            class="chip"

            data-cat="${esc(c)}"

            aria-pressed="${c === 'Todos'}"

        >

            ${icone(icCat[c] || 'burger')}

            ${esc(c)}

        </button>

    `).join('')

    : '';


/* =========================================================
   08. FILTROS DO CARDÁPIO
   ========================================================= */

function aplicarFiltro() {

    let n = 0;


    document.querySelectorAll('.card').forEach(c => {

        const ok = (

            filtro.cat === 'Todos' ||

            c.dataset.cat === filtro.cat

        ) && c.dataset.nome.includes(filtro.q);


        c.hidden = !ok;


        if (ok) {

            n++;

            c.classList.add('vis');

        }

    });


    $('#nada').hidden = n > 0;

}


/* =========================================================
   09. NAVEGAÇÃO FIXA DAS CATEGORIAS
   ========================================================= */

$('#chips').addEventListener('click', e => {

    const b = e.target.closest('.chip');


    if (!b) {
        return;
    }


    filtro.cat = b.dataset.cat;


    document.querySelectorAll('.chip').forEach(c => {

        c.setAttribute(
            'aria-pressed',
            c === b
        );

    });


    aplicarFiltro();


    const barra = $('.categorias-fixas');

    const limite = $('#topo').getBoundingClientRect().height;


    if (

        barra.getBoundingClientRect().top <= limite + 2

    ) {

        const y =

            $('#cardapio').getBoundingClientRect().top +

            scrollY -

            limite -

            8;


        window.scrollTo({

            top: Math.max(0, y),

            behavior: reduz ? 'auto' : 'smooth'

        });

    }

});


/* =========================================================
   10. SISTEMA DE BUSCA
   ========================================================= */

$('#busca-btn').addEventListener('click', () => {

    const box = $('#busca');

    const abrir = box.hidden;


    box.hidden = !abrir;


    $('#busca-btn').setAttribute(

        'aria-expanded',

        abrir

    );


    if (abrir) {

        $('#busca-in').focus();

    } else {

        $('#busca-in').value = '';

        filtro.q = '';

        aplicarFiltro();

    }

});


$('#busca-in').addEventListener('input', e => {

    filtro.q = normalizarBusca(

        e.target.value.trim()

    );


    aplicarFiltro();


    if (filtro.q) {

        $('#cardapio').scrollIntoView({

            behavior: reduz ? 'auto' : 'smooth'

        });

    }

});


/* =========================================================
   11. ANIMAÇÃO DE PULSO
   ========================================================= */

function pulsar(el) {

    el.classList.remove('pulso');

    void el.offsetWidth;

    el.classList.add('pulso');

}


/* =========================================================
   12. OPÇÕES DOS PRODUTOS NO CARRINHO
   ========================================================= */

function opcoesDoItem(p, item, id) {

    if (!p.opcoes) {

        return '';

    }


    /* -----------------------------------------------------
       Refrigerantes e sucos agrupados
       ----------------------------------------------------- */

    if (p.agrupado) {

        const grupos = [

            ...new Set(

                p.opcoes.map(o => o.grupo)

            )

        ];


        const volumes = p.opcoes.filter(

            o => o.grupo === item.grupo

        );


        return `

            <label class="opcao-carrinho">

                ${esc(p.rotulo)}


                <select data-grupo-carrinho="${id}">


                    <option value="">

                        Selecione

                    </option>


                    ${grupos.map(g => `

                        <option

                            value="${esc(g)}"

                            ${g === item.grupo ? 'selected' : ''}

                        >

                            ${esc(g)}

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


                    ${volumes.map(o => `

                        <option

                            value="${o.id}"

                            ${o.id === item.opcaoId ? 'selected' : ''}

                        >

                            ${esc(o.volume)}

                            —

                            ${formatarMoeda(o.preco)}

                        </option>

                    `).join('')}


                </select>


            </label>

        `;

    }


    /* -----------------------------------------------------
       Porções, sanduíches e demais variações
       ----------------------------------------------------- */

    return `

        <label class="opcao-carrinho">

            ${esc(p.rotulo)}


            <select data-opcao-carrinho="${id}">


                ${p.opcoes.map(o => `

                    <option

                        value="${o.id}"

                        ${o.id === item.opcaoId ? 'selected' : ''}

                    >

                        ${esc(o.opcao)}

                        —

                        ${formatarMoeda(o.preco)}

                    </option>

                `).join('')}


            </select>


        </label>

    `;

}


/* =========================================================
   13. CÁLCULO DO CARRINHO
   ========================================================= */

function resumoCarrinho() {

    let total = 0;

    let qtd = 0;

    let pendente = false;


    for (const item of carrinho.values()) {

        const p = porBase(item.produtoId);

        const escolha = variante(p, item);


        qtd += item.quantidade;


        if (escolha) {

            total += escolha.preco * item.quantidade;

        } else {

            pendente = true;

        }

    }


    return {

        total,

        qtd,

        pendente

    };

}


/* =========================================================
   14. RENDERIZAÇÃO DO CARRINHO
   ========================================================= */

function atualizarCarrinho() {

    const {

        total,

        qtd,

        pendente

    } = resumoCarrinho();


    $('#itens').innerHTML = [...carrinho].map(

        ([id, item]) => {


            const p = porBase(item.produtoId);

            const escolhido = variante(p, item);


            return `

                <li class="item" data-id="${id}">


                    <img

                        src="${esc(p.img || IMG_PADRAO)}"

                        alt=""

                    >


                    <div class="item-info">


                        <b>${esc(p.nome)}</b>


                        ${opcoesDoItem(p, item, id)}


                        ${

                            aceitaObservacao(p)

                                ? `

                                    <label class="observacao-item">

                                        Observações (opcional)


                                        <textarea

                                            rows="2"

                                            maxlength="500"

                                            data-obs-item="${id}"

                                            placeholder="${esc(

                                                exemploObservacao(p)

                                            )}"

                                        >${esc(item.observacao)}</textarea>


                                    </label>

                                `

                                : ''

                        }


                        <small>

                            Quantidade: ${item.quantidade}

                        </small>


                        <span

                            class="vl ${escolhido ? '' : 'pendente'}"

                        >

                            ${

                                escolhido

                                    ? formatarMoeda(

                                        escolhido.preco *

                                        item.quantidade

                                    )

                                    : 'Selecione as opções'

                            }

                        </span>


                    </div>


                    <div class="ctl">


                        <button

                            data-menos="${id}"

                            aria-label="Diminuir ${esc(p.nome)}"

                        >

                            −

                        </button>


                        <button

                            data-mais="${id}"

                            aria-label="Aumentar ${esc(p.nome)}"

                        >

                            +

                        </button>


                        <button

                            class="remover-item"

                            data-id="${id}"

                            aria-label="Remover ${esc(p.nome)}"

                        >

                            ${icone('trash')}

                        </button>


                    </div>


                </li>

            `;

        }

    ).join('');


    /* Atualizar valores */

    $('#total').textContent = formatarMoeda(total);


    $('#total').previousElementSibling.textContent =

        pendente

            ? 'Total parcial:'

            : 'Total:';


    /* Atualizar quantidade */

    $('#badge').textContent = qtd;

    $('#cnt').textContent = qtd;


    /* Estado do carrinho */

    $('#vazio').hidden = qtd > 0;

    $('#observacoes-gerais').hidden = qtd === 0;

    $('#obs-pedido').value = observacaoPedido;

    $('#limpar').disabled = qtd === 0;


    /* Botão do WhatsApp */

    const wa = $('#finalizar');


    wa.disabled =

        MODO_DEMO ||

        qtd === 0 ||

        pendente;


    wa.setAttribute(

        'aria-disabled',

        String(wa.disabled)

    );


    /* Mensagem de demonstração */

    $('#demo').hidden =

        !MODO_DEMO && !pendente;


    $('#demo').textContent = pendente

        ? 'Selecione todas as opções das bebidas para concluir.' +

            (MODO_DEMO ? ' Modo demonstração.' : '')

        : 'Modo demonstração: pedidos reais ainda não são enviados.';


    salvarCarrinho();

}


/* =========================================================
   15. ADICIONAR PRODUTOS
   ========================================================= */

function adicionar(produtoId) {

    const p = porBase(produtoId);


    if (!p) {

        return;

    }


    carrinho.set(proximoId++, {

        produtoId,

        quantidade: 1,

        opcaoId: p.agrupado

            ? null

            : (p.opcoes?.[0].id ?? p.id),

        grupo: '',

        observacao: ''

    });


    atualizarCarrinho();

    pulsar($('#badge'));

    pulsar($('#total'));

}


/* =========================================================
   16. ALTERAR QUANTIDADE
   ========================================================= */

function mudar(id, delta) {

    const item = carrinho.get(id);


    if (!item) {

        return;

    }


    const quantidade = Math.min(

        99,

        item.quantidade + delta

    );


    if (quantidade > 0) {

        carrinho.set(id, {

            ...item,

            quantidade

        });

    } else {

        carrinho.delete(id);

    }


    if (!carrinho.size) {

        observacaoPedido = '';

    }


    atualizarCarrinho();

    pulsar($('#badge'));

    pulsar($('#total'));

}


/* =========================================================
   17. REMOVER PRODUTOS
   ========================================================= */

function remover(id) {

    carrinho.delete(id);


    if (!carrinho.size) {

        observacaoPedido = '';

    }


    atualizarCarrinho();

    pulsar($('#total'));

}


/* =========================================================
   18. ALTERAR SABORES, MARCAS E TAMANHOS
   ========================================================= */

$('#itens').addEventListener('change', e => {

    const grupo = e.target.closest(

        '[data-grupo-carrinho]'

    );


    const select = e.target.closest(

        '[data-opcao-carrinho]'

    );


    if (!grupo && !select) {

        return;

    }


    const id = Number(

        grupo

            ? grupo.dataset.grupoCarrinho

            : select.dataset.opcaoCarrinho

    );


    const item = carrinho.get(id);


    if (!item) {

        return;

    }


    const p = porBase(item.produtoId);


    /* Alteração de sabor ou marca */

    if (grupo) {


        if (

            grupo.value &&

            !p.opcoes.some(

                o => o.grupo === grupo.value

            )

        ) {

            return;

        }


        item.grupo = grupo.value;

        item.opcaoId = null;


    } else {


        /* Alteração de volume ou tamanho */

        const opcao = p.opcoes.find(

            o =>

                o.id === Number(select.value) &&

                (

                    !p.agrupado ||

                    o.grupo === item.grupo

                )

        );


        if (!opcao && !p.agrupado) {

            return;

        }


        item.opcaoId = opcao?.id ?? null;

    }


    atualizarCarrinho();

    pulsar($('#total'));


    /* Preservar foco após atualizar a interface */

    const atributo = grupo

        ? 'data-grupo-carrinho'

        : 'data-opcao-carrinho';


    $(`[${atributo}="${id}"]`)?.focus({

        preventScroll: true

    });

});


/* =========================================================
   19. OBSERVAÇÕES INDIVIDUAIS
   ========================================================= */

$('#itens').addEventListener('input', e => {

    const campo = e.target.closest(

        '[data-obs-item]'

    );


    if (!campo) {

        return;

    }


    const item = carrinho.get(

        Number(campo.dataset.obsItem)

    );


    if (

        !item ||

        !aceitaObservacao(

            porBase(item.produtoId)

        )

    ) {

        return;

    }


    item.observacao = campo.value.slice(

        0,

        500

    );


    salvarCarrinho();

});


/* =========================================================
   20. OBSERVAÇÕES GERAIS DO PEDIDO
   ========================================================= */

$('#obs-pedido').addEventListener('input', e => {

    observacaoPedido = e.target.value.slice(

        0,

        500

    );


    salvarCarrinho();

});


/* =========================================================
   21. NOTIFICAÇÕES COM O MASCOTE ORBI
   ========================================================= */

function aviso(msg) {

    const t = $('#toast');


    $('#toast-txt').textContent = msg;


    t.classList.remove('on');

    void t.offsetWidth;

    t.classList.add('on');


    clearTimeout(aviso.t);


    aviso.t = setTimeout(

        () => t.classList.remove('on'),

        1500

    );

}


/* =========================================================
   22. ANIMAÇÃO AO ADICIONAR PRODUTOS
   ========================================================= */

function feedbackAdd(btn) {

    btn.classList.add('ok');


    const texto = [...btn.childNodes].find(

        n => n.nodeType === Node.TEXT_NODE

    );


    if (texto) {

        texto.textContent = '✓ Adicionado';

    }


    setTimeout(() => {

        btn.classList.remove('ok');


        if (texto) {

            texto.textContent = 'Adicionar';

        }

    }, 1100);


    aviso('Missão cumprida! Produto adicionado.');


    if (reduz) {

        return;

    }


    const a = btn.getBoundingClientRect();


    const c = $('#abrir-carrinho').getBoundingClientRect();


    const dot = document.createElement('i');


    dot.className = 'fly';


    document.body.appendChild(dot);


    const x0 = a.left + a.width / 2;

    const y0 = a.top + a.height / 2;

    const x1 = c.left + c.width / 2;

    const y1 = c.top + c.height / 2;


    dot.animate(

        [

            {

                transform:

                    `translate(${x0}px,${y0}px)`

            },

            {

                transform:

                    `translate(${(x0 + x1) / 2}px,${Math.min(y0, y1) - 80}px) scale(1.2)`,

                offset: .5

            },

            {

                transform:

                    `translate(${x1}px,${y1}px) scale(.3)`,

                opacity: .4

            }

        ],

        {

            duration: 650,

            easing: 'cubic-bezier(.5,0,.3,1)'

        }

    ).onfinish = () => {

        dot.remove();

        pulsar($('#badge'));

    };

}


/* =========================================================
   23. EVENTOS DOS BOTÕES
   ========================================================= */

document.addEventListener('click', e => {

    const b = e.target.closest('button');


    if (!b) {

        return;

    }


    /* Adicionar produto */

    if (b.classList.contains('adicionar-carrinho')) {

        adicionar(+b.dataset.id);

        feedbackAdd(b);

    }


    /* Remover produto */

    else if (b.classList.contains('remover-item')) {

        remover(+b.dataset.id);

    }


    /* Aumentar quantidade */

    else if (b.dataset.mais) {

        mudar(+b.dataset.mais, 1);

    }


    /* Diminuir quantidade */

    else if (b.dataset.menos) {

        if (

            carrinho.get(+b.dataset.menos)?.quantidade === 1

        ) {

            remover(+b.dataset.menos);

        } else {

            mudar(+b.dataset.menos, -1);

        }

    }

});


/* =========================================================
   24. LIMPAR CARRINHO
   ========================================================= */

$('#limpar').classList.add('limpar-carrinho');


document.querySelector(

    '.limpar-carrinho'

).addEventListener('click', () => {

    carrinho.clear();

    observacaoPedido = '';

    atualizarCarrinho();

});


/* =========================================================
   25. WHATSAPP — BOTÃO DA PÁGINA INICIAL
   ========================================================= */

$('#pedir-hero').addEventListener('click', () => {

    aviso(

        'Modo demonstração: pedidos reais ainda não são enviados.'

    );

});


/* =========================================================
   26. GERAR MENSAGEM DO PEDIDO
   ========================================================= */

function mensagemPedido() {

    const {

        total,

        qtd,

        pendente

    } = resumoCarrinho();


    if (!qtd || pendente) {

        return null;

    }


    const linhas = [...carrinho.values()].map(item => {


        const p = porBase(item.produtoId);


        const escolha = variante(p, item);


        const detalhe = p.opcoes

            ? ` (${escolha.opcao})`

            : '';


        return `${item.quantidade}x ${p.nome}${detalhe} - ${

            formatarMoeda(

                escolha.preco * item.quantidade

            )

        }${

            aceitaObservacao(p) && item.observacao.trim()

                ? '\n  Obs.: ' + item.observacao.trim()

                : ''

        }`;

    });


    return `Olá! Quero fazer um pedido:\n${

        linhas.join('\n')

    }${

        observacaoPedido.trim()

            ? '\n\nObservações gerais: ' +

                observacaoPedido.trim()

            : ''

    }\nTotal: ${

        formatarMoeda(total)

    }${

        [...carrinho.values()].some(

            i => i.observacao.trim()

        ) ||

        observacaoPedido.trim()

            ? '\nAdicionais solicitados nas observações sujeitos à confirmação.'

            : ''

    }`;

}


/* =========================================================
   27. FINALIZAR PEDIDO
   ========================================================= */

$('#finalizar').addEventListener('click', () => {

    const mensagem = mensagemPedido();


    if (MODO_DEMO || !mensagem) {

        return;

    }


    window.open(

        `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(mensagem)}`,

        '_blank',

        'noopener'

    );

});


/* =========================================================
   28. GAVETA DO CARRINHO MOBILE
   ========================================================= */

const gaveta = (abrir) => {

    $('#carrinho').classList.toggle(

        'aberto',

        abrir

    );


    $('#overlay').hidden = !abrir;


    $('#abrir-carrinho').setAttribute(

        'aria-expanded',

        abrir

    );

};


$('#abrir-carrinho').addEventListener('click', () => {

    if (matchMedia('(max-width:1100px)').matches) {

        gaveta(true);

    } else {

        $('#carrinho').scrollIntoView({

            behavior: reduz ? 'auto' : 'smooth',

            block: 'center'

        });

    }

});


$('#fechar-carrinho').addEventListener('click', () => {

    gaveta(false);

});


$('#overlay').addEventListener('click', () => {

    gaveta(false);

});


/* =========================================================
   29. MENU MOBILE
   ========================================================= */

const menu = (abrir) => {

    $('#nav').classList.toggle(

        'aberto',

        abrir

    );


    $('#menu-btn').setAttribute(

        'aria-expanded',

        abrir

    );

};


$('#menu-btn').addEventListener('click', () => {

    menu(

        !$('#nav').classList.contains('aberto')

    );

});


$('#nav').addEventListener('click', e => {

    if (e.target.closest('a')) {

        menu(false);

    }

});


/* =========================================================
   30. FECHAR COM A TECLA ESC
   ========================================================= */

document.addEventListener('keydown', e => {

    if (e.key === 'Escape') {

        gaveta(false);

        menu(false);

    }

});


/* =========================================================
   31. ANIMAÇÕES DURANTE A ROLAGEM
   ========================================================= */

const io = new IntersectionObserver(

    es => es.forEach(e => {

        if (e.isIntersecting) {

            e.target.classList.add('vis');

            io.unobserve(e.target);

        }

    }),

    {

        threshold: 0.12

    }

);


document.querySelectorAll('.reveal').forEach(el => {

    io.observe(el);

});


/* =========================================================
   32. LINK ATIVO DO MENU
   ========================================================= */

const links = [

    ...document.querySelectorAll('.nav a')

];


const so = new IntersectionObserver(

    es => es.forEach(e => {

        if (e.isIntersecting) {

            links.forEach(a => {

                a.classList.toggle(

                    'ativo',

                    a.hash === '#' + e.target.id

                );

            });

        }

    }),

    {

        rootMargin: '-45% 0px -50% 0px'

    }

);


[

    'inicio',

    'cardapio',

    'sobre',

    'contato'

].forEach(id => {

    so.observe(

        document.getElementById(id)

    );

});


/* =========================================================
   33. ALTURA DINÂMICA DO CABEÇALHO
   ========================================================= */

const topo = $('#topo');

const hero = $('#inicio');


function atualizarAlturaCabecalho() {

    document.documentElement.style.setProperty(

        '--altura-cabecalho',

        `${topo.getBoundingClientRect().height}px`

    );

}


new ResizeObserver(

    atualizarAlturaCabecalho

).observe(topo);


atualizarAlturaCabecalho();


/* =========================================================
   34. CABEÇALHO DURANTE A ROLAGEM
   ========================================================= */

let ticking = false;


const onScroll = () => {

    if (ticking) {

        return;

    }


    ticking = true;


    requestAnimationFrame(() => {

        topo.classList.toggle(

            'rolou',

            scrollY > 20

        );


        if (!reduz && scrollY < innerHeight) {

            hero.style.setProperty(

                '--sy',

                scrollY

            );

        }


        ticking = false;

    });

};


addEventListener(

    'scroll',

    onScroll,

    {

        passive: true

    }

);


onScroll();


/* =========================================================
   35. EFEITO PARALLAX
   ========================================================= */

if (

    !reduz &&

    matchMedia('(hover:hover)').matches

) {

    hero.addEventListener('pointermove', e => {

        hero.style.setProperty(

            '--px',

            (e.clientX / innerWidth - .5).toFixed(3)

        );

    });

}


/* =========================================================
   36. INICIALIZAÇÃO DO SISTEMA
   ========================================================= */

atualizarCarrinho();


/* =========================================================
   FIM DO SCRIPT — ÓRBITA 088 V8.2
   ========================================================= */