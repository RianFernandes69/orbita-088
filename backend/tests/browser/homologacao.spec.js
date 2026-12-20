import { randomUUID } from 'node:crypto';
import { abrirSite, expect, selecionarRetirada, test } from '../../../tests/navegador.js';

const executar = process.env.MC_TEST_PUBLIC_CATALOG === '1';
const owner = process.env.MC_TEST_OWNER;
const password = process.env.MC_TEST_PASSWORD;
test.skip(!executar || !owner || !password, 'Ative o catálogo público e configure uma conta OWNER descartável.');

test('valida a cotação real e mantém o checkout sem navegação externa na homologação', async ({
    page,
    pedidos,
    context,
    request,
    baseURL
}) => {
    const headers = { Origin: baseURL, 'X-Mission-Control': '1' };
    const admin = '/api/v1/admin/catalog';
    const post = async (path, data, status) => {
        const response = await request.post(path, { headers, data });
        expect(response.status(), path).toBe(status);
        return response.json();
    };
    await post('/api/v1/auth/login', { email: owner, password }, 200);
    const suffix = randomUUID().slice(0, 8);
    const categoryName = 'Hambúrgueres de teste ' + suffix;
    const productName = 'Eclipse';
    const category = await post(admin + '/categories', { name: categoryName }, 201);
    const burger = await post(
        admin + '/products',
        {
            name: productName,
            category_id: category.id,
            price_cents: 2000,
            groups: [{ name: 'Tamanho', kind: 'addon', options: [{ name: 'Grande', surcharge_cents: 350 }] }]
        },
        201
    );
    const drink = await post(
        admin + '/products',
        { name: 'Bebida ' + suffix, category_id: category.id, price_cents: 500 },
        201
    );
    const comboName = 'Combo Eclipse ' + suffix;
    await post(
        admin + '/offers/combos',
        {
            name: comboName,
            price_cents: 2200,
            fixed: [{ product_id: burger.id }],
            groups: [{ name: 'Bebida', options: [{ product_id: drink.id }] }]
        },
        201
    );
    const preview = await request.get(admin + '/publication/preview');
    expect(preview.status()).toBe(200);
    await post(admin + '/publication', { digest: (await preview.json()).digest }, 201);

    await context.addCookies([{ name: 'preview_access', value: 'qa', url: baseURL }]);
    await page.addInitScript(() => Object.defineProperty(AbortSignal, 'timeout', { value: undefined }));
    await page.route('**/api/v1/catalog', async (route) => {
        expect((await route.request().allHeaders()).cookie).toContain('preview_access=qa');
        await route.continue();
    });
    await page.route('**/homologacao/js/produtos.js', (route) => route.abort());

    await page.setViewportSize({ width: 390, height: 844 });
    await abrirSite(page, '2026-12-02T22:30:00Z', '/homologacao/');
    async function abrirRecomendacao(formato, nome) {
        await page.getByRole('button', { name: 'Iniciar a missão' }).click();
        await page.getByRole('button', { name: 'Começar' }).click();
        await page.getByRole('button', { name: 'O clássico que nunca falha.' }).click();
        await page.getByRole('button', { name: formato }).click();
        await expect(page.locator('#missao-nome')).toHaveText(nome);
        await page.getByRole('button', { name: 'Revisar opções e adicionar' }).click();
        return page.getByRole('dialog', { name: nome });
    }

    const combo = await abrirRecomendacao(/Experiência completa/, comboName);
    await expect(combo.getByRole('combobox', { name: 'Bebida' })).toHaveValue('0');
    await expect(combo.getByRole('status')).toContainText(/22,00/);
    await combo.getByRole('checkbox', { name: /Grande/ }).check();
    await expect(combo.getByRole('status')).toContainText(/25,50/);
    await combo.getByRole('button', { name: 'Cancelar' }).click();
    await expect(page.locator('#badge')).toHaveText('0');
    await expect(page.getByRole('dialog', { name: 'Sua recomendação' })).toBeVisible();
    await page.getByRole('button', { name: 'Revisar opções e adicionar' }).click();
    await combo.getByRole('checkbox', { name: /Grande/ }).check();
    await combo.getByRole('button', { name: 'Adicionar ao carrinho' }).click();
    await expect(page.getByRole('dialog', { name: 'Seu Carrinho' })).toBeVisible();
    await page.locator('#fechar-carrinho').click();
    await expect(page.getByRole('dialog', { name: 'Seu Carrinho' })).toBeHidden();

    const configuracao = await abrirRecomendacao('Só o hambúrguer.', productName);
    await configuracao.getByRole('checkbox', { name: /Grande/ }).check();
    await expect(configuracao.getByRole('status')).toContainText(/23,50/);
    await configuracao.getByRole('button', { name: 'Adicionar ao carrinho' }).click();
    await expect(page.locator('#badge')).toHaveText('2');
    await expect(page.getByRole('dialog', { name: 'Seu Carrinho' })).toBeVisible();
    await selecionarRetirada(page);
    await page.getByText('Pix', { exact: true }).click();
    await page.route('**/api/v1/catalog/quote', async (route) => {
        expect((await route.request().allHeaders()).cookie).toContain('preview_access=qa');
        const payload = route.request().postDataJSON();
        expect(payload.lines).toHaveLength(2);
        const combo = payload.lines.find(({ kind }) => kind === 'combo');
        expect(combo.expected_unit_cents).toBe(2550);
        expect(combo.components[0].selections[0].options).toEqual(['Grande']);
        const product = payload.lines.find(({ kind }) => kind === 'product');
        expect(product.expected_unit_cents).toBe(2350);
        expect(product.selections[0].options).toEqual(['Grande']);
        await route.continue();
    });
    await page.locator('#finalizar').click();
    await expect(page.locator('#pedido-preparado')).toBeVisible();
    expect(pedidos).toHaveLength(0);
    await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }));
    await page.locator('#copiar-pedido').click();
    await expect(page.locator('#texto-pedido')).toHaveValue(/Grande/);
    await page.locator('#whatsapp-preenchido').click();
    await expect(page.locator('#estado-pedido')).toHaveText('Resumo de teste. Nenhuma mensagem foi enviada.');
    await expect(page.locator('#texto-pedido')).toHaveValue(/Grande/);
    expect(await page.locator('#texto-pedido').inputValue()).not.toContain('Cliente Teste');
    expect(pedidos).toHaveLength(0);

    await page.unroute('**/api/v1/catalog/quote');
    await page.route('**/api/v1/catalog/quote', async (route) => {
        const payload = route.request().postDataJSON();
        payload.lines[0].expected_unit_cents -= 100;
        await route.continue({ postData: JSON.stringify(payload) });
    });
    await page.locator('#whatsapp-preenchido').click();
    await expect(page.getByText('Preços, opções ou disponibilidade mudaram.', { exact: false })).toBeVisible();
    expect(pedidos).toHaveLength(0);

    await page.unroute('**/api/v1/catalog/quote');
    await page.route('**/api/v1/catalog/quote', async (route) => {
        const payload = route.request().postDataJSON();
        payload.lines[0].catalog_id = '00000000-0000-0000-0000-000000000000';
        await route.continue({ postData: JSON.stringify(payload) });
    });
    await page.locator('#finalizar').click();
    await expect(page.getByText('Preços, opções ou disponibilidade mudaram.', { exact: false })).toBeVisible();
    expect(pedidos).toHaveLength(0);
    await page.unroute('**/api/v1/catalog/quote');
    await page.route('**/api/v1/catalog/quote', (route) => route.abort());
    await page.locator('#finalizar').click();
    await expect(page.getByText('Não foi possível validar o carrinho.', { exact: false })).toBeVisible();
    expect(pedidos).toHaveLength(0);

    await page.route('**/api/v1/catalog', (route) => route.abort());
    await page.reload();
    await expect(page.getByText('Exibindo o último cardápio disponível.', { exact: false })).toBeVisible();
    await expect(page.locator('#badge')).toHaveText('2');

    const orders = '/api/v1/admin/orders';
    const draft = {
        fulfillment: 'delivery',
        delivery_cents: 500,
        lines: [
            {
                kind: 'product',
                catalog_id: burger.id,
                revision: burger.revision,
                quantity: 1,
                selections: [{ source: 'product', group: 0, options: ['Grande'] }]
            }
        ]
    };
    await post(orders + '/quote', { ...draft, delivery_cents: 0 }, 422);
    const free = await post(orders + '/quote', { ...draft, delivery_cents: 0, free_delivery_confirmed: true }, 200);
    expect(free.total_cents).toBe(2350);
    const paid = await post(orders + '/quote', draft, 200);
    expect(paid.subtotal_cents).toBe(free.total_cents);
    expect(paid.total_cents).toBe(2850);

    const registration = {
        ...draft,
        customer: 'Atendimento QA',
        address: 'Endereço fictício',
        payment: 'pix',
        quote_token: paid.quote_token,
        idempotency_key: randomUUID()
    };
    await post(orders, registration, 422);
    const withReference = { ...registration, external_reference: 'WhatsApp-' + suffix };
    const saved = await post(orders, withReference, 201);
    expect(saved.total_cents).toBe(2850);
    expect((await post(orders, withReference, 200)).id).toBe(saved.id);
    await post(orders, { ...withReference, idempotency_key: randomUUID() }, 409);
});

