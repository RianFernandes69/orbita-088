import { test as base, expect } from '@playwright/test';

export { expect };

/* INTERCEPTAÇÃO DE PEDIDOS */

export const test = base.extend({
    pedidos: [
        async ({ context }, use) => {
            const destinos = [];
            await context.route(/^https?:\/\/(?:wa\.me|(?:[\w-]+\.)*whatsapp\.com)(?:\/|$)/, async (rota) => {
                destinos.push(new URL(rota.request().url()));
                await rota.fulfill({ status: 200, body: 'Navegação interceptada pelo teste.' });
            });
            await use(destinos);
        },
        { auto: true }
    ]
});

/* AÇÕES DE TESTE */

export async function abrirSite(page, hora = '2026-12-02T22:30:00Z', caminho = '/') {
    await page.clock.setFixedTime(new Date(hora));
    await page.goto(caminho);
    if (!caminho.endsWith('privacidade.html'))
        await expect(page.locator('.adicionar-carrinho:visible').first()).toBeVisible();
}

export async function adicionar(page, quantidade = 1, inicial = 0) {
    for (let i = 1; i <= quantidade; i++) {
        await page.locator('.card:not([hidden]) .adicionar-carrinho').first().click();
        await expect(page.locator('#badge')).toHaveText(String(inicial + i));
    }
}

export async function abrirCarrinho(page) {
    if (await page.evaluate(() => innerWidth <= 1100)) {
        await page.locator('#abrir-carrinho').click();
        await expect(page.getByRole('dialog', { name: 'Seu Carrinho' })).toBeVisible();
    }
}

export async function selecionarRetirada(page) {
    await page.locator('#cliente-nome').fill('Cliente Teste');
    await page.getByText('Retirada', { exact: true }).click();
    await expect(page.locator('#cliente-cidade')).toBeHidden();
}
