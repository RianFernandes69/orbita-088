import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { devices, expect, test } from '@playwright/test';
import axe from 'axe-core';
import { demoResponse, metrics, session } from './fixtures.mjs';

const dashboard = '/mission-control/dashboard';
const captures = fileURLToPath(new URL('../../docs/qa-v988-final-capturas/', import.meta.url));
const widths = [320, 375, 390, 430, 768, 1024, 1366, 1440, 1920, 2560];

async function openOrder(page) {
    await page.goto(dashboard + '#pedidos');
    await page.getByRole('button', { name: 'Ver pedido ORB-0891' }).click();
    const dialog = page.getByRole('dialog', { name: 'Detalhes do pedido' });
    await expect(dialog.getByText('Cheddar extra', { exact: false })).toBeVisible();
    return dialog;
}

async function openReview(page) {
    await page.goto(dashboard + '#avaliacoes');
    await expect(page.getByRole('heading', { name: 'Distribuição por nota' })).toBeVisible();
}

async function openAudit(page) {
    await page.goto(dashboard + '#equipe');
    await page.getByRole('button', { name: 'Consultar atividades' }).click();
    await expect(page.locator('#audit-list .audit-day')).toHaveCount(2);
}

async function openCategories(page) {
    await page.goto(dashboard + '#produtos');
    await page.getByRole('tab', { name: 'Categorias' }).click();
    await page.locator('#catalog-category-list summary').filter({ hasText: 'Hambúrgueres' }).click();
    await expect(page.locator('#catalog-category-list').getByText('2 disponíveis')).toBeVisible();
}

async function openReports(page) {
    await page.goto(dashboard + '#relatorios');
    await page.getByRole('combobox', { name: 'Período', exact: true }).selectOption('week');
    await expect(page.locator('#report-charts canvas')).toHaveCount(3);
}

async function geometry(page, scope) {
    expect(
        await page.evaluate((selector) => {
            const viewport = document.documentElement.clientWidth;
            const edges = [...document.querySelectorAll(selector)].flatMap((element) => {
                const bounds = element.getBoundingClientRect();
                return bounds.width > 0 &&
                    getComputedStyle(element).visibility === 'visible' &&
                    (bounds.left < -1 || bounds.right > viewport + 1)
                    ? [element.id || element.className || element.tagName]
                    : [];
            });
            return { overflow: document.documentElement.scrollWidth - viewport, edges };
        }, scope)
    ).toEqual({ overflow: 0, edges: [] });
}

for (const width of widths) {
    test(width + ' px · sete módulos em claro e escuro', async ({ page }) => {
        await page.setViewportSize({ width, height: 850 });
        const errors = [];
        page.on('pageerror', (error) => errors.push(error.message));
        page.on('console', (entry) => {
            if (entry.text().includes('Content Security Policy')) errors.push(entry.text());
        });
        for (const theme of ['dark', 'light']) {
            const order = await openOrder(page);
            await expect(page.locator('body.dashboard')).toHaveAttribute('data-theme', theme);
            await geometry(
                page,
                '#order-detail, .order-identity, .order-context > div, .order-detail-panel, .order-price-row > *'
            );
            await order.getByRole('button', { name: 'Classificar como teste' }).click();
            await geometry(page, '#order-confirm, #order-confirm :is(button, textarea, label)');
            await page.keyboard.press('Escape');
            await page.keyboard.press('Escape');
            await openReports(page);
            await geometry(
                page,
                '#report-charts > *, #report-charts canvas, #report-charts td, .report-indicators > div'
            );
            const chartOverflow = await page
                .locator('#report-charts :is(.analytics-panel, .report-plot, .report-graphic, .report-chart-control)')
                .evaluateAll((containers) =>
                    containers
                        .filter((container) => container.scrollWidth > container.clientWidth + 1)
                        .map((container) => container.className)
                );
            expect(chartOverflow).toEqual([]);
            await openReview(page);
            await geometry(page, '#reviews :is(form, article, select, textarea), .review-scorecard');
            await openAudit(page);
            await geometry(page, '#audit-filters :is(input, select, button), .audit-event > div');
            await openCategories(page);
            await geometry(page, '#catalog-category-list :is(summary, li, button), .category-meta');
            await page.goto(dashboard + '#visao-geral');
            await expect(page.locator('#metrics .metric').first()).toBeVisible();
            await geometry(page, '#metrics > *, .operational-grid > *, #overview-order-status > div');
            await page.goto(dashboard + '#configuracoes');
            await expect(page.locator('#settings')).toBeVisible();
            await geometry(page, '#settings :is(article, fieldset, input, button)');
            if (theme === 'dark') await page.getByRole('button', { name: 'Ativar tema claro' }).click();
        }
        expect(errors).toEqual([]);
    });
}

