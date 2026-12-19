import { expect, test } from '@playwright/test';

test.use({ reducedMotion: 'no-preference' });

const inicio = new Date(2026, 0, 1, 12);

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
});

test('a órbita padrão mantém os sete feixes, a oclusão e o ciclo de 5 s', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 844 });
    await page.clock.install({ time: inicio });
    await page.clock.pauseAt(new Date(+inicio + 60_000));
    await page.goto('/');
    const base = page.locator('.orbit-base');
    const camada = page.locator('.orbit-light');
    const feixes = camada.locator('.orbit-filamento, .orbit-onda');
    await expect(base).toHaveAttribute('href', '#orbit-track');
    await expect(camada).toHaveAttribute('clip-path', 'url(#burger-occlusion)');
    await expect(camada.locator('.orbit-filamento')).toHaveCount(3);
    await expect(camada.locator('.orbit-onda')).toHaveCount(4);

    const lerPontas = () =>
        feixes.evaluateAll((nos) =>
            nos.map((no) => {
                const pontos = no.getAttribute('d').slice(1, -1).split('L');
                return pontos[(pontos.length - 2) / 2].split(' ').map(Number);
            })
        );
    await expect
        .poll(async () => {
            await page.clock.runFor(16);
            return feixes.first().getAttribute('d');
        })
        .not.toBeNull();
    const inicioCiclo = await lerPontas();
    const distancia = ([x, y], [a, b]) => Math.hypot(x - a, y - b);
    const distancias = async () => (await lerPontas()).map((ponto, i) => distancia(ponto, inicioCiclo[i]));

    await page.clock.runFor(2500);
    expect(Math.max(...(await distancias()))).toBeGreaterThan(100);
    await page.clock.runFor(2500);
    expect(Math.max(...(await distancias()))).toBeLessThan(8);

    const amostras = await page.locator('#orbit-track').evaluate((trilho) => {
        const recorte = trilho.ownerSVGElement.querySelector('#burger-occlusion path');
        const contexto = document.createElement('canvas').getContext('2d');
        const caminho = new Path2D(recorte.getAttribute('d'));
        const regra = recorte.getAttribute('clip-rule');
        const comprimento = trilho.getTotalLength();
        return Array.from({ length: 64 }, (_, i) => {
            const { x, y } = trilho.getPointAtLength((comprimento * i) / 64);
            return contexto.isPointInPath(caminho, x, y, regra);
        });
    });
    expect(amostras).toContain(true);
    expect(amostras).toContain(false);

    // Um intervalo longo preserva a fase, em vez de avançar o relógio da órbita.
    const antesSuspensao = await lerPontas();
    await page.clock.fastForward(3000);
    expect(await lerPontas()).toEqual(antesSuspensao);
});
