
/* =========================================================
   ÓRBITA 088 — SCRIPT PRINCIPAL
   =========================================================

   Funcionalidades:
   01. Configurações gerais
   02. Funções auxiliares
   03. Renderização do cardápio
   04. Filtros e pesquisa
   05. Gerenciamento do carrinho
   06. Notificações e feedback visual
   07. Eventos dos produtos
   08. Integração com WhatsApp
   09. Carrinho e menu responsivos
   10. Animações de rolagem
   11. Inicialização

   ========================================================= */


/* =========================================================
   01. CONFIGURAÇÕES GERAIS
   ========================================================= */

// Ativa as animações controladas pela classe .js.
document.documentElement.classList.add("js");

// Configurações do estabelecimento.
const MODO_DEMO = true;
const WHATSAPP = "5588992581447";

// Preferência de acessibilidade.
const reduz = matchMedia(
    "(prefers-reduced-motion: reduce)"
).matches;

// Suspende as animações SVG quando necessário.
if (reduz) {
    document.querySelector(".orbit-fx")?.pauseAnimations();
}

// Armazenamento temporário do carrinho.
// Estrutura: ID do produto -> quantidade.
const carrinho = new Map();

// Estado atual dos filtros.
let filtro = {
    cat: "Todos",
    q: ""
};


/* =========================================================
   02. FUNÇÕES AUXILIARES
   ========================================================= */

// Seleciona o primeiro elemento que corresponde ao seletor.
const $ = (seletor) => document.querySelector(seletor);

// Formata valores em reais.
const formatarMoeda = (valor) => {
    return valor.toLocaleString("pt-BR", {
        style: "currency",
        currency: "BRL"
    });
};

// Escapa caracteres especiais antes de inserir textos no HTML.
const esc = (texto) => {
    return String(texto).replace(/[&<>"']/g, (caractere) => {
        const entidades = {
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        };

        return entidades[caractere];
    });
};

// Retorna o SVG de um ícone.
const icone = (nome) => {
    return `
        <svg class="ic" aria-hidden="true">
            <use href="#i-${nome}"></use>
        </svg>
    `;
};

// Localiza um produto pelo ID.
const porId = (id) => {
    return PRODUTOS.find((produto) => produto.id === id);
};

function nomeNoPedido(produto) {
    if (produto.cat === ADICIONAIS_HAMBURGUER || produto.cat === ADICIONAIS_SANDUICHE) {
        return produto.nome + " (" + produto.cat.toLowerCase() + ")";
    }

    return produto.nome;
}

function normalizarBusca(texto) {
    return texto.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
}

// Executa a animação de pulso em um elemento.
function pulsar(elemento) {
    elemento.classList.remove("pulso");

    // Força o navegador a reiniciar a animação.
    void elemento.offsetWidth;

    elemento.classList.add("pulso");
}


/* =========================================================
   03. RENDERIZAÇÃO DO CARDÁPIO
   ========================================================= */

function renderizarCardapio() {

    const html = CARDAPIO.map((produto, indice) => {

        const categoria = esc(produto.cat || "");
        const nome = esc(produto.nome);
        const descricao = esc(produto.desc);
        const imagem = esc(produto.img || IMG_PADRAO);
        const selecionado = produto.opcoes?.[0] || produto;
        const busca = [produto.nome, ...(produto.opcoes || []).map(({ opcao }) => opcao)];
        const seletor = produto.opcoes ? `
            <label class="opcoes-produto">
                ${esc(produto.rotulo)}
                <select>
                    ${produto.opcoes.map((opcao) => `
                        <option value="${opcao.id}">${esc(opcao.opcao)}</option>
                    `).join("")}
                </select>
            </label>
        ` : "";

        const atraso = (indice % 4) * 0.08;

        return `
            <article
                class="card reveal"
                data-cat="${categoria}"
                data-nome="${esc(normalizarBusca(busca.join(" ")))}"
                style="--d:${atraso}s"
            >

                <div class="foto">
                    <img
                        src="${imagem}"
                        alt=""
                        loading="lazy"
                    >
                </div>

                <h3>${nome}</h3>

                <p>${descricao}</p>

                ${seletor}

                <div class="preco"${produto.opcoes ? ' aria-live="polite"' : ""}>
                    ${formatarMoeda(selecionado.preco)}
                </div>

                <button
                    class="adicionar-carrinho"
                    data-id="${selecionado.id}"
                    aria-label="Adicionar ${esc(nomeNoPedido(selecionado))} ao carrinho"
                >
                    ${icone("cart")}
                    Adicionar
                </button>

            </article>
        `;

    }).join("");

    $("#grid").innerHTML = html;
}

