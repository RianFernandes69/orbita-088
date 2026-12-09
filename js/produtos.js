/* =========================================================
   ÓRBITA 088 — V8.12
   CATÁLOGO DE PRODUTOS
   ========================================================= */

'use strict';

/* 01. CATEGORIAS */

const HAMBURGUERES = 'Hambúrgueres';
const ENTRADAS = 'Entradas';
const SANDUICHES = 'Sanduíches';
const BEBIDAS = 'Bebidas';
const SUCOS = 'Sucos';
const SOBREMESAS = 'Sobremesas';
const ADICIONAIS_HAMBURGUER = 'Adicionais para hambúrgueres';
const ADICIONAIS_SANDUICHE = 'Adicionais para sanduíches';

/* 02. IMAGENS */

const IMG_PADRAO = 'images/produto-provisorio.png';

const IMG_CATEGORIA = Object.freeze({
    [HAMBURGUERES]: 'images/categorias/hamburgueres.jpg',
    [ENTRADAS]: 'images/categorias/entradas.webp',
    [SANDUICHES]: 'images/categorias/sanduiches.webp',
    [BEBIDAS]: 'images/categorias/bebidas.webp',
    [SUCOS]: 'images/categorias/sucos.webp',
    [SOBREMESAS]: 'images/categorias/sobremesas.webp',
    [ADICIONAIS_HAMBURGUER]: 'images/categorias/adicionais-hamburgueres.webp',
    [ADICIONAIS_SANDUICHE]: 'images/categorias/adicionais-sanduiches.webp'
});

const IMG_PORCOES = Object.freeze({
    103: 'images/produtos/batata-simples.webp',
    105: 'images/produtos/batata-carne-cheddar.webp',
    107: 'images/produtos/batata-carne-creamcheese.webp',
    109: 'images/produtos/batata-cheddar-bacon.webp'
});

/* 03. FUNÇÕES AUXILIARES */

function item(id, cat, nome, preco, desc = '') {
    return {
        id,
        cat,
        nome,
        preco,
        desc,
        img: IMG_CATEGORIA[cat] || IMG_PADRAO
    };
}

function hamburguer(id, nome, preco, ingredientes, foto) {
    const produto = item(id, HAMBURGUERES, nome, preco, `${ingredientes}. Acompanha fritas.`);
    if (foto) produto.foto = foto;
    return produto;
}

function comOpcoes(id, cat, nome, rotulo, variantes, desc = '') {
    const opcoes = variantes
        .filter(([, preco]) => preco != null)
        .map(([opcao, preco], indice) => ({
            ...item(id + indice, cat, `${nome} (${opcao})`, preco, desc),
            opcao
        }));

    return {
        id,
        cat,
        nome,
        desc,
        rotulo,
        img: IMG_CATEGORIA[cat] || IMG_PADRAO,
        opcoes
    };
}

function batata(id, nome, pequena, grande) {
    const produto = comOpcoes(id, ENTRADAS, nome, 'Porção', [
        ['125 g', pequena],
        ['300 g', grande]
    ]);

    const imagem = IMG_PORCOES[id] || IMG_PORCOES[103];

    produto.img = imagem;
    produto.opcoes.forEach((opcao) => {
        opcao.img = imagem;
    });

    return produto;
}

function sanduiche(id, nome, precos, desc) {
    return comOpcoes(
        id,
        SANDUICHES,
        nome,
        'Pão',
        [
            ['Pão bola', precos[0]],
            ['Pão árabe', precos[1]],
            ['Pão árabe integral', precos[2]]
        ],
        desc
    );
}

function bebidaAgrupada(id, cat, nome, rotulo, variantes, desc = '') {
    const opcoes = variantes.map(([idOpcao, grupo, volume, preco]) => ({
        ...item(idOpcao, cat, `${grupo} — ${volume}`, preco),
        grupo,
        volume,
        opcao: `${grupo} — ${volume}`
    }));

    return {
        id,
        cat,
        nome,
        rotulo,
        desc,
        img: IMG_CATEGORIA[cat] || IMG_PADRAO,
        opcoes,
        agrupado: true
    };
}

function suco(id, nome, copo, jarra) {
    return comOpcoes(id, SUCOS, nome, 'Tamanho', [
        ['Copo', copo],
        ['Jarra', jarra]
    ]);
}

