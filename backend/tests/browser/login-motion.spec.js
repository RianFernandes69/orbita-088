import { expect, test } from '@playwright/test';

test('login conserva os efeitos e pausa a cena sem prejudicar a digitação', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 380 });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/mission-control/login');

    const orb = page.locator('#mission-orb');
    const satellite = page.locator('#orb-satellite');
    const starField = page.locator('#star-field');
    const meteor = page.locator('.shooting-star--one');
    const pulse = page.locator('.orb-external-rings circle').first();
    await expect(pulse).toHaveCSS('animation-duration', '2.85s');
    await expect(meteor).toHaveCSS('animation-duration', '13s');
    await expect(orb).not.toHaveAttribute('data-motion-paused');
    await expect
        .poll(() =>
            starField.evaluate((canvas) =>
                canvas
                    .getContext('2d')
                    .getImageData(0, 0, canvas.width, canvas.height)
                    .data.some((value, index) => index % 4 === 3 && value > 0)
            )
        )
        .toBe(true);
    const initial = await satellite.getAttribute('transform');
    await expect(satellite).not.toHaveAttribute('transform', initial);

    await page.evaluate(() => {
        Object.defineProperty(document, 'hidden', { configurable: true, value: true });
        document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect(orb).toHaveAttribute('data-motion-paused', '');
    await expect(meteor).toHaveCSS('animation-play-state', 'paused');
    const hidden = await satellite.getAttribute('transform');
    await expect(satellite).toHaveAttribute('transform', hidden);
    await page.evaluate(() => {
        delete document.hidden;
        document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect(satellite).not.toHaveAttribute('transform', hidden);

    const email = page.getByLabel('E-mail');
    await email.scrollIntoViewIfNeeded();
    await expect(orb).toHaveAttribute('data-motion-paused', '');
    await email.pressSequentially('operacao@example.test');
    await expect(email).toHaveValue('operacao@example.test');

    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(orb).not.toHaveAttribute('data-motion-paused');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(orb).toHaveAttribute('data-motion-paused', '');
    await expect(pulse).toHaveCSS('animation-name', 'none');
    await expect(meteor).toBeHidden();
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await expect(pulse).toHaveCSS('animation-name', 'orbital-pulse');
});

test('o formulário preserva suas dimensões durante autenticação e informa erro', async ({ page }) => {
    await page.route('**/api/v1/auth/login', async (route) => {
        await expect(page.locator('#login-spinner')).toBeVisible();
        await expect(page.locator('#login-button')).toHaveAttribute('aria-busy', 'true');
        const button = await page.locator('#login-button').boundingBox();
        expect(button.height).toBe(height);
        await route.fulfill({ status: 401, json: { code: 'INVALID_CREDENTIALS' } });
    });
    await page.goto('/mission-control/login');
    await expect(page.locator('.version-label')).toHaveText('MISSION CONTROL / V9.8.11');
    await page.getByLabel('E-mail').fill('teste@example.test');
    await page.locator('#password').fill('senha-incorreta');
    const height = (await page.locator('#login-button').boundingBox()).height;
    await page.getByRole('button', { name: 'Entrar no Mission Control' }).click();
    await expect(page.getByRole('status')).toHaveText('E-mail ou senha incorretos.');
    await expect(page.locator('#login-spinner')).toBeHidden();
});
