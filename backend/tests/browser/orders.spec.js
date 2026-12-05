import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

test.skip(!process.env.MC_TEST_OWNER || !process.env.MC_TEST_PASSWORD, 'Configure uma conta OWNER descartável.');

test('registra um pedido manual, atualiza o histórico e exibe o total no painel', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (e) => {
        if (e.text().includes('Content Security Policy')) errors.push(e.text());
    });
    await page.goto('/mission-control/login');
    await page.locator('#email').fill(process.env.MC_TEST_OWNER);
    await page.locator('#password').fill(process.env.MC_TEST_PASSWORD);
    await page.locator('#login-button').click();
    await expect(page.getByRole('heading', { name: 'Visão geral', exact: true })).toBeVisible();
    const name = 'Pedido teste ' + randomUUID().slice(0, 8);
    await page.evaluate(async (name) => {
        const endpoint = '/api/v1/admin/catalog';
        const post = (path, body) =>
            fetch(endpoint + path, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'X-Mission-Control': '1' },
                body: JSON.stringify(body)
            });
        const category = await post('/categories', { name });
        if (!category.ok) throw Error('Não foi possível criar a categoria de teste.');
        const product = await post('/products', {
            name,
            category_id: (await category.json()).id,
            price_cents: 1799,
            groups: [
                {
                    name: 'Tamanho',
                    kind: 'variation',
                    minimum: 1,
                    options: [{ name: 'Grande', surcharge_cents: 201 }]
                }
            ]
        });
        if (!product.ok) throw Error('Não foi possível criar o produto de teste.');
    }, name);
    await page.getByRole('link', { name: 'Pedidos' }).click();
    await page.getByRole('button', { name: 'Novo pedido' }).click();
    const editor = page.locator('#order-editor');
    await editor.getByLabel('Nome do cliente').fill(name);
    const add = editor.getByRole('button', { name: 'Adicionar ' + name, exact: true });
    await expect(add).toBeVisible();
    const search = editor.getByRole('searchbox', { name: 'Buscar item' });
    await search.fill('sem correspondência');
    await expect(editor.getByText('Nenhum item corresponde à busca ou aos filtros.')).toBeVisible();
    await search.fill(name.toUpperCase());
    await editor.getByRole('combobox', { name: 'Categoria' }).selectOption({ label: name });
    await add.click();
    await editor.getByRole('combobox', { name: 'Opção de Tamanho' }).selectOption('Grande');
    await editor.getByRole('spinbutton', { name: 'Quantidade' }).press('ArrowUp');
    await expect(editor.locator('#order-quote-output')).toContainText('Total R$ 40,00');
    await editor.getByRole('button', { name: 'Registrar pedido' }).click();
    const detail = page.locator('#order-detail');
    await expect(detail).toBeVisible();
    await expect(detail).toContainText(name);
    await expect(detail).toContainText('Tamanho: Grande');
    for (const status of ['confirmed', 'preparing', 'ready', 'completed']) {
        await detail.getByRole('combobox', { name: 'Próximo status' }).selectOption(status);
        await detail.getByRole('button', { name: 'Atualizar status' }).click();
    }
    await expect(detail.locator('#order-transition')).toBeHidden();
    await expect(detail).toContainText('Concluído');
    await detail.getByRole('button', { name: 'Fechar', exact: true }).click();
    await page.getByRole('button', { name: 'Ativar tema claro' }).click();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('searchbox', { name: 'Buscar pedido' }).fill(name);
    await page.getByRole('button', { name: 'Filtrar' }).click();
    await expect(page.locator('#order-rows li')).toHaveCount(1);
    await expect(page.locator('#order-rows')).toContainText('Concluído');
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    await page.getByRole('button', { name: 'Expandir menu' }).click();
    await page.locator('#mobile-nav').getByRole('link', { name: 'Visão geral' }).click();
    await expect(page.locator('#metrics')).toContainText('Faturamento');
    await expect(page.locator('#metrics')).toContainText('Ticket médio');
    expect(errors).toEqual([]);
});
