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

for (const largura of [320, 360, 390, 1366]) {
    test(`mantém a faixa legível e o loop contínuo em ${largura} px`, async ({ page }) => {
        await page.setViewportSize({ width: largura, height: 844 });
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        await page.goto('/');
        const janela = page.locator('.benef-janela');
        await expect(page.locator('.hero .benef')).toHaveCount(0);
        await expect(janela).toBeVisible();
        const medidas = await janela.evaluate(async (el) => {
            await document.fonts.ready;
            const faixa = el.firstElementChild;
            const [primeiro, segundo] = faixa.children;
            const animacao = faixa.getAnimations()[0];
            animacao.pause();
            await animacao.ready;
            const duracao = animacao.effect.getTiming().duration;
            animacao.currentTime = 0;
            const inicio = primeiro.getBoundingClientRect();
            const fimDoGrupo = inicio.right;
            const inicioDaCopia = segundo.getBoundingClientRect().left;
            animacao.currentTime = duracao - 1;
            const fimDaVolta = segundo.getBoundingClientRect().left;
            animacao.currentTime = duracao;
            const novaVolta = primeiro.getBoundingClientRect().left;
            const textos = [...primeiro.children].map((item) => {
                const icone = item.firstElementChild.getBoundingClientRect();
                const texto = item.lastElementChild.getBoundingClientRect();
                return texto.right - icone.left;
            });
            return {
                duracao,
                altura: el.offsetHeight,
                larguraUtil: el.clientWidth,
                maiorBeneficio: Math.max(...textos),
                larguraGrupo: inicio.width,
                lacuna: inicioDaCopia - fimDoGrupo,
                salto: Math.abs(novaVolta - fimDaVolta),
                overflow: document.documentElement.scrollWidth - innerWidth
            };
        });
        expect(medidas.overflow).toBe(0);
        expect(medidas.larguraGrupo).toBeGreaterThanOrEqual(medidas.larguraUtil);
        expect(medidas.lacuna).toBe(0);
        expect(medidas.salto).toBeLessThan(1);
        if (largura <= 390) {
            expect(medidas.duracao).toBe(34_000);
            expect(medidas.altura).toBeLessThan(36);
            expect(medidas.maiorBeneficio).toBeLessThan(medidas.larguraUtil - 48);
            await expect(page.locator('.benef-controle')).toHaveCSS('width', '28px');
        }
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await expect(janela).toHaveCSS('mask-image', 'none');
        await expect(janela.getByRole('listitem')).toHaveCount(4);
        expect(await janela.evaluate((el) => el.scrollWidth)).toBe(await janela.evaluate((el) => el.clientWidth));
    });
}