function configurarOpcoesProdutos() {
    $("#grid").addEventListener("change", (evento) => {
        const seletor = evento.target.closest(".opcoes-produto select");
        if (!seletor) return;

        const produto = porId(Number(seletor.value));
        const card = seletor.closest(".card");
        const botao = card.querySelector(".adicionar-carrinho");

        card.querySelector(".preco").textContent = formatarMoeda(produto.preco);
        botao.dataset.id = produto.id;
        botao.setAttribute("aria-label", "Adicionar " + nomeNoPedido(produto) + " ao carrinho");
    });
}


/* =========================================================
   04. FILTROS E PESQUISA
   ========================================================= */

// Categorias existentes no cardápio.
const categorias = [
    ...new Set(
        PRODUTOS
            .map((produto) => produto.cat)
            .filter(Boolean)
    )
];

// Ícones usados nos filtros.
const iconesCategorias = {
    "Todos": "star",
    [ENTRADAS]: "bolt",
    [SANDUICHES]: "layers",
    [BEBIDAS]: "bolt",
    [SUCOS]: "leaf",
    [SOBREMESAS]: "star",
    [ADICIONAIS_HAMBURGUER]: "layers",
    [ADICIONAIS_SANDUICHE]: "layers"
};


// Cria os botões das categorias.
function renderizarFiltros() {

    if (categorias.length <= 1) {
        $("#chips").innerHTML = "";
        return;
    }

    const todasCategorias = [
        "Todos",
        ...categorias
    ];

    $("#chips").innerHTML = todasCategorias.map((categoria) => {

        const nomeIcone = iconesCategorias[categoria] || "burger";

        return `
            <button
                class="chip"
                data-cat="${esc(categoria)}"
                aria-pressed="${categoria === "Todos"}"
            >
                ${icone(nomeIcone)}
                ${esc(categoria)}
            </button>
        `;

    }).join("");
}


// Aplica os filtros selecionados.
function aplicarFiltro() {

    let quantidadeVisivel = 0;

    document.querySelectorAll(".card").forEach((card) => {

        const correspondeCategoria =
            filtro.cat === "Todos" ||
            card.dataset.cat === filtro.cat;

        const correspondeBusca =
            card.dataset.nome.includes(filtro.q);

        const mostrar =
            correspondeCategoria && correspondeBusca;

        card.hidden = !mostrar;

        if (mostrar) {
            quantidadeVisivel++;
            card.classList.add("vis");
        }

    });

    $("#nada").hidden = quantidadeVisivel > 0;
}


// Clique nos botões de categoria.
function configurarFiltros() {

    $("#chips").addEventListener("click", (evento) => {

        const botao = evento.target.closest(".chip");

        if (!botao) {
            return;
        }

        filtro.cat = botao.dataset.cat;

        document.querySelectorAll(".chip").forEach((chip) => {

            chip.setAttribute(
                "aria-pressed",
                chip === botao
            );

        });

        aplicarFiltro();

    });

}


// Abre ou fecha o campo de pesquisa.
function configurarPesquisa() {

    $("#busca-btn").addEventListener("click", () => {

        const campoBusca = $("#busca");
        const abrir = campoBusca.hidden;

        campoBusca.hidden = !abrir;

        $("#busca-btn").setAttribute(
            "aria-expanded",
            abrir
        );

        if (abrir) {

            $("#busca-in").focus();

        } else {

            $("#busca-in").value = "";

            filtro.q = "";

            aplicarFiltro();

        }

    });


    // Pesquisa enquanto o usuário digita.
    $("#busca-in").addEventListener("input", (evento) => {

        filtro.q = normalizarBusca(evento.target.value.trim());

        aplicarFiltro();

        if (filtro.q) {

            $("#cardapio").scrollIntoView({
                behavior: reduz ? "auto" : "smooth"
            });

        }

    });

}


/* =========================================================
   05. GERENCIAMENTO DO CARRINHO
   ========================================================= */

