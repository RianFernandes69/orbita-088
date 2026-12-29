import { LIMITE_ID_CARRINHO, LIMITE_OBSERVACAO } from '../config.js';
import { aceitaObservacao, adicionaisSelecionados, catalogoPublicado, produtoDoItem } from '../catalogo.js';
import { migrarHamburguerPublicado } from '../catalogo-publicado.js';
import { precoValido } from '../monetario.js';
import { quantidadeValida } from '../carrinho.js';

/** Migra as unidades legadas, preservando IDs e somente os campos permitidos. */
export function normalizarRegistros(dados) {
    if (!Array.isArray(dados?.itens)) return null;
    const restaurados = new Map();
    let houveAjustes = false;
    let catalogoMudou = false;
    let exigeNovaEscolha = false;
    let seguinte =
        Number.isSafeInteger(dados.proximoId) && dados.proximoId >= 1 && dados.proximoId < LIMITE_ID_CARRINHO
            ? dados.proximoId
            : 1;
    for (const registro of dados.itens) {
        if (!Array.isArray(registro)) {
            houveAjustes = true;
            continue;
        }
        const [id, item] = registro;
        const produtoId = item?.produtoId;
        const idProduto = typeof produtoId === 'string' && /^\d+$/.test(produtoId) ? Number(produtoId) : produtoId;
        const p = produtoDoItem({ produtoId: idProduto });
        let publicado = item?.publicado;
        const validPublished =
            typeof idProduto === 'string' &&
            /^[a-f0-9-]{36}$/i.test(idProduto) &&
            typeof publicado?.release === 'string' &&
            typeof publicado?.label === 'string' &&
            Number.isSafeInteger(publicado.line?.expected_unit_cents) &&
            publicado.line.expected_unit_cents >= 0 &&
            publicado.line.expected_unit_cents <= 99_999_999 &&
            ['product', 'combo'].includes(publicado.line.kind);
        if (
            (!p && !validPublished) ||
            (p?.publicado && !validPublished) ||
            !Number.isSafeInteger(id) ||
            id < 1 ||
            id >= LIMITE_ID_CARRINHO ||
            restaurados.has(id) ||
            !quantidadeValida(item.quantidade)
        ) {
            houveAjustes = true;
            continue;
        }

        if (validPublished) {
            const release = catalogoPublicado.snapshot?.release_id;
            if (release && publicado.release !== release) {
                catalogoMudou = true;
                const atual = p?.publicado;
                // Índices de opções e componentes podem identificar outras escolhas na nova publicação.
                if (
                    !atual ||
                    atual.combo ||
                    publicado.line.kind !== 'product' ||
                    publicado.line.selections?.length ||
                    item.adicionais?.length ||
                    Object.values(atual.item.groups).some((groups) => groups.some(({ minimum }) => minimum > 0))
                ) {
                    exigeNovaEscolha = true;
                    continue;
                }
                publicado = {
                    ...publicado,
                    release,
                    line: { kind: 'product', expected_unit_cents: atual.item.effective_cents, selections: [] }
                };
            }
            const migrado = migrarHamburguerPublicado(p, publicado, catalogoPublicado.snapshot?.release_id);
            const dadosPublicados = migrado?.publicado || publicado;
            const adicionais =
                migrado?.adicionais ||
                adicionaisSelecionados(p, item.adicionais, { publicado: dadosPublicados }).map(({ id }) => id);
            if (migrado || adicionais.length !== item.adicionais?.length) houveAjustes = true;
            restaurados.set(id, {
                produtoId: idProduto,
                quantidade: item.quantidade,
                opcaoId: idProduto,
                grupo: '',
                adicionais,
                observacao: typeof item.observacao === 'string' ? item.observacao.slice(0, LIMITE_OBSERVACAO) : '',
                publicado: dadosPublicados
            });
            seguinte = Math.max(seguinte, id + 1);
            continue;
        }
        const grupo = p.agrupado && p.opcoes.some((o) => o.grupo === item.grupo) ? item.grupo : '';
        const opcaoId = p.opcoes
            ? (p.opcoes.find((o) => o.id === item.opcaoId && precoValido(o.preco) && (!p.agrupado || o.grupo === grupo))
                  ?.id ?? null)
            : p.id;
        const adicionais = adicionaisSelecionados(p, item.adicionais).map((adicional) => adicional.id);
        const observacao =
            aceitaObservacao(p) && typeof item.observacao === 'string'
                ? item.observacao.slice(0, LIMITE_OBSERVACAO)
                : '';

        if (
            (item.adicionais != null &&
                (!Array.isArray(item.adicionais) || item.adicionais.length !== adicionais.length)) ||
            (item.opcaoId != null && opcaoId !== item.opcaoId) ||
            (item.grupo && item.grupo !== grupo) ||
            (item.observacao && item.observacao !== observacao)
        )
            houveAjustes = true;

        restaurados.set(id, { produtoId: p.id, quantidade: item.quantidade, opcaoId, grupo, adicionais, observacao });
        seguinte = Math.max(seguinte, id + 1);
    }

    const carrinho = new Map();
    let proximoId = seguinte;
    for (const [id, item] of restaurados) {
        carrinho.set(id, item);
        if (!aceitaObservacao(produtoDoItem(item))) continue;

        // A personalização de uma linha antiga se aplicava a todas as suas unidades.
        const quantidade = item.quantidade;
        item.quantidade = 1;
        for (let i = 1; i < quantidade; i++) {
            carrinho.set(proximoId++, { ...item, adicionais: [...item.adicionais] });
        }
    }
    return { itens: carrinho, proximoId, houveAjustes, catalogoMudou, exigeNovaEscolha };
}
export function serializarCarrinho({ itens: carrinho, proximoId }, revisao) {
    const itens = [...carrinho].map(
        ([id, { produtoId, quantidade, opcaoId, grupo, adicionais, observacao, publicado }]) => [
            id,
            { produtoId, quantidade, opcaoId, grupo, adicionais, observacao, publicado }
        ]
    );
    return JSON.stringify({ itens, proximoId, revisao });
}
