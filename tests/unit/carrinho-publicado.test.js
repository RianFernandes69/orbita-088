import assert from 'node:assert/strict';
import { test } from 'node:test';

test('restaura o preço vigente e descarta escolhas que exigem revisão', async () => {
    const id = '00000000-0000-0000-0000-000000000001';
    const categoria = '00000000-0000-0000-0000-000000000002';
    const release = '00000000-0000-0000-0000-000000000003';
    const anterior = '00000000-0000-0000-0000-000000000004';
    globalThis.location = new URL('https://example.test/homologacao/');
    globalThis.fetch = async () =>
        Response.json({
            release_id: release,
            categories: [{ id: categoria, name: 'Bebidas' }],
            products: [
                {
                    id,
                    category_id: categoria,
                    name: 'Bebida',
                    description: '',
                    image: null,
                    price_cents: 2000,
                    effective_cents: 1800,
                    groups: { category: [], product: [] }
                }
            ],
            combos: []
        });

    const { normalizarRegistros } = await import('../../js/dados/registros.js');
    const { resumoCarrinho } = await import('../../js/carrinho.js');
    const item = {
        produtoId: id,
        quantidade: 2,
        adicionais: [],
        publicado: {
            release: anterior,
            label: '',
            line: { kind: 'product', expected_unit_cents: 1490, selections: [] }
        }
    };
    const personalizado = { ...item, adicionais: ['product-0-0'] };
    const removido = { ...item, produtoId: '00000000-0000-0000-0000-000000000005' };
    const { itens, catalogoMudou, exigeNovaEscolha } = normalizarRegistros({
        itens: [
            [1, item],
            [2, personalizado],
            [3, removido]
        ]
    });
    assert.equal(catalogoMudou, true);
    assert.equal(exigeNovaEscolha, true);
    assert.equal(itens.size, 2);
    assert.equal(itens.get(1).publicado.release, release);
    assert.equal(resumoCarrinho(itens).subtotalCentavos, 3600);
});