// Recalcula valores e atualiza a interface do carrinho.
function atualizarCarrinho() {

    let total = 0;
    let quantidadeTotal = 0;

    const itensHTML = [...carrinho].map(([id, quantidade]) => {

        const produto = porId(id);

        const subtotal = produto.preco * quantidade;

        total += subtotal;
        quantidadeTotal += quantidade;

        return `
            <li
                class="item"
                data-id="${id}"
            >

                <img
                    src="${esc(produto.img || IMG_PADRAO)}"
                    alt=""
                >

                <div>

                    <b>${esc(nomeNoPedido(produto))}</b>

                    <small>
                        Qtd: ${quantidade}
                    </small>

                    <span class="vl">
                        ${formatarMoeda(subtotal)}
                    </span>

                </div>

                <div class="ctl">

                    <button
                        data-menos="${id}"
                        aria-label="Diminuir ${esc(nomeNoPedido(produto))}"
                    >
                        −
                    </button>

                    <button
                        data-mais="${id}"
                        aria-label="Aumentar ${esc(nomeNoPedido(produto))}"
                    >
                        +
                    </button>

                    <button
                        class="remover-item"
                        data-id="${id}"
                        aria-label="Remover ${esc(nomeNoPedido(produto))}"
                    >
                        ${icone("trash")}
                    </button>

                </div>

            </li>
        `;

    }).join("");


    // Atualiza os elementos visuais.
    $("#itens").innerHTML = itensHTML;

    $("#total").textContent = formatarMoeda(total);

    $("#badge").textContent = quantidadeTotal;
    $("#cnt").textContent = quantidadeTotal;

    $("#vazio").hidden = quantidadeTotal > 0;

    $("#limpar").disabled = quantidadeTotal === 0;


    // Controla a disponibilidade do WhatsApp.
    const botaoWhatsApp = $("#finalizar");

    botaoWhatsApp.disabled =
        MODO_DEMO || quantidadeTotal === 0;

    botaoWhatsApp.setAttribute(
        "aria-disabled",
        botaoWhatsApp.disabled
    );

    $("#demo").hidden = !MODO_DEMO;

}


// Adiciona ou diminui a quantidade de um produto.
function mudar(id, quantidadeAlteracao) {

    const quantidadeAtual = carrinho.get(id) || 0;

    const novaQuantidade =
        quantidadeAtual + quantidadeAlteracao;

    if (novaQuantidade > 0) {

        carrinho.set(id, novaQuantidade);

    } else {

        carrinho.delete(id);

    }

    atualizarCarrinho();

    pulsar($("#badge"));
    pulsar($("#total"));

}


// Remove um produto com animação.
function remover(id) {

    const item = document.querySelector(
        `.item[data-id="${id}"]`
    );

    if (!item) {
        return;
    }

    item.classList.add("saindo");

    setTimeout(() => {

        carrinho.delete(id);

        atualizarCarrinho();

        pulsar($("#total"));

    }, 200);

}


// Limpa todos os produtos do carrinho.
function limparCarrinho() {

    carrinho.clear();

    atualizarCarrinho();

}


/* =========================================================
   06. NOTIFICAÇÕES E FEEDBACK VISUAL
   ========================================================= */

// Exibe uma notificação acompanhada pelo mascote Orbi.
function aviso(mensagem) {

    const toast = $("#toast");

    $("#toast-txt").textContent = mensagem;

    toast.classList.remove("on");

    void toast.offsetWidth;

    toast.classList.add("on");

    clearTimeout(aviso.t);

    aviso.t = setTimeout(() => {

        toast.classList.remove("on");

    }, 1500);

}


