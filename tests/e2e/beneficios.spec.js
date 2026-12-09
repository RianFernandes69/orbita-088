import { expect, test } from '@playwright/test';

test('repete a faixa sem lacuna e pausa por teclado', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('/');
    const faixa = page.locator('.benef-faixa');
    const grupos = faixa.locator('.benef-grupo');
    await expect(faixa.locator('.benef-grupo:visible')).toHaveCount(2);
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
    const efeitos = page.locator('#beneficios');
    await expect
        .poll(() => efeitos.evaluate((el) => el.getAnimations({ subtree: true }).map((a) => a.playState)))
        .toEqual(['paused', 'paused', 'paused', 'paused']);
    await page.locator('.benef-controle').click();
    await expect(faixa).toHaveCSS('animation-play-state', 'running');
    await expect
        .poll(() => efeitos.evaluate((el) => el.getAnimations({ subtree: true }).map((a) => a.playState)))
        .toEqual(['running', 'running', 'running', 'running']);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(faixa).toHaveCSS('animation-name', 'none');
    await expect.poll(() => efeitos.evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(0);
    await expect(grupos.last()).toBeHidden();
    await expect(pausa).toBeHidden();
    await expect(page.getByText('Pedido rápido pelo WhatsApp', { exact: true }).first()).toBeVisible();
});

for (const largura of [320, 390, 768, 1366, 1920, 2560]) {
    test(`mantém a faixa de ponta a ponta e o loop contínuo em ${largura} px`, async ({ page }) => {
        await page.setViewportSize({ width: largura, height: 844 });
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        await page.goto('/');
        const janela = page.locator('.benef-janela');
        await expect(page.locator('.hero .benef')).toHaveCount(0);
        await expect(janela).toBeVisible();
        const medidas = await janela.evaluate(async (el) => {
            await document.fonts.ready;
            const faixa = el.firstElementChild;
            const grupos = [...faixa.children].filter((grupo) => grupo.getClientRects().length);
            const primeiro = grupos[0];
            const copia = grupos[grupos.length / 2];
            const secao = el.parentElement;
            const caixa = secao.getBoundingClientRect();
            const janela = el.getBoundingClientRect();
            const hero = secao.previousElementSibling.getBoundingClientRect();
            const larguraViewport = document.documentElement.clientWidth;
            const animacao = faixa.getAnimations()[0];
            animacao.pause();
            await animacao.ready;
            const duracao = animacao.effect.getTiming().duration;
            animacao.currentTime = 0;
            const inicio = primeiro.getBoundingClientRect();
            const inicioDaCopia = copia.getBoundingClientRect().left;
            const lacunas = grupos.slice(1).map((grupo, indice) => {
                return Math.abs(grupo.getBoundingClientRect().left - grupos[indice].getBoundingClientRect().right);
            });
            animacao.currentTime = duracao - 1;
            const fimDaVolta = copia.getBoundingClientRect().left;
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
                efeitos: [
                    getComputedStyle(secao, '::before').animationDirection,
                    getComputedStyle(secao, '::after').animationDirection,
                    getComputedStyle(el, '::before').animationName
                ],
                grupos: grupos.length,
                larguraCiclo: inicioDaCopia - inicio.left,
                lacuna: Math.max(...lacunas),
                salto: Math.abs(novaVolta - fimDaVolta),
                bordas: [caixa.left, caixa.right - larguraViewport, janela.left, janela.right - larguraViewport],
                espacoVertical: caixa.top - hero.bottom,
                overflow: document.documentElement.scrollWidth - larguraViewport
            };
        });
        expect(medidas.overflow).toBe(0);
        expect(medidas.efeitos).toEqual(['normal', 'reverse', 'beneficio-varredura']);
        for (const desvio of medidas.bordas) expect(Math.abs(desvio)).toBeLessThanOrEqual(1);
        expect(Math.abs(medidas.espacoVertical)).toBeLessThanOrEqual(1);
        expect(medidas.grupos).toBe(largura >= 1440 ? 4 : 2);
        expect(medidas.larguraCiclo).toBeGreaterThanOrEqual(medidas.larguraUtil);
        expect(medidas.lacuna).toBeLessThanOrEqual(1);
        expect(medidas.salto).toBeLessThanOrEqual(1);
        if (largura <= 390) {
            expect(medidas.duracao).toBe(34_000);
            expect(medidas.altura).toBeGreaterThanOrEqual(38);
            expect(medidas.altura).toBeLessThanOrEqual(41);
            expect(medidas.maiorBeneficio).toBeLessThan(medidas.larguraUtil - 48);
        } else {
            expect(medidas.duracao).toBe(largura >= 1440 ? 48_000 : 36_000);
            expect(medidas.altura).toBeGreaterThanOrEqual(48);
            expect(medidas.altura).toBeLessThanOrEqual(50);
        }
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await expect(janela).toHaveCSS('mask-image', 'none');
        if (largura <= 860) {
            const intervalo = await page.locator('#beneficios').evaluate((el) => {
                const botao = document.getElementById('pedir-hero');
                return el.getBoundingClientRect().top - botao.getBoundingClientRect().bottom;
            });
            expect(intervalo).toBeGreaterThanOrEqual(20);
            expect(intervalo).toBeLessThanOrEqual(24);
        }
        await expect(janela.getByRole('listitem')).toHaveCount(4);
        expect(await janela.evaluate((el) => el.scrollWidth)).toBe(await janela.evaluate((el) => el.clientWidth));
    });
}
