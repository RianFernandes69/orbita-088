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
        }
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
                'rgb(21, 26, 35)'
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
        await expect(page.locator('#period-status')).toContainText('data final');
        await page.getByLabel('Até', { exact: true }).fill('2026-12-04');
        await page.getByRole('button', { name: 'Aplicar' }).click();
        await expect(page.locator('#period-status')).toContainText('04/12/2026');
        await page.getByRole('button', { name: 'Ativar tema claro' }).click();
        await page.reload();
        await expect(page.locator('#console')).toHaveAttribute('data-theme', 'light');
        expect(await violations()).toEqual([]);
        await page.getByRole('button', { name: 'Recolher menu' }).click();
        await expect(page.locator('#console')).toHaveAttribute('data-collapsed', '');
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
        await expect(user).toContainText('Funcionário · Ativa');
        await user.getByRole('button', { name: 'Editar' }).click();
        await page.getByLabel('Nome', { exact: true }).fill('Conta editada');
        await page.getByRole('button', { name: 'Confirmar' }).click();
        await expect(user).toContainText('Conta editada');
        await user.getByRole('button', { name: 'Desativar' }).click();
        await page.getByRole('button', { name: 'Confirmar' }).click();
        await expect(user).toContainText('Funcionário · Inativa');
        await user.getByRole('button', { name: 'Ativar' }).click();
        await page.getByRole('button', { name: 'Confirmar' }).click();
        await expect(user).toContainText('Funcionário · Ativa');
        await user.getByRole('button', { name: 'Desativar' }).click();
        await page.getByRole('button', { name: 'Confirmar' }).click();
        await expect(user).toContainText('Funcionário · Inativa');
        await page.getByRole('button', { name: 'Consultar atividades' }).click();
        await expect(page.locator('#audit-list')).toContainText('Conta desativada');
    });

    test('funcionário recebe somente suas opções e encerra a sessão renovada', async ({ page, context }) => {
        await login(page, employee);
        await expect(page.locator('#profile-role')).toHaveText('Funcionário');
        await expect(page.getByRole('navigation').getByRole('link')).toHaveCount(4);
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

    test('sessão removida durante o uso redireciona ao encontrar resposta 401', async ({ page, context }) => {
        await login(page, owner);
        await context.clearCookies();
        await page.getByRole('link', { name: 'Equipe' }).click();
        await expect(page).toHaveURL(/\/mission-control\/login$/);
    });
});