test('pedido · confirmação, validação, revisão e recuperação de conflito', async ({ page }) => {
    const detail = await openOrder(page);
    const trigger = detail.getByRole('button', { name: 'Classificar como teste' });
    await expect(detail.getByRole('button', { name: 'Arquivar pedido de teste' })).toHaveCount(0);
    await trigger.focus();
    await page.keyboard.press('Enter');
    const confirm = page.getByRole('dialog', { name: 'Classificar como teste' });
    await expect(confirm.getByRole('button', { name: 'Fechar janela' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
    await trigger.click();
    await confirm.getByRole('button', { name: 'Classificar como teste' }).click();
    await expect(confirm.getByLabel('Justificativa')).toBeFocused();
    await confirm.getByLabel('Justificativa').fill('Validação de interface');
    await confirm.getByRole('checkbox').check();
    const request = page.waitForRequest((entry) => entry.method() === 'PATCH' && entry.url().endsWith('/test'));
    await confirm.getByRole('button', { name: 'Classificar como teste' }).click();
    expect((await request).postDataJSON()).toEqual({ revision: 4, confirmed: true, reason: 'Validação de interface' });
    const archive = detail.getByRole('button', { name: 'Arquivar pedido de teste' });
    await expect(archive).toBeFocused();
    await page.route('**/test/delete', (route) => route.fulfill({ status: 409, json: { code: 'conflict' } }), {
        times: 1
    });
    const archiveDialog = page.getByRole('dialog', { name: 'Arquivar pedido de teste' });
    const archiveOrder = async () => {
        await archive.click();
        await archiveDialog.getByLabel('Justificativa').fill('Fim do teste');
        await archiveDialog.getByRole('checkbox').check();
        await archiveDialog.getByRole('button', { name: 'Arquivar pedido de teste' }).click();
    };
    await archiveOrder();
    await expect(archiveDialog).toBeHidden();
    await expect(detail.getByRole('alert')).toBeVisible();
    await archiveOrder();
    await expect(detail).toBeHidden();
    await expect(page.locator('#order-rows li')).toHaveCount(0);
});

test('pedido · cancelamento mantém justificativa e revisão', async ({ page }) => {
    const detail = await openOrder(page);
    await detail.getByLabel('Próximo status').selectOption('cancelled');
    await detail.getByLabel('Motivo ou observação').fill('Cancelamento solicitado.');
    await detail.getByRole('button', { name: 'Revisar cancelamento' }).click();
    const confirm = page.getByRole('dialog', { name: 'Cancelar pedido' });
    await expect(confirm.getByLabel('Justificativa')).toHaveValue('Cancelamento solicitado.');
    await confirm.getByRole('checkbox').check();
    const sent = page.waitForRequest((entry) => entry.method() === 'PATCH' && entry.url().endsWith('/status'));
    await confirm.getByRole('button', { name: 'Cancelar pedido' }).click();
    expect((await sent).postDataJSON()).toEqual({
        status: 'cancelled',
        revision: 4,
        reason: 'Cancelamento solicitado.'
    });
    await expect(detail.locator('.order-status-chip')).toHaveText('Cancelado');
    await expect(detail.getByText('Cancelamento solicitado.', { exact: true })).toBeVisible();
});

test('pedido · perfil funcionário e retry de leitura', async ({ context, page, baseURL }) => {
    await context.addCookies([{ name: 'v988_role', value: 'employee', url: baseURL }]);
    await page.route(
        '**/orders/demo-order',
        (route) => route.fulfill({ status: 503, json: { code: 'database_unavailable' } }),
        { times: 1 }
    );
    await page.goto(dashboard + '#pedidos');
    await page.getByRole('button', { name: 'Ver pedido ORB-0891' }).click();
    const detail = page.locator('#order-detail');
    await expect(detail.getByRole('alert')).toBeVisible();
    await detail.getByRole('button', { name: 'Tentar novamente' }).click();
    await expect(detail.getByText('ORB-0891', { exact: true })).toBeVisible();
    await expect(detail.getByRole('button', { name: 'Classificar como teste' })).toHaveCount(0);
});

test('relatórios · teclado, CSV, dia único e nenhum pedido', async ({ page }) => {
    await openReports(page);
    const report = page.locator('#report-charts');
    const chart = report
        .locator('article')
        .filter({ has: page.getByRole('heading', { name: 'Evolução do faturamento operacional' }) });
    const point = chart.getByRole('slider');
    await expect(point).toHaveCSS('appearance', 'none');
    await point.focus();
    await page.keyboard.press('Home');
    await expect(point).toHaveAttribute('aria-valuetext', /02\/12\/2026/);
    await expect(chart.locator('output')).toContainText('02/12/2026');
    const donut = report.getByRole('button', { name: /^Concluído ·/ });
    await donut.click();
    await expect(donut).toHaveAttribute('aria-pressed', 'true');
    const pending = page.waitForEvent('download');
    await report.getByRole('button', { name: 'Exportar CSV' }).click();
    const download = await pending;
    expect(download.suggestedFilename()).toBe('orbita-relatorio-2026-12-02.csv');
    const csv = await readFile(await download.path(), 'utf8');
    expect(csv).toContain('"ranking_receita";"Decola Bacon"');
    const period = page.getByRole('combobox', { name: 'Período', exact: true });
    await period.selectOption('today');
    await expect(chart.locator('canvas')).toHaveCount(1);
    await expect(chart.getByRole('slider')).toHaveCount(0);
    await period.selectOption('custom');
    await page.locator('#period-dates [name="start"]').fill('2025-01-01');
    await page.locator('#period-dates [name="end"]').fill('2025-01-01');
    await page.locator('#period-dates').getByRole('button', { name: 'Aplicar' }).click();
    await expect(report.getByText('Nenhum dado para este período.')).toHaveCount(1);
    await expect(report.getByRole('heading', { name: 'Comparação entre períodos' })).toBeVisible();
    await expect(report.locator('canvas')).toHaveCount(0);
    await page.getByRole('link', { name: 'Visão geral', exact: true }).click();
    await page.getByRole('link', { name: 'Ver ranking completo em Relatórios' }).click();
    await expect(report.locator('.report-period-empty')).toBeFocused();

    const noSales = metrics('week');
    noSales.counts.pending += noSales.completed;
    noSales.counts.completed = noSales.completed = noSales.revenue_cents = noSales.average_cents = 0;
    noSales.daily = noSales.daily.map((day) => ({ ...day, completed: 0, revenue_cents: 0 }));
    noSales.top_products = noSales.top_product_revenue = [];
    await page.route('**/orders/metrics?period=week', (route) => route.fulfill({ json: noSales }));
    await page.route(
        '**/orders/metrics?period=week',
        (route) => route.fulfill({ status: 503, json: { code: 'database_unavailable' } }),
        { times: 1 }
    );
    await period.selectOption('week');
    await expect(report.getByText('Relatório indisponível')).toBeVisible();
    await report.getByRole('button', { name: 'Tentar novamente' }).click();
    await expect(chart.getByText('Nenhum dado para este período.')).toBeVisible();
    await expect(report.locator('canvas')).toHaveCount(2);
});

test('avaliações · moderação, resposta e dois tipos de vazio', async ({ page }) => {
    await openReview(page);
    const review = page.locator('.review-admin-card').first();
    await review.getByLabel('Moderação').selectOption('published');
    await review.getByLabel('Resposta oficial').fill('Obrigado pelo retorno!');
    await review.getByRole('button', { name: 'Salvar moderação' }).click();
    await expect(page.locator('#review-feedback')).toHaveText('Moderação registrada.');
    await expect(review.getByLabel('Resposta oficial')).toHaveValue('Obrigado pelo retorno!');
    await page.getByRole('searchbox', { name: 'Buscar' }).fill('Sem resultado');
    await page.getByRole('button', { name: 'Filtrar' }).click();
    await expect(page.getByText('Nenhuma avaliação corresponde aos filtros.')).toBeVisible();
    await page.route('**/admin/reviews?*', (route) =>
        route.fulfill({ json: { total: 0, average: null, items: [], distribution: {}, evolution: [], pending: 0 } })
    );
    await page.getByRole('button', { name: 'Limpar filtros' }).click();
    await expect(page.getByText('Ainda não há avaliações.')).toBeVisible();
});

test('avaliações · indicadores e gráficos permanecem organizados sem dados', async ({ page }) => {
    await page.route('**/admin/reviews?*', (route) =>
        route.fulfill({ json: { total: 0, average: null, items: [], distribution: {}, evolution: [], pending: 0 } })
    );
    for (const width of [320, 390, 1440]) {
        await page.setViewportSize({ width, height: 850 });
        await page.goto(dashboard + '#avaliacoes');
        await expect(page.locator('#review-results')).toContainText('Ainda não há avaliações.');
        const clear = page.locator('#review-clear');
        await expect(clear).toBeHidden();
        await expect(page.locator('#review-indicators')).toBeHidden();
        await expect(page.locator('#review-results .review-empty-icon')).toBeVisible();
        await geometry(
            page,
            '#reviews :is(form, input, select, button, .review-scorecard, .review-breakdown, .review-history-panel, meter)'
        );
        const search = page.getByRole('searchbox', { name: 'Buscar' });
        await search.fill('sem resultado');
        await expect(clear).toBeVisible();
        await page.getByRole('button', { name: 'Filtrar', exact: true }).click();
        await expect(page.locator('#review-results')).toContainText('Nenhuma avaliação corresponde aos filtros.');
        await search.fill('');
        await expect(clear).toBeVisible();
        await clear.click();
        await expect(clear).toBeHidden();
        await expect(search).toHaveValue('');
        await expect(page.locator('#review-results')).toContainText('Ainda não há avaliações.');
    }
});

test('avaliações · busca compacta, filtros expansíveis e limpeza', async ({ page }) => {
    for (const width of [320, 390, 1440]) {
        await page.setViewportSize({ width, height: 850 });
        await openReview(page);
        await expect(page.locator('.review-distribution meter')).toHaveCount(10);
        const halfStar = page.locator('.review-distribution li').nth(1);
        await expect(halfStar.getByRole('meter', { name: '4,5 estrelas' })).toBeAttached();
        await expect(halfStar.locator('[data-fill="full"]')).toHaveCount(4);
        await expect(halfStar.locator('[data-fill="half"]')).toHaveCount(1);
        await expect(halfStar.locator('strong')).toHaveText('0');
        await expect(page.locator('.review-sentiment dd strong')).toHaveText(['50%', '50%', '0%']);
        await expect(page.locator('.review-composition > span')).toHaveCount(2);
        await geometry(page, '.review-breakdown :is(meter, dd, li), .review-scorecard');
        const form = page.locator('#review-filters');
        const toggle = form.locator('#review-filter-toggle');
        const advanced = form.locator('#review-advanced-filters');
        const count = form.locator('#review-filter-count');
        await expect(advanced).toBeHidden();
        await expect(count).toBeHidden();
        await toggle.click();
        await expect(toggle).toHaveAttribute('aria-expanded', 'true');
        await expect(advanced).toBeVisible();
        await form.getByLabel('Data inicial', { exact: true }).fill('2026-12-01');
        await form.getByLabel('Data final', { exact: true }).fill('2026-12-22');
        await form.getByRole('combobox', { name: 'Nota', exact: true }).selectOption('5');
        await form.getByLabel('Situação').selectOption('pending');
        await expect(count).toHaveText('4');
        await expect(form.locator('#review-clear')).toBeVisible();
        await geometry(page, '#review-filters :is(input, select, button)');
        await toggle.click();
        await expect(advanced).toBeHidden();
        await expect(count).toBeVisible();
        const request = page.waitForRequest((req) => {
            const url = new URL(req.url());
            return url.pathname.endsWith('/admin/reviews') && url.searchParams.get('rating') === '5';
        });
        await form.getByRole('button', { name: 'Filtrar', exact: true }).click();
        const query = new URL((await request).url()).searchParams;
        expect(Object.fromEntries(query)).toEqual({
            offset: '0',
            start: '2026-12-01',
            end: '2026-12-22',
            rating: '5',
            status: 'pending'
        });
        await expect(page.locator('.review-admin-card')).toHaveCount(1);
        await form.getByRole('button', { name: 'Limpar filtros' }).click();
        await expect(count).toBeHidden();
        await expect(toggle).toHaveAttribute('aria-expanded', 'false');
        await expect(page.locator('.review-admin-card')).toHaveCount(2);
        await geometry(page, '#review-filters :is(input, select, button)');
    }
});

test('avaliações · calendário por teclado, troca de mês e limpeza', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 850 });
    await openReview(page);
    await page.getByRole('button', { name: 'Filtros', exact: true }).click();
    const start = page.locator('#review-filters').getByLabel('Data inicial', { exact: true });
    await start.fill('2026-12-31');
    const startPicker = page.getByRole('button', { name: 'Abrir calendário da data inicial' });
    await startPicker.click();
    const calendar = page.getByRole('dialog', { name: 'Data inicial' });
    await expect(calendar.getByRole('button', { name: /31 de dezembro de 2026/ })).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(calendar.getByText('janeiro de 2027')).toBeVisible();
    await geometry(page, '#review-calendar, #review-calendar button');
    await page.keyboard.press('Enter');
    await expect(start).toHaveValue('2027-01-01');
    await expect(startPicker).toBeFocused();
    await startPicker.click();
    await calendar.getByRole('button', { name: 'Mês anterior' }).click();
    await calendar.getByRole('button', { name: /15 de dezembro de 2026/ }).click();
    await expect(start).toHaveValue('2026-12-15');
    await startPicker.click();
    await calendar.getByRole('button', { name: 'Limpar data' }).click();
    await expect(start).toHaveValue('');
    await page.getByRole('button', { name: 'Abrir calendário da data final' }).click();
    const endCalendar = page.getByRole('dialog', { name: 'Data final' });
    await expect(endCalendar).toBeVisible();
    await expect(endCalendar.locator('#review-calendar-clear')).toBeHidden();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('avaliações · funcionário consulta comentários sem controles de moderação', async ({ context, page, baseURL }) => {
    await context.addCookies([{ name: 'v988_role', value: 'employee', url: baseURL }]);
    await page.route('**/admin/reviews?*', (route) => {
        const [, payload] = demoResponse(session('EMPLOYEE'), 'GET', new URL(route.request().url()));
        if (payload.items.length) payload.items[0].reply = 'Resposta já publicada.';
        return route.fulfill({ json: payload });
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(dashboard);
    const mobileNav = page.locator('#phone-nav');
    await expect(mobileNav.getByRole('link')).toHaveCount(4);
    await mobileNav.getByRole('link', { name: 'Avaliações', exact: true }).click();
    const reviews = page.locator('#reviews');
    await expect(reviews.getByText('Resposta já publicada.')).toBeVisible();
    await expect(reviews.locator('.review-admin-card form')).toHaveCount(0);
    await expect(reviews.getByRole('button', { name: 'Salvar moderação' })).toHaveCount(0);
    await reviews.getByRole('searchbox').fill('resultado ausente');
    await reviews.getByRole('button', { name: 'Filtrar', exact: true }).click();
    await expect(reviews.getByText('Nenhuma avaliação corresponde aos filtros.')).toBeVisible();
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(page.locator('#nav').getByRole('link', { name: 'Avaliações', exact: true })).toBeVisible();
    await expect(page.locator('#nav').getByRole('link', { name: 'Equipe', exact: true })).toHaveCount(0);
});

test('equipe · contas ativas por padrão e filtro de inativas', async ({ page }) => {
    const staff = {
        id: 'staff-qa',
        name: 'Funcionário de homologação 0123456789abcdef0123456789abcdef',
        email: 'funcionario@example.invalid',
        role: 'EMPLOYEE',
        active: false
    };
    const inactiveOwner = {
        ...staff,
        id: 'owner-qa',
        name: 'Proprietário de homologação',
        email: 'proprietario@example.invalid',
        role: 'OWNER'
    };
    const [, active] = demoResponse(session(), 'GET', new URL('http://localhost/api/v1/admin/users'));
    await page.route('**/admin/users?*', (route) => {
        const filters = new URL(route.request().url()).searchParams;
        const accounts = filters.get('active') === 'false' ? [staff, inactiveOwner] : active;
        const search = filters.get('q') || '';
        return route.fulfill({ json: accounts.filter((account) => account.email.includes(search)) });
    });

    const filters = page.locator('#team-filters');
    const list = page.locator('#user-list');
    await page.setViewportSize({ width: 390, height: 850 });
    await page.goto(dashboard + '#equipe');
    await expect(list).toContainText(active[0].name);
    await expect(list.getByRole('button', { name: 'Excluir' })).toHaveCount(0);
    await expect(list).not.toContainText(staff.name);
    await expect(page.locator('#team-pagination')).toBeHidden();
    await filters.getByRole('combobox', { name: 'Situação' }).selectOption('false');
    await filters.getByRole('searchbox').fill('funcionario@');
    await filters.getByRole('button', { name: 'Filtrar contas' }).click();
    await expect(list).toContainText(staff.name);
    await expect(list.getByRole('button', { name: 'Excluir' })).toBeVisible();
    await geometry(page, '#team-filters :is(input, select, button), #user-list .row-actions button');
    await filters.getByRole('searchbox').fill('proprietario@');
    await filters.getByRole('button', { name: 'Filtrar contas' }).click();
    await expect(list).toContainText(inactiveOwner.name);
    await list.getByRole('button', { name: 'Excluir' }).click();
    const confirmation = page.getByRole('dialog', { name: 'Excluir proprietário inativo' });
    await expect(confirmation).toBeVisible();
    await confirmation.getByRole('button', { name: 'Cancelar' }).click();
    await filters.getByRole('searchbox').fill('ausente');
    await filters.getByRole('button', { name: 'Filtrar contas' }).click();
    await expect(page.locator('#team-status')).toContainText('Nenhuma conta encontrada');
    await expect(list.locator('li')).toHaveCount(0);
});

test('equipe · convites compactos e filtros avançados de atividades', async ({ page }) => {
    const invitations = ['pending', 'accepted', 'revoked'].map((status, index) => ({
        id: String(index),
        email: 'funcionario-de-homologacao-com-email-longo@example.invalid',
        status,
        created_at: '2026-12-22T12:00:00Z',
        expires_at: '2026-12-24T12:00:00Z'
    }));
    await page.route('**/admin/employee-invitations?*', (route) => route.fulfill({ json: invitations }));
    for (const width of [320, 1440]) {
        await page.setViewportSize({ width, height: 850 });
        await page.goto(dashboard + '#equipe');
        const list = page.locator('#employee-invite-list');
        const rows = list.locator('li');
        await expect(rows).toHaveCount(3);
        await expect(rows.first()).toContainText('Vence em');
        await expect(rows.nth(1)).toContainText('Criado em');
        await expect(list.getByRole('button', { name: 'Revogar' })).toHaveCount(1);
        await expect(page.locator('#employee-invite-pagination')).toBeHidden();
        const filters = page.locator('#audit-filters');
        await expect(filters.getByLabel('Responsável')).toBeHidden();
        await filters.getByText('Filtros avançados', { exact: true }).click();
        await filters.getByLabel('Responsável').fill('Operação');
        const request = page.waitForRequest((req) => new URL(req.url()).pathname.endsWith('/admin/audit'));
        await filters.getByRole('button', { name: 'Consultar atividades' }).click();
        expect(new URL((await request).url()).searchParams.get('actor')).toBe('Operação');
        await geometry(page, '.team-inline-form :is(input, select, button), .employee-invite-row > *');
        await filters.getByText('Filtros avançados', { exact: true }).click();
    }
});

test('auditoria · erro real, retry, referências e select compartilhado', async ({ page }) => {
    await page.route(
        '**/admin/audit?*',
        (route) =>
            route.fulfill({
                status: 503,
                json: { code: 'database_unavailable' },
                headers: { 'X-Request-ID': 'qa-retry' }
            }),
        { times: 1 }
    );
    await page.goto(dashboard + '#equipe');
    await page.getByRole('button', { name: 'Consultar atividades' }).click();
    await expect(page.locator('#audit-status')).toContainText('qa-retry');
    await page.getByRole('button', { name: 'Tentar novamente' }).click();
    await expect(page.locator('#audit-list .audit-day')).toHaveCount(2);
    await expect(page.locator('#audit-filters .select-field select')).toHaveCount(2);
    const reference = page.getByText('Referências técnicas', { exact: true }).first();
    await reference.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByText('demo-request-0')).toBeVisible();

    const [, sample] = demoResponse(session(), 'GET', new URL('http://localhost/api/v1/admin/audit'));
    const rows = Array.from({ length: 21 }, (_, index) => ({ ...sample[0], id: 'page-demo-' + index }));
    await page.route('**/admin/audit?*', (route) => {
        const query = new URL(route.request().url()).searchParams;
        return route.fulfill({ json: rows.slice(Number(query.get('offset'))) });
    });
    await page.getByRole('button', { name: 'Consultar atividades' }).click();
    const paging = page.locator('#audit-pagination');
    await expect(page.locator('#audit-list .audit-event')).toHaveCount(20);
    await paging.getByRole('button', { name: 'Próxima' }).click();
    await expect(page.locator('#audit-status')).toHaveText('Página 2');
    await expect(page.locator('#audit-list .audit-event')).toHaveCount(1);
    await paging.getByRole('button', { name: 'Anterior' }).click();
    await expect(page.locator('#audit-status')).toHaveText('Página 1');
});

test('toque · gráfico e categoria, movimento reduzido', async ({ browser, baseURL }) => {
    const context = await browser.newContext({
        ...devices['Pixel 7'],
        baseURL,
        reducedMotion: 'reduce',
        colorScheme: 'dark'
    });
    try {
        const page = await context.newPage();
        await openReports(page);
        const chart = page.locator('#report-charts canvas').first();
        await chart.tap({ position: { x: 8, y: 35 } });
        await expect(page.locator('.report-reading').first()).toContainText('02/12/2026');
        await page.goto(dashboard + '#produtos');
        await page.getByRole('tab', { name: 'Categorias' }).tap();
        const accordion = page.locator('#catalog-category-list details').first();
        await accordion.locator('summary').tap();
        await expect(accordion.getByText('2 disponíveis')).toBeVisible();
        await accordion.locator('summary').tap();
        await expect(accordion.getByText('Decola Bacon')).toBeHidden();
        expect(
            await accordion.evaluate((element) => getComputedStyle(element, '::details-content').transitionDuration)
        ).toBe('0s');
    } finally {
        await context.close();
    }
});

for (const theme of ['dark', 'light']) {
    test('axe · ' + theme + ' · módulos e confirmação', async ({ page }) => {
        await page.emulateMedia({ colorScheme: theme });
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.route('**/qa-axe.js', (route) =>
            route.fulfill({
                contentType: 'text/javascript',
                body: axe.source
            })
        );
        async function audit(selector) {
            if (!(await page.evaluate(() => Boolean(window.axe)))) await page.addScriptTag({ url: '/qa-axe.js' });
            const violations = await page.evaluate(
                async (scope) =>
                    (await window.axe.run(scope)).violations.map(({ id, nodes }) => ({
                        id,
                        targets: nodes.map(({ target }) => target)
                    })),
                selector
            );
            expect(violations).toEqual([]);
        }
        const order = await openOrder(page);
        await audit('#order-detail');
        await order.getByRole('button', { name: 'Classificar como teste' }).click();
        await audit('#order-confirm');
        await page.keyboard.press('Escape');
        await page.keyboard.press('Escape');
        await openReports(page);
        await audit('#report-charts');
        await openReview(page);
        await audit('#reviews');
        await openAudit(page);
        await audit('.audit-panel');
        await openCategories(page);
        await audit('#catalog-category-list');
    });
}

test('evidência visual desktop e mobile', async ({ page }) => {
    test.skip(process.env.QA_V988_CAPTURE !== '1', 'Capturas solicitadas explicitamente.');
    for (const [size, width, height] of [
        ['desktop', 1440, 900],
        ['mobile', 390, 844]
    ]) {
        await page.setViewportSize({ width, height });
        for (const [module, open] of [
            ['pedido', openOrder],
            ['relatorios', openReports],
            ['avaliacoes', openReview],
            ['auditoria', openAudit],
            ['categorias', openCategories]
        ]) {
            await open(page);
            await page.evaluate(() => document.activeElement?.blur());
            await page.screenshot({ path: captures + module + '-' + size + '.png', fullPage: module !== 'pedido' });
            if (module === 'pedido') {
                await page.locator('#order-detail').getByRole('button', { name: 'Classificar como teste' }).click();
                await page.screenshot({ path: captures + 'confirmacao-' + size + '.png' });
                await page.keyboard.press('Escape');
                await page.keyboard.press('Escape');
            }
        }
    }
});

test('confirmação expirada exige novo login e descarta a operação pendente', async ({ page }) => {
    const order = await openOrder(page);
    let attempts = 0;
    await page.route('**/admin/orders/*/test', async (route) => {
        attempts += 1;
        await route.fulfill({ status: 403, json: { code: 'recent_auth_required' } });
    });
    const confirm = page.locator('#order-confirm');
    const trigger = order.getByRole('button', { name: 'Classificar como teste' });
    await trigger.click();
    await confirm.getByLabel('Justificativa').fill('Validação de interface');
    await confirm.getByRole('checkbox').check();
    await confirm.getByRole('button', { name: 'Classificar como teste' }).click();
    await expect(confirm.getByRole('alert')).toContainText('saia da sessão e entre novamente');
    await expect(confirm.getByRole('checkbox')).not.toBeChecked();
    await expect(confirm.getByLabel('Justificativa')).toHaveValue('');
    await expect(confirm.getByRole('button', { name: 'Classificar como teste' })).toBeDisabled();
    await confirm.getByRole('button', { name: 'Voltar' }).click();
    await trigger.click();
    await expect(confirm.getByRole('button', { name: 'Classificar como teste' })).toBeEnabled();
    await expect(confirm.getByRole('checkbox')).not.toBeChecked();
    expect(attempts).toBe(1);
});

test('Mission Control · barra inferior apenas no celular com os módulos da lateral', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(dashboard);
    const bar = page.locator('#phone-nav');
    await expect(bar).toBeVisible();
    await expect(bar.getByRole('link')).toHaveCount(7);
    for (const item of await bar.getByRole('link').all()) await expect(item.locator('svg')).toHaveCount(1);
    await bar.getByRole('link', { name: 'Avaliações' }).click();
    await expect(bar.locator('[aria-current="page"]')).toHaveAttribute('href', '#avaliacoes');
    await expect(page.getByRole('heading', { name: 'Distribuição por nota' })).toBeVisible();
    await expect.poll(() => bar.evaluate((nav) => {
        const { bottom, height } = nav.getBoundingClientRect();
        return Math.ceil(bottom) === innerHeight && parseFloat(getComputedStyle(nav.closest('.console')).paddingBottom) >= height;
    })).toBe(true);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);

    await bar.getByRole('link', { name: 'Configurações' }).click();
    await expect(bar.locator('[aria-current="page"]')).toHaveAttribute('href', '#configuracoes');
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(bar).toBeHidden();
    await expect(page.locator('#sidebar-host #nav [aria-current="page"]')).toHaveAttribute('href', '#configuracoes');
});

for (const width of [320, 375, 390, 430]) {
    test(`Mission Control · sete colunas iguais e sem cortes em ${width} px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 844 });
        await page.goto(dashboard);
        const bar = page.locator('#phone-nav');
        await expect(bar.getByRole('link', { name: 'Configurações', exact: true })).toBeVisible();
        await expect(bar.getByRole('link', { name: 'Avaliações', exact: true })).toBeVisible();
        await expect(bar.getByRole('link').nth(3)).toHaveAccessibleName('Visão geral');
        await expect(bar.getByRole('link')).toHaveCount(7);
        await expect.poll(() => bar.evaluate((nav) => {
            const rect = nav.getBoundingClientRect();
            const columns = [...nav.children].map((link) => link.getBoundingClientRect());
            const equalColumns = columns.every((column) => Math.abs(column.width - columns[0].width) < 0.05);
            const centersAligned = [...nav.children].every((link, index) => {
                const column = columns[index];
                const icon = link.querySelector('svg').getBoundingClientRect();
                const center = column.left + column.width / 2;
                return !link.textContent.trim()
                    && Math.abs(icon.left + icon.width / 2 - center) < 1
                    && Math.abs(icon.top + icon.height / 2 - (column.top + column.height / 2)) < 1;
            });
            return equalColumns && centersAligned && nav.scrollWidth === nav.clientWidth
                && columns[0].left >= rect.left && columns.at(-1).right <= rect.right
                && Math.abs(rect.bottom - innerHeight) < 1;
        })).toBe(true);
        await bar.getByRole('link', { name: 'Configurações', exact: true }).click();
        await expect(bar.locator('[aria-current="page"]')).toHaveAttribute('href', '#configuracoes');
    });
}

test.describe('Mission Control · foco da barra inferior por tipo de entrada', () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

    test('toque destaca a seleção sem contorno e teclado mantém foco visível', async ({ page }) => {
        await page.goto(dashboard);
        const bar = page.locator('#phone-nav');
        const review = bar.getByRole('link', { name: 'Avaliações' });
        await review.tap();
        await expect(review).toHaveAttribute('aria-current', 'page');
        await expect(review).toHaveCSS('color', 'rgb(255, 138, 36)');
        await expect(review).toHaveCSS('outline-style', 'none');
        await expect(page.locator('#title')).not.toBeFocused();

        await review.focus();
        await page.keyboard.press('Tab');
        const settings = bar.getByRole('link', { name: 'Configurações' });
        await expect(settings).toBeFocused();
        await expect(settings).toHaveCSS('outline-style', 'solid');
        await settings.press('Enter');
        await expect(settings).toHaveAttribute('aria-current', 'page');
        await expect(page.locator('#title')).toBeFocused();
    });
});
