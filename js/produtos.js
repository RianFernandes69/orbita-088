/* ÓRBITA 088 — CARDÁPIO. Fotografia ilustrativa padronizada por categoria.
   IMPORTANTE: as fotos NÃO mostram os produtos reais da hamburgueria.
   Preços e ingredientes conferidos na versão pública do repositório em 30/11/2026.
   Confirmar valores e descrições com o estabelecimento antes da publicação. */
const IMG_CATEGORIA = Object.freeze({
  'Hambúrgueres': 'images/categorias/hamburgueres.jpg',
  'Entradas': 'images/categorias/entradas.webp',
  'Sanduíches': 'images/categorias/sanduiches.webp',
  'Bebidas': 'images/categorias/bebidas.webp',
  'Sucos': 'images/categorias/sucos.webp',
  'Sobremesas': 'images/categorias/sobremesas.webp',
  'Adicionais para hambúrgueres': 'images/categorias/adicionais-hamburgueres.webp',
  'Adicionais para sanduíches': 'images/categorias/adicionais-sanduiches.webp'
});
const IMG_PADRAO = 'images/produto-provisorio.png';
const HAMBURGUERES = 'Hambúrgueres', ENTRADAS = 'Entradas', SANDUICHES = 'Sanduíches';
const ADICIONAIS_HAMBURGUER = 'Adicionais para hambúrgueres';
const ADICIONAIS_SANDUICHE = 'Adicionais para sanduíches';
const BEBIDAS = 'Bebidas', SUCOS = 'Sucos', SOBREMESAS = 'Sobremesas';

function item(id, cat, nome, preco, desc = '') {
  return {id,cat,nome,preco,desc,img:IMG_CATEGORIA[cat]||IMG_PADRAO};
}
function hamburguer(id, nome, preco, ingredientes) {
  return item(id,HAMBURGUERES,nome,preco,ingredientes+'. Acompanha fritas.');
}
function comOpcoes(id,cat,nome,rotulo,variantes,desc='') {
  const opcoes=variantes.filter(([,preco])=>preco!=null).map(([opcao,preco],indice)=>({
    ...item(id+indice,cat,`${nome} (${opcao})`,preco,desc),opcao
  }));
  return {id,cat,nome,desc,rotulo,img:IMG_CATEGORIA[cat],opcoes};
}
function batata(id,nome,pequena,grande){
  const produto=comOpcoes(id,ENTRADAS,nome,'Porção', [['125 g',pequena],['300 g',grande]]);
  const fotos={
    103:'batata-simples',105:'batata-carne-cheddar',
    107:'batata-carne-creamcheese',109:'batata-cheddar-bacon'
  };
  const imagem=`images/produtos/${fotos[id]||'batata-simples'}.webp`;
  produto.img=imagem;
  produto.opcoes.forEach(opcao=>opcao.img=imagem);
  return produto;
}
function sanduiche(id,nome,precos,desc){return comOpcoes(id,SANDUICHES,nome,'Pão', [['Pão bola',precos[0]],['Pão árabe',precos[1]],['Pão árabe integral',precos[2]]],desc);}
function cocaCola(id,volume,preco){return comOpcoes(id,BEBIDAS,'Coca-Cola '+volume,'Versão', [['Original',preco],['Zero',preco]]);}
function suco(id,nome,copo,jarra){return comOpcoes(id,SUCOS,nome,'Tamanho', [['Copo',copo],['Jarra',jarra]]);}

