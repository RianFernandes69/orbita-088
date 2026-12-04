import { CIDADES_ATENDIDAS, FORMAS_PAGAMENTO, FUNCIONAMENTO, REGRAS_CAMPOS, TAXAS_ENTREGA } from './config.js';
import { emCentavos, validarValorDinheiro } from './monetario.js';
import { normalizarCampo, possuiChave } from './util.js';

/* HORÁRIO E TAXAS */

const formatadorHorario = new Intl.DateTimeFormat('pt-BR', {
    timeZone: FUNCIONAMENTO.fusoHorario,
    hour: '2-digit',
    hourCycle: 'h23'
});
export const obterHoraLocal = (data = new Date()) => Number(formatadorHorario.format(data));

/** Interpreta o intervalo comercial no fuso de Fortaleza, mesmo após a meia-noite. */
export function lojaAberta(data = new Date()) {
    const hora = obterHoraLocal(data);
    return hora >= FUNCIONAMENTO.abertura || hora < FUNCIONAMENTO.fechamento;
}

export function taxaEntrega(modalidade, cidade, regiao) {
    if (modalidade === 'retirada') return 0;
    if (!possuiChave(CIDADES_ATENDIDAS, cidade)) return undefined;
    return possuiChave(TAXAS_ENTREGA, regiao) ? TAXAS_ENTREGA[regiao] : undefined;
}

/* VALIDAÇÃO DO PEDIDO */

/** Valida um valor de formulário sem consultar o DOM. */
export function erroValorCampo(id, entrada) {
    const regra = REGRAS_CAMPOS[id];
    if (id === 'cliente-cidade')
        return possuiChave(CIDADES_ATENDIDAS, entrada) ? '' : 'Selecione Tianguá para entrega.';
    if (id === 'regiao-entrega') return possuiChave(TAXAS_ENTREGA, entrada) ? '' : 'Selecione sua região de entrega.';
    if (!regra) return '';
    const valor = normalizarCampo(entrada);
    if (!valor) return regra.opcional ? '' : 'Preencha este campo.';
    return valor.length < regra.min || valor.length > regra.max || !regra.regex.test(valor) ? regra.erro : '';
}

export function errosPedido(pedido, obterErro = erroValorCampo) {
    const campos = [['cliente-nome', pedido.nome]];
    if (pedido.modalidade === 'entrega') {
        campos.push(
            ['cliente-cidade', pedido.cidade],
            ['regiao-entrega', pedido.regiao],
            ['cliente-rua', pedido.rua],
            ['cliente-numero', pedido.numero],
            ['cliente-bairro', pedido.bairro],
            ['cliente-referencia', pedido.referencia]
        );
    }
    return campos.map(([id, entrada]) => [id, obterErro(id, entrada)]).filter(([, erro]) => !!erro);
}

/* PAGAMENTO E TROCO */

export function calcularFinanceiro({ subtotalCentavos, qtd, pendente, invalido }, taxa) {
    const taxaConhecida = typeof taxa === 'number';

    return {
        qtd,
        pendente: pendente || invalido,
        taxa,
        taxaConhecida,
        subtotalCentavos,
        totalCentavos: subtotalCentavos + (taxaConhecida ? emCentavos(taxa) : 0)
    };
}
export function calcularPagamento(forma, precisaTroco, valorInformado, financeiro) {
    const { valor, erro: erroValor } = validarValorDinheiro(valorInformado);

    const troco =
        valor !== null && financeiro.taxaConhecida && !financeiro.pendente ? valor - financeiro.totalCentavos : null;

    return { forma, precisaTroco, valor, erroValor, troco, financeiro };
}
export function erroFormaPagamento(d) {
    if (!possuiChave(FORMAS_PAGAMENTO, d.forma)) return 'Selecione uma forma de pagamento.';

    if (d.forma !== 'dinheiro') return '';

    if (!['sim', 'nao'].includes(d.precisaTroco)) return 'Informe se precisa de troco.';

    if (d.precisaTroco === 'sim') {
        if (d.erroValor) return d.erroValor;

        if (d.valor < d.financeiro.totalCentavos) return 'O dinheiro informado não cobre o pedido.';
    }

    return '';
}
