import { expect, test } from '@playwright/test';

const legacyImages = ['alien.jpg', 'eclipse.jpg', 'gravidade-zero.jpg'];

test('imagens legadas preservam nomes, assinatura PNG e tipo HTTP', async ({ request }) => {
    for (const name of legacyImages) {
        const response = await request.get('/images/' + name);
        expect(response.status()).toBe(200);
        expect(response.headers()['content-type']).toBe('image/png');
        expect((await response.body()).subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
    }
});

test('pesquisa anuncia ausência de resultados e limpa o status', async ({ page }) => {
    await page.goto('/');
    await page.locator('#busca-btn').click();
    await page.locator('#busca-in').fill('xxx produto inexistente yyy');
    await expect(page.locator('#nada')).toBeVisible();
    await expect(page.locator('#status-busca')).toHaveAttribute('role', 'status');
    await expect(page.locator('#status-busca')).toHaveText('Nenhum produto encontrado.');
    await page.locator('#busca-in').fill('');
    await expect(page.locator('#nada')).toBeHidden();
    await expect(page.locator('#status-busca')).toBeEmpty();
});

test('imagem de card com falha recebe fallback sem repetir carregamento', async ({ page }) => {
    await page.goto('/');
    const image = page.locator('.card:not([hidden]) img').first();
    const original = await image.getAttribute('src');
    await image.evaluate((element) => element.dispatchEvent(new Event('error')));
    await expect(image).not.toHaveAttribute('src', original);
    await expect(image).not.toHaveAttribute('srcset', /.+/);
    const fallback = await image.getAttribute('src');
    await image.evaluate((element) => element.dispatchEvent(new Event('error')));
    await expect(image).toHaveAttribute('src', fallback);
    await expect.poll(() => image.evaluate((element) => element.complete && element.naturalWidth > 0)).toBe(true);
});
