import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

test.skip(!process.env.MC_TEST_OWNER || !process.env.MC_TEST_PASSWORD, 'Configure uma conta OWNER descartável.');

test('registra um pedido manual, atualiza o histórico e exibe o total no painel', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (e) => {
        if (e.text().includes('Content Security Policy')) errors.push(e.text());
    });
    await page.goto('/mission-control/login');
    await page.locator('#email').fill(process.env.MC_TEST_OWNER);
    await page.locator('#password').fill(process.env.MC_TEST_PASSWORD);
    await page.locator('#login-button').click();
    await expect(page.getByRole('heading', { name: 'Visão geral', exact: true })).toBeVisible();
    const name = 'Pedido teste ' + randomUUID().slice(0, 8);
    await page.evaluate(async (name) => {
        const endpoint = '/api/v1/admin/catalog';
        const post = (path, body) =>
            fetch(endpoint + path, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'X-Mission-Control': '1' },
                body: JSON.stringify(body)
            });
        const category = await post('/categories', { name });
        if (!category.ok) throw Error('Não foi possível criar a categoria de teste.');
        const product = await post('/products', {
            name,
            category_id: (await category.json()).id,
            price_cents: 1799,
            groups: [
                {
                    name: 'Tamanho',
                    kind: 'variation',
                    minimum: 1,
                    options: [{ name: 'Grande', surcharge_cents: 201 }]
                },
                {
                    name: 'Adicionais do pedido',
                    kind: 'addon',
                    maximum: 2,
                    options: [
                        { name: 'Bacon de teste', surcharge_cents: 100 },
                        { name: 'Queijo de teste' },
                        { name: 'Molho de teste', surcharge_cents: 150 }
                    ]
                }
            ]
        });
        if (!product.ok) throw Error('Não foi possível criar o produto de teste.');
    }, name);
    await page.getByRole('link', { name: 'Pedidos' }).click();
    await page.getByRole('button', { name: 'Novo pedido' }).click();
    const editor = page.locator('#order-editor');
    await editor.getByLabel('Nome do cliente').fill(name);
    const mode = editor.locator('[name=fulfillment]');
    const free = editor.getByLabel('Confirmo a entrega gratuita');
    await mode.selectOption('delivery');
    await expect(free).toHaveJSProperty('required', true);
    await free.check();
    await mode.selectOption('pickup');
    await expect(free).not.toBeChecked();
    await expect(free).toBeDisabled();
    await editor.getByLabel('Referência única do pedido').fill(randomUUID());
    const add = editor.getByRole('button', { name: 'Adicionar ' + name, exact: true });
    await expect(add).toBeVisible();
    const search = editor.getByRole('searchbox', { name: 'Buscar item' });
    await search.fill('sem correspondência');
    await expect(editor.getByText('Nenhum item corresponde à busca ou aos filtros.')).toBeVisible();
    await search.fill(name.toUpperCase());
    await editor.getByRole('combobox', { name: 'Categoria' }).selectOption({ label: name });
    await add.click();
    await editor.getByRole('combobox', { name: 'Opção de Tamanho' }).selectOption('Grande');
    await editor.getByRole('spinbutton', { name: 'Quantidade' }).press('ArrowUp');
    await editor.getByRole('checkbox', { name: /Bacon de teste/ }).check();
    await editor.getByRole('checkbox', { name: /Queijo de teste/ }).check();
    await expect(editor.getByRole('checkbox', { name: /Molho de teste/ })).toBeDisabled();
    await expect(editor.locator('.order-choice:has(:checked)')).toHaveCount(2);
    await expect(editor.locator('#order-quote-output .order-grand-total dd')).toHaveText('R$ 42,00');
    await editor.getByRole('button', { name: 'Registrar pedido' }).click();
    const detail = page.locator('#order-detail');
    await expect(detail).toBeVisible();
    await expect(detail.locator('.modal-header button')).toHaveCount(1);
    await expect(detail.locator('#order-detail-close')).toHaveAccessibleName('Fechar janela');
    await expect(detail).toContainText(name);
    await expect(detail.locator('.order-item-options')).toContainText('Tamanho: Grande');
    await expect(detail.locator('.order-identity .order-code')).toContainText(/ORB-\d{6}/);
    await expect(detail.locator('.order-grand-total dd')).toHaveText('R$ 42,00');
    for (const theme of ['claro', 'escuro']) {
        await page
            .getByRole('button', { name: new RegExp('Ativar tema ' + theme) })
            .evaluate((button) => button.click());
        await page.setViewportSize({ width: 320, height: 700 });
        await expect(detail.getByRole('button', { name: 'Fechar janela', exact: true })).toBeInViewport();
        expect(
            await detail.locator('.order-detail-body').evaluate((body) => body.scrollWidth <= body.clientWidth)
        ).toBe(true);
    }
    await page.setViewportSize({ width: 1280, height: 720 });
    for (const status of ['confirmed', 'preparing', 'ready', 'completed']) {
        await detail.getByRole('combobox', { name: 'Próximo status' }).selectOption(status);
        await detail.getByRole('button', { name: 'Atualizar status' }).click();
    }
    await expect(detail.locator('#order-transition')).toBeHidden();
    await expect(detail).toContainText('Concluído');
    await expect(detail).toContainText(/ORB-\d{6}/);
    await page.context().addCookies([{ name: 'preview_access', value: 'qa', url: new URL(page.url()).origin }]);
    await page.addInitScript(() => Object.defineProperty(AbortSignal, 'timeout', { value: undefined }));
    const reviewsRequests = new Set();
    await page.route('**/api/v1/reviews**', async (route) => {
        if (new URL(route.request().url()).pathname === '/api/v1/reviews') {
            const cookie = (await route.request().allHeaders()).cookie || '';
            if (!cookie.includes('preview_access=qa')) return route.fulfill({ status: 401 });
            reviewsRequests.add(route.request().method());
        }
        await route.continue();
    });
    await page.goto('/homologacao/#avaliacoes');
    await page.getByRole('button', { name: 'Avaliar minha experiência' }).click();
    const review = page.getByRole('dialog', { name: 'Como foi sua missão?' });
    await review.getByLabel('Nome público').fill(name);
    await review.getByRole('radio', { name: '2,5 de 5 estrelas', exact: true }).focus();
    await page.keyboard.press('Space');
    await review.getByLabel('Seu comentário (opcional)').fill('<b>Teste de avaliação</b>');
    await review.getByRole('button', { name: 'Enviar avaliação' }).click();
    await expect(review.locator('[data-review-feedback]')).toContainText('encaminhada para moderação');
    expect([...reviewsRequests]).toEqual(['GET', 'POST']);
    await review.getByRole('button', { name: 'Cancelar' }).click();
    await page.goto('/mission-control/dashboard#avaliacoes');
    const reviews = page.locator('#reviews');
    await reviews.getByRole('searchbox', { name: 'Buscar' }).fill(name);
    await reviews.getByRole('button', { name: 'Filtrar' }).click();
    await expect(reviews.locator('article')).toHaveCount(1);
    const received = reviews.locator('article').filter({ hasText: name });
    await received.getByLabel('Moderação').selectOption('published');
    await received.getByLabel('Resposta oficial').fill('Obrigado pelo comentário.');
    await received.getByRole('button', { name: 'Salvar moderação' }).click();
    await expect(reviews.getByRole('status')).toContainText('Moderação registrada');
    await page.goto('/homologacao/');
    const published = page.locator('#avaliacoes article').filter({ hasText: name });
    await expect(published).toContainText('<b>Teste de avaliação</b>');
    await expect(published).toContainText('Obrigado pelo comentário.');
    await expect(published).toContainText('Sem compra verificada');
    await expect(published.locator('b')).toHaveCount(0);
    await page.goto('/mission-control/dashboard#pedidos');
    await page.getByRole('button', { name: 'Ativar tema claro' }).click();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('searchbox', { name: 'Buscar pedido' }).fill(name);
    await page.getByRole('button', { name: 'Filtrar' }).click();
    await expect(page.locator('#order-rows li')).toHaveCount(1);
    await expect(page.locator('#order-rows')).toContainText('Concluído');
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    await page.getByRole('button', { name: 'Expandir menu' }).click();
    await page.locator('#mobile-nav').getByRole('link', { name: 'Visão geral' }).click();
    await expect(page.locator('#metrics')).toContainText('Faturamento');
    await expect(page.locator('#metrics')).toContainText('Ticket médio');
    expect(errors).toEqual([]);
});

