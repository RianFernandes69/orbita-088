import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

const email = process.env.MC_TEST_OWNER;
const password = process.env.MC_TEST_PASSWORD;
const photos = JSON.parse(readFileSync(new URL('../../app/official_images.json', import.meta.url), 'utf8'));
test.skip(!email || !password, 'Configure uma conta OWNER descartável.');

test('agrupa os produtos, renderiza as fotos e permite publicar', async ({ page }) => {
    const name = 'Fotos QA ' + randomUUID().slice(0, 8);
    await page.goto('/mission-control/login');
    await page.locator('#email').fill(email);
    await page.locator('#password').fill(password);
    await page.locator('#login-button').click();
    await expect(page.getByRole('heading', { name: 'Visão geral' })).toBeVisible();
    await page.evaluate(
        async ({ name, photos }) => {
            async function create(endpoint, body) {
                const response = await fetch('/api/v1/admin/catalog/' + endpoint, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'X-Mission-Control': '1' },
                    body: JSON.stringify(body)
                });
                if (!response.ok) throw Error('Falha no cadastro de teste: ' + response.status);
                return response.json();
            }
            const category = await create('categories', { name });
            for (const [position, image] of photos.entries()) {
                await create('products', {
                    name: name + ' ' + position,
                    category_id: category.id,
                    price_cents: 100,
                    image,
                    position
                });
            }
        },
        { name, photos }
    );
    await page.getByRole('link', { name: 'Produtos' }).click();
    await page.getByRole('searchbox', { name: 'Pesquisar' }).fill(name);
    await page.getByRole('button', { name: 'Filtrar' }).click();
    await expect(page.locator('#catalog-status')).toHaveText(
        '1–' + photos.length + ' de ' + photos.length + ' produto(s)'
    );
    const category = page.locator('#catalog-rows details.catalog-category').filter({ hasText: name });
    await expect(category.locator('summary').first()).toContainText(name + photos.length);
    const images = category.locator('img');
    await expect(images).toHaveCount(photos.length);
    for (const img of await images.all()) {
        await img.scrollIntoViewIfNeeded();
        await expect.poll(() => img.evaluate((element) => element.naturalWidth)).toBeGreaterThan(0);
    }
    await category.locator('summary').first().click();
    await expect(images.first()).not.toBeVisible();
    await page.getByRole('navigation', { name: 'Ir para categoria' }).getByRole('button', { name }).click();
    await page.getByRole('button', { name: 'Editar ' + name + ' 0', exact: true }).click();
    const current = page.getByRole('img', { name: 'Fotografia atual do produto' });
    await expect.poll(() => current.evaluate((element) => element.naturalWidth)).toBeGreaterThan(0);
    await page.keyboard.press('Escape');
    await page.getByRole('tab', { name: 'Publicação' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Prévia atualizada.' })).toBeVisible();
    page.on('dialog', (dialog) => dialog.accept());
    await page.getByRole('button', { name: 'Publicar catálogo' }).click();
    await expect(page.getByText('Catálogo publicado.', { exact: true })).toBeVisible();
});
