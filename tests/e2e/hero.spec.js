import { expect as assertion, test } from '@playwright/test';

// The real animation depends on the page being visible and frame scheduling.
const expect = assertion.configure({ timeout: 15_000 });
test.describe.configure({ timeout: 60_000 });
test.use({ reducedMotion: 'no-preference' });

test('move a luz pela órbita da Hero no celular e respeita movimento reduzido', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await page.bringToFront();
    await expect.poll(() => page.evaluate(() => document.visibilityState)).toBe('visible');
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

test('pausa a órbita ao sair da tela em 390 px e retoma ao voltar', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await page.bringToFront();
    await expect.poll(() => page.evaluate(() => document.visibilityState)).toBe('visible');
    const feixe = page.locator('.orbit-filamento').first();
    await expect(feixe).toHaveAttribute('d', /^M/);
    await page.locator('#contato').scrollIntoViewIfNeeded();
    await expect(page.locator('.orbit-fx')).not.toBeInViewport();
    await expect
        .poll(() =>
            feixe.evaluate(async (elemento) => {
                const anterior = elemento.getAttribute('d');
                for (let i = 0; i < 5; i++) await new Promise(requestAnimationFrame);
                return elemento.getAttribute('d') === anterior;
            })
        )
        .toBe(true);
    const parado = await feixe.getAttribute('d');
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    await expect(page.locator('.orbit-fx')).toBeInViewport();
    await expect.poll(() => feixe.getAttribute('d')).not.toBe(parado);
});

test('mantém o Fluxo V13 quando o relógio do quadro recua', async ({ page }) => {
    const erros = [];
    page.on('pageerror', (erro) => erros.push(erro.message));
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.addInitScript(() => {
        const agendar = window.requestAnimationFrame.bind(window);
        const quadros = new Map();
        let id = 0;
        window.requestAnimationFrame = (callback) => {
            quadros.set(++id, callback);
            return id;
        };
        window.cancelAnimationFrame = (chave) => quadros.delete(chave);
        window.avancarOrbita = (tempo) =>
            new Promise((resolve) =>
                agendar(() => {
                    for (const [chave, callback] of [...quadros]) {
                        quadros.delete(chave);
                        callback(tempo);
                    }
                    resolve();
                })
            );
    });
    await page.goto('/');
    const filamento = page.locator('.orbit-filamento').first();
    await expect(filamento).toBeAttached();
    await page.evaluate(() => window.avancarOrbita(5000));
    const antes = await filamento.getAttribute('d');
    expect(antes).toMatch(/^M.+Z$/);
    await page.evaluate(() => window.avancarOrbita(1));
    await expect(filamento).toHaveAttribute('d', antes);
    await page.evaluate(() => window.avancarOrbita(17));
    await expect(filamento).not.toHaveAttribute('d', antes);
    expect(erros).toEqual([]);
});