test('mantém fechamento e ações do pedido acessíveis nos dois temas', async ({ page }) => {
    await page.goto('/mission-control/login');
    await page.locator('#email').fill(process.env.MC_TEST_OWNER);
    await page.locator('#password').fill(process.env.MC_TEST_PASSWORD);
    await page.locator('#login-button').click();
    await expect(page).toHaveURL(/dashboard$/);
    await page.goto('/mission-control/dashboard#pedidos');
    const editor = page.locator('#order-editor');
    const close = editor.getByRole('button', { name: 'Fechar janela' });
    for (const theme of ['claro', 'escuro']) {
        await page.getByRole('button', { name: new RegExp('Ativar tema ' + theme) }).click();
        for (const width of [320, 375, 390, 430, 768, 1024, 1366, 1920]) {
            await page.setViewportSize({ width, height: 700 });
            await page.getByRole('button', { name: 'Novo pedido' }).click();
            await editor.locator('.order-editor-body').evaluate((body) => {
                body.scrollTop = body.scrollHeight;
            });
            await expect(close).toBeInViewport();
            await expect(editor.getByRole('button', { name: 'Registrar pedido' })).toBeInViewport();
            expect(await editor.evaluate((dialog) => dialog.scrollWidth)).toBeLessThanOrEqual(width);
            await close.click();
            await expect(editor).toBeHidden();
        }
    }
});

