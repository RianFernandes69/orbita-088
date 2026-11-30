/* Órbita 088 — cardápio digital */

const IMG_PADRAO = "images/mascote-orbi.svg";
const HAMBURGUERES = "Hambúrgueres";
const ENTRADAS = "Entradas";
const SANDUICHES = "Sanduíches";
const ADICIONAIS_HAMBURGUER = "Adicionais para hambúrgueres";
const ADICIONAIS_SANDUICHE = "Adicionais para sanduíches";
const BEBIDAS = "Bebidas";
const SUCOS = "Sucos";
const SOBREMESAS = "Sobremesas";

function hamburguer(id, nome, preco, arquivo, ingredientes) {
    return {
        id,
        nome,
        preco,
        cat: HAMBURGUERES,
        img: "images/" + arquivo + ".jpg",
        desc: ingredientes + ". Acompanha fritas."
    };
}

function item(id, cat, nome, preco, desc = "") {
    return { id, cat, nome, preco, desc };
}

// Cada opção tem seu próprio ID para manter a escolha no carrinho.
function comOpcoes(id, cat, nome, rotulo, variantes, desc = "") {
    const opcoes = variantes.map(([opcao, preco], indice) => ({
        ...item(id + indice, cat, nome + " (" + opcao + ")", preco, desc),
        opcao
    }));

    return { id, cat, nome, desc, rotulo, opcoes };
}

function batata(id, nome, pequena, grande) {
    return comOpcoes(id, ENTRADAS, nome, "Porção", [
        ["125 g", pequena],
        ["300 g", grande]
    ]);
}

function sanduiche(id, nome, precos, desc) {
    const paes = ["Pão bola", "Pão árabe", "Pão árabe integral"];
    const variantes = paes.map((pao, indice) => [pao, precos[indice]]);
    return comOpcoes(id, SANDUICHES, nome, "Pão", variantes.filter(([, preco]) => preco !== null), desc);
}

function cocaCola(id, volume, preco) {
    return comOpcoes(id, BEBIDAS, "Coca-Cola " + volume, "Versão", [
        ["Original", preco],
        ["Zero", preco]
    ]);
}

function suco(id, nome, copo, jarra) {
    return comOpcoes(id, SUCOS, nome, "Tamanho", [
        ["Copo", copo],
        ["Jarra", jarra]
    ]);
}

