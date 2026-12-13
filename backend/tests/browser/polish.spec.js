import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import axe from 'axe-core';

const owner = process.env.MC_TEST_OWNER;
const password = process.env.MC_TEST_PASSWORD;
const captures = fileURLToPath(new URL('../../../docs/qa-v988-polish-capturas/', import.meta.url));
test.skip(!owner || !password, 'Configure uma conta OWNER e um PostgreSQL descartáveis.');

test('polimento · ranking real, editor, estados vazios e layout nos dois temas', async ({ page }) => {
    test.setTimeout(90000);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (entry) => {
        if (entry.text().includes('Content Security Policy')) errors.push(entry.text());
    });
    await page.route('**/qa-axe.js', (route) => route.fulfill({ contentType: 'text/javascript', body: axe.source }));
    await page.goto('/mission-control/login');
    await page.locator('#email').fill(owner);
    await page.locator('#password').fill(password);
    await page.locator('#login-button').click();
    await expect(page.getByRole('heading', { name: 'Visão geral', exact: true })).toBeVisible();

    const names = ['Decola Bacon', 'Anéis de Saturno', 'Batata Cheddar'];
    await page.evaluate(async (names) => {
        async function write(path, body, method = 'POST') {
            const response = await fetch('/api/v1/admin' + path, {
                method,
                headers: { 'Content-Type': 'application/json', 'X-Mission-Control': '1' },
                body: JSON.stringify(body)
            });
            if (!response.ok) throw new Error('Falha no preparo de QA: ' + path + ' · ' + response.status);
            return response.json();
        }
        const category = await write('/catalog/categories', { name: 'Seleção de demonstração' });
        const images = ['hamburgueres-240.webp', 'onion-rings-240.webp', 'batata-cheddar-bacon-240.webp'];
        const products = await Promise.all(
            names.map((name, index) =>
                write('/catalog/products', {
                    name,
                    category_id: category.id,
                    price_cents: [4190, 2490, 2890][index],
                    image: 'v811/' + images[index]
                })
            )
        );
        for (const [index, product] of products.entries()) {
            const draft = {
                fulfillment: 'pickup',
                lines: [
                    { kind: 'product', catalog_id: product.id, revision: product.revision, quantity: [12, 7, 3][index] }
                ]
            };
            const quote = await write('/orders/quote', draft);
            const order = await write('/orders', {
                ...draft,
                customer: ['Cliente de demonstração', 'Atendimento de demonstração', 'Retirada de demonstração'][index],
                payment: ['pix', 'credit', 'cash'][index],
                quote_token: quote.quote_token,
                external_reference: crypto.randomUUID(),
                idempotency_key: crypto.randomUUID()
            });
            for (const [revision, status] of ['confirmed', 'preparing', 'ready', 'completed'].entries()) {
                await write('/orders/' + order.id + '/status', { status, revision: revision + 1 }, 'PATCH');
            }
        }
        const draft = {
            fulfillment: 'pickup',
            lines: [{ kind: 'product', catalog_id: products[0].id, revision: products[0].revision, quantity: 1 }]
        };
        const quote = await write('/orders/quote', draft);
        await write('/orders', {
            ...draft,
            customer: 'Pedido de demonstração',
            payment: 'pix',
            quote_token: quote.quote_token,
            external_reference: crypto.randomUUID(),
            idempotency_key: crypto.randomUUID()
        });
    }, names);
    await page.reload();

    const nav = page.getByRole('navigation', { name: 'Seções administrativas' });
    async function go(name, width) {
        if (width <= 860) {
            await page.getByRole('button', { name: 'Expandir menu' }).click();
        }
        await nav.getByRole('link', { name, exact: true }).click();
        await expect(page.getByRole('heading', { name, level: 1, exact: true })).toBeVisible();
    }
    async function geometry(width) {
        await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    }
    async function audit(selector) {
        if (!(await page.evaluate(() => Boolean(window.axe)))) await page.addScriptTag({ url: '/qa-axe.js' });
        expect(
            await page.evaluate(
                async (scope) =>
                    (await window.axe.run(scope)).violations.map(({ id, nodes }) => ({
                        id,
                        targets: nodes.map(({ target }) => target)
                    })),
                selector
            )
        ).toEqual([]);
    }
    async function screenshot(prefix, device, fullPage = true) {
        if (process.env.MC_POLISH_CAPTURE !== '1') return;
        await page.evaluate(() => document.activeElement?.blur());
        await page.screenshot({ path: captures + prefix + '-' + device + '.png', fullPage });
    }

    for (const [device, width, height] of [
        ['desktop', 1440, 900],
        ['mobile', 390, 844]
    ]) {
        await page.setViewportSize({ width, height });
        if (device === 'mobile') await page.getByRole('button', { name: 'Ativar tema claro' }).click();
        await go('Visão geral', width);
        const ranking = page.locator('#overview-top-products li');
        await expect(ranking).toHaveCount(3);
        await expect(ranking.locator('strong')).toHaveText(names);
        await expect(ranking.locator('meter')).toHaveCount(3);
        await expect(ranking.locator('.ranking-revenue').first()).toContainText('502,80');
        await expect(page.locator('#metrics .metric')).toHaveCount(4);
        await expect(page.locator('.overview-single-day')).toBeVisible();
        await geometry(width);
        await audit('#overview');
        await screenshot('visao-geral', device);
        const rankLink = page.getByRole('link', { name: 'Ver ranking completo em Relatórios' });
        await rankLink.focus();
        await page.keyboard.press('Enter');
        await expect(page.locator('#report-product-ranking h2')).toBeFocused();
        await expect(page.locator('#report-product-ranking')).toContainText(names[0]);
        await screenshot('relatorios', device);

        await go('Pedidos', width);
        await expect(page.locator('#order-rows .order-list-key').first()).toContainText('ORB-');
        await expect(page.locator('#order-rows .order-list-badge').first()).toBeVisible();
        await geometry(width);
        await screenshot('pedidos', device);
        await page.getByRole('button', { name: 'Novo pedido' }).click();
        const dialog = page.getByRole('dialog', { name: 'Novo pedido' });
        await expect(dialog.getByRole('button', { name: 'Registrar pedido' })).toBeInViewport();
        await expect(dialog.getByRole('button', { name: 'Calcular total' })).toBeInViewport();
        await audit('#order-editor');
        await geometry(width);
        await screenshot('novo-pedido', device, false);
        await page.keyboard.press('Escape');
        await expect(dialog).toBeHidden();

        await go('Produtos', width);
        await expect(page.locator('#catalog-rows .catalog-thumb').first()).toBeVisible();
        await geometry(width);
        await screenshot('produtos', device);
        await go('Avaliações', width);
        await page.getByRole('searchbox', { name: 'Buscar' }).fill('sem-correspondencia-qa');
        await page.getByRole('button', { name: 'Filtrar' }).click();
        await expect(page.getByText('Nenhuma avaliação corresponde aos filtros.')).toBeVisible();
        await expect(page.locator('.review-scorecard').first().locator('dd')).toHaveText('—');
        await geometry(width);
        await go('Equipe', width);
        await expect(page.locator('#user-list .team-avatar').first()).toBeVisible();
        await geometry(width);
        await go('Configurações', width);
        await expect(page.getByRole('group', { name: 'Horários de atendimento' })).toBeVisible();
        await geometry(width);
    }
    expect(errors).toEqual([]);
});

test('compartilha a consulta em andamento e ignora uma seleção de período substituída', async ({ page }) => {
    await page.goto('/mission-control/login');
    await page.locator('#email').fill(owner);
    await page.locator('#password').fill(password);
    await page.locator('#login-button').click();
    await expect(page.locator('#console')).toBeVisible();

    const metrics = '**/api/v1/admin/orders/metrics?**';
    const periods = [];
    let release;
    const hold = new Promise((resolve) => (release = resolve));
    await page.route(metrics, async (route) => {
        const period = new URL(route.request().url()).searchParams.get('period');
        periods.push(period);
        if (period === 'week') await hold;
        await route.continue();
    });

    const period = page.getByRole('combobox', { name: 'Período' });
    await period.selectOption('week');
    await expect.poll(() => periods).toEqual(['week']);
    await page.evaluate(() => (location.hash = 'relatorios'));
    await expect(page.locator('#report-charts')).toBeVisible();
    await period.selectOption('month');
    await expect.poll(() => periods).toEqual(['week', 'month']);
    await expect(page.locator('.report-indicators')).toBeVisible();
    release();
    await page.unrouteAll({ behavior: 'wait' });
    expect(periods).toEqual(['week', 'month']);
});
