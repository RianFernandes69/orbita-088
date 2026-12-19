import { expect, test } from '../navegador.js';

test('exibe avaliações e envia a nota selecionada para moderação', async ({ page }) => {
    const envios = [];
    await page.route('**/api/v1/reviews**', async (route) => {
        const requisicao = route.request();
        if (requisicao.method() === 'POST') {
            envios.push(requisicao.postDataJSON());
            await route.fulfill({ status: 201, json: {} });
            return;
        }
        await route.fulfill({
            json: {
                items: [{ name: 'Pessoa de teste', rating: 4.5, verified_purchase: true }],
                average: 4.5,
                total: 1
            }
        });
    });

    await page.goto('/#convite=' + 'A'.repeat(43));
    const dialogo = page.locator('#form-avaliacao');
    const abrir = page.locator('[data-review-open]');
    await expect(dialogo).toBeVisible();
    await expect(page).toHaveURL(/#avaliacoes$/);
    await page.keyboard.press('Escape');
    await expect(dialogo).toBeHidden();
    await expect(abrir).toBeFocused();
    await expect(page.locator('[data-review-track] article')).toContainText('Pessoa de teste');

    await abrir.click();
    const enviar = dialogo.getByRole('button', { name: 'Enviar avaliação' });
    await expect(enviar).toBeDisabled();
    await dialogo.getByRole('radio', { name: '4,5 de 5 estrelas', exact: true }).check();
    await expect(dialogo.locator('#review-rating-description')).toContainText('4,5 de 5');
    await enviar.click();
    await expect(dialogo.locator('[data-review-feedback]')).toContainText('encaminhada para moderação');
    await expect(enviar).toBeDisabled();
    expect(envios).toEqual([{ rating: 4.5 }]);
});
