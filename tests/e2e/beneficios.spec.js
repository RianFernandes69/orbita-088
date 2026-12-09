import { expect, test } from '@playwright/test';

test('repete a faixa sem lacuna e pausa por teclado', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/');
    const faixa = page.locator('.benef-faixa');
    const grupos = faixa.locator('.benef-grupo');
    await expect(grupos).toHaveCount(2);
    await expect(page.getByRole('list', { name: 'Benefícios' }).getByRole('listitem')).toHaveCount(4);
    await expect(grupos.last()).toHaveAttribute('aria-hidden', 'true');
    await expect
        .poll(() =>
            faixa.evaluate((el) => {
                const [primeiro, segundo] = el.children;
                const largura = primeiro.getBoundingClientRect().width;
                return largura === segundo.getBoundingClientRect().width && largura >= el.parentElement.clientWidth;
            })
        )
        .toBe(true);
    const antes = await faixa.evaluate((el) => el.getAnimations()[0].currentTime);
    await expect.poll(() => faixa.evaluate((el) => el.getAnimations()[0].currentTime)).toBeGreaterThan(antes);
    const pausa = page.getByRole('checkbox', { name: 'Pausar faixa de benefícios' });
    await pausa.focus();
    await pausa.press('Space');
    await expect(faixa).toHaveCSS('animation-play-state', 'paused');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(faixa).toHaveCSS('animation-name', 'none');
    await expect(grupos.last()).toBeHidden();
    await expect(pausa).toBeHidden();
    await expect(page.getByText('Pedido rápido pelo WhatsApp', { exact: true }).first()).toBeVisible();
});
