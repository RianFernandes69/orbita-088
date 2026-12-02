import assert from 'node:assert/strict';
import test from 'node:test';
import {
    calcularEdicaoDinheiro,
    emCentavos,
    extrairCentavosDinheiro,
    formatarCentavosDigitados,
    formatarMoeda,
    validarValorDinheiro
} from '../../js/monetario.js';
import {
    calcularFinanceiro,
    calcularPagamento,
    erroFormaPagamento,
    errosPedido,
    lojaAberta,
    obterHoraLocal,
    taxaEntrega
} from '../../js/regras.js';

test('formata moeda brasileira e converte preço em centavos inteiros', () => {
    assert.equal(formatarMoeda(22.5), 'R$\u00a022,50');
    assert.equal(emCentavos(22.49), 2249);
    assert.equal(emCentavos(1.01), 101);
});

test('extrai centavos somente de colagens monetárias reconhecidas', () => {
    for (const [valor, esperado] of [
        ['R$ 50,00', '5000'],
        ['50.00', '5000'],
        ['1.000,01', '100001'],
        ['50,5', '5050']
    ]) {
        assert.equal(Number(extrairCentavosDinheiro(valor)), Number(esperado));
    }
    for (const valor of ['-50,00', '50a', '1,000.00', '1,000', 'Infinity'])
        assert.equal(extrairCentavosDinheiro(valor), null);
});

test('máscara formata, substitui seleção e apaga através dos separadores', () => {
    assert.equal(formatarCentavosDigitados('5000'), '50,00');
    assert.equal(formatarCentavosDigitados('100000'), '1.000,00');
    assert.deepEqual(calcularEdicaoDinheiro('50,00', 0, 5, '2500', 'insertText'), { valor: '25,00', cursor: 5 });
    assert.deepEqual(calcularEdicaoDinheiro('50,00', 3, 3, '', 'deleteContentBackward'), { valor: '5,00', cursor: 2 });
    assert.deepEqual(calcularEdicaoDinheiro('0,01', 4, 4, '', 'deleteContentBackward'), { valor: '', cursor: 0 });
});

test('limite de dinheiro exige formato canônico e respeita o centavo limítrofe', () => {
    assert.equal(validarValorDinheiro('999,99').valor, 99999);
    assert.equal(validarValorDinheiro('1.000,00').valor, 100000);
    assert.match(validarValorDinheiro('1.000,01').erro, /até R\$/);
    for (const valor of ['', '0,00', '50.00', '50,000', 'R$ 50,00', '50,00 '])
        assert.equal(validarValorDinheiro(valor).valor, null);
});

test('troco validado em centavos, inclusive com taxa sob consulta', () => {
    const resumo = { subtotalCentavos: 2250, qtd: 1, pendente: false, invalido: false };
    const f = calcularFinanceiro(resumo, 5);
    assert.equal(f.totalCentavos, 2750);
    assert.equal(calcularPagamento('dinheiro', 'sim', '50,00', f).troco, 2250);
    assert.match(erroFormaPagamento(calcularPagamento('dinheiro', 'sim', '20,00', f)), /não cobre/);
    const consultar = calcularFinanceiro(resumo, null);
    assert.equal(calcularPagamento('dinheiro', 'sim', '50,00', consultar).troco, null);
    assert.match(erroFormaPagamento(calcularPagamento('dinheiro', 'sim', '1.000,01', consultar)), /até R\$/);
    assert.match(erroFormaPagamento(calcularPagamento('', '', '', f)), /forma de pagamento/);
});

test('endereço é exigido somente em entrega e valida cidade, região e número', () => {
    assert.deepEqual(errosPedido({ modalidade: 'retirada', nome: 'Cliente Teste' }), []);
    const entrega = {
        modalidade: 'entrega',
        nome: 'Cliente Teste',
        cidade: 'tiangua',
        regiao: 'centro',
        rua: 'Rua São João',
        numero: 'S/N',
        bairro: 'Centro',
        referencia: ''
    };
    assert.deepEqual(errosPedido(entrega), []);
    assert.deepEqual(
        errosPedido({ ...entrega, cidade: 'outra', numero: '##', regiao: 'falsa' }).map(([id]) => id),
        ['cliente-cidade', 'regiao-entrega', 'cliente-numero']
    );
});

test('tarifas cobrem retirada, cidade inválida e regiões cadastradas', () => {
    assert.equal(taxaEntrega('retirada', 'outra', ''), 0);
    assert.equal(taxaEntrega('entrega', 'outra', 'centro'), undefined);
    assert.equal(taxaEntrega('entrega', 'tiangua', 'inexistente'), undefined);
    assert.deepEqual(
        ['centro', 'proximos', 'distantes', 'outros'].map((r) => taxaEntrega('entrega', 'tiangua', r)),
        [5, 7, 10, null]
    );
});

test('Fortaleza abre às 18h e fecha às 02h, atravessando meia-noite', () => {
    for (const [utc, aberta, hora] of [
        ['2026-12-02T20:59:59Z', false, 17],
        ['2026-12-02T21:00:00Z', true, 18],
        ['2026-12-03T03:00:00Z', true, 0],
        ['2026-12-03T04:59:59Z', true, 1],
        ['2026-12-03T05:00:00Z', false, 2]
    ]) {
        assert.equal(lojaAberta(new Date(utc)), aberta);
        assert.equal(obterHoraLocal(new Date(utc)), hora);
    }
});