// Feedback ao adicionar um produto ao carrinho.
function feedbackAdd(botao) {

    botao.classList.add("ok");

    const texto = [...botao.childNodes].find(
        (node) => node.nodeType === Node.TEXT_NODE
    );

    if (texto) {
        texto.textContent = "✓ Adicionado";
    }


    // Restaura o botão após a animação.
    setTimeout(() => {

        botao.classList.remove("ok");

        if (texto) {
            texto.textContent = "Adicionar";
        }

    }, 1100);


    aviso("Missão cumprida! Produto adicionado.");


    // Respeita as preferências de movimento reduzido.
    if (reduz) {
        return;
    }


    // Posição do botão e do ícone do carrinho.
    const origem = botao.getBoundingClientRect();

    const destino = $("#abrir-carrinho").getBoundingClientRect();

    const x0 = origem.left + origem.width / 2;
    const y0 = origem.top + origem.height / 2;

    const x1 = destino.left + destino.width / 2;
    const y1 = destino.top + destino.height / 2;


    // Cria o elemento visual que viajará até o carrinho.
    const ponto = document.createElement("i");

    ponto.className = "fly";

    document.body.appendChild(ponto);


    // Animação de deslocamento.
    const animacao = ponto.animate(
        [
            {
                transform: `translate(${x0}px, ${y0}px)`
            },

            {
                transform: `
                    translate(
                        ${(x0 + x1) / 2}px,
                        ${Math.min(y0, y1) - 80}px
                    )
                    scale(1.2)
                `,
                offset: 0.5
            },

            {
                transform: `
                    translate(${x1}px, ${y1}px)
                    scale(0.3)
                `,
                opacity: 0.4
            }
        ],
        {
            duration: 650,
            easing: "cubic-bezier(.5, 0, .3, 1)"
        }
    );


    animacao.onfinish = () => {

        ponto.remove();

        pulsar($("#badge"));

    };

}


/* =========================================================
   07. EVENTOS DOS PRODUTOS
   ========================================================= */

function configurarEventosCarrinho() {

    // Delegação de eventos para os botões dinâmicos.
    document.addEventListener("click", (evento) => {

        const botao = evento.target.closest("button");

        if (!botao) {
            return;
        }


        // Adicionar produto.
        if (botao.classList.contains("adicionar-carrinho")) {

            mudar(Number(botao.dataset.id), 1);

            feedbackAdd(botao);

        }


        // Remover produto.
        else if (botao.classList.contains("remover-item")) {

            remover(Number(botao.dataset.id));

        }


        // Aumentar quantidade.
        else if (botao.dataset.mais) {

            mudar(Number(botao.dataset.mais), 1);

        }


        // Diminuir quantidade.
        else if (botao.dataset.menos) {

            const id = Number(botao.dataset.menos);

            if (carrinho.get(id) === 1) {

                remover(id);

            } else {

                mudar(id, -1);

            }

        }

    });


    // Botão para limpar o carrinho.
    $("#limpar").classList.add("limpar-carrinho");

    $(".limpar-carrinho").addEventListener(
        "click",
        limparCarrinho
    );

}


/* =========================================================
   08. INTEGRAÇÃO COM WHATSAPP
   ========================================================= */

function configurarWhatsApp() {

    // Botão da seção principal.
    $("#pedir-hero").addEventListener("click", () => {

        aviso(
            "Modo demonstração: pedidos reais ainda não são enviados."
        );

    });


    // Botão para finalizar pedido.
    $("#finalizar").addEventListener("click", () => {

        if (MODO_DEMO || !carrinho.size) {
            return;
        }


        // Monta a lista de produtos selecionados.
        const linhas = [...carrinho].map(([id, quantidade]) => {

            const produto = porId(id);

            const subtotal = produto.preco * quantidade;

            return `
                ${quantidade}x ${nomeNoPedido(produto)} -
                ${formatarMoeda(subtotal)}
            `.trim();

        });


        // Calcula o valor total.
        const total = [...carrinho].reduce(
            (soma, [id, quantidade]) => {

                const produto = porId(id);

                return soma + produto.preco * quantidade;

            },
            0
        );


        // Cria a mensagem do pedido.
        const mensagem = [
            "Olá! Quero fazer um pedido:",
            ...linhas,
            `Total: ${formatarMoeda(total)}`
        ].join("\n");


        // Abre o WhatsApp.
        const link =
            `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(mensagem)}`;

        window.open(
            link,
            "_blank",
            "noopener"
        );

    });

}


/* =========================================================
   09. CARRINHO E MENU RESPONSIVOS
   ========================================================= */

// Abre ou fecha a gaveta do carrinho.
function gaveta(abrir) {

    $("#carrinho").classList.toggle("aberto", abrir);

    $("#overlay").hidden = !abrir;

    $("#abrir-carrinho").setAttribute(
        "aria-expanded",
        abrir
    );

}


// Abre ou fecha o menu de navegação.
function menu(abrir) {

    $("#nav").classList.toggle("aberto", abrir);

    $("#menu-btn").setAttribute(
        "aria-expanded",
        abrir
    );

}


