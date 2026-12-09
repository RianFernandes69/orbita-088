import { expect, test } from '@playwright/test';

test.use({ reducedMotion: 'no-preference' });

test('move a luz pela órbita da Hero no celular e respeita movimento reduzido', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    const orbit = page.locator('.orbit-fx');
    const feixe = orbit.locator('.orbit-filamento').first();
    const camada = orbit.locator('.orbit-light');
    await expect(feixe).toHaveAttribute('d', /^M/);
    const antes = await feixe.getAttribute('d');
    await expect.poll(() => feixe.getAttribute('d')).not.toBe(antes);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(camada).toBeHidden();
    await expect(orbit.locator('.orbit-base')).toBeVisible();
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await expect(camada).toBeVisible();
    const retomada = await feixe.getAttribute('d');
    await expect.poll(() => feixe.getAttribute('d')).not.toBe(retomada);
});

test('pausa a órbita ao sair da tela em 390 px e retoma ao voltar', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    const feixe = page.locator('.orbit-filamento').first();
    await expect(feixe).toHaveAttribute('d', /^M/);
    await page.locator('#contato').scrollIntoViewIfNeeded();
    await expect(page.locator('.orbit-fx')).not.toBeInViewport();
    await expect
        .poll(() =>
            feixe.evaluate(async (elemento) => {
                const anterior = elemento.getAttribute('d');
                for (let i = 0; i < 5; i++) await new Promise(requestAnimationFrame);
                return elemento.getAttribute('d') === anterior;
            })
        )
        .toBe(true);
    const parado = await feixe.getAttribute('d');
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    await expect(page.locator('.orbit-fx')).toBeInViewport();
    await expect.poll(() => feixe.getAttribute('d')).not.toBe(parado);
});