test('arquiva um pedido como teste e atualiza relatórios e estados vazios', async ({ page }) => {
    await page.goto('/mission-control/login');
    await page.locator('#email').fill(process.env.MC_TEST_OWNER);
    await page.locator('#password').fill(process.env.MC_TEST_PASSWORD);
    await page.locator('#login-button').click();
    await expect(page.getByRole('heading', { name: 'Visão geral', exact: true })).toBeVisible();

    const name = 'QA relatório ' + randomUUID().slice(0, 8);
    const csvProductName = '=' + name;
    await page.evaluate(
        async ({ name, csvProductName }) => {
            const write = async (path, body, method = 'POST') => {
                const response = await fetch('/api/v1/admin' + path, {
                    method,
                    headers: { 'Content-Type': 'application/json', 'X-Mission-Control': '1' },
                    body: JSON.stringify(body)
                });
                if (!response.ok) throw Error('Falha no preparo do pedido de QA.');
                return await response.json();
            };
            const category = await write('/catalog/categories', { name });
            const product = await write('/catalog/products', {
                name: csvProductName,
                category_id: category.id,
                price_cents: 5400
            });
            const draft = {
                fulfillment: 'pickup',
                lines: [{ kind: 'product', catalog_id: product.id, revision: product.revision, quantity: 1 }]
            };
            const quote = await write('/orders/quote', draft);
            const order = await write('/orders', {
                ...draft,
                quote_token: quote.quote_token,
                external_reference: crypto.randomUUID(),
                idempotency_key: crypto.randomUUID(),
                customer: name,
                payment: 'pix'
            });
            for (const [index, status] of ['confirmed', 'preparing', 'ready', 'completed'].entries()) {
                await write('/orders/' + order.id + '/status', { status, revision: index + 1 }, 'PATCH');
            }
        },
        { name, csvProductName }
    );

    await page.getByRole('link', { name: 'Relatórios', exact: true }).click();
    const charts = page.locator('#report-charts');
    await expect(charts.getByRole('heading', { name: 'Evolução do faturamento operacional' })).toBeVisible();
    await expect(charts.locator('.analytics-bars').filter({ hasText: name }).first()).toBeVisible();
    const donut = charts.getByRole('button', { name: /Concluído ·/ });
    await donut.click();
    await expect(donut).toHaveAttribute('aria-pressed', 'true');
    const downloadEvent = page.waitForEvent('download');
    await charts.getByRole('button', { name: 'Exportar CSV' }).click();
    const download = await downloadEvent;
    expect(download.suggestedFilename()).toMatch(/^orbita-relatorio-.*\.csv$/);
    const csv = await readFile(await download.path(), 'utf8');
    expect(csv).toContain(`"ranking_quantidade";"'${csvProductName}";"1";"5400";""`);
    expect(csv).toContain(`"ranking_receita";"'${csvProductName}";"1";"5400";""`);

    await page.setViewportSize({ width: 320, height: 750 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    await page.getByRole('combobox', { name: 'Período' }).selectOption('custom');
    await page.locator('#period-dates [name="start"]').fill('2025-01-01');
    await page.locator('#period-dates [name="end"]').fill('2025-01-01');
    await page.getByRole('button', { name: 'Aplicar' }).click();
    await expect(charts.getByText('Nenhum dado para este período.').first()).toBeVisible();
    await expect(charts.locator('canvas')).toHaveCount(0);

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.getByRole('link', { name: 'Pedidos' }).click();
    const row = page.locator('#order-rows li').filter({ hasText: name });
    await row.getByRole('button', { name: /^Ver pedido/ }).click();
    const detail = page.locator('#order-detail');
    await detail.getByRole('button', { name: 'Classificar como teste' }).click();
    const confirmation = page.locator('#order-confirm');
    await confirmation.getByLabel('Justificativa').fill('Simulação validada em QA');
    await confirmation.getByRole('checkbox').check();
    await confirmation.getByRole('button', { name: 'Classificar como teste' }).click();
    await expect(detail).toContainText('Classificado como teste');
    await expect(detail.getByRole('button', { name: 'Gerar convite para avaliação' })).toHaveCount(0);
    await detail.getByRole('button', { name: 'Arquivar pedido de teste' }).click();
    await confirmation.getByLabel('Justificativa').fill('Fim da simulação');
    await confirmation.getByRole('checkbox').check();
    await confirmation.getByRole('button', { name: 'Arquivar pedido de teste' }).click();
    await expect(detail).not.toBeVisible();
    await expect(row).toHaveCount(0);
    await page.getByRole('link', { name: 'Relatórios', exact: true }).click();
    await page.getByRole('combobox', { name: 'Período' }).selectOption('today');
    await expect(charts.getByRole('heading', { name: 'Comparação entre períodos' })).toBeVisible();
    await expect(charts.getByText(csvProductName, { exact: true })).toHaveCount(0);
});