// Configura os eventos responsivos.
function configurarNavegacao() {

    // Abrir carrinho.
    $("#abrir-carrinho").addEventListener("click", () => {

        const telaMenor = matchMedia(
            "(max-width: 1100px)"
        ).matches;

        if (telaMenor) {

            gaveta(true);

        } else {

            $("#carrinho").scrollIntoView({
                behavior: reduz ? "auto" : "smooth",
                block: "center"
            });

        }

    });


    // Fechar carrinho.
    $("#fechar-carrinho").addEventListener("click", () => {
        gaveta(false);
    });


    // Fechar ao clicar no fundo.
    $("#overlay").addEventListener("click", () => {
        gaveta(false);
    });


    // Abrir e fechar menu mobile.
    $("#menu-btn").addEventListener("click", () => {

        const aberto = $("#nav").classList.contains("aberto");

        menu(!aberto);

    });


    // Fechar menu ao selecionar um link.
    $("#nav").addEventListener("click", (evento) => {

        if (evento.target.closest("a")) {
            menu(false);
        }

    });


    // Fechar elementos utilizando Escape.
    document.addEventListener("keydown", (evento) => {

        if (evento.key === "Escape") {

            gaveta(false);
            menu(false);

        }

    });

}


/* =========================================================
   10. ANIMAÇÕES DE ROLAGEM
   ========================================================= */

function configurarAnimacoes() {

    // Revela elementos conforme entram na tela.
    const observadorRevelacao = new IntersectionObserver(
        (entradas) => {

            entradas.forEach((entrada) => {

                if (entrada.isIntersecting) {

                    entrada.target.classList.add("vis");

                    observadorRevelacao.unobserve(
                        entrada.target
                    );

                }

            });

        },
        {
            threshold: 0.12
        }
    );


    document.querySelectorAll(".reveal").forEach(
        (elemento) => observadorRevelacao.observe(elemento)
    );


    // Destaca o link da seção atualmente visível.
    const links = [
        ...document.querySelectorAll(".nav a")
    ];


    const observadorSecoes = new IntersectionObserver(
        (entradas) => {

            entradas.forEach((entrada) => {

                if (entrada.isIntersecting) {

                    links.forEach((link) => {

                        link.classList.toggle(
                            "ativo",
                            link.hash === "#" + entrada.target.id
                        );

                    });

                }

            });

        },
        {
            rootMargin: "-45% 0px -50% 0px"
        }
    );


    ["inicio", "cardapio", "sobre", "contato"].forEach(
        (id) => {

            observadorSecoes.observe(
                document.getElementById(id)
            );

        }
    );


    // Elementos usados nos efeitos de rolagem.
    const topo = $("#topo");
    const hero = $("#inicio");

    let ticking = false;


    // Atualiza header e parallax durante a rolagem.
    function aoRolar() {

        if (ticking) {
            return;
        }

        ticking = true;

        requestAnimationFrame(() => {

            topo.classList.toggle(
                "rolou",
                scrollY > 20
            );


            if (!reduz && scrollY < innerHeight) {

                hero.style.setProperty(
                    "--sy",
                    scrollY
                );

            }

            ticking = false;

        });

    }


    // Ativa evento de rolagem.
    addEventListener(
        "scroll",
        aoRolar,
        { passive: true }
    );

    aoRolar();


    // Movimento parallax com o mouse.
    if (
        !reduz &&
        matchMedia("(hover: hover)").matches
    ) {

        hero.addEventListener("pointermove", (evento) => {

            const posicaoX =
                evento.clientX / innerWidth - 0.5;

            hero.style.setProperty(
                "--px",
                posicaoX.toFixed(3)
            );

        });

    }

}


/* =========================================================
   11. INICIALIZAÇÃO DO SITE
   ========================================================= */

function iniciarSite() {

    // Renderiza o cardápio.
    renderizarCardapio();
    configurarOpcoesProdutos();

    // Renderiza os filtros.
    renderizarFiltros();

    // Configura busca e categorias.
    configurarFiltros();
    configurarPesquisa();

    // Configura o carrinho.
    configurarEventosCarrinho();

    // Configura o WhatsApp.
    configurarWhatsApp();

    // Configura o menu e a gaveta.
    configurarNavegacao();

    // Ativa as animações.
    configurarAnimacoes();

    // Atualiza o carrinho inicialmente.
    atualizarCarrinho();

}


// Inicializa todas as funcionalidades.
iniciarSite();