/* =========================================================
   04. HAMBÚRGUERES ARTESANAIS
   ========================================================= */

const CARDAPIO_HAMBURGUERES = [
    hamburguer(
        1,
        'Tripulação Cheddar',
        20,
        'Pão brioche, blend da casa, queijo cheddar, bacon em cubos e fatiado, creme cheddar, molho barbecue, alface americana e creme especial'
    ),

    hamburguer(
        2,
        'Alien',
        26,
        'Pão brioche, blend da casa de 170 g, cream cheese empanado, bacon em cubos, tomate, queijo mussarela, alface americana, geleia de pimenta e creme especial'
    ),

    hamburguer(
        3,
        'Da Nasa',
        26,
        'Pão brioche, blend da casa de 170 g, costela bovina desfiada, queijo mussarela, Catupiry Original, cebola crispy e creme especial'
    ),

    hamburguer(
        4,
        'Noturno',
        22,
        'Pão brioche, blend bovino, fatias de bacon, queijo cheddar, molho barbecue, salada e creme especial'
    ),

    hamburguer(
        5,
        'Decola Bacon',
        30,
        'Pão brioche, dois smash bovinos, seis fatias de bacon, duas fatias de cheddar e duas camadas de baconese',
        'images/missao/decola-bacon.webp'
    ),

    hamburguer(
        6,
        'Big Bang',
        26,
        'Pão brioche com gergelim, dois smash bovinos, queijo cheddar, alface americana, cebola, picles e molho especial'
    ),

    hamburguer(
        7,
        'Eclipse',
        19,
        'Pão brioche, blend bovino, queijo cheddar, molho barbecue e creme especial',
        'images/missao/eclipse.webp'
    ),

    hamburguer(
        8,
        'Anéis de Saturno',
        22,
        'Pão brioche, blend bovino, onion rings, queijo cheddar, bacon fatiado, molho barbecue e creme especial'
    ),

    hamburguer(
        9,
        'Lua Caramelizada',
        22,
        'Pão australiano, blend bovino de 130 g, creme cheddar, bacon fatiado, cebola caramelizada e creme especial'
    ),

    hamburguer(
        10,
        'Abduzido',
        22,
        'Pão brioche, blend bovino, queijo cheddar, picles, cebola picada, ketchup, mostarda e creme especial'
    ),

    hamburguer(
        11,
        'Gravidade Zero',
        26,
        'Pão brioche, blend bovino, carne de sol desfiada e refogada na manteiga da terra, queijo coalho com mel, cream cheese, cebola caramelizada e creme especial'
    ),

    hamburguer(
        12,
        'Space',
        26,
        'Pão brioche, dois smash, cream cheese, bacon empanado, queijo cheddar, geleia de pimenta e creme especial'
    ),

    hamburguer(
        13,
        'Galático',
        30,
        'Pão brioche, dois blends de 130 g, cheddar empanado, cinco fatias de bacon, três fatias de mussarela, cebola caramelizada, picles, salada e creme especial'
    ),

    hamburguer(
        14,
        'Missão Crocante',
        30,
        'Pão brioche, três smash bovinos, fatias de cheddar, bacon fatiado, creme cheddar, molho barbecue e creme especial',
        'images/missao/missao-crocante.webp'
    ),

    hamburguer(
        15,
        'Nebuloso',
        26,
        'Pão brioche, blend bovino de 170 g, Doritos, creme cheddar, bacon em cubos, alface americana, geleia de morango e creme especial'
    )
];

/* =========================================================
   05. ENTRADAS E PORÇÕES
   ========================================================= */

const CARDAPIO_ENTRADAS = [
    {
        ...item(101, ENTRADAS, 'Onion Rings (12 unidades)', 18),
        img: 'images/produtos/onion-rings.webp'
    },
    {
        ...item(102, ENTRADAS, 'Onion Rings com cheddar (12 unidades)', 21),
        img: 'images/produtos/onion-rings-cheddar.webp'
    },

    // ID, nome, preço de 125 g, preço de 300 g
    batata(103, 'Batata frita simples', 10, 19),
    batata(105, 'Batata frita com carne de sol e cheddar', 14, 26),
    batata(107, 'Batata frita com carne de sol e cream cheese', 16, 26),
    batata(109, 'Batata frita com cheddar e bacon', 16, 27)
];