const CARDAPIO = [
    hamburguer(1, "Tripulação Cheddar", 20, "tripulação-cheddar",
        "Pão brioche, blend da casa, queijo cheddar, bacon em cubos e fatiado, creme cheddar, molho barbecue, alface americana e creme especial"),
    hamburguer(2, "Alien", 26, "alien",
        "Pão brioche, blend da casa de 170 g, cream cheese empanado, bacon em cubos, tomate, queijo mussarela, alface americana, geleia de pimenta e creme especial"),
    hamburguer(3, "Da Nasa", 26, "da-nasa",
        "Pão brioche, blend da casa de 170 g, costela bovina desfiada, queijo mussarela, Catupiry Original, cebola crispy e creme especial"),
    hamburguer(4, "Noturno", 22, "noturno",
        "Pão brioche, blend bovino, fatias de bacon, queijo cheddar, molho barbecue, salada e creme especial"),
    hamburguer(5, "Decola Bacon", 30, "decola-bacon",
        "Pão brioche, dois smash bovinos, seis fatias de bacon, duas fatias de cheddar e duas camadas de baconese"),
    hamburguer(6, "Big Bang", 26, "big-bang",
        "Pão brioche com gergelim, dois smash bovinos, queijo cheddar, alface americana, cebola, picles e molho especial"),
    hamburguer(7, "Eclipse", 19, "eclipse",
        "Pão brioche, blend bovino, queijo cheddar, molho barbecue e creme especial"),
    hamburguer(8, "Anéis de Saturno", 22, "aneis-de-saturno",
        "Pão brioche, blend bovino, onion rings, queijo cheddar, bacon fatiado, molho barbecue e creme especial"),
    hamburguer(9, "Lua Caramelizada", 22, "lua-caramelizada",
        "Pão australiano, blend bovino de 130 g, creme cheddar, bacon fatiado, cebola caramelizada e creme especial"),
    hamburguer(10, "Abduzido", 22, "abduzido",
        "Pão brioche, blend bovino, queijo cheddar, picles, cebola picada, ketchup, mostarda e creme especial"),
    hamburguer(11, "Gravidade Zero", 26, "gravidade-zero",
        "Pão brioche, blend bovino, carne de sol desfiada e refogada na manteiga da terra, queijo coalho com mel, cream cheese, cebola caramelizada e creme especial"),
    hamburguer(12, "Space", 26, "space",
        "Pão brioche, dois smash, cream cheese, bacon empanado, queijo cheddar, geleia de pimenta e creme especial"),
    hamburguer(13, "Galático", 30, "galático",
        "Pão brioche, dois blends de 130 g, cheddar empanado, cinco fatias de bacon, três fatias de mussarela, cebola caramelizada, picles, salada e creme especial"),
    hamburguer(14, "Missão Crocante", 30, "missao-crocante",
        "Pão brioche, três smash bovinos, fatias de cheddar, bacon fatiado, creme cheddar, molho barbecue e creme especial"),
    hamburguer(15, "Nebuloso", 26, "nebuloso",
        "Pão brioche, blend bovino de 170 g, Doritos, creme cheddar, bacon em cubos, alface americana, geleia de morango e creme especial"),

    item(101, ENTRADAS, "Onion Rings (12 unidades)", 18),
    item(102, ENTRADAS, "Onion Rings com cheddar (12 unidades)", 21),
    batata(103, "Batata frita simples", 10, 19),
    batata(105, "Batata frita com carne de sol e cheddar", 14, 26),
    batata(107, "Batata frita com carne de sol e cream cheese", 16, 26),
    batata(109, "Batata frita com cheddar e bacon", 16, 27),

    sanduiche(201, "X-Árabe", [null, 38, 39],
        "Dois pães, dois hambúrgueres, frango, calabresa, dois ovos, bacon, duas salsichas, dois presuntos, dois queijos, picanha, carne de sol, requeijão tipo Catupiry, alface e tomate."),
    sanduiche(204, "X-Tudo", [24, 26, 27],
        "Pão, hambúrguer, calabresa, frango, bacon, salsicha, requeijão tipo Catupiry, queijo, presunto, ovo, alface e tomate."),
    sanduiche(207, "X-Calabresa", [18, 19, 21], "Pão, calabresa, queijo, ovo, alface e tomate."),
    sanduiche(210, "X-Frango", [20, 22, 23], "Pão, frango, queijo, ovo, alface e tomate."),
    sanduiche(213, "X-Bacon", [23, 24, 25], "Pão, bacon, queijo, ovo, presunto, alface e tomate."),
    sanduiche(216, "X-Carne de Sol", [23, 24, 25], "Pão, carne de sol, queijo, ovo, alface e tomate."),
    sanduiche(219, "X-Catupiry", [22, 24, 25], "Pão, frango, requeijão tipo Catupiry, queijo, ovo, alface e tomate."),
    sanduiche(222, "X-Burguer", [16, 17, 18], "Pão, hambúrguer, queijo, ovo, alface e tomate."),
    sanduiche(225, "X-Bauru", [16, 17, 18], "Pão, hambúrguer, queijo, presunto, alface e tomate."),
    sanduiche(228, "X-Salada", [13, 15, 16], "Pão, hambúrguer, queijo, alface e tomate."),
    sanduiche(231, "Misto", [10, 11, 12], "Pão, presunto e queijo."),

    item(301, BEBIDAS, "Refrigerante em lata", 6),
    item(302, BEBIDAS, "Refrigerante em lata zero", 6),
    cocaCola(303, "600 ml", 9),
    cocaCola(305, "1 L", 11),
    item(307, BEBIDAS, "Cajuína 1 L", 11),
    item(308, BEBIDAS, "Guaraná Antártica 1 L", 11),
    item(309, BEBIDAS, "Delrio Guaraná 1 L", 9),
    cocaCola(310, "2 L", 15),
    item(312, BEBIDAS, "Cajuína 2 L", 15),
    item(313, BEBIDAS, "Guaraná Antártica 2 L", 14),
    item(314, BEBIDAS, "Delrio Guaraná 2 L", 12),
    item(315, BEBIDAS, "Energético Monster", 14),
    item(316, BEBIDAS, "Energético Red Bull", 12),
    item(317, BEBIDAS, "Água sem gás", 3),
    item(318, BEBIDAS, "Água com gás", 4),

    suco(401, "Suco de Maracujá", 8, 20),
    suco(403, "Suco de Goiaba", 8, 20),
    suco(405, "Suco de Acerola", 8, 20),
    suco(407, "Suco de Laranja", 9, 22),
    suco(409, "Suco de Abacaxi", 8, 20),
    suco(411, "Suco de Caju", 8, 20),
    suco(413, "Suco de Morango", 9, 22),
    suco(415, "Vitamina de Morango", 12, 26),
    suco(417, "Adicional de Leite", 3, 6),

    item(501, SOBREMESAS, "Milkshake Ninho", 19),
    item(502, SOBREMESAS, "Milkshake Ovomaltine", 19),
    item(503, SOBREMESAS, "Milkshake Morango", 19),
    item(504, SOBREMESAS, "Milkshake Oreo", 19),
    item(505, SOBREMESAS, "Brownie com sorvete de creme", 17),

    item(601, ADICIONAIS_HAMBURGUER, "Cream Cheese", 5),
    item(602, ADICIONAIS_HAMBURGUER, "Carne de Sol desfiada", 6),
    item(603, ADICIONAIS_HAMBURGUER, "Bacon", 3),
    item(604, ADICIONAIS_HAMBURGUER, "Blend Bovino", 7),
    item(605, ADICIONAIS_HAMBURGUER, "Salada", 2),
    item(606, ADICIONAIS_HAMBURGUER, "Onion Rings", 3),
    item(607, ADICIONAIS_HAMBURGUER, "Ovo Frito", 2),
    item(608, ADICIONAIS_HAMBURGUER, "Catupiry", 5),
    item(609, ADICIONAIS_HAMBURGUER, "Cheddar empanado", 8),
    item(610, ADICIONAIS_HAMBURGUER, "Queijo Cheddar", 3),
    item(611, ADICIONAIS_HAMBURGUER, "Cebola Caramelizada", 2),
    item(612, ADICIONAIS_HAMBURGUER, "Geleia de Pimenta", 3),
    item(613, ADICIONAIS_HAMBURGUER, "Geleia de Morango", 3),
    item(614, ADICIONAIS_HAMBURGUER, "Catupiry empanado", 8),
    item(615, ADICIONAIS_HAMBURGUER, "Cream Cheese empanado", 10),
    item(616, ADICIONAIS_HAMBURGUER, "Bacon empanado", 7),
    item(617, ADICIONAIS_HAMBURGUER, "Queijo Coalho", 3),
    item(618, ADICIONAIS_HAMBURGUER, "Queijo Mussarela", 3),
    item(619, ADICIONAIS_HAMBURGUER, "Picles", 2.50),
    item(620, ADICIONAIS_HAMBURGUER, "Creme Cheddar", 3),

    item(701, ADICIONAIS_SANDUICHE, "Calabresa", 6),
    item(702, ADICIONAIS_SANDUICHE, "Hambúrguer", 4),
    item(703, ADICIONAIS_SANDUICHE, "Frango", 6),
    item(704, ADICIONAIS_SANDUICHE, "Ovo", 4),
    item(705, ADICIONAIS_SANDUICHE, "Salsicha", 3.50),
    item(706, ADICIONAIS_SANDUICHE, "Presunto", 3.50),
    item(707, ADICIONAIS_SANDUICHE, "Bacon", 6),
    item(708, ADICIONAIS_SANDUICHE, "Queijo", 3),
    item(709, ADICIONAIS_SANDUICHE, "Requeijão", 8),
    item(710, ADICIONAIS_SANDUICHE, "Picanha", 10),
    item(711, ADICIONAIS_SANDUICHE, "Mussarela", 3),
    item(712, ADICIONAIS_SANDUICHE, "Requeijão tipo Catupiry", 4),
    item(713, ADICIONAIS_SANDUICHE, "Carne de Sol", 8),
    item(714, ADICIONAIS_SANDUICHE, "Lombinho", 8),
    item(715, ADICIONAIS_SANDUICHE, "Milho", 3),
    item(716, ADICIONAIS_SANDUICHE, "Catupiry Original", 12),
    item(717, ADICIONAIS_SANDUICHE, "Cream Cheese", 8),
    item(718, ADICIONAIS_SANDUICHE, "Ervilha", 3),
    item(719, ADICIONAIS_SANDUICHE, "Creme Cheddar", 6),
    item(720, ADICIONAIS_SANDUICHE, "Doritos", 3.50),
    item(721, ADICIONAIS_SANDUICHE, "Picles", 2.50),
    item(722, ADICIONAIS_SANDUICHE, "Filé", 10)
];

const PRODUTOS = CARDAPIO.flatMap((produto) => produto.opcoes || [produto]);
