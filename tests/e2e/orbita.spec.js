import { expect, test } from '@playwright/test';

test('órbita cruza os dois trechos, mantém a oclusão e respeita movimento reduzido', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.clock.install();
    await page.goto('/');
    const front = page.locator('.orbit-front circle').last();
    const back = page.locator('.orbit-back circle').last();
    await expect(front).toHaveAttribute('opacity', '1');
    await expect(page.locator('.orbit-back')).toHaveAttribute('clip-path', 'url(#burger-occlusion)');
    const nodes = await page.locator('.orbit-fx circle').count();
    await page.clock.runFor(6200);
    await expect(back).toHaveAttribute('opacity', '1');
    await expect(front).toHaveAttribute('opacity', '0');
    await page.clock.runFor(2800);
    await expect(front).toHaveAttribute('opacity', '1');
    await expect(page.locator('.orbit-fx circle')).toHaveCount(nodes);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(page.locator('.orbit-fx')).not.toBeVisible();
});
