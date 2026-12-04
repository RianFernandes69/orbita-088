import { LIMITE_DINHEIRO_CENTAVOS } from './config.js';

/* FORMATAÇÃO MONETÁRIA */

const formatadorMoeda = new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL'
});
export const formatarMoeda = (valor) => formatadorMoeda.format(Number(valor));
export const emCentavos = (preco) => Math.round(preco * 100);
export const precoValido = (preco) => Number.isFinite(preco) && preco >= 0 && Number.isSafeInteger(emCentavos(preco));

/* LEITURA E VALIDAÇÃO */

export function extrairCentavosDinheiro(valor) {
    const texto = valor.trim().replace(/^R\$\s*/i, '');
    const brasileiro = /^(\d+|\d{1,3}(?:\.\d{3})+),(\d{1,2})$/.exec(texto);
    const simples = /^(\d+)(?:\.(\d{1,2}))?$/.exec(texto);
    const partes = brasileiro || simples;
    if (!partes) return null;

    return partes[1].replace(/\./g, '') + (partes[2] || '').padEnd(2, '0');
}

export function validarValorDinheiro(valor) {
    if (!valor.trim()) return { valor: null, erro: 'Informe quanto vai entregar em dinheiro.' };

    const digitos = extrairCentavosDinheiro(valor);
    const erroFormato = 'Informe um valor válido em dinheiro.';
    if (digitos === null || formatarCentavosDigitados(digitos) !== valor) {
        return { valor: null, erro: erroFormato };
    }

    const centavos = Number(digitos);
    if (centavos > LIMITE_DINHEIRO_CENTAVOS) {
        return {
            valor: null,
            erro: `O valor em dinheiro deve ser de até ${formatarMoeda(LIMITE_DINHEIRO_CENTAVOS / 100)}.`
        };
    }
    if (!Number.isSafeInteger(centavos) || centavos <= 0) return { valor: null, erro: erroFormato };

    return { valor: centavos, erro: '' };
}

/* MÁSCARA DE DINHEIRO */

export function formatarCentavosDigitados(digitos) {
    if (!digitos) return '';

    // Mantém todos os dígitos, inclusive quando o valor ultrapassa o limite.
    const numero = digitos.replace(/^0+/, '').padStart(3, '0');
    const inteiro = numero.slice(0, -2);
    const primeiroGrupo = inteiro.length % 3 || 3;
    const grupos = [inteiro.slice(0, primeiroGrupo), ...(inteiro.slice(primeiroGrupo).match(/\d{3}/g) || [])];
    return `${grupos.join('.')},${numero.slice(-2)}`;
}

/** Calcula a próxima edição e a posição do cursor em uma máscara monetária. */
export function calcularEdicaoDinheiro(texto, inicio, fim, insercao, tipo) {
    if ((inicio !== 0 || fim !== texto.length) && texto && !/^\d+(?:\.\d{3})*,\d{2}$/.test(texto)) {
        return null;
    }

    let esquerda = texto.slice(0, inicio).replace(/\D/g, '');
    let direita = texto.slice(fim).replace(/\D/g, '');

    if (inicio === fim) {
        if (tipo === 'deleteContentBackward') esquerda = esquerda.slice(0, -1);
        if (tipo === 'deleteContentForward') direita = direita.slice(1);
    }

    const digitos = esquerda + insercao + direita;
    const valor = tipo.startsWith('delete') && !/[1-9]/.test(digitos) ? '' : formatarCentavosDigitados(digitos);

    let cursor = valor.length;
    let digitosADireita = direita.length;
    while (cursor > 0 && digitosADireita > 0) {
        cursor--;
        if (/\d/.test(valor[cursor])) digitosADireita--;
    }
    return { valor, cursor };
}
