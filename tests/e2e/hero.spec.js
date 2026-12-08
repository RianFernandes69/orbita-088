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
