/* CONFIGURAÇÕES */

export const VERSAO = '8.12.13';
export const MODO_DEMO = false;
export const WHATSAPP = '5588996344919';
export const CHAVE_CARRINHO =
    typeof location !== 'undefined' && location.pathname.startsWith('/homologacao/')
        ? 'orbita088-carrinho-homologacao-v1'
        : 'orbita088-carrinho-v841';
export const LIMITE_OBSERVACAO = 500;
export const LIMITE_QUANTIDADE = 99;
export const LIMITE_ID_CARRINHO = Number.MAX_SAFE_INTEGER - 1_000_000;
export const LIMITE_DINHEIRO_CENTAVOS = 100_000;

/* REGRAS COMERCIAIS */

export const FUNCIONAMENTO = Object.freeze({
    abertura: 18,
    fechamento: 2,
    fusoHorario: 'America/Fortaleza'
});

export const CIDADES_ATENDIDAS = Object.freeze({
    tiangua: 'Tianguá — CE'
});

export const TAXAS_ENTREGA = Object.freeze({
    centro: 5,
    proximos: 7,
    distantes: 10,
    outros: null
});

export const FORMAS_PAGAMENTO = Object.freeze({
    pix: 'Pix',
    credito: 'Cartão de crédito',
    debito: 'Cartão de débito',
    dinheiro: 'Dinheiro'
});

export const ORIENTACOES_PAGAMENTO = Object.freeze({
    pix: 'A hamburgueria informa os dados do Pix pelo WhatsApp.',
    credito: 'Pague no crédito ao receber ou retirar o pedido.',
    debito: 'Pague no débito ao receber ou retirar o pedido.',
    dinheiro: 'Pague em dinheiro ao receber ou retirar o pedido.'
});

/* VALIDAÇÃO DOS CAMPOS */

export const REGRAS_CAMPOS = Object.freeze({
    'cliente-nome': {
        regex: /^[\p{L}\p{M}]+(?:[ '’\-]+[\p{L}\p{M}]+)*$/u,
        min: 2,
        max: 100,
        erro: 'Informe um nome válido, sem números ou símbolos.'
    },
    'cliente-rua': {
        regex: /^(?=.*\p{L})[\p{L}\p{M}\p{N} .,'’/ºª°()\-]+$/u,
        min: 2,
        max: 150,
        erro: 'Informe uma rua ou avenida válida.'
    },
    'cliente-numero': {
        regex: /^(?:\d+ ?[a-zA-Z]?|s\/n)$/i,
        min: 1,
        max: 20,
        erro: 'Informe um número válido, como 125, 125A ou S/N.'
    },
    'cliente-bairro': {
        regex: /^(?=.*\p{L})[\p{L}\p{M}\p{N} .,'’/ºª°()\-]+$/u,
        min: 2,
        max: 100,
        erro: 'Informe um bairro válido.'
    },
    'cliente-referencia': {
        regex: /^[\p{L}\p{M}\p{N} .,'’/ºª°()!?&:;\-]+$/u,
        min: 0,
        max: 200,
        opcional: true,
        erro: 'Informe um ponto de referência válido.'
    }
});

/* ARMAZENAMENTO E INTERFACE */

export const CHAVE_RECUPERACAO = `${CHAVE_CARRINHO}-recuperacao`;
export const BANCO_CARRINHO = Object.freeze({ versao: 1, colecao: 'estado' });
export const INTERFACE = Object.freeze({
    breakpointBarra: 860,
    breakpointGaveta: 1100,
    alturaCabecalho: 74
});
