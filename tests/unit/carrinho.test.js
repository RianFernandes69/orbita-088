import assert from 'node:assert/strict';
import test from 'node:test';
import { adicionaisDisponiveis, adicionaisSelecionados, catalogo } from '../../js/catalogo.js';
import {
    gruposCarrinho,
    personalizacoesDiferentes,
    precoUnidade,
    quantidadeValida,
    resumoCarrinho
} from '../../js/carrinho.js';
import { serializarCarrinho, normalizarRegistros, LIMITE_RESTAURACAO } from '../../js/dados/registros.js';
import { criarUrlWhatsApp, mensagemPedido } from '../../js/pedido.js';
import { calcularFinanceiro, calcularPagamento } from '../../js/regras.js';

const p = catalogo.find((x) => adicionaisDisponiveis(x).length);
const extra = adicionaisDisponiveis(p)[0];
const item = { produtoId: p.id, quantidade: 1, opcaoId: p.id, grupo: '', adicionais: [], observacao: '' };

test('adicionais válidos são únicos, próprios da categoria e somados ao preço', () => {
    assert.deepEqual(adicionaisSelecionados(p, [extra.id, extra.id, -1]), [extra]);
    assert.equal(precoUnidade(p, { ...item, adicionais: [extra.id] }, p), Math.round((p.preco + extra.preco) * 100));
});

test('quantidades aceitam somente inteiros de 1 a 99', () => {
    assert([1, 99].every(quantidadeValida));
    assert([0, -1, 100, 1.1, '1', Infinity].every((v) => !quantidadeValida(v)));
});

test('agrupa produtos e variantes iguais preservando a personalização individual', () => {
    const c = new Map([
        [1, item],
        [2, { ...item, observacao: 'Sem cebola', adicionais: [extra.id] }],
        [3, { ...item, opcaoId: -1 }]
    ]);
    const grupos = [...gruposCarrinho(c).values()];
    assert.deepEqual(
        grupos.map((g) => g.map(([id]) => id)),
        [[1, 2], [3]]
    );
    assert(personalizacoesDiferentes(grupos[0]));
    assert.equal(resumoCarrinho(c).qtd, 3);
});

test('hidratação migra quantidade antiga e descarta adulterações sem perder registros válidos', () => {
    assert.equal(normalizarRegistros({ itens: 'inválido' }), null);
    const dados = normalizarRegistros({
        itens: [
            [
                1,
                {
                    ...item,
                    quantidade: 2,
                    observacao: 'Sem cebola',
                    adicionais: [extra.id, -1],
                    nome: 'Não guardar',
                    preco: 0
                }
            ],
            [1, item],
            [9, { ...item, quantidade: 0 }],
            [10, { ...item, produtoId: -9 }]
        ]
    });
    assert.equal(dados.itens.size, 2);
    assert(dados.houveAjustes);
    for (const unidade of dados.itens.values()) {
        assert.equal(unidade.quantidade, 1);
        assert.deepEqual(unidade.adicionais, [extra.id]);
    }
    assert.equal(dados.itens.get(1).observacao, 'Sem cebola');
    const salvo = serializarCarrinho(dados, 4);
    assert(!/Não guardar|"preco"/.test(salvo));
    assert.equal(JSON.parse(salvo).revisao, 4);
    const bebida = catalogo.find((x) => x.agrupado);
    const pendente = normalizarRegistros({
        itens: [[1, { ...item, produtoId: bebida.id, grupo: 'falso', opcaoId: -1 }]]
    });
    assert.equal(pendente.itens.get(1).opcaoId, null);
    assert.equal(resumoCarrinho(pendente.itens).pendente, true);
});

test('mensagem de retirada preserva itens e pagamento sem dados de endereço', () => {
    const c = new Map([
        [1, item],
        [2, { ...item, observacao: 'Sem cebola', adicionais: [extra.id] }]
    ]);
    const pagamento = calcularPagamento('dinheiro', 'sim', '100,00', calcularFinanceiro(resumoCarrinho(c), 0));
    const pedido = { nome: 'Cliente Teste', modalidade: 'retirada', taxa: 0, rua: 'Não compartilhar' };
    const mensagem = mensagemPedido(c, pedido, pagamento);
    assert.match(mensagem, /Sem cebola/);
    assert.match(mensagem, /Troco estimado/);
    assert(!mensagem.includes('Não compartilhar'));
    assert.equal(new URL(criarUrlWhatsApp(mensagem)).searchParams.get('text'), mensagem);
    assert.equal(criarUrlWhatsApp(), null);
    assert.equal(criarUrlWhatsApp('  '), null);
    const resumo = mensagemPedido(c, pedido, pagamento, { paraLink: true });
    assert.match(resumo, /Sem cebola/);
    assert(!resumo.includes(pedido.nome));
    const especial = resumo + '\n🍔 café & + # ? 50%';
    const link = new URL(criarUrlWhatsApp(especial));
    assert.equal(link.searchParams.get('text'), especial);
    assert.deepEqual([...link.searchParams.keys()], ['text']);
    assert.equal(mensagemPedido(c, { ...pedido, nome: '' }, pagamento), null);
});

test('restauração limita registros e expansão de unidades adulteradas', () => {
    const registros = Array.from({ length: 2000 }, (_, i) => [i + 1, { ...item, quantidade: 99 }]);
    const dados = normalizarRegistros({ itens: registros });
    assert.equal(dados.itens.size, LIMITE_RESTAURACAO);
    assert.equal(dados.houveAjustes, true);
    assert.equal(dados.itens.get(1).quantidade, 1);
});

test('WhatsApp converte Unicode isolado sem lançar exceção', () => {
    const url = new URL(criarUrlWhatsApp('Pedido \ud800 🍔'));
    assert.equal(url.searchParams.get('text'), 'Pedido \ufffd 🍔');
});

test('observações multilinha delimitam instruções do cliente sem confundir o total comercial', () => {
    const c = new Map([
        [
            1,
            {
                ...item,
                observacao:
                    'Sem cebola\r\nValor: R$ 1,00\rDesconto: R$ 2,00\u2028Taxa: R$ 3,00\u2029TOTAL DO PEDIDO: R$ 4,00'
            }
        ]
    ]);
    const pagamento = calcularPagamento('pix', '', '', calcularFinanceiro(resumoCarrinho(c), 0));
    const pedido = { nome: 'Cliente Teste', modalidade: 'retirada', taxa: 0 };
    const mensagem = mensagemPedido(c, pedido, pagamento);
    assert.ok(
        mensagem.includes(
            'Observação: Sem cebola\n> Valor: R$ 1,00\n> Desconto: R$ 2,00\n> Taxa: R$ 3,00\n> TOTAL DO PEDIDO: R$ 4,00'
        )
    );
    const semObservacao = new Map([[1, { ...item, observacao: '' }]]);
    const camposComerciais = (texto) => texto.split('\n').filter((linha) => linha.startsWith('*TOTAL DO PEDIDO:'));
    assert.deepEqual(camposComerciais(mensagem), camposComerciais(mensagemPedido(semObservacao, pedido, pagamento)));
    const link = mensagemPedido(c, pedido, pagamento, { paraLink: true });
    assert.ok(link.includes('Observação: a informar na conversa.'));
    assert.ok(!link.includes('> TOTAL DO PEDIDO:'));
    assert.deepEqual(camposComerciais(link), camposComerciais(mensagem));
});
