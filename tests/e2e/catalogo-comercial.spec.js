import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

const ref = JSON.parse(
    readFileSync(new URL('../../backend/tests/commercial_catalog_reference.json', import.meta.url), 'utf8')
);
const snapshot = {
    release_id: ref.release_id,
    categories: ref.catalog.categories,
    products: ref.catalog.products.map((p) => ({ ...p, effective_cents: p.price_cents, promotion: null })),
    combos: ref.catalog.combos
};

async function openCatalog(page, catalog = snapshot) {
    await page.route((url) => url.pathname.startsWith('/homologacao/'), async (route) => {
        const url = new URL(route.request().url());
        if (url.pathname === '/homologacao/') {
            await route.fulfill({ path: 'index.html', contentType: 'text/html' });
            return;
        }
        url.pathname = url.pathname.slice('/homologacao'.length);
        await route.fulfill({ response: await route.fetch({ url: url.href }) });
    });
    await page.route('**/api/v1/catalog', (route) => route.fulfill({ json: catalog }));
    await page.route('**/api/v1/catalog/images/**', (route) =>
        route.fulfill({ path: 'images/' + route.request().url().split('/images/')[1] })
    );
    await page.goto('/homologacao/');
}

async function checkCommercial(page) {
    await expect(page.locator('#grid .card')).toHaveCount(45);
    await expect(page.locator('#chips .chip')).toHaveCount(6);
    for (const category of snapshot.categories) {
        const products = snapshot.products.filter((p) => p.category_id === category.id);
        await page.getByRole('button', { name: category.name, exact: true }).click();
        const cards = page.locator('#grid .card:not([hidden])');
        await expect(cards.locator('h3')).toHaveText(products.map((p) => p.name));
        for (const [index, product] of products.entries()) {
            const card = cards.nth(index);
            await expect(card.locator('button')).toHaveAttribute('data-id', product.id);
            await expect(card.locator('.descricao')).toHaveText(
                product.description || 'Imagem ilustrativa. Consulte os detalhes com a hamburgueria.'
            );
            await expect(card.locator('.preco')).toHaveText(
                new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(product.price_cents / 100)
            );
            await expect(card.locator('img')).toHaveAttribute('src', '/api/v1/catalog/images/' + product.image);
            await card.locator('img').scrollIntoViewIfNeeded();
            await expect
                .poll(() => card.locator('img').evaluate((img) => img.complete && img.naturalWidth > 0))
                .toBe(true);
        }
    }
}

for (const width of [390, 1440]) {
    test(`catálogo comercial completo em ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await openCatalog(page);
        await checkCommercial(page);
    });
}

test('a candidata com fixture de QA é reprovada pelo contrato comercial', async ({ page }) => {
    await openCatalog(page, {
        ...snapshot,
        products: [{ ...snapshot.products[0], name: 'Hambúrguer QA Privacidade' }]
    });
    await expect(page.locator('#grid .card')).toHaveCount(1);
    await expect(page.locator('#grid .card h3')).toHaveText('Hambúrguer QA Privacidade');
    await expect(checkCommercial(page)).rejects.toThrow();
});

const remoteOrigin = process.env.ORB_CATALOG_PREVIEW_ORIGIN;

test('publicação protegida: API e interface comercial correspondem à referência', async ({ page }) => {
    test.skip(!remoteOrigin, 'Execute no Preview protegido após comprovar o isolamento.');
    const origin = new URL(remoteOrigin);
    expect(origin.protocol).toBe('https:');
    const bypass = process.env.ORB_EXISTING_AUTOMATION;
    expect(Boolean(bypass)).toBe(true);
    await page.route('**/*', (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== origin.origin) return route.abort();
        return route.continue({ headers: { ...route.request().headers(), 'x-vercel-protection-bypass': bypass } });
    });
    const response = await page.request.get(new URL('/api/v1/catalog', origin).href, {
        headers: { 'x-vercel-protection-bypass': bypass, 'Cache-Control': 'no-cache' },
        maxRedirects: 0
    });
    expect(response.status()).toBe(200);
    expect(await response.json()).toEqual(snapshot);
    await page.goto(new URL('/homologacao/', origin).href);
    await checkCommercial(page);
});