/* =========================================================
   06. SANDUÍCHES
   Preços: pão bola, pão árabe e pão árabe integral.
   null = opção indisponível.
   ========================================================= */

const CARDAPIO_SANDUICHES = [
    sanduiche(
        201,
        'X-Árabe',
        [null, 38, 39],
        'Dois pães, dois hambúrgueres, frango, calabresa, dois ovos, bacon, duas salsichas, dois presuntos, dois queijos, picanha, carne de sol, requeijão tipo Catupiry, alface e tomate.'
    ),

    sanduiche(
        204,
        'X-Tudo',
        [24, 26, 27],
        'Pão, hambúrguer, calabresa, frango, bacon, salsicha, requeijão tipo Catupiry, queijo, presunto, ovo, alface e tomate.'
    ),

    sanduiche(207, 'X-Calabresa', [18, 19, 21], 'Pão, calabresa, queijo, ovo, alface e tomate.'),

    sanduiche(210, 'X-Frango', [20, 22, 23], 'Pão, frango, queijo, ovo, alface e tomate.'),

    sanduiche(213, 'X-Bacon', [23, 24, 25], 'Pão, bacon, queijo, ovo, presunto, alface e tomate.'),

    sanduiche(216, 'X-Carne de Sol', [23, 24, 25], 'Pão, carne de sol, queijo, ovo, alface e tomate.'),

    sanduiche(219, 'X-Catupiry', [22, 24, 25], 'Pão, frango, requeijão tipo Catupiry, queijo, ovo, alface e tomate.'),

    sanduiche(222, 'X-Burguer', [16, 17, 18], 'Pão, hambúrguer, queijo, ovo, alface e tomate.'),

    sanduiche(225, 'X-Bauru', [16, 17, 18], 'Pão, hambúrguer, queijo, presunto, alface e tomate.'),

    sanduiche(228, 'X-Salada', [13, 15, 16], 'Pão, hambúrguer, queijo, alface e tomate.'),

    sanduiche(231, 'Misto', [10, 11, 12], 'Pão, presunto e queijo.')
];

/* =========================================================
   07. REFRIGERANTES
   ========================================================= */

const VARIANTES_REFRIGERANTES = [
    // Latas
    [301, 'Refrigerante (marca a confirmar)', 'Lata', 6],
    [302, 'Refrigerante zero (marca a confirmar)', 'Lata', 6],

    // 600 ml
    [303, 'Coca-Cola Original', '600 ml', 9],
    [304, 'Coca-Cola Zero', '600 ml', 9],

    // 1 litro
    [305, 'Coca-Cola Original', '1 L', 11],
    [306, 'Coca-Cola Zero', '1 L', 11],
    [307, 'Cajuína', '1 L', 11],
    [308, 'Guaraná Antarctica', '1 L', 11],
    [309, 'Delrio Guaraná', '1 L', 9],

    // 2 litros
    [310, 'Coca-Cola Original', '2 L', 15],
    [311, 'Coca-Cola Zero', '2 L', 15],
    [312, 'Cajuína', '2 L', 15],
    [313, 'Guaraná Antarctica', '2 L', 14],
    [314, 'Delrio Guaraná', '2 L', 12]
];

const CARDAPIO_REFRIGERANTES = [
    bebidaAgrupada(
        300,
        BEBIDAS,
        'Refrigerantes',
        'Marca / versão',
        VARIANTES_REFRIGERANTES,
        'Escolha a marca, versão e o volume no carrinho. Marcas das latas sujeitas à confirmação.'
    )
];

/* =========================================================
   08. ENERGÉTICOS E ÁGUAS
   ========================================================= */

const CARDAPIO_OUTRAS_BEBIDAS = [
    item(315, BEBIDAS, 'Energético Monster', 14),
    item(316, BEBIDAS, 'Energético Red Bull', 12),
    item(317, BEBIDAS, 'Água sem gás', 3),
    item(318, BEBIDAS, 'Água com gás', 4)
];

/* =========================================================
   09. SUCOS NATURAIS
   ========================================================= */

