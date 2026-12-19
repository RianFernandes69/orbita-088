import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import axe from 'axe-core';

const base = '/mission-control';
const owner = process.env.MC_TEST_OWNER;
const employee = process.env.MC_TEST_EMPLOYEE;
const password = process.env.MC_TEST_PASSWORD;
let browserErrors;

test.beforeEach(({ page }) => {
    browserErrors = [];
    page.on('pageerror', (error) => browserErrors.push(error.message));
    page.on('console', (entry) => {
        if (entry.text().includes('Content Security Policy')) browserErrors.push(entry.text());
    });
});

test.afterEach(() => expect(browserErrors).toEqual([]));

async function login(page, email) {
    await page.goto(base + '/login');
    await page.locator('#email').fill(email);
    await page.locator('#password').fill(password);
    await page.locator('#login-button').click();
    await expect(page).toHaveURL(/\/mission-control\/dashboard$/);
    await expect(page.getByRole('heading', { name: 'Visão geral' })).toBeVisible();
}

async function pasteMoney(field, text) {
    await field.evaluate((input, value) => {
        const clipboardData = new DataTransfer();
        clipboardData.setData('text/plain', value);
        input.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
    }, text);
}

test('verifica acesso anônimo e recuperação após erro', async ({ page }) => {
    await page.route(
        '**/api/v1/auth/me',
        (route) =>
            route.fulfill({
                status: 503,
                json: { code: 'database_unavailable' },
                headers: { 'X-Request-ID': 'referencia-teste' }
            }),
        { times: 1 }
    );
    const response = await page.goto(base + '/dashboard');
    expect(response.headers()['content-security-policy']).toContain("script-src 'self'");
    expect(response.headers()['cache-control']).toBe('no-store');
    await expect(page.locator('#console')).toBeHidden();
    await expect(page.locator('#session-status')).toContainText('referencia-teste');
    await page.getByRole('button', { name: 'Tentar novamente' }).click();
    await expect(page).toHaveURL(/\/mission-control\/login$/);
});

