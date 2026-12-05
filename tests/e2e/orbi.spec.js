import { expect, test } from '@playwright/test';

for (const width of [320, 390, 768, 1024, 1440, 1920]) {
    test(`preserva a composição estática do Orbi em ${width} px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 850 });
        await page.goto('/');
        await page.locator('#sobre').scrollIntoViewIfNeeded();
        const medidas = await page.locator('.sobre-rotulo').evaluate((rotulo) => {
            const caixa = rotulo.getBoundingClientRect();
            const linha = getComputedStyle(rotulo, '::after');
            return {
                centralizada: Math.abs(parseFloat(linha.left) - caixa.width / 2) < 1,
                comprimento: parseFloat(linha.width),
                altura: linha.height,
                semRolagem: document.documentElement.scrollWidth === innerWidth
            };
        });
        expect(medidas).toEqual({
            centralizada: true,
            comprimento: Math.max(80, Math.min(width / 4, 100)),
            altura: '2px',
            semRolagem: true
        });
        await expect(page.getByRole('img', { name: 'Orbi, o mascote da Órbita 088' })).toBeVisible();
        await expect(page.locator('.orbi-flutua')).toHaveCSS('animation-name', 'none');
        await expect(page.locator('.orbi-efeitos circle')).toHaveCount(0);
    });
}

test('percorre o anel original em duas camadas e pausa fora da seção', async ({ page }) => {
    const erros = [];
    page.on('pageerror', (erro) => erros.push(erro.message));
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/');
    await page.locator('#sobre').scrollIntoViewIfNeeded();
    const sobre = page.locator('#sobre');
    await expect(sobre).toHaveClass(/orbi-em-movimento/);
    const nucleo = page.locator('.orbi-efeitos [fill="#FFE7AB"]');
    await expect(nucleo).toHaveCount(1);
    const estado = () =>
        nucleo.evaluate((luz) => ({
            x: Number(luz.getAttribute('cx')),
            y: Number(luz.getAttribute('cy')),
            frente: luz.parentElement.classList.contains('orbi-frente')
        }));
    await expect.poll(async () => (await estado()).frente, { timeout: 7500 }).toBe(true);
    await expect.poll(async () => (await estado()).frente, { timeout: 7500 }).toBe(false);
    const { x, y } = await estado();
    expect(((x - 200) / 172) ** 2 + ((y - 250) / 46) ** 2).toBeCloseTo(1, 6);
    expect(y).toBeLessThan(250);
    await expect(page.locator('.orbi-efeitos [fill="#FF9A36"]')).toHaveCount(7);
    await expect(page.locator('.orbi-sinal')).toHaveAttribute('transform', 'translate(200 90)');

    await page.locator('.orbi-cena').hover();
    await expect(page.locator('.orbi-cena')).toHaveClass(/orbi-reage/);
    await page.mouse.move(0, 0);
    await expect(page.locator('.orbi-cena')).not.toHaveClass(/orbi-reage/);

    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await expect(sobre).not.toHaveClass(/orbi-em-movimento/);
    await expect(page.locator('.orbi-flutua')).toHaveCSS('animation-play-state', 'paused');
    const parado = await estado();
    await page.clock.runFor(250);
    expect(await estado()).toEqual(parado);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(nucleo).toHaveCount(0);
    expect(erros).toEqual([]);
});

test.describe('interação móvel', () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: 'no-preference' });

    test('reage uma vez ao toque e retorna ao estado inicial', async ({ page }) => {
        await page.goto('/');
        await page.locator('#sobre').scrollIntoViewIfNeeded();
        const cena = page.locator('.orbi-cena');
        await expect(page.locator('#sobre')).toHaveClass(/orbi-em-movimento/);
        await cena.tap();
        await expect(cena).toHaveClass(/orbi-reage/);
        await expect(cena).not.toHaveClass(/orbi-reage/);
    });
});
