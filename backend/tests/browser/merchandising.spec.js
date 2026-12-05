import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

const email = process.env.MC_TEST_OWNER;
const password = process.env.MC_TEST_PASSWORD;
test.skip(!email || !password, 'Configure uma conta OWNER descartável.');

test('gerencia promoções, combos e imagens com teclado e no celular', async ({ page }) => {
    const suffix = randomUUID().slice(0, 8);
    const browserErrors = [];
    page.on('pageerror', (error) => browserErrors.push(error.message));
    page.on('console', (entry) => {
        if (entry.text().includes('Content Security Policy')) browserErrors.push(entry.text());
    });
    await page.goto('/mission-control/login');
    await page.locator('#email').fill(email);
    await page.locator('#password').fill(password);
    await page.locator('#login-button').click();
    await expect(page.getByRole('heading', { name: 'Visão geral' })).toBeVisible();
    await page.getByRole('link', { name: 'Produtos' }).click();
    const productCategory = await page.evaluate(async (suffix) => {
        const opts = { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Mission-Control': '1' } };
        const base = '/api/v1/admin/catalog';
        const category = await fetch(base + '/categories', {
            ...opts,
            body: JSON.stringify({ name: 'Categoria teste ' + suffix })
        });
        if (!category.ok) throw Error('Falha ao criar categoria de teste');
        const { id } = await category.json();
        const product = await fetch(base + '/products', {
            ...opts,
            body: JSON.stringify({ name: 'Produto teste ' + suffix, category_id: id, price_cents: 1399 })
        });
        if (!product.ok) throw Error('Falha ao criar produto de teste');
        return (await product.json()).id;
    }, suffix);

    const tabs = page.getByRole('tablist', { name: 'Áreas do catálogo' });
    await tabs.getByRole('tab', { name: 'Produtos' }).focus();
    await page.keyboard.press('ArrowRight');
    await expect(tabs.getByRole('tab', { name: 'Categorias' })).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(tabs.getByRole('tab', { name: 'Promoções' })).toHaveAttribute('aria-selected', 'true');
    await page.getByRole('button', { name: 'Nova promoção' }).click();
    const editor = page.locator('#offer-editor');
    await editor.getByLabel('Nome', { exact: true }).fill('Promoção teste ' + suffix);
    await editor.getByLabel('Produto teste ' + suffix, { exact: true }).check();
    await editor.getByLabel('Fim (Fortaleza)').fill('2099-08-31T18:00');
    await editor.getByRole('button', { name: 'Prévia de preços' }).click();
    await expect(page.locator('#offer-preview')).toContainText(/13,99.*12,59/);
    await editor.getByRole('button', { name: 'Salvar' }).click();
    await expect(editor).not.toBeVisible();
    await expect(page.getByText('Promoção teste ' + suffix, { exact: true })).toBeVisible();

    await tabs.getByRole('tab', { name: 'Combos' }).click();
    await page.getByRole('button', { name: 'Novo combo' }).click();
    await editor.getByLabel('Nome', { exact: true }).fill('Combo teste ' + suffix);
    await editor.getByLabel('Preço do combo (R$)').pressSequentially('999');
    await editor.getByRole('button', { name: 'Adicionar produto' }).click();
    await editor.getByRole('combobox', { name: 'Produto', exact: true }).selectOption(productCategory);
    await editor.getByRole('button', { name: 'Prévia de preços' }).click();
    await expect(page.locator('#offer-preview')).toContainText(/Economia:.*4,00/);
    await editor.getByRole('button', { name: 'Escolher na biblioteca' }).click();
    const picker = page.getByRole('dialog', { name: 'Escolher imagem' });
    const image = await page.evaluate((tag) => {
        const canvas = document.createElement('canvas');
        canvas.width = 120;
        canvas.height = 48;
        const context = canvas.getContext('2d');
        context.fillStyle = '#ffa347';
        context.font = '16px sans-serif';
        context.fillText(tag, 8, 24);
        return canvas.toDataURL('image/png').split(',')[1];
    }, suffix);
    await picker.locator('input[type="file"]').setInputFiles({
        name: 'foto-teste-' + suffix + '.png',
        mimeType: 'image/png',
        buffer: Buffer.from(image, 'base64')
    });
    await expect(picker.locator('canvas')).toBeVisible();
    await picker.getByRole('button', { name: 'Enviar imagem' }).click();
    await expect(picker).not.toBeVisible();
    await expect(editor.getByLabel('Imagem', { exact: true })).toHaveValue(/^biblioteca\//);
    await editor.getByRole('button', { name: 'Salvar' }).click();
    await expect(editor).not.toBeVisible();

    await tabs.getByRole('tab', { name: 'Imagens' }).click();
    await expect(page.locator('.library-card').filter({ hasText: 'foto-teste-' + suffix })).toContainText('Em uso');
    await page.setViewportSize({ width: 390, height: 844 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    await page.reload();
    await expect(tabs.getByRole('tab', { name: 'Imagens' })).toHaveAttribute('aria-selected', 'true');
    expect(browserErrors).toEqual([]);
});