test('sem API nem cache mantém a página e bloqueia a recomendação', async ({ page }) => {
    await page.route('**/api/v1/catalog', (route) => route.abort());
    await page.goto('/homologacao/');
    await expect(page.locator('#erro-cardapio')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Iniciar a missão' })).toBeDisabled();
    await expect(page.locator('#grid .card')).toHaveCount(0);
});

for (const timeoutNativo of [true, false]) {
    test(`envia a leitura protegida com timeout nativo = ${timeoutNativo}`, async ({ page, context, baseURL }) => {
        await context.addCookies([{ name: 'preview_access', value: 'qa', url: baseURL }]);
        if (!timeoutNativo)
            await page.addInitScript(() => Object.defineProperty(AbortSignal, 'timeout', { value: undefined }));
        await page.route('**/api/v1/catalog', async (route) => {
            const cookie = (await route.request().allHeaders()).cookie || '';
            const status = cookie.includes('preview_access=qa') ? 503 : 401;
            await route.fulfill({ status, contentType: 'application/json', body: '{}' });
        });
        const response = page.waitForResponse((res) => new URL(res.url()).pathname === '/api/v1/catalog', {
            timeout: 5000
        });
        await page.goto('/homologacao/');
        expect((await response).status()).toBe(503);
        await expect(page.locator('#erro-cardapio')).toBeVisible();
        await expect(page.locator('#grid .card')).toHaveCount(0);
    });
}
