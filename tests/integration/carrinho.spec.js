import { abrirCarrinho, abrirSite, adicionar, expect, selecionarRetirada, test } from '../navegador.js';

const chave = 'orbita088-carrinho-v841';

test('persiste adicionais e observações por unidade no IndexedDB e no espelho', async ({ page, pedidos }) => {
    await abrirSite(page);
    await adicionar(page, 2);
    await page.locator('[data-personalizar-unidades]').click();
    await page.locator('[data-alternar-adicionais]').first().click();
    await page.locator('[data-item-adicional]').first().check();
    await page.locator('[data-obs-item]').first().fill('Sem cebola');
    await expect
        .poll(() => page.evaluate((k) => JSON.parse(localStorage.getItem(k)).itens[0][1].observacao, chave))
        .toBe('Sem cebola');
    const snapshot = await page.evaluate(
        (k) =>
            new Promise((resolve, reject) => {
                const abrir = indexedDB.open(k);
                abrir.onerror = reject;
                abrir.onsuccess = () => {
                    const r = abrir.result.transaction('estado').objectStore('estado').get(k);
                    r.onsuccess = () => resolve(JSON.parse(r.result));
                    r.onerror = reject;
                };
            }),
        chave
    );
    expect(snapshot.itens.map(([, x]) => x.adicionais.length)).toEqual([1, 0]);
    await page.reload();
    await expect(page.locator('#itens .item')).toHaveCount(1);
    await page.locator('[data-personalizar-unidades]').click();
    await expect(page.locator('[data-resumo-unidade]').first()).toContainText('Sem cebola');
    expect(pedidos).toHaveLength(0);
});

test('migra registro legado no localStorage e descarta quantidades incompatíveis', async ({ page }) => {
    await page.addInitScript((k) => {
        if (!localStorage.getItem(k)) {
            const item = { produtoId: 1, opcaoId: 1, quantidade: 2, observacao: 'Legado' };
            localStorage.setItem(
                k,
                JSON.stringify({
                    itens: [
                        [1, item],
                        [9, { ...item, quantidade: 999 }]
                    ]
                })
            );
        }
    }, chave);
    await abrirSite(page);
    await expect(page.locator('#badge')).toHaveText('2');
    await page.locator('[data-personalizar-unidades]').click();
    await expect(page.locator('[data-resumo-unidade]')).toHaveText([/Legado/, /Legado/]);
    await expect(page.locator('#estado-armazenamento')).toContainText('recuperados');
});

test('recupera espelho corrompido com a revisão válida do IndexedDB', async ({ page }) => {
    await abrirSite(page);
    await adicionar(page, 2);
    await page.waitForFunction(
        (k) =>
            new Promise((resolve) => {
                const pedido = indexedDB.open(k);
                pedido.onsuccess = () => {
                    const r = pedido.result.transaction('estado').objectStore('estado').get(k);
                    r.onsuccess = () => resolve(Boolean(r.result));
                };
            }),
        chave
    );
    await page.evaluate((k) => localStorage.setItem(k, '{incorreto'), chave);
    await page.reload();
    await expect(page.locator('#badge')).toHaveText('2');
    await expect.poll(() => page.evaluate((k) => JSON.parse(localStorage.getItem(k)).itens.length, chave)).toBe(2);
});

test('serializa ações simultâneas e sincroniza a limpeza em três abas', async ({ page, context }) => {
    const segunda = await context.newPage(),
        terceira = await context.newPage();
    await Promise.all([page, segunda, terceira].map((p) => abrirSite(p)));
    await Promise.all([page, segunda, terceira].map((p) => p.locator('.adicionar-carrinho').first().click()));
    await Promise.all([page, segunda, terceira].map((p) => expect(p.locator('#badge')).toHaveText('3')));
    for (const p of [page, segunda, terceira]) await expect(p.locator('#itens .item')).toHaveCount(1);
    await segunda.locator('#limpar').click();
    await Promise.all([page, segunda, terceira].map((p) => expect(p.locator('#badge')).toHaveText('0')));
});

test('rejeita limpar a partir de revisão desatualizada e preserva o novo item', async ({ page, context }) => {
    const segunda = await context.newPage();
    await Promise.all([abrirSite(page), abrirSite(segunda)]);
    await adicionar(page);
    await expect(segunda.locator('#badge')).toHaveText('1');
    await page.evaluate(
        (k) =>
            new Promise((resolve) => {
                const abrir = indexedDB.open(k);
                abrir.onsuccess = () => {
                    const t = abrir.result.transaction('estado', 'readwrite');
                    const loja = t.objectStore('estado');
                    let esperar = true;
                    window.liberarTeste = () => {
                        esperar = false;
                    };
                    function manter() {
                        if (esperar) loja.get(k).onsuccess = manter;
                    }
                    loja.get(k).onsuccess = () => {
                        manter();
                        resolve();
                    };
                };
            }),
        chave
    );
    await page.locator('.adicionar-carrinho').first().click();
    await segunda.locator('#limpar').click();
    await page.evaluate(() => window.liberarTeste());
    await expect(segunda.locator('#toast-txt')).toContainText('outra aba');
    await expect(segunda.locator('#badge')).toHaveText('2');
});

test('prepara pedido e oferece cópia manual se a área de transferência falhar', async ({ page, pedidos }) => {
    await page.addInitScript(() =>
        Object.defineProperty(navigator, 'clipboard', {
            value: {
                writeText: async () => {
                    throw new Error('Área de transferência indisponível no teste');
                }
            }
        })
    );
    await abrirSite(page);
    await adicionar(page);
    await abrirCarrinho(page);
    await selecionarRetirada(page);
    await page.getByText('Pix', { exact: true }).click();
    await page.getByRole('button', { name: 'Prefiro copiar meu pedido' }).click();
    expect(pedidos).toHaveLength(0);
    await page.locator('#copiar-pedido').click();
    await expect(page.locator('#texto-pedido')).toHaveValue(/Cliente Teste/);
    await page.locator('#whatsapp-sem-texto').click();
    await expect.poll(() => pedidos[0]?.href).toBe('https://wa.me/5588996344919');
});

test('seleção de variante atualiza o preço e persiste após recarregar', async ({ page }) => {
    await abrirSite(page);
    const chips = page.locator('#chips [data-cat]');
    const candidato = await page.evaluate(async () => {
        const { CARDAPIO } = await import('/js/produtos.js');
        const produto = CARDAPIO.find((p) => p.agrupado && p.opcoes.length > 1);
        return { id: produto.id, categoria: produto.cat, primeira: produto.opcoes[0] };
    });
    await chips.filter({ hasText: candidato.categoria }).first().click();
    await page.locator(`.adicionar-carrinho[data-id="${candidato.id}"]`).click();
    await expect(page.locator('#badge')).toHaveText('1');
    await abrirCarrinho(page);
    await expect(page.locator('#itens .pendente')).toBeVisible();
    await page.locator('[data-grupo-carrinho]').selectOption(candidato.primeira.grupo);
    await page.locator('[data-opcao-carrinho]').selectOption(String(candidato.primeira.id));
    const preco = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(
        candidato.primeira.preco
    );
    await expect(page.locator('#itens .vl')).toHaveText(preco);
    await page.reload();
    await expect(page.locator('#badge')).toHaveText('1');
    await expect(page.locator('[data-opcao-carrinho]')).toHaveValue(String(candidato.primeira.id));
});
