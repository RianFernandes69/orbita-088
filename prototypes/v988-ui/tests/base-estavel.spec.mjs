import { fileURLToPath } from 'node:url';
import { test, expect } from '@playwright/test';
import axe from 'axe-core';

const web = new URL('../../../backend/app/web/', import.meta.url);
const sizes = [320, 375, 390, 430, 768, 1024, 1440, 1920];
const routeNames = [
    ['relatorios', 'Relatórios'],
    ['avaliacoes', 'Avaliações'],
    ['equipe', 'Equipe'],
    ['produtos', 'Produtos']
];

// Sessão exclusiva da suíte. Os endpoints de negócio retornam coleções vazias e nenhuma
// chamada é encaminhada a uma API, inclusive solicitações de escrita.
const replies = {
    '/auth/me': { id: 'qa', name: 'Sessão QA', email: 'qa@example.invalid', role: 'OWNER' },
    '/health/ready': {},
    '/admin/orders/metrics': {
        total: 0,
        revenue_cents: 0,
        average_cents: 0,
        counts: { cancelled: 0, pending: 0 },
        recent: [],
        top_products: []
    },
    '/admin/reviews': {
        total: 0,
        average: null,
        distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
        evolution: [],
        items: []
    },
    '/admin/users': [],
    '/admin/audit': [],
    '/admin/catalog/categories': [],
    '/admin/catalog/products': { total: 0, available: 0, matched: 0, items: [] }
};

test.beforeEach(async ({ page }) => {
    await page.route('**/mission-control/dashboard', (request) =>
        request.fulfill({ path: fileURLToPath(new URL('dashboard.html', web)) })
    );
    await page.route('**/mission-control/assets/**', async (request) => {
        const path = new URL(request.request().url()).pathname;
        const asset = path.match(/^\/mission-control\/assets\/((?:css|js|images)\/[\w.-]+)$/)?.[1];
        if (asset) return request.fulfill({ path: fileURLToPath(new URL(asset, web)) });
        return request.abort();
    });
    await page.route('**/api/v1/**', async (request) => {
        const path = new URL(request.request().url()).pathname.slice('/api/v1'.length);
        if (request.request().method() === 'GET' && Object.hasOwn(replies, path)) {
            return request.fulfill({ json: replies[path] });
        }
        return request.abort();
    });
    await page.emulateMedia({ reducedMotion: 'reduce' });
});

test('base · estados vazios e oito larguras nos temas escuro e claro', async ({ page }, info) => {
    const issues = [];
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('/mission-control/dashboard#relatorios');
    await expect(page.getByText('Nenhum pedido no período.')).toBeVisible();
    for (const theme of ['dark', 'light']) {
        for (const [id, name] of routeNames) {
            await page.goto('/mission-control/dashboard#' + id);
            await expect(page.getByRole('heading', { name, exact: true, level: 1 })).toBeVisible();
            if (id === 'avaliacoes') await expect(page.getByText('Sem avaliações para o filtro')).toBeVisible();
            if (id === 'equipe') {
                await page.getByRole('button', { name: 'Consultar atividades' }).click();
                await expect(page.locator('#audit-status')).toHaveText('Nenhum registro encontrado.');
            }
            if (id === 'produtos') await page.getByRole('tab', { name: 'Categorias' }).click();
            for (const width of sizes) {
                await page.setViewportSize({ width, height: 900 });
                const result = await page.evaluate(() => {
                    const viewport = document.documentElement.clientWidth;
                    const overflow = document.documentElement.scrollWidth - viewport;
                    const outside = [...document.querySelectorAll('#main :is(button, input, select, article)')].flatMap(
                        (element) => {
                            const { left, right, width } = element.getBoundingClientRect();
                            return width > 0 && (left < -1 || right > viewport + 1)
                                ? [element.id || element.textContent.trim() || element.tagName]
                                : [];
                        }
                    );
                    return { overflow, outside };
                });
                if (result.overflow || result.outside.length) issues.push({ theme, id, width, ...result });
            }
        }
        if (theme === 'dark') await page.getByRole('button', { name: 'Ativar tema claro' }).click();
    }
    await info.attach('geometria-base.json', { body: JSON.stringify(issues), contentType: 'application/json' });
    expect(errors).toEqual([]);
    expect(issues).toEqual([]);
});

test('base · drawer e modal de categoria devolvem o foco no mobile', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 680 });
    await page.goto('/mission-control/dashboard#relatorios');
    const menu = page.getByRole('button', { name: 'Expandir menu' });
    await menu.click();
    await expect(page.getByRole('button', { name: 'Fechar menu' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(menu).toBeFocused();
    await menu.click();
    await page.locator('#mobile-nav').getByRole('link', { name: 'Produtos' }).click();
    await expect(page.locator('#title')).toBeFocused();
    await page.getByRole('tab', { name: 'Categorias' }).click();
    const open = page.getByRole('button', { name: 'Nova categoria' });
    await open.click();
    const dialog = page.getByRole('dialog', { name: 'Nova categoria' });
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => !!document.activeElement.closest('dialog'))).toBe(true);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(open).toBeFocused();
});

test('base · inventário axe por módulo e tema', async ({ page }, info) => {
    const findings = [];
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/mission-control/dashboard#relatorios');
    await page.addScriptTag({ content: axe.source });
    for (const theme of ['dark', 'light']) {
        for (const [id, name] of routeNames) {
            await page.goto('/mission-control/dashboard#' + id);
            await expect(page.getByRole('heading', { name, exact: true, level: 1 })).toBeVisible();
            const violations = await page.evaluate(async () => {
                const results = await window.axe.run();
                return results.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(({ target }) => target) }));
            });
            if (violations.length) findings.push({ theme, id, violations });
        }
        if (theme === 'dark') await page.getByRole('button', { name: 'Ativar tema claro' }).click();
    }
    console.log('Inventário axe da base:', JSON.stringify(findings));
    await info.attach('axe-base.json', { body: JSON.stringify(findings), contentType: 'application/json' });
});
