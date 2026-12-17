import { LIMITE_QUANTIDADE } from './config.js';
import { selecoesEditaveis } from './catalogo-publicado.js';
import { adicionaisCentavos, adicionaisSelecionados, produtoDoItem, variante } from './catalogo.js';
import { emCentavos, formatarMoeda, precoValido } from './monetario.js';

/** Estado local da sessão. A persistência modifica a mesma coleção em vez de substituí-la. */
export function criarEstadoCarrinho() {
    return { itens: new Map(), proximoId: 1 };
}
export const quantidadeValida = (qtd) => Number.isSafeInteger(qtd) && qtd >= 1 && qtd <= LIMITE_QUANTIDADE;

/* VALIDAÇÃO E TOTAIS */

/** Resume escolhas válidas em centavos e sinaliza linhas pendentes. */
export function resumoCarrinho(carrinho) {
    let totalCentavos = 0,
        qtd = 0,
        pendente = false,
        invalido = false;

    for (const item of carrinho.values()) {
        const p = produtoDoItem(item);
        if (
            !p ||
            !quantidadeValida(item.quantidade) ||
            !Array.isArray(item.adicionais) ||
            adicionaisSelecionados(p, item.adicionais, item).length !== item.adicionais.length
        ) {
            invalido = true;
            continue;
        }
        const escolha = variante(p, item);
        qtd += item.quantidade;
        totalCentavos += precoUnidade(p, item, escolha) * item.quantidade;
        if (
            !escolha ||
            !precoValido(escolha.preco) ||
            (item.publicado?.editavel &&
                selecoesEditaveis(p, item.adicionais).some(
                    ({ escolhidas, minimum, maximum }) => escolhidas.length < minimum || escolhidas.length > maximum
                ))
        )
            pendente = true;
    }

    return { subtotalCentavos: totalCentavos, qtd, pendente, invalido };
}
export function precoUnidade(p, item, escolha) {
    return (precoValido(escolha?.preco) ? emCentavos(escolha.preco) : 0) + adicionaisCentavos(p, item);
}

export function subtotalGrupo(p, registros, escolha) {
    if (!escolha) return 'Selecione as opções';
    if (!precoValido(escolha.preco)) return 'Preço indisponível';

    const centavos = registros.reduce((total, [, item]) => total + precoUnidade(p, item, escolha) * item.quantidade, 0);
    return formatarMoeda(centavos / 100);
}

/* AGRUPAMENTO DO CARRINHO */

export const chaveGrupo = (item) =>
    JSON.stringify(
        item.publicado
            ? [item.produtoId, item.publicado.release, item.publicado.line]
            : [item.produtoId, item.grupo, item.opcaoId]
    );
export const chavePersonalizacao = (item) => JSON.stringify([[...item.adicionais].sort(), item.observacao.trim()]);
export const quantidadeGrupo = (registros) => registros.reduce((qtd, [, item]) => qtd + item.quantidade, 0);
export function personalizacoesDiferentes(registros) {
    if (registros.length < 2) return false;
    const referencia = chavePersonalizacao(registros[0][1]);
    return registros.some(([, item], indice) => indice > 0 && chavePersonalizacao(item) !== referencia);
}

export function gruposCarrinho(carrinho) {
    const grupos = new Map();
    for (const registro of carrinho) {
        const chave = chaveGrupo(registro[1]);
        if (!grupos.has(chave)) grupos.set(chave, []);
        grupos.get(chave).push(registro);
    }
    return grupos;
}