const VARIANTES_SUCOS = [
    [401, 'Maracujá', 'Copo', 8],
    [402, 'Maracujá', 'Jarra', 20],
    [403, 'Goiaba', 'Copo', 8],
    [404, 'Goiaba', 'Jarra', 20],
    [405, 'Acerola', 'Copo', 8],
    [406, 'Acerola', 'Jarra', 20],
    [407, 'Laranja', 'Copo', 9],
    [408, 'Laranja', 'Jarra', 22],
    [409, 'Abacaxi', 'Copo', 8],
    [410, 'Abacaxi', 'Jarra', 20],
    [411, 'Caju', 'Copo', 8],
    [412, 'Caju', 'Jarra', 20],
    [413, 'Morango', 'Copo', 9],
    [414, 'Morango', 'Jarra', 22]
];

const CARDAPIO_SUCOS = [
    bebidaAgrupada(400, SUCOS, 'Sucos', 'Sabor', VARIANTES_SUCOS, 'Escolha o sabor e o tamanho no carrinho.'),

    suco(415, 'Vitamina de Morango', 12, 26),
    suco(417, 'Adicional de Leite', 3, 6)
];

/* =========================================================
   10. SOBREMESAS
   ========================================================= */

const CARDAPIO_SOBREMESAS = [
    item(501, SOBREMESAS, 'Milkshake Ninho', 19),
    item(502, SOBREMESAS, 'Milkshake Ovomaltine', 19),
    item(503, SOBREMESAS, 'Milkshake Morango', 19),
    item(504, SOBREMESAS, 'Milkshake Oreo', 19),
    item(505, SOBREMESAS, 'Brownie com sorvete de creme', 17)
];

/* =========================================================
   11. ADICIONAIS PARA HAMBÚRGUERES
   ========================================================= */

const ADICIONAIS_HAMBURGUER_LISTA = [
    [601, 'Cream Cheese', 5],
    [602, 'Carne de Sol desfiada', 6],
    [603, 'Bacon', 3],
    [604, 'Blend Bovino', 7],
    [605, 'Salada', 2],
    [606, 'Onion Rings', 3],
    [607, 'Ovo Frito', 2],
    [608, 'Catupiry', 5],
    [609, 'Cheddar empanado', 8],
    [610, 'Queijo Cheddar', 3],
    [611, 'Cebola Caramelizada', 2],
    [612, 'Geleia de Pimenta', 3],
    [613, 'Geleia de Morango', 3],
    [614, 'Catupiry empanado', 8],
    [615, 'Cream Cheese empanado', 10],
    [616, 'Bacon empanado', 7],
    [617, 'Queijo Coalho', 3],
    [618, 'Queijo Mussarela', 3],
    [619, 'Picles', 2.5],
    [620, 'Creme Cheddar', 3]
];

const CARDAPIO_ADICIONAIS_HAMBURGUER = ADICIONAIS_HAMBURGUER_LISTA.map(([id, nome, preco]) =>
    item(id, ADICIONAIS_HAMBURGUER, nome, preco)
);

/* =========================================================
   12. ADICIONAIS PARA SANDUÍCHES
   ========================================================= */

const ADICIONAIS_SANDUICHE_LISTA = [
    [701, 'Calabresa', 6],
    [702, 'Hambúrguer', 4],
    [703, 'Frango', 6],
    [704, 'Ovo', 4],
    [705, 'Salsicha', 3.5],
    [706, 'Presunto', 3.5],
    [707, 'Bacon', 6],
    [708, 'Queijo', 3],
    [709, 'Requeijão', 8],
    [710, 'Picanha', 10],
    [711, 'Mussarela', 3],
    [712, 'Requeijão tipo Catupiry', 4],
    [713, 'Carne de Sol', 8],
    [714, 'Lombinho', 8],
    [715, 'Milho', 3],
    [716, 'Catupiry Original', 12],
    [717, 'Cream Cheese', 8],
    [718, 'Ervilha', 3],
    [719, 'Creme Cheddar', 6],
    [720, 'Doritos', 3.5],
    [721, 'Picles', 2.5],
    [722, 'Filé', 10]
];

const CARDAPIO_ADICIONAIS_SANDUICHE = ADICIONAIS_SANDUICHE_LISTA.map(([id, nome, preco]) =>
    item(id, ADICIONAIS_SANDUICHE, nome, preco)
);

/* =========================================================
   13. CARDÁPIO COMPLETO
   ========================================================= */

