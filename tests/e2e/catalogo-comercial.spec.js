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
    await page.route(
        (url) => url.pathname.startsWith('/homologacao/'),
        async (route) => {
            const url = new URL(route.request().url());
            if (url.pathname === '/homologacao/') {
                await route.fulfill({ path: 'index.html', contentType: 'text/html' });
                return;
            }
            url.pathname = url.pathname.slice('/homologacao'.length);
            await route.fulfill({ response: await route.fetch({ url: url.href }) });
        }
    );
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
        // Cada combinação percorre os 45 cards e aguarda as imagens carregadas sob demanda.
        test.slow();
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

test('homologação prepara e copia pedido sem abrir WhatsApp ou outro destino', async ({ page, context }) => {
    const external = [];
    const popups = [];
    await context.route('**/*', (route) => {
        if (
            new URL(route.request().url()).origin === new URL(page.url()).origin ||
            new URL(route.request().url()).hostname === '127.0.0.1'
        )
            return route.continue();
        external.push(new URL(route.request().url()).origin);
        return route.abort();
    });
    context.on('page', (popup) => popups.push(popup));
    await page.addInitScript(() => {
        window.qaPopupAttempts = 0;
        window.open = () => {
            window.qaPopupAttempts++;
            return null;
        };
        Object.defineProperty(navigator, 'clipboard', {
            configurable: true,
            value: {
                writeText: async () => {
                    throw new Error('Cópia manual no teste');
                }
            }
        });
    });
    await page.clock.setFixedTime(new Date('2026-12-02T22:30:00Z'));
    let quoteCount = 0;
    await page.route('**/api/v1/catalog/quote', async (route) => {
        quoteCount++;
        const { release_id, lines } = route.request().postDataJSON();
        const items = lines.map((line) => ({
            catalog_id: line.catalog_id,
            quantity: line.quantity,
            unit_cents: line.expected_unit_cents,
            line_cents: line.expected_unit_cents * line.quantity
        }));
        await route.fulfill({
            json: { release_id, items, subtotal_cents: items.reduce((sum, item) => sum + item.line_cents, 0) }
        });
    });
    await openCatalog(page);
    await page.locator('#grid .card .adicionar-carrinho').first().click();
    if (await page.evaluate(() => innerWidth <= 1100)) await page.locator('#abrir-carrinho').click();
    await page.locator('#cliente-nome').fill('Cliente Sintético');
    await page.getByText('Retirada', { exact: true }).click();
    await page.getByText('Pix', { exact: true }).click();
    await page.locator('#finalizar').click();
    await expect(page.locator('#estado-pedido')).toContainText('homologação');
    await expect(page.locator('#whatsapp-preenchido')).toHaveText('Ver resumo de teste');
    await page.locator('#whatsapp-preenchido').click();
    await expect(page.locator('#estado-pedido')).toHaveText('Resumo de teste. Nenhuma mensagem foi enviada.');
    await expect(page.locator('#texto-pedido')).toHaveValue(/WEB-[a-f0-9]{24}/);
    await expect(page.locator('#texto-pedido')).not.toHaveValue(/Cliente Sintético/);
    await page.locator('#copiar-pedido').click();
    await expect(page.locator('#texto-pedido')).toHaveValue(/Cliente Sintético/);
    expect(quoteCount).toBe(3);
    expect(await page.evaluate(() => window.qaPopupAttempts)).toBe(0);
    expect(popups).toEqual([]);
    await page.goto('/homologacao/privacidade.html');
    await expect(page.locator('a[href*="wa.me"], a[href*="whatsapp"]')).toHaveCount(0);
    expect(external).toEqual([]);
});

const remoteOrigin = process.env.ORB_CATALOG_PREVIEW_ORIGIN;

test('publicação protegida: API e interface comercial correspondem à referência', async ({ page }) => {
    test.skip(!remoteOrigin, 'Execute no Preview protegido após comprovar o isolamento.');
    test.slow();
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
