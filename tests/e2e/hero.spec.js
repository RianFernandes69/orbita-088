import { expect, test } from '@playwright/test';

test('move a luz pela órbita da Hero no celular e respeita movimento reduzido', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/');
    const orbit = page.locator('.orbit-fx');
    const core = orbit.locator('.orbit-front circle').last();
    await expect(core).toHaveAttribute('opacity', '1');
    const first = await core.getAttribute('cx');
    await expect.poll(() => core.getAttribute('cx')).not.toBe(first);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(orbit).toBeHidden();
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await expect(orbit).toBeVisible();
    const resumed = await core.getAttribute('cx');
    await expect.poll(() => core.getAttribute('cx')).not.toBe(resumed);
});
