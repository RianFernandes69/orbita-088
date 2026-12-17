import { createRequire } from 'node:module';
import { abrirSite, adicionar, expect, selecionarRetirada, test } from '../navegador.js';

const require = createRequire(import.meta.url);

for (const largura of [390, 1440]) {
    test.describe(`acessibilidade em ${largura} px`, () => {
        test.use({ viewport: { width: largura, height: 850 }, bypassCSP: true });
        test('checkout preenchido e navegação por teclado', async ({ page }) => {
            await abrirSite(page);
            await adicionar(page);
            if (largura === 390) {
                await page.locator('#abrir-carrinho').focus();
                await page.keyboard.press('Enter');
                const dialogo = page.getByRole('dialog', { name: 'Seu Carrinho' });
                await expect(page.locator('#fechar-carrinho')).toBeFocused();
                for (let i = 0; i < 12; i++) {
                    await page.keyboard.press('Tab');
                    expect(await dialogo.evaluate((e) => e.contains(document.activeElement))).toBe(true);
                }
                await page.keyboard.press('Escape');
                await expect(page.locator('#abrir-carrinho')).toBeFocused();
                await page.keyboard.press('Enter');
            }
            await selecionarRetirada(page);
            await page.getByText('Pix', { exact: true }).click();
            await page.locator('#finalizar').focus();
            await page.keyboard.press('Enter');
            await expect(page.locator('#estado-pedido')).toBeFocused();
            await page.keyboard.press('Tab');
            await expect(page.locator('#whatsapp-preenchido')).toBeFocused();
            await page.keyboard.press('Tab');
            await expect(page.locator('#copiar-pedido')).toBeFocused();
            await page.addScriptTag({ path: require.resolve('axe-core/axe.min.js') });
            const result = await page.evaluate(() =>
                window.axe.run({
                    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }
                })
            );
            expect(result.violations.map((v) => ({ id: v.id, elementos: v.nodes.map((n) => n.target) }))).toEqual([]);
        });
    });
}