const CARDAPIO = [
    ...CARDAPIO_HAMBURGUERES,
    ...CARDAPIO_ENTRADAS,
    ...CARDAPIO_SANDUICHES,
    ...CARDAPIO_REFRIGERANTES,
    ...CARDAPIO_OUTRAS_BEBIDAS,
    ...CARDAPIO_SUCOS,
    ...CARDAPIO_SOBREMESAS
];

const ADICIONAIS_POR_CATEGORIA = Object.freeze({
    [HAMBURGUERES]: CARDAPIO_ADICIONAIS_HAMBURGUER,
    [SANDUICHES]: CARDAPIO_ADICIONAIS_SANDUICHE
});

// Compatibilidade com os adicionais avulsos de carrinhos anteriores.
const ADICIONAIS_AVULSOS = [...CARDAPIO_ADICIONAIS_HAMBURGUER, ...CARDAPIO_ADICIONAIS_SANDUICHE];

/* Variantes WebP dos mesmos arquivos do catálogo. */
const IMAGENS_OTIMIZADAS = Object.freeze({
    'images/categorias/hamburgueres.jpg': [
        ['images/v811/hamburgueres-240.webp', 240, 163],
        ['images/v811/hamburgueres-360.webp', 360, 245],
        ['images/v811/hamburgueres-600.webp', 600, 408]
    ],
    'images/produtos/onion-rings.webp': [
        ['images/v811/onion-rings-240.webp', 240, 163],
        ['images/v811/onion-rings-600.webp', 600, 408]
    ],
    'images/produtos/onion-rings-cheddar.webp': [
        ['images/v811/onion-rings-cheddar-240.webp', 240, 163],
        ['images/v811/onion-rings-cheddar-600.webp', 600, 408]
    ],
    'images/produtos/batata-simples.webp': [
        ['images/v811/batata-simples-240.webp', 240, 163],
        ['images/v811/batata-simples-600.webp', 600, 408]
    ],
    'images/produtos/batata-carne-cheddar.webp': [
        ['images/v811/batata-carne-cheddar-240.webp', 240, 163],
        ['images/v811/batata-carne-cheddar-600.webp', 600, 408]
    ],
    'images/produtos/batata-carne-creamcheese.webp': [
        ['images/v811/batata-carne-creamcheese-240.webp', 240, 163],
        ['images/v811/batata-carne-creamcheese-600.webp', 600, 408]
    ],
    'images/produtos/batata-cheddar-bacon.webp': [
        ['images/v811/batata-cheddar-bacon-240.webp', 240, 163],
        ['images/v811/batata-cheddar-bacon-600.webp', 600, 408]
    ],
    'images/categorias/sanduiches.webp': [
        ['images/v811/sanduiches-240.webp', 240, 163],
        ['images/v811/sanduiches-600.webp', 600, 408]
    ],
    'images/categorias/bebidas.webp': [
        ['images/v811/bebidas-240.webp', 240, 163],
        ['images/v811/bebidas-600.webp', 600, 408]
    ],
    'images/categorias/sucos.webp': [
        ['images/v811/sucos-240.webp', 240, 163],
        ['images/v811/sucos-600.webp', 600, 408]
    ],
    'images/categorias/sobremesas.webp': [
        ['images/v811/sobremesas-240.webp', 240, 163],
        ['images/v811/sobremesas-600.webp', 600, 408]
    ],
    'images/categorias/adicionais-hamburgueres.webp': [
        ['images/v811/categoria-adicionais-hamburgueres-240.webp', 240, 155],
        ['images/v811/categoria-adicionais-hamburgueres-600.webp', 600, 387]
    ],
    'images/categorias/adicionais-sanduiches.webp': [
        ['images/v811/categoria-adicionais-sanduiches-240.webp', 240, 155],
        ['images/v811/categoria-adicionais-sanduiches-600.webp', 600, 387]
    ],
    'images/produto-provisorio.png': [['images/v811/produto-provisorio-196.webp', 196, 126]]
});

/* FIM DO CATÁLOGO — ÓRBITA 088 V8.12 */

export { CARDAPIO, ADICIONAIS_AVULSOS, ADICIONAIS_POR_CATEGORIA, IMG_PADRAO, IMAGENS_OTIMIZADAS };
