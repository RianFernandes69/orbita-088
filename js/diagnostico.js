import { VERSAO } from './config.js';

export const diagnosticosEmitidos = new Set();

const categorias = {
    'catalogo-resposta-invalida': 'catalogo',
    'catalogo-rede-ou-timeout': 'rede',
    'catalogo-indisponivel': 'catalogo',
    'leitura-armazenamento': 'persistencia',
    'gravacao-armazenamento': 'persistencia',
    'carrinho-ilegivel': 'persistencia',
    'registros-carrinho-incompativeis': 'persistencia',
    'transacao-carrinho': 'persistencia',
    'abertura-carrinho': 'persistencia',
    'alteracao-carrinho': 'carrinho',
    'preparacao-pedido': 'checkout',
    'abertura-whatsapp': 'whatsapp',
    'fechamento-janela-whatsapp': 'whatsapp',
    'copia-pedido': 'checkout'
};

export function registrarFalha(codigo) {
    const http = typeof codigo === 'string' && /^catalogo-http-[1-5]\d{2}$/.test(codigo);
    const conhecido = typeof codigo === 'string' && Object.hasOwn(categorias, codigo);
    const seguro = http || conhecido ? codigo : 'falha-desconhecida';
    if (diagnosticosEmitidos.has(seguro)) return;
    diagnosticosEmitidos.add(seguro);
    console.warn(`Órbita 088 [${VERSAO}] [${http ? 'rede' : categorias[seguro] || 'geral'}]: ${seguro}`);
}
