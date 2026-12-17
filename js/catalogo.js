import { carregarPublicado, codificarCatalogo, emHomologacao, gruposEditaveis } from './catalogo-publicado.js';
import { emCentavos, precoValido } from './monetario.js';
import { normalizarBusca } from './util.js';

/* CARREGAMENTO DO CATÁLOGO */

// O menu independente só é carregado na raiz.
const produtos = emHomologacao ? {} : await import('./produtos.js').catch(() => ({}));
const ADICIONAIS_AVULSOS = produtos.ADICIONAIS_AVULSOS ?? [];
const ADICIONAIS_POR_CATEGORIA = produtos.ADICIONAIS_POR_CATEGORIA ?? {};
export const IMAGENS_OTIMIZADAS = produtos.IMAGENS_OTIMIZADAS ?? {};
export const IMG_PADRAO = produtos.IMG_PADRAO ?? 'images/produto-provisorio.png';
export const catalogoPublicado = await carregarPublicado();
export const catalogo = emHomologacao ? codificarCatalogo(catalogoPublicado.snapshot) : (produtos.CARDAPIO ?? []);
const produtosCarrinho = new Map([...catalogo, ...(emHomologacao ? [] : ADICIONAIS_AVULSOS)].map((p) => [p.id, p]));

/* CONSULTAS E VARIANTES */

export const porBase = (id) => catalogo.find((p) => p.id === id || p.id === Number(id));
export const produtoDoItem = (item) => produtosCarrinho.get(item.produtoId);
export const adicionaisDisponiveis = (p, item) =>
    p?.publicado
        ? item?.publicado?.editavel
            ? gruposEditaveis(p).flatMap(({ options }) => options)
            : []
        : ADICIONAIS_POR_CATEGORIA[p?.cat] || [];
export const adicionaisSelecionados = (p, ids, item) =>
    Array.isArray(ids) ? adicionaisDisponiveis(p, item).filter((a) => ids.includes(a.id) && precoValido(a.preco)) : [];
export const adicionaisCentavos = (p, item) =>
    adicionaisSelecionados(p, item.adicionais, item).reduce(
        (total, adicional) => total + emCentavos(adicional.preco),
        0
    );
export function variante(p, item) {
    if (!p) return null;
    if (p.publicado) return item.publicado ? { preco: item.publicado.line.expected_unit_cents / 100 } : null;
    if (!p.opcoes) return p;

    return p.opcoes.find((o) => o.id === item.opcaoId && (!p.agrupado || o.grupo === item.grupo)) || null;
}

export function nomeProdutoCompleto(p) {
    const cat = normalizarBusca(p.cat);

    if (cat === 'adicionais para hamburgueres') return `${p.nome} (adicional para hambúrguer)`;

    if (cat === 'adicionais para sanduiches') return `${p.nome} (adicional para sanduíche)`;

    return p.nome;
}

/* OBSERVAÇÕES DOS PRODUTOS */

export const CATEGORIAS_COM_OBSERVACAO = new Set(['hamburgueres', 'sanduiches', 'sucos']);

export const aceitaObservacao = (p) =>
    !!p && (Boolean(p.publicado) || CATEGORIAS_COM_OBSERVACAO.has(normalizarBusca(p.cat)));

export const exemploObservacao = (p) =>
    normalizarBusca(p.cat) === 'sucos' ? 'Ex.: com açúcar ou sem açúcar' : 'Ex.: retirar salada, mais maionese';