test.describe('dashboard com API e banco reais', () => {
    test.skip(!owner || !employee || !password, 'Configure contas descartáveis OWNER e EMPLOYEE.');

    test('proprietário navega pelos sete módulos, usa tema e verifica todos os tamanhos', async ({ page }) => {
        await login(page, owner);
        await expect(page.getByText('Sistema disponível')).toBeVisible();
        await expect(page.locator('#profile-role')).toHaveText('Proprietário');
        await expect(page.locator('.topbar #open-nav')).toBeHidden();
        await expect(page.locator('.sidebar-header #toggle-nav')).toBeVisible();
        await expect(page.locator('#metrics .metric')).toHaveCount(4);
        await expect(page.locator('#metrics')).not.toContainText('Conciliação indisponível');
        await expect(page.locator('#reconciliation-note')).toContainText('Conciliação indisponível');
        await expect(page.getByRole('heading', { name: 'Movimento no período' })).toBeVisible();
        const violations = async () =>
            page.evaluate(async (source) => {
                new Function(source)();
                return (await window.axe.run()).violations.map(({ id, nodes }) => ({
                    id,
                    targets: nodes.map(({ target }) => target)
                }));
            }, axe.source);
        expect(await violations()).toEqual([]);
        for (const width of [320, 390, 768, 1024, 1440, 1920]) {
            await page.setViewportSize({ width, height: 900 });
            await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
        }
        await page.setViewportSize({ width: 390, height: 844 });
        await page.getByRole('button', { name: 'Expandir menu' }).click();
        const drawer = page.locator('#mobile-nav');
        await expect(drawer.getByRole('link')).toHaveCount(7);
        await expect(page.getByRole('button', { name: 'Fechar menu' })).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(drawer).not.toBeVisible();
        await expect(page.getByRole('button', { name: 'Expandir menu' })).toBeFocused();
        await page.getByRole('button', { name: 'Expandir menu' }).click();
        await drawer.getByRole('link', { name: 'Pedidos' }).click();
        await expect(page.getByRole('heading', { name: 'Pedidos', exact: true })).toBeFocused();
        await expect(drawer).not.toBeVisible();
        await page.setViewportSize({ width: 1440, height: 900 });
        const nav = page.getByRole('navigation', { name: 'Seções administrativas' });
        for (const name of ['Produtos', 'Relatórios', 'Equipe', 'Avaliações', 'Configurações', 'Visão geral']) {
            await nav.getByRole('link', { name }).click();
            await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
            await expect(nav.getByRole('link', { name })).toHaveAttribute('aria-current', 'page');
            if (name === 'Relatórios') {
                await expect(page.getByRole('combobox', { name: 'Período' })).toBeVisible();
                await expect(page.getByRole('heading', { name: 'Comparação entre períodos' })).toBeVisible();
                await expect(page.getByRole('button', { name: 'Exportar CSV' })).toBeVisible();
            }
            if (name === 'Configurações') {
                await expect(page.getByRole('heading', { name: 'Dados do estabelecimento' })).toBeVisible();
                await expect(page.getByRole('button', { name: 'Salvar dados' })).toBeEnabled();
            }
            await page.setViewportSize({ width: 320, height: 760 });
            await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
            await page.setViewportSize({ width: 1440, height: 900 });
        }
        const operations = page.locator('#overview-operational');
        await expect(operations).not.toHaveAttribute('aria-busy', 'true');
        const fallback = Promise.withResolvers();
        await page.route(
            '**/api/v1/admin/orders/metrics?period=today',
            async (route) => {
                await fallback.promise;
                await route.continue();
            },
            { times: 1 }
        );
        const period = page.getByRole('combobox', { name: 'Período' });
        if (
            await page.evaluate(
                () => CSS.supports('appearance: base-select') && CSS.supports('selector(::picker(select))')
            )
        ) {
            await period.focus();
            await period.press('Space');
            await expect(page.locator('#period:open')).toBeVisible();
            expect(await period.evaluate((el) => getComputedStyle(el, '::picker(select)').backgroundColor)).toBe(
                await page
                    .locator('.panel')
                    .filter({ has: page.getByRole('heading', { name: 'Movimento no período' }) })
                    .evaluate((el) => getComputedStyle(el).backgroundColor)
            );
            await page.keyboard.press('Escape');
            await expect(page.locator('#period:open')).toHaveCount(0);
            await expect(period).toBeFocused();
            await period.press('Space');
            await page.keyboard.press('End');
            await page.keyboard.press('Enter');
            await expect(period).toHaveValue('custom');
        } else {
            await period.selectOption('custom');
        }
        await page.getByLabel('De', { exact: true }).fill('2026-12-03');
        await page.getByLabel('Até', { exact: true }).fill('2026-12-01');
        await page.getByRole('button', { name: 'Aplicar' }).click();
        fallback.resolve();
        await expect(operations).not.toHaveAttribute('aria-busy', 'true');
        await expect(page.locator('#period-status')).toContainText('data final');
        await page.getByLabel('Até', { exact: true }).fill('2026-12-04');
        await page.getByRole('button', { name: 'Aplicar' }).click();
        await expect(page.locator('#period-status')).toContainText('04/12/2026');
        await page.getByRole('button', { name: 'Ativar tema claro' }).click();
        const refreshedMetrics = page.waitForResponse(
            (response) => response.url().includes('/api/v1/admin/orders/metrics?') && response.status() === 200
        );
        await page.reload();
        await expect(page.locator('body.dashboard')).toHaveAttribute('data-theme', 'light');
        await refreshedMetrics;
        await expect(operations).not.toHaveAttribute('aria-busy', 'true');
        await expect(page.locator('#metrics .metric')).toHaveCount(4);
        for (const width of [1440, 390]) {
            await page.setViewportSize({ width, height: 900 });
            expect(await violations()).toEqual([]);
        }
        await page.getByRole('button', { name: 'Ativar tema escuro' }).click();
        await expect(page.locator('body.dashboard')).toHaveAttribute('data-theme', 'dark');
        expect(await violations()).toEqual([]);
        await page.setViewportSize({ width: 1440, height: 900 });
        expect(await violations()).toEqual([]);
        await page.getByRole('button', { name: 'Ativar tema claro' }).click();
        await page.getByRole('button', { name: 'Recolher menu' }).click();
        await expect(page.locator('#console')).toHaveAttribute('data-collapsed', '');
        await expect(page.locator('#sidebar #toggle-nav')).toBeFocused();
        await expect(page.locator('#sidebar #toggle-nav')).toHaveAttribute('aria-expanded', 'false');
        await nav.getByRole('link', { name: 'Pedidos' }).focus();
        await expect(page.locator('#nav-tooltip')).toHaveText('Pedidos');
        await expect(page.locator('#nav-tooltip')).toBeVisible();
    });

    test('contraste do dashboard em recarregamentos com indicadores pendentes e preenchidos', async ({ page }) => {
        await login(page, owner);
        const operations = page.locator('#overview-operational');
        const contrast = async () =>
            page.evaluate(async (source) => {
                new Function(source)();
                return (await window.axe.run()).violations.map(({ id, nodes }) => ({
                    id,
                    targets: nodes.map(({ target }) => target)
                }));
            }, axe.source);
        for (const theme of ['light', 'dark']) {
            for (const width of [390, 1440]) {
                await page.setViewportSize({ width, height: 900 });
                await page.evaluate((value) => localStorage.setItem('orbita-mission-control-theme', value), theme);
                const gate = Promise.withResolvers();
                await page.route(
                    '**/api/v1/admin/orders/metrics?**',
                    async (route) => {
                        const response = await route.fetch();
                        const data = await response.json();
                        await gate.promise;
                        await route.fulfill({
                            response,
                            json: {
                                ...data,
                                top_products: [
                                    { name: 'Produto fictício de contraste', quantity: 3, revenue_cents: 4500 }
                                ]
                            }
                        });
                    },
                    { times: 1 }
                );
                try {
                    await page.reload();
                    await expect(page.locator('body.dashboard')).toHaveAttribute('data-theme', theme);
                    await expect(operations).toHaveAttribute('aria-busy', 'true');
                    await expect(page.locator('#metrics .metric')).toHaveCount(4);
                    expect(await contrast()).toEqual([]);
                } finally {
                    gate.resolve();
                }
                await expect(operations).not.toHaveAttribute('aria-busy', 'true');
                await expect(page.locator('.ranking-product')).toHaveText('Produto fictício de contraste');
                await expect(page.locator('.ranking-units')).toHaveText('3 un.');
                expect(await contrast()).toEqual([]);
            }
        }
    });

    test('resume registros por data e mostra o período vazio sem repetir relatórios', async ({ page }) => {
        const sample = {
            date: '2026-12-10',
            orders: 3
        };
        await page.route('**/api/v1/admin/orders/metrics?**', async (route) => {
            const response = await route.fetch();
            const source = await response.json();
            const empty = new URL(route.request().url()).searchParams.get('period') === 'yesterday';
            const orders = empty ? 0 : sample.orders;
            await route.fulfill({
                response,
                json: {
                    ...source,
                    total: orders,
                    counts: {
                        ...Object.fromEntries(Object.keys(source.counts).map((key) => [key, 0])),
                        pending: orders
                    },
                    daily: [{ ...sample, orders }],
                    recent: []
                }
            });
        });
        await login(page, owner);
        const chart = page.locator('#overview-trend');
        await expect(chart.locator('.overview-single-day strong')).toHaveText('3');
        await expect(chart).toContainText('pedidos registrados');
        await expect(chart.locator('time')).toHaveAttribute('datetime', sample.date);
        await expect(chart.getByRole('meter')).toHaveCount(0);
        await expect(page.locator('#overview-order-status [data-status="pending"] dd')).toHaveText('3');
        await expect(page.locator('#report-charts')).toBeHidden();
        await page.getByRole('combobox', { name: 'Período' }).selectOption('yesterday');
        await expect(chart).toContainText('Nenhum pedido registrado neste período.');
        await expect(chart.getByRole('meter')).toHaveCount(0);
    });

    test('proprietário cria, edita e desativa uma conta e consulta auditoria', async ({ page }) => {
        await login(page, owner);
        await page.getByRole('link', { name: 'Equipe' }).click();
        const email = `dashboard-${randomUUID()}@example.test`;
        const dialog = page.getByRole('dialog', { name: 'Nova conta' });
        await page.getByRole('button', { name: 'Nova conta' }).click();
        await dialog.getByLabel('Nome').fill('Conta de teste');
        await dialog.getByLabel('E-mail').fill(email);
        await dialog.getByLabel('Senha inicial').fill(password);
        await dialog.getByRole('button', { name: 'Confirmar' }).click();
        const user = page.locator('#user-list li').filter({ hasText: email });
        while (!(await user.count()) && (await page.locator('#team-next').isEnabled())) {
            const oldPage = await page.locator('#team-status').textContent();
            await page.locator('#team-next').click();
            await expect(page.locator('#team-status')).not.toHaveText(oldPage);
            await expect(page.locator('#user-list')).not.toHaveAttribute('aria-busy', 'true');
        }
        await expect(user.locator('.team-role')).toHaveText('Funcionário');
        await expect(user.locator('.team-account-state')).toHaveText('Ativa');
        await user.getByRole('button', { name: 'Editar' }).click();
        await page.locator('#user-dialog').getByLabel('Nome', { exact: true }).fill('Conta editada');
        await page.getByRole('button', { name: 'Confirmar' }).click();
        await expect(user).toContainText('Conta editada');
        await user.getByRole('button', { name: 'Desativar' }).click();
        await page.getByRole('button', { name: 'Confirmar' }).click();
        await expect(user.locator('.team-role')).toHaveText('Funcionário');
        await expect(user.locator('.team-account-state')).toHaveText('Inativa');
        await user.getByRole('button', { name: 'Ativar' }).click();
        await page.getByRole('button', { name: 'Confirmar' }).click();
        await expect(user.locator('.team-role')).toHaveText('Funcionário');
        await expect(user.locator('.team-account-state')).toHaveText('Ativa');
        await user.getByRole('button', { name: 'Desativar' }).click();
        await page.getByRole('button', { name: 'Confirmar' }).click();
        await expect(user.locator('.team-role')).toHaveText('Funcionário');
        await expect(user.locator('.team-account-state')).toHaveText('Inativa');
        await page.getByRole('button', { name: 'Consultar atividades' }).click();
        const audit = page.locator('#audit-list');
        await expect(audit).toContainText('Conta desativada');
        await page.getByLabel('Ação', { exact: true }).selectOption('user_deactivated');
        await page.getByRole('button', { name: 'Consultar atividades' }).click();
        const event = audit.locator('.audit-event').filter({ hasText: 'Conta editada' }).first();
        await expect(event).toBeVisible();
        await event.getByText('Referências técnicas').click();
        await expect(event.getByRole('button', { name: 'Copiar referência de recurso' })).toBeVisible();
    });

    test('funcionário recebe somente suas opções e encerra a sessão renovada', async ({ page, context }) => {
        await login(page, employee);
        await expect(page.locator('#profile-role')).toHaveText('Funcionário');
        await expect(page.getByRole('navigation').getByRole('link')).toHaveCount(3);
        await expect(page.getByRole('heading', { name: 'Faturamento' })).toHaveCount(0);
        await page.goto(base + '/dashboard#equipe');
        await expect(page.getByRole('heading', { name: 'Visão geral' })).toBeVisible();
        expect((await context.request.get('/api/v1/admin/users')).status()).toBe(403);
        const cookies = await context.cookies(new URL('/api/v1/auth/me', page.url()).toString());
        const session = cookies.find((cookie) => cookie.httpOnly && cookie.sameSite === 'Strict');
        expect(Boolean(session)).toBe(true);
        await page.getByRole('link', { name: 'Configurações' }).click();
        await page.getByRole('button', { name: 'Renovar sessão' }).click();
        await expect(page.locator('#feedback')).toHaveText('Sessão renovada.');
        const refreshed = await context.cookies(new URL('/api/v1/auth/me', page.url()).toString());
        expect(refreshed.find((cookie) => cookie.name === session.name)?.value !== session.value).toBe(true);
        await page.getByRole('button', { name: 'Sair da sessão' }).click();
        await expect(page).toHaveURL(/\/mission-control\/login$/);
        expect((await context.request.get('/api/v1/auth/me')).status()).toBe(401);
    });

    test('troca de senha exige validação e revoga a sessão anterior', async ({ page, browser }) => {
        const admin = await browser.newContext();
        try {
            const adminPage = await admin.newPage();
            await login(adminPage, owner);
            const origin = new URL(adminPage.url()).origin;
            const headers = { Origin: origin, 'X-Mission-Control': '1' };
            const email = `senha-${randomUUID()}@example.test`;
            const response = await admin.request.post(origin + '/api/v1/admin/users', {
                headers,
                data: { name: 'Regressão de senha', email, password, role: 'EMPLOYEE' }
            });
            expect(response.status()).toBe(201);
            const { id } = await response.json();
            try {
                await login(page, email);
                await page.getByRole('link', { name: 'Configurações', exact: true }).click();
                const current = page.getByLabel('Senha atual', { exact: true });
                const next = page.getByLabel('Nova senha', { exact: true });
                const confirm = page.getByLabel('Confirmar nova senha', { exact: true });
                const submit = page.getByRole('button', { name: 'Salvar senha' });
                const changed = `V921-${randomUUID()}`;
                await current.fill('senha-incorreta');
                await next.fill(changed);
                await confirm.fill('senhas-nao-coincidem');
                await submit.click();
                await expect(page.locator('#feedback')).toContainText('precisam ser iguais');
                await confirm.fill(changed);
                await submit.click();
                await expect(page.locator('#feedback')).toContainText('Confira a senha atual');
                await current.fill(password);
                await submit.click();
                await expect(page).toHaveURL(/\/mission-control\/login$/);
                await page.goto(base + '/dashboard');
                await expect(page).toHaveURL(/\/mission-control\/login$/);
                await page.locator('#email').fill(email);
                await page.locator('#password').fill(changed);
                await page.locator('#login-button').click();
                await expect(page).toHaveURL(/\/mission-control\/dashboard$/);
            } finally {
                await admin.request.post(origin + `/api/v1/admin/users/${id}/deactivate`, { headers });
            }
        } finally {
            await admin.close();
        }
    });

    test('catálogo permite filtrar, cadastrar, editar e desativar produtos', async ({ page }) => {
        test.setTimeout(60_000);
        await login(page, owner);
        const stem = `Teste de catálogo ${randomUUID().slice(0, 8)}`;
        const nav = page.getByRole('navigation', { name: 'Seções administrativas' });
        await page.route(
            '**/api/v1/admin/catalog/products?*',
            (route) =>
                route.fulfill({
                    status: 503,
                    json: { code: 'database_unavailable' }
                }),
            { times: 1 }
        );
        await nav.getByRole('link', { name: 'Produtos' }).click();
        await expect(page.locator('#catalog-status')).toContainText('Não foi possível');
        await page.getByRole('button', { name: 'Tentar novamente' }).click();
        await expect(page.locator('#catalog-status')).not.toContainText('Carregando');
        await page.getByRole('tab', { name: 'Categorias' }).click();
        await page.getByRole('button', { name: 'Nova categoria' }).click();
        const editor = page.locator('#catalog-editor');
        await editor.getByLabel('Nome', { exact: true }).fill(stem);
        await editor.getByRole('button', { name: 'Salvar' }).click();
        await expect(page.locator('#catalog-category-list')).toContainText(stem);
        await page.getByRole('tab', { name: 'Produtos' }).click();
        await page.getByRole('button', { name: 'Novo produto' }).click();
        await editor.getByLabel('Nome', { exact: true }).fill(stem + ' produto');
        await editor.getByRole('combobox', { name: 'Categoria' }).selectOption({ label: stem });
        const position = editor.getByRole('spinbutton', { name: 'Ordem de exibição' });
        const decrease = editor.getByRole('button', { name: 'Diminuir Ordem de exibição' });
        const increase = editor.getByRole('button', { name: 'Aumentar Ordem de exibição' });
        await expect(position).toHaveAttribute('inputmode', 'numeric');
        await expect(decrease).toBeDisabled();
        await increase.click();
        await expect(position).toBeFocused();
        await expect(position).toHaveValue('1');
        await position.press('ArrowDown');
        await expect(position).toHaveValue('0');
        await position.press('ControlOrMeta+a');
        await position.pressSequentially('-1e.2');
        await expect(position).toHaveValue('12');
        await position.fill('100000');
        expect(await position.evaluate((input) => input.validity.valid)).toBe(false);
        await position.fill('99999');
        await expect(increase).toBeDisabled();
        await position.press('ArrowUp');
        await expect(position).toHaveValue('99999');
        await position.fill('12');
        const availability = editor.getByRole('switch', { name: 'Ativo', exact: true });
        await expect(availability).toBeChecked();
        await availability.focus();
        await availability.press('Space');
        await expect(availability).not.toBeChecked();
        const price = editor.getByLabel('Preço base (R$)');
        await expect(price).toHaveAttribute('inputmode', 'numeric');
        await price.pressSequentially('1e+-2,3.4');
        await expect(price).toHaveValue('R$ 12,34');
        for (const invalid of ['-98,76', '1e3', 'R$ 12,345', 'abc']) {
            await pasteMoney(price, invalid);
            await expect(price).toHaveValue('R$ 12,34');
        }
        await pasteMoney(price, 'R$ 1.234,56');
        await expect(price).toHaveValue('R$ 1.234,56');
        await price.evaluate((input) => input.setSelectionRange(7, 7));
        await price.press('Backspace');
        await expect(price).toHaveValue('R$ 124,56');
        expect(await price.evaluate((input) => input.selectionStart)).toBe(5);
        await price.press('9');
        await expect(price).toHaveValue('R$ 1.294,56');
        await pasteMoney(price, 'R$ 99.999,99');
        await expect(price).toHaveValue('R$ 99.999,99');
        await price.press('End');
        await price.press('1');
        await expect(price).toHaveValue('R$ 99.999,99');
        expect(await price.evaluate((input) => input.validity.valid)).toBe(false);
        await price.press('ControlOrMeta+a');
        await price.press('Delete');
        await expect(price).toHaveValue('');
        expect(await price.evaluate((input) => input.validity.valueMissing)).toBe(true);
        await pasteMoney(price, '12,30');
        await expect(price).toHaveValue('R$ 12,30');
        await editor.getByRole('button', { name: 'Adicionar grupo' }).click();
        await editor.getByLabel('Nome do grupo').fill('Tamanho');
        const minimum = editor.getByRole('spinbutton', { name: 'Mínimo' });
        const maximum = editor.getByRole('spinbutton', { name: 'Máximo' });
        await expect(minimum).toHaveAttribute('aria-valuemin', '0');
        await expect(maximum).toHaveAttribute('aria-valuemax', '60');
        await expect(editor.getByRole('button', { name: 'Diminuir Máximo' })).toBeDisabled();
        await minimum.press('ArrowDown');
        await expect(minimum).toHaveValue('0');
        await editor.getByLabel('Opção', { exact: true }).fill('Único');
        const surcharge = editor.getByLabel('Acréscimo (R$)');
        await expect(surcharge).toHaveValue('R$ 0,00');
        await pasteMoney(surcharge, '1.25');
        await expect(surcharge).toHaveValue('R$ 1,25');
        await editor.getByRole('combobox', { name: 'Tipo' }).selectOption('variation');
        await editor.getByRole('button', { name: 'Salvar' }).click();
        await expect(editor).not.toBeVisible();
        const filters = page.locator('#catalog-filters');
        await filters.getByRole('searchbox', { name: 'Pesquisar' }).fill(stem);
        await filters.getByRole('button', { name: 'Filtrar' }).click();
        const products = page.locator('#catalog-rows');
        await expect(products.locator('li')).toHaveCount(1);
        await expect(products).toContainText(/12,30/);
        await expect(products).toContainText('Indisponível');
        await products.getByRole('button', { name: 'Editar ' + stem + ' produto' }).click();
        await expect(editor.getByLabel('Acréscimo (R$)')).toHaveValue('R$ 1,25');
        await expect(position).toHaveValue('12');
        await expect(minimum).toHaveValue('0');
        await expect(availability).not.toBeChecked();
        await availability.press('Space');
        await expect(availability).toBeChecked();
        await pasteMoney(price, '15,40');
        await editor.getByRole('button', { name: 'Salvar' }).click();
        await expect(products).toContainText(/15,40/);
        await products.getByText('Mais ações', { exact: true }).click();
        await products.getByRole('button', { name: 'Desativar' }).click();
        await expect(products).toContainText('Indisponível');
        for (const width of [320, 390, 768, 1440, 1920]) {
            await page.setViewportSize({ width, height: 900 });
            await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
        }
        const lateName = stem + ' nova';
        const newCategory = await page.request.post('/api/v1/admin/catalog/categories', {
            headers: { Origin: process.env.MC_TEST_ORIGIN, 'X-Mission-Control': '1' },
            data: { name: lateName, active: true, position: 0, groups: [] }
        });
        expect(newCategory.ok()).toBe(true);
        await nav.getByRole('link', { name: 'Pedidos' }).click();
        let releaseCategories;
        const delayed = new Promise((resolve) => (releaseCategories = resolve));
        await page.route(
            '**/api/v1/admin/catalog/categories',
            async (route) => {
                await delayed;
                await route.continue();
            },
            { times: 1 }
        );
        try {
            const categoriesRequested = page.waitForRequest('**/api/v1/admin/catalog/categories');
            await nav.getByRole('link', { name: 'Produtos' }).click();
            await categoriesRequested;
            const productName = stem + ' produto';
            const filtered = page.waitForResponse((response) => {
                const url = new URL(response.url());
                return (
                    url.pathname.endsWith('/catalog/products') &&
                    url.searchParams.get('q') === productName &&
                    response.ok()
                );
            });
            await filters.getByRole('searchbox', { name: 'Pesquisar' }).fill(productName);
            await filters.getByRole('button', { name: 'Filtrar' }).click();
            await filtered;
        } finally {
            releaseCategories();
        }
        await expect(page.locator('#catalog-category-list')).toContainText(lateName);
        const summary = page.locator('#catalog-rows details[open] > summary').first();
        await page.mouse.move(0, 0);
        const contrasts = [
            { next: 'claro', ink: 'rgb(38, 36, 31)', muted: 'rgb(89, 85, 75)', surface: 'rgb(238, 236, 230)' },
            { next: 'escuro', ink: 'rgb(243, 241, 235)', muted: 'rgb(181, 178, 170)', surface: 'rgb(38, 38, 38)' }
        ];
        for (const { next, ink, muted, surface } of [...contrasts, ...contrasts]) {
            const themeToggle = page.getByRole('button', { name: 'Ativar tema ' + next });
            await themeToggle.click();
            const theme = next === 'claro' ? 'light' : 'dark';
            await expect(page.locator('body.dashboard')).toHaveAttribute('data-theme', theme);
            await expect
                .poll(
                    () =>
                        summary.evaluate((row) => ({
                            ink: getComputedStyle(row.querySelector('.category-identity strong')).color,
                            muted: getComputedStyle(row.querySelector('.category-meta')).color,
                            surface: getComputedStyle(row).backgroundColor
                        })),
                    { timeout: 1000 }
                )
                .toEqual({ ink, muted, surface });
            const violations = await page.evaluate(async (source) => {
                new Function(source)();
                return (await window.axe.run()).violations.map(({ id, nodes }) => ({
                    id,
                    targets: nodes.map(({ target, failureSummary }) => ({ target, failureSummary }))
                }));
            }, axe.source);
            expect(violations).toEqual([]);
        }
    });

    test('sessão removida durante o uso redireciona ao encontrar resposta 401', async ({ page, context }) => {
        await login(page, owner);
        await context.clearCookies();
        await page.getByRole('link', { name: 'Equipe' }).click();
        await expect(page).toHaveURL(/\/mission-control\/login$/);
    });
});
