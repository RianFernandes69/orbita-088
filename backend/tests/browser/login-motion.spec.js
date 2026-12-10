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
