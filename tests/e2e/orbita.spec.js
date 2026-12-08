import { expect, test } from '@playwright/test';

test.use({ reducedMotion: 'no-preference' });

const periodo = 11000 / 1.3;
const inicio = new Date(2026, 0, 1, 12);

// Centros da faixa contínua, medidos no WebP original de 900 × 472.
const amostras = [
    [360, 328],
    [400, 314],
    [440, 299],
    [480, 283],
    [620, 219],
    [666, 187],
    [690, 165],
    [660, 97],
    [610, 102],
    [102, 246],
    [50, 277],
    [13, 308],
    [65, 356],
    [92, 354],
    [149, 345]
];

test('órbita registra o traçado da foto durante redimensionamento', async ({ page }) => {
    await page.goto('/');
    const foto = page.locator('.art-p img');
    const trilho = page.locator('#orbit-track');
    for (const width of [320, 375, 390, 393, 430, 768, 1024, 1366, 1920, 844]) {
        await page.setViewportSize({ width, height: width === 844 ? 390 : 844 });
        await foto.evaluate((imagem) => imagem.decode());
        await expect
            .poll(() =>
                trilho.evaluate((path) => {
                    const svg = path.ownerSVGElement;
                    const imagem = svg.previousElementSibling;
                    const caixa = imagem.getBoundingClientRect();
                    const css = getComputedStyle(imagem);
                    const encaixe = css.objectFit === 'contain' ? Math.min : Math.max;
                    const escala = encaixe(caixa.width / imagem.naturalWidth, caixa.height / imagem.naturalHeight);
                    const w = imagem.naturalWidth * escala;
                    const h = imagem.naturalHeight * escala;
                    const [x, y] = css.objectPosition.split(' ').map(parseFloat);
                    const janela = svg.getBoundingClientRect();
                    const base = svg.viewBox.baseVal;
                    const esquerda = caixa.x + ((caixa.width - w) * x) / 100;
                    const topo = caixa.y + ((caixa.height - h) * y) / 100;
                    return Math.max(
                        ...[
                            [0, 0],
                            [900, 472]
                        ].map(([u, v]) =>
                            Math.hypot(
                                janela.x + ((u - base.x) / base.width) * janela.width - (esquerda + (u / 900) * w),
                                janela.y + ((v - base.y) / base.height) * janela.height - (topo + (v / 472) * h)
                            )
                        )
                    );
                })
            )
            .toBeLessThan(0.05);
    }

    const erro = await trilho.evaluate((path, pontos) => {
        const comprimento = path.getTotalLength();
        const referencia = Array.from({ length: 4096 }, (_, i) => path.getPointAtLength((comprimento * i) / 4096));
        return Math.max(...pontos.map(([x, y]) => Math.min(...referencia.map((p) => Math.hypot(p.x - x, p.y - y)))));
    }, amostras);
    expect(erro).toBeLessThan(0.9);
});

test('núcleo e reflexo usam um caminho fechado e um relógio contínuo através da oclusão', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 844 });
    await page.clock.install({ time: inicio });
    await page.clock.pauseAt(new Date(+inicio + 60_000));
    await page.goto('/');
    const core = page.locator('.orbit-core');
    await expect(core).toBeAttached();
    await expect
        .poll(async () => {
            await page.clock.runFor(32);
            return core.getAttribute('opacity');
        })
        .toBe('1');
    const medidas = [];
    for (let i = 0; i <= 48; i++) {
        medidas.push(
            await page.evaluate(() => {
                const svg = document.querySelector('.orbit-fx');
                const path = svg.querySelector('#orbit-track');
                const reflexo = svg.querySelector('use[href="#orbit-track"]');
                const core = svg.querySelector('.orbit-core');
                const clip = [...svg.querySelector('#burger-occlusion').children];
                clip[0].setAttribute('fill-rule', 'evenodd');
                const ponto = new DOMPoint(core.cx.baseVal.value, core.cy.baseVal.value);
                const distancia = 50 - Number(reflexo.getAttribute('stroke-dashoffset'));
                const m = svg.getScreenCTM();
                const alvo = path.getPointAtLength(distancia).matrixTransform(m);
                const real = ponto.matrixTransform(m);
                return {
                    distancia,
                    visivel: clip.some((forma) => forma.isPointInFill(ponto)),
                    erro: Math.hypot(real.x - alvo.x, real.y - alvo.y)
                };
            })
        );
        await page.clock.runFor(periodo / 48);
    }
    const resultado = {
        medidas,
        comprimento: await page.locator('#orbit-track').evaluate((path) => path.getTotalLength()),
        nos: await core.count()
    };

    expect(resultado.nos).toBe(1);
    expect(Math.max(...resultado.medidas.map(({ erro }) => erro))).toBeLessThan(0.05);
    expect(resultado.medidas[0].visivel).toBe(true);
    expect(resultado.medidas.some(({ visivel }) => !visivel)).toBe(true);
    expect(resultado.medidas.at(-1).visivel).toBe(true);
    expect(resultado.medidas.some((medida, i, todas) => i && medida.distancia < todas[i - 1].distancia)).toBe(true);
    const { distancia: antes } = resultado.medidas[0];
    const { distancia: depois } = resultado.medidas.at(-1);
    expect(Math.min(Math.abs(depois - antes), resultado.comprimento - Math.abs(depois - antes))).toBeLessThan(
        resultado.comprimento * 0.015
    );
});

test('atrasos entre quadros mantêm a velocidade e a suspensão preserva a fase', async ({ page }) => {
    await page.clock.install({ time: inicio });
    await page.clock.pauseAt(new Date(+inicio + 60_000));
    await page.goto('/');
    const reflexo = page.locator('.orbit-light use');
    await expect(reflexo).toBeAttached();
    await expect
        .poll(async () => {
            await page.clock.runFor(32);
            return reflexo.getAttribute('stroke-dashoffset');
        })
        .not.toBeNull();
    const fase = async () => Number(await reflexo.getAttribute('stroke-dashoffset'));
    const comprimento = await page.locator('#orbit-track').evaluate((path) => path.getTotalLength());

    const inicial = await fase();
    await page.clock.fastForward(250);
    const aposAtraso = await fase();
    const avance = (inicial - aposAtraso + comprimento) % comprimento;
    expect(Math.abs(avance - (250 * comprimento) / periodo)).toBeLessThan((20 * comprimento) / periodo);

    await page.clock.fastForward(3000);
    expect(await fase()).toBe(aposAtraso);

    await page.evaluate(() => {
        Object.defineProperty(document, 'hidden', { configurable: true, value: true });
        document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.clock.fastForward(5000);
    expect(await fase()).toBe(aposAtraso);

    await page.evaluate(() => {
        Reflect.deleteProperty(document, 'hidden');
        document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.clock.runFor(16);
    expect(await fase()).toBe(aposAtraso);
    await page.clock.runFor(64);
    expect(await fase()).not.toBe(aposAtraso);
});
