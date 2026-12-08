import { adicionar, abrirCarrinho, abrirSite, expect, test } from '../navegador.js';

for (const [width, height] of [
    [390, 844],
    [1440, 900]
]) {
    test(`carrega o mesmo reflexo em todas as versões do Orbi a ${width} px`, async ({ page }) => {
        await page.setViewportSize({ width, height });
        await abrirSite(page);
        const asset = 'images/mascote-orbi.svg';
        const use = page.locator('.orbi-mascote use[href$="#orbi-reflexo-capacete"]');
        await expect(use).toHaveAttribute('href', asset + '#orbi-reflexo-capacete');
        await expect.poll(() => use.evaluate((node) => node.getBBox().width)).toBeGreaterThan(35);

        const favicon = page.locator('link[rel="icon"]');
        await expect(favicon).toHaveAttribute('href', asset);
        const svg = await page.request.get('/' + asset);
        expect(svg.ok()).toBe(true);
        expect(await svg.text()).toContain('id="orbi-reflexo-capacete" d="M125 178Q137 151 166 140" stroke="#FFE3A0"');

        await abrirCarrinho(page);
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        const mascoteCarrinho = page.locator('#vazio img');
        await expect(mascoteCarrinho).toBeVisible();
        await expect(mascoteCarrinho).toHaveAttribute('src', asset);
        await expect(mascoteCarrinho).toHaveCSS('animation-name', 'none');
        await expect(mascoteCarrinho).toHaveCSS('opacity', '1');
        await page.emulateMedia({ reducedMotion: 'reduce' });
        if (width < 768) await page.keyboard.press('Escape');

        const footer = page.locator('#contato img[alt="Mascote Orbi"]');
        await footer.scrollIntoViewIfNeeded();
        await expect(footer).toHaveAttribute('src', asset);
        await footer.evaluate((image) => image.decode());

        await adicionar(page);
        await expect(page.locator('#toast')).toHaveClass(/\bon\b/);
        const toastImage = page.locator('#toast img');
        await expect(toastImage).toHaveAttribute('src', asset);
        await toastImage.evaluate((image) => image.decode());

        await page.goto('/privacidade.html');
        await expect(favicon).toHaveAttribute('href', asset);
    });
}
