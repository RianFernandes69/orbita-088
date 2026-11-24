
/* =========================================================
   ÓRBITA 088 — CARDÁPIO DIGITAL
   =========================================================

   Arquivo: js/produtos.js

   Responsabilidade:
   Armazenar as informações dos produtos exibidos no site.

   Informações disponíveis:
   - ID do produto
   - Nome
   - Descrição
   - Preço
   - Categoria

   OBSERVAÇÕES:

   1. Os nomes e preços foram cadastrados anteriormente.

   2. As descrições são provisórias e precisam ser
      confirmadas com a hamburgueria.

   3. As imagens ainda serão substituídas pelas
      fotografias oficiais dos produtos.

   4. As categorias poderão ser organizadas
      futuramente para habilitar os filtros.

   ========================================================= */


/* =========================================================
   01. CONFIGURAÇÕES DO CARDÁPIO
   ========================================================= */

// Imagem utilizada quando o produto não possui foto própria.
const IMG_PADRAO = "images/produto-provisorio.png";

// Descrição temporária dos produtos.
const DESCRICAO_PROVISORIA =
    "Ingredientes a confirmar com a hamburgueria.";

// Categoria atual dos produtos.
const CATEGORIA_HAMBURGUERES = "Hambúrgueres";


/* =========================================================
   02. CADASTRO DOS PRODUTOS
   ========================================================= */

const PRODUTOS = [

    // -----------------------------------------------------
    // PRODUTO 01 — TRIPULAÇÃO CHEDDAR
    // -----------------------------------------------------

    {
        id: 1,
        nome: "Tripulação Cheddar",
        desc: DESCRICAO_PROVISORIA,
        preco: 20.00,
        cat: CATEGORIA_HAMBURGUERES
    },


    // -----------------------------------------------------
    // PRODUTO 02 — ALIEN
    // -----------------------------------------------------

    {
        id: 2,
        nome: "Alien",
        desc: DESCRICAO_PROVISORIA,
        preco: 26.00,
        cat: CATEGORIA_HAMBURGUERES
    },


    // -----------------------------------------------------
    // PRODUTO 03 — DA NASA
    // -----------------------------------------------------

    {
        id: 3,
        nome: "Da Nasa",
        desc: DESCRICAO_PROVISORIA,
        preco: 26.00,
        cat: CATEGORIA_HAMBURGUERES
    },


    // -----------------------------------------------------
    // PRODUTO 04 — NOTURNO
    // -----------------------------------------------------

    {
        id: 4,
        nome: "Noturno",
        desc: DESCRICAO_PROVISORIA,
        preco: 22.00,
        cat: CATEGORIA_HAMBURGUERES
    },


    // -----------------------------------------------------
    // PRODUTO 05 — DECOLA BACON
    // -----------------------------------------------------

    {
        id: 5,
        nome: "Decola Bacon",
        desc: DESCRICAO_PROVISORIA,
        preco: 30.00,
        cat: CATEGORIA_HAMBURGUERES
    },


    // -----------------------------------------------------
    // PRODUTO 06 — BIG BANG
    // -----------------------------------------------------

    {
        id: 6,
        nome: "Big Bang",
        desc: DESCRICAO_PROVISORIA,
        preco: 26.00,
        cat: CATEGORIA_HAMBURGUERES
    },


    // -----------------------------------------------------
    // PRODUTO 07 — ECLIPSE
    // -----------------------------------------------------

    {
        id: 7,
        nome: "Eclipse",
        desc: DESCRICAO_PROVISORIA,
        preco: 19.00,
        cat: CATEGORIA_HAMBURGUERES
    },


    // -----------------------------------------------------
    // PRODUTO 08 — ANÉIS DE SATURNO
    // -----------------------------------------------------

    {
        id: 8,
        nome: "Anéis de Saturno",
        desc: DESCRICAO_PROVISORIA,
        preco: 22.00,
        cat: CATEGORIA_HAMBURGUERES
    },


    // -----------------------------------------------------
    // PRODUTO 09 — LUA CARAMELIZADA
    // -----------------------------------------------------

    {
        id: 9,
        nome: "Lua Caramelizada",
        desc: DESCRICAO_PROVISORIA,
        preco: 22.00,
        cat: CATEGORIA_HAMBURGUERES
    },


    // -----------------------------------------------------
    // PRODUTO 10 — ABDUZIDO
    // -----------------------------------------------------

    {
        id: 10,
        nome: "Abduzido",
        desc: DESCRICAO_PROVISORIA,
        preco: 22.00,
        cat: CATEGORIA_HAMBURGUERES
    },


    // -----------------------------------------------------
    // PRODUTO 11 — GRAVIDADE ZERO
    // -----------------------------------------------------

    {
        id: 11,
        nome: "Gravidade Zero",
        desc: DESCRICAO_PROVISORIA,
        preco: 26.00,
        cat: CATEGORIA_HAMBURGUERES
    },


    // -----------------------------------------------------
    // PRODUTO 12 — SPACE
    // -----------------------------------------------------

    {
        id: 12,
        nome: "Space",
        desc: DESCRICAO_PROVISORIA,
        preco: 26.00,
        cat: CATEGORIA_HAMBURGUERES
    },


    // -----------------------------------------------------
    // PRODUTO 13 — GALÁTICO
    // -----------------------------------------------------

    {
        id: 13,
        nome: "Galático",
        desc: DESCRICAO_PROVISORIA,
        preco: 30.00,
        cat: CATEGORIA_HAMBURGUERES
    },


    // -----------------------------------------------------
    // PRODUTO 14 — MISSÃO CROCANTE
    // -----------------------------------------------------

    {
        id: 14,
        nome: "Missão Crocante",
        desc: DESCRICAO_PROVISORIA,
        preco: 30.00,
        cat: CATEGORIA_HAMBURGUERES
    },


    // -----------------------------------------------------
    // PRODUTO 15 — NEBULOSO
    // -----------------------------------------------------

    {
        id: 15,
        nome: "Nebuloso",
        desc: DESCRICAO_PROVISORIA,
        preco: 26.00,
        cat: CATEGORIA_HAMBURGUERES
    }

];


/* =========================================================
   FIM DO ARQUIVO — ÓRBITA 088
   ========================================================= */
