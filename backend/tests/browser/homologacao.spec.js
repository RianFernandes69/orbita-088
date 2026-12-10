import { randomUUID } from 'node:crypto';
import { abrirCarrinho, abrirSite, expect, selecionarRetirada, test } from '../../../tests/navegador.js';

const executar = process.env.MC_TEST_PUBLIC_CATALOG === '1';
const owner = process.env.MC_TEST_OWNER;
const password = process.env.MC_TEST_PASSWORD;
test.skip(!executar || !owner || !password, 'Ative o catálogo público e configure uma conta OWNER descartável.');

test('usa a cotação real e bloqueia o WhatsApp após conflito e falha de rede', async ({
    page,
    pedidos,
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
    const productName = 'Sanduíche de homologação ' + suffix;
    const category = await post(admin + '/categories', { name: categoryName }, 201);
    await post(
        admin + '/products',
        {
            name: productName,
            category_id: category.id,
            price_cents: 2000,
            groups: [{ name: 'Tamanho', kind: 'addon', options: [{ name: 'Grande', surcharge_cents: 0 }] }]
        },
        201
    );
    const preview = await request.get(admin + '/publication/preview');
    expect(preview.status()).toBe(200);
    await post(admin + '/publication', { digest: (await preview.json()).digest }, 201);

    await page.setViewportSize({ width: 390, height: 844 });
    await abrirSite(page, '2026-12-02T22:30:00Z', '/homologacao/');
    await page.getByRole('button', { name: categoryName, exact: true }).click();
    const item = page.locator('#grid .card').filter({ hasText: productName });
    await item.getByRole('button', { name: /Adicionar/ }).click();
    const configuracao = page.getByRole('dialog', { name: productName });
    await configuracao.getByRole('checkbox', { name: /Grande/ }).check();
    await configuracao.getByRole('button', { name: 'Adicionar ao carrinho' }).click();
    await expect(page.locator('#badge')).toHaveText('1');
    await abrirCarrinho(page);
    await selecionarRetirada(page);
    await page.getByText('Pix', { exact: true }).click();
    await page.route('**/api/v1/catalog/quote', async (route) => {
        const payload = route.request().postDataJSON();
        expect(payload.lines[0].expected_unit_cents).toBe(2000);
        expect(payload.lines[0].selections[0].options).toEqual(['Grande']);
        await route.continue();
    });
    await page.locator('#finalizar').click();
    await expect(page.locator('#pedido-preparado')).toBeVisible();
    expect(pedidos).toHaveLength(0);
    await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }));
    await page.locator('#copiar-pedido').click();
    await expect(page.locator('#texto-pedido')).toHaveValue(/Grande/);
    await page.locator('#whatsapp-sem-texto').click();
    await expect.poll(() => pedidos.length).toBe(1);
    expect(pedidos[0].search).toBe('');

    await page.unroute('**/api/v1/catalog/quote');
    await page.route('**/api/v1/catalog/quote', async (route) => {
        const payload = route.request().postDataJSON();
        payload.lines[0].expected_unit_cents -= 100;
        await route.continue({ postData: JSON.stringify(payload) });
    });
    await page.locator('#whatsapp-sem-texto').click();
    await expect(page.getByText('Preços, opções ou disponibilidade mudaram.', { exact: false })).toBeVisible();
    expect(pedidos).toHaveLength(1);

    await page.unroute('**/api/v1/catalog/quote');
    await page.route('**/api/v1/catalog/quote', async (route) => {
        const payload = route.request().postDataJSON();
        payload.lines[0].catalog_id = '00000000-0000-0000-0000-000000000000';
        await route.continue({ postData: JSON.stringify(payload) });
    });
    await page.locator('#finalizar').click();
    await expect(page.getByText('Preços, opções ou disponibilidade mudaram.', { exact: false })).toBeVisible();
    expect(pedidos).toHaveLength(1);
    await page.unroute('**/api/v1/catalog/quote');
    await page.route('**/api/v1/catalog/quote', (route) => route.abort());
    await page.locator('#finalizar').click();
    await expect(page.getByText('Não foi possível validar o carrinho.', { exact: false })).toBeVisible();
    expect(pedidos).toHaveLength(1);

    await page.route('**/api/v1/catalog', (route) => route.abort());
    await page.reload();
    await expect(page.getByText('Exibindo o último cardápio disponível.', { exact: false })).toBeVisible();
    await expect(page.locator('#badge')).toHaveText('1');
});