const CARDAPIO = [
  hamburguer(1,'Tripulação Cheddar',20,'Pão brioche, blend da casa, queijo cheddar, bacon em cubos e fatiado, creme cheddar, molho barbecue, alface americana e creme especial'),
  hamburguer(2,'Alien',26,'Pão brioche, blend da casa de 170 g, cream cheese empanado, bacon em cubos, tomate, queijo mussarela, alface americana, geleia de pimenta e creme especial'),
  hamburguer(3,'Da Nasa',26,'Pão brioche, blend da casa de 170 g, costela bovina desfiada, queijo mussarela, Catupiry Original, cebola crispy e creme especial'),
  hamburguer(4,'Noturno',22,'Pão brioche, blend bovino, fatias de bacon, queijo cheddar, molho barbecue, salada e creme especial'),
  hamburguer(5,'Decola Bacon',30,'Pão brioche, dois smash bovinos, seis fatias de bacon, duas fatias de cheddar e duas camadas de baconese'),
  hamburguer(6,'Big Bang',26,'Pão brioche com gergelim, dois smash bovinos, queijo cheddar, alface americana, cebola, picles e molho especial'),
  hamburguer(7,'Eclipse',19,'Pão brioche, blend bovino, queijo cheddar, molho barbecue e creme especial'),
  hamburguer(8,'Anéis de Saturno',22,'Pão brioche, blend bovino, onion rings, queijo cheddar, bacon fatiado, molho barbecue e creme especial'),
  hamburguer(9,'Lua Caramelizada',22,'Pão australiano, blend bovino de 130 g, creme cheddar, bacon fatiado, cebola caramelizada e creme especial'),
  hamburguer(10,'Abduzido',22,'Pão brioche, blend bovino, queijo cheddar, picles, cebola picada, ketchup, mostarda e creme especial'),
  hamburguer(11,'Gravidade Zero',26,'Pão brioche, blend bovino, carne de sol desfiada e refogada na manteiga da terra, queijo coalho com mel, cream cheese, cebola caramelizada e creme especial'),
  hamburguer(12,'Space',26,'Pão brioche, dois smash, cream cheese, bacon empanado, queijo cheddar, geleia de pimenta e creme especial'),
  hamburguer(13,'Galático',30,'Pão brioche, dois blends de 130 g, cheddar empanado, cinco fatias de bacon, três fatias de mussarela, cebola caramelizada, picles, salada e creme especial'),
  hamburguer(14,'Missão Crocante',30,'Pão brioche, três smash bovinos, fatias de cheddar, bacon fatiado, creme cheddar, molho barbecue e creme especial'),
  hamburguer(15,'Nebuloso',26,'Pão brioche, blend bovino de 170 g, Doritos, creme cheddar, bacon em cubos, alface americana, geleia de morango e creme especial'),
  {...item(101,ENTRADAS,'Onion Rings (12 unidades)',18),img:'images/produtos/onion-rings.webp'},
  {...item(102,ENTRADAS,'Onion Rings com cheddar (12 unidades)',21),img:'images/produtos/onion-rings-cheddar.webp'},
  batata(103,'Batata frita simples',10,19),
  batata(105,'Batata frita com carne de sol e cheddar',14,26),
  batata(107,'Batata frita com carne de sol e cream cheese',16,26),
  batata(109,'Batata frita com cheddar e bacon',16,27),
  sanduiche(201,'X-Árabe',[null,38,39],'Dois pães, dois hambúrgueres, frango, calabresa, dois ovos, bacon, duas salsichas, dois presuntos, dois queijos, picanha, carne de sol, requeijão tipo Catupiry, alface e tomate.'),
  sanduiche(204,'X-Tudo',[24,26,27],'Pão, hambúrguer, calabresa, frango, bacon, salsicha, requeijão tipo Catupiry, queijo, presunto, ovo, alface e tomate.'),
  sanduiche(207,'X-Calabresa',[18,19,21],'Pão, calabresa, queijo, ovo, alface e tomate.'),
  sanduiche(210,'X-Frango',[20,22,23],'Pão, frango, queijo, ovo, alface e tomate.'),
  sanduiche(213,'X-Bacon',[23,24,25],'Pão, bacon, queijo, ovo, presunto, alface e tomate.'),
  sanduiche(216,'X-Carne de Sol',[23,24,25],'Pão, carne de sol, queijo, ovo, alface e tomate.'),
  sanduiche(219,'X-Catupiry',[22,24,25],'Pão, frango, requeijão tipo Catupiry, queijo, ovo, alface e tomate.'),
  sanduiche(222,'X-Burguer',[16,17,18],'Pão, hambúrguer, queijo, ovo, alface e tomate.'),
  sanduiche(225,'X-Bauru',[16,17,18],'Pão, hambúrguer, queijo, presunto, alface e tomate.'),
  sanduiche(228,'X-Salada',[13,15,16],'Pão, hambúrguer, queijo, alface e tomate.'),
  sanduiche(231,'Misto',[10,11,12],'Pão, presunto e queijo.'),
  item(301,BEBIDAS,'Refrigerante em lata',6),
  item(302,BEBIDAS,'Refrigerante em lata zero',6),
  cocaCola(303,'600 ml',9),
  cocaCola(305,'1 L',11),
  item(307,BEBIDAS,'Cajuína 1 L',11),
  item(308,BEBIDAS,'Guaraná Antártica 1 L',11),
  item(309,BEBIDAS,'Delrio Guaraná 1 L',9),
  cocaCola(310,'2 L',15),
  item(312,BEBIDAS,'Cajuína 2 L',15),
  item(313,BEBIDAS,'Guaraná Antártica 2 L',14),
  item(314,BEBIDAS,'Delrio Guaraná 2 L',12),
  item(315,BEBIDAS,'Energético Monster',14),
  item(316,BEBIDAS,'Energético Red Bull',12),
  item(317,BEBIDAS,'Água sem gás',3),
  item(318,BEBIDAS,'Água com gás',4),
  suco(401,'Suco de Maracujá',8,20),suco(403,'Suco de Goiaba',8,20),
  suco(405,'Suco de Acerola',8,20),suco(407,'Suco de Laranja',9,22),
  suco(409,'Suco de Abacaxi',8,20),suco(411,'Suco de Caju',8,20),
  suco(413,'Suco de Morango',9,22),suco(415,'Vitamina de Morango',12,26),
  suco(417,'Adicional de Leite',3,6),
  item(501,SOBREMESAS,'Milkshake Ninho',19),
  item(502,SOBREMESAS,'Milkshake Ovomaltine',19),
  item(503,SOBREMESAS,'Milkshake Morango',19),
  item(504,SOBREMESAS,'Milkshake Oreo',19),
  item(505,SOBREMESAS,'Brownie com sorvete de creme',17),
];
const adH=[
[601,'Cream Cheese',5],[602,'Carne de Sol desfiada',6],[603,'Bacon',3],[604,'Blend Bovino',7],[605,'Salada',2],[606,'Onion Rings',3],[607,'Ovo Frito',2],[608,'Catupiry',5],[609,'Cheddar empanado',8],[610,'Queijo Cheddar',3],[611,'Cebola Caramelizada',2],[612,'Geleia de Pimenta',3],[613,'Geleia de Morango',3],[614,'Catupiry empanado',8],[615,'Cream Cheese empanado',10],[616,'Bacon empanado',7],[617,'Queijo Coalho',3],[618,'Queijo Mussarela',3],[619,'Picles',2.5],[620,'Creme Cheddar',3]
];
const adS=[
[701,'Calabresa',6],[702,'Hambúrguer',4],[703,'Frango',6],[704,'Ovo',4],[705,'Salsicha',3.5],[706,'Presunto',3.5],[707,'Bacon',6],[708,'Queijo',3],[709,'Requeijão',8],[710,'Picanha',10],[711,'Mussarela',3],[712,'Requeijão tipo Catupiry',4],[713,'Carne de Sol',8],[714,'Lombinho',8],[715,'Milho',3],[716,'Catupiry Original',12],[717,'Cream Cheese',8],[718,'Ervilha',3],[719,'Creme Cheddar',6],[720,'Doritos',3.5],[721,'Picles',2.5],[722,'Filé',10]
];
CARDAPIO.push(...adH.map(a=>item(a[0],ADICIONAIS_HAMBURGUER,a[1],a[2])));
CARDAPIO.push(...adS.map(a=>item(a[0],ADICIONAIS_SANDUICHE,a[1],a[2])));
const PRODUTOS = CARDAPIO.flatMap(p=>p.opcoes||[p]);
