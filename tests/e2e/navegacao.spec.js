import { expect, test } from '@playwright/test';

for (const [width, height] of [
    [1440, 900],
    [768, 1024],
    [390, 844]
]) {
    test(`acompanha Sobre e Contato na ida e na volta em ${width} × ${height}`, async ({ page }) => {
        await page.setViewportSize({ width, height });
        await page.goto('/');
        const current = page.locator('#nav [aria-current="location"]');
        await expect(current).toHaveAttribute('href', '#inicio');

        async function scrollTo(section) {
            await page.locator('#' + section).evaluate((target) => {
                const header = document.getElementById('topo').getBoundingClientRect().bottom;
                const rect = target.getBoundingClientRect();
                const midpoint = (innerHeight + header) / 2;
                window.scrollTo(0, Math.max(0, scrollY + rect.top - midpoint + Math.min(rect.height / 2, 100)));
            });
            await expect(current).toHaveAttribute('href', '#' + section);
        }

        await scrollTo('cardapio');
        await scrollTo('sobre');
        await page.evaluate(() => window.scrollTo(0, document.scrollingElement.scrollHeight));
        await expect(current).toHaveAttribute('href', '#contato');
        await scrollTo('sobre');
        await scrollTo('cardapio');
        await page.evaluate(() => window.scrollTo(0, 0));
        await expect(current).toHaveAttribute('href', '#inicio');
        const contact = page.locator('#nav a[href="#contato"]');
        if (!(await contact.isVisible())) await page.locator('[aria-controls="nav"]').click();
        await contact.click();
        await expect(current).toHaveAttribute('href', '#contato');
        await expect(current).toHaveCount(1);
    });
}

for (const [width, height] of [
    [1440, 900],
    [390, 844],
    [390, 1600]
]) {
    test(`preserva o destino do clique e retoma o scroll spy em ${width} × ${height}`, async ({ page }) => {
        await page.setViewportSize({ width, height });
        await page.emulateMedia({ reducedMotion: width < 768 ? 'reduce' : 'no-preference' });
        await page.goto('/');
        const current = page.locator('#nav [aria-current="location"]');
        await expect(current).toHaveAttribute('href', '#inicio');

        async function clickSection(section) {
            const link = page.locator(`#nav a[href="#${section}"]`);
            if (!(await link.isVisible())) await page.locator('[aria-controls="nav"]').click();
            await link.click();
            await expect(page).toHaveURL(new RegExp('#' + section + '$'));
            await expect(current).toHaveAttribute('href', '#' + section);
            await expect(current).toHaveCount(1);
        }

        await clickSection('sobre');
        await expect(page.locator('#sobre')).toBeInViewport();
        if (height !== 844) {
            await expect
                .poll(() =>
                    page.evaluate(() => {
                        const doc = document.scrollingElement;
                        return Math.ceil(doc.scrollTop + doc.clientHeight) >= doc.scrollHeight;
                    })
                )
                .toBe(true);
        }
        await expect(current).toHaveAttribute('href', '#sobre');
        await page.keyboard.press('End');
        await expect(current).toHaveAttribute('href', '#contato');

        await clickSection('sobre');
        await clickSection('contato');
        await clickSection('sobre');
        await page.mouse.move(width / 2, height / 2);
        await page.mouse.wheel(0, -height);
        await expect(current).not.toHaveAttribute('href', '#sobre');
        await expect(current).toHaveCount(1);
    });
}
