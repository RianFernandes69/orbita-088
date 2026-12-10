import { fileURLToPath } from 'node:url';
import { test, expect } from '@playwright/test';
import axe from 'axe-core';

const prototype = '/prototypes/v988-ui/';
const widths = [320, 375, 390, 430, 768, 1024, 1440, 1920];
const sections = ['relatorios', 'avaliacoes', 'auditoria', 'categorias'];
const captureDirectory = fileURLToPath(new URL('../../../docs/qa-v988-capturas/', import.meta.url));

async function checkGeometry(page, selector) {
    const result = await page.evaluate((target) => {
        const width = document.documentElement.clientWidth;
        const outside = [...document.querySelectorAll(target)]
            .filter((element) => {
                if (!element.getClientRects().length || getComputedStyle(element).visibility !== 'visible')
                    return false;
                const { left, right, width: elementWidth } = element.getBoundingClientRect();
                return elementWidth > 0 && (left < -1 || right > width + 1);
            })
            .map((element) => element.id || element.className || element.tagName);
        return { overflow: document.documentElement.scrollWidth - width, outside };
    }, selector);
    expect(result).toEqual({ overflow: 0, outside: [] });
}
async function runAxe(page) {
    await page.addScriptTag({ content: axe.source });
    return page.evaluate(async () => {
        const { violations } = await window.axe.run();
        return violations.map(({ id, nodes }) => ({ id, targets: nodes.map(({ target }) => target) }));
    });
}

test.describe('Referência visual isolada', () => {
    for (const width of widths) {
        test(width + ' px · quatro telas e dois temas sem corte lateral', async ({ page }) => {
            const errors = [];
            page.on('pageerror', (error) => errors.push(error.message));
            await page.setViewportSize({ width, height: 900 });
            await page.emulateMedia({ reducedMotion: 'reduce' });
            const selectors =
                '.rail, .workspace, .topbar > *, .page-heading > *, .panel, .panel-head > *, .bar-label > *, .kpi strong, .selection span, canvas';
            await page.goto(prototype);
            for (const theme of ['dark', 'light']) {
                for (const section of sections) {
                    await page.goto(prototype + '#' + section);
                    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
                    await checkGeometry(page, selectors);
                }
                if (theme === 'dark') await page.getByRole('button', { name: 'Ativar tema claro' }).click();
            }
            expect(errors).toEqual([]);
        });
    }

    test('drawer móvel, foco, modal de perfil e preferência visual persistida', async ({ page }) => {
        await page.setViewportSize({ width: 375, height: 760 });
        await page.goto(prototype);
        await page.keyboard.press('Tab');
        await expect(page.getByRole('link', { name: 'Ir para o conteúdo' })).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(page.locator('main')).toBeFocused();
        const toggle = page.getByRole('button', { name: 'Expandir menu' });
        await toggle.focus();
        await page.keyboard.press('Enter');
        const drawer = page.getByRole('dialog', { name: 'Navegação' });
        await expect(drawer.getByRole('button', { name: 'Fechar menu' })).toBeFocused();
        for (let count = 0; count < 12; count++) {
            await page.keyboard.press('Tab');
            expect(
                await page.evaluate(
                    () => document.activeElement === document.body || !!document.activeElement.closest('#drawer')
                )
            ).toBe(true);
        }
        await page.keyboard.press('Escape');
        await expect(drawer).toBeHidden();
        await expect(toggle).toBeFocused();
        await toggle.click();
        await drawer.getByRole('link', { name: 'Avaliações' }).click();
        await expect(page.getByRole('heading', { name: 'Avaliações', exact: true, level: 1 })).toBeFocused();
        await toggle.click();
        await page.setViewportSize({ width: 1024, height: 760 });
        await expect(drawer).toBeHidden();
        await expect(page.getByRole('navigation', { name: 'Seções administrativas' })).toBeVisible();
        await page.setViewportSize({ width: 375, height: 760 });
        const profile = page.getByRole('button', { name: 'Perfil de Comando Órbita' });
        await profile.click();
        await expect(page.getByRole('dialog', { name: 'Perfil' })).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(profile).toBeFocused();
        await page.getByRole('button', { name: 'Ativar tema claro' }).click();
        await page.reload();
        await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    });

    test('sidebar recolhida identifica link ativo e revela tooltip com teclado', async ({ page }) => {
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.goto(prototype);
        await page.getByRole('button', { name: 'Recolher menu' }).click();
        const nav = page.getByRole('navigation', { name: 'Seções administrativas' });
        const active = nav.getByRole('link', { name: 'Relatórios' });
        await expect(active).toHaveAttribute('aria-current', 'page');
        await expect(active.locator('span')).toBeHidden();
        await page.getByRole('link', { name: /Órbita 088/i }).focus();
        await page.keyboard.press('Tab');
        await expect(active).toBeFocused();
        await expect(active.locator('span')).toBeVisible();
        await page.keyboard.press('Tab');
        await page.keyboard.press('Enter');
        await expect(page.locator('h1')).toHaveText('Avaliações');
        await expect(nav.getByRole('link', { name: 'Avaliações' })).toHaveAttribute('aria-current', 'page');
    });

    test('comparação, filtros e estado vazio alteram todos os indicadores', async ({ page }) => {
        await page.setViewportSize({ width: 320, height: 680 });
        await page.goto(prototype);
        const totals = page.locator('.kpi strong');
        const original = await totals.allTextContents();
        const open = page.getByRole('button', { name: 'Filtros', exact: true });
        await open.click();
        const modal = page.getByRole('dialog', { name: 'Filtros' });
        await checkGeometry(page, '#filters, #filters button, #filters select');
        await modal.getByLabel('Atendimento').selectOption('Entrega');
        await modal.getByLabel('Comparar com período anterior').uncheck();
        await modal.getByRole('button', { name: 'Aplicar filtros' }).click();
        await expect(open).toBeFocused();
        expect(await totals.allTextContents()).not.toEqual(original);
        await expect(page.locator('canvas[data-comparison=""]')).toHaveCount(2);
        await expect(page.locator('.selection')).toContainText('Entrega');
        await open.click();
        await modal.getByRole('combobox', { name: 'Período', exact: true }).selectOption('empty');
        await modal.getByRole('button', { name: 'Aplicar filtros' }).click();
        await expect(page.getByRole('heading', { name: 'Nenhum pedido neste período' })).toBeVisible();
        await page.getByRole('button', { name: 'Limpar filtros' }).click();
        await expect(totals).toHaveText(original);
        await expect(open).toBeFocused();
    });

    test('tooltip de gráfico, filtro de nota, referências e categorias', async ({ page }) => {
        await page.goto(prototype);
        const chart = page
            .locator('section')
            .filter({ has: page.getByRole('heading', { name: 'Evolução do faturamento' }) });
        const point = chart.getByRole('button', { name: '2 dez. 2026' });
        await chart.getByRole('button').nth(1).focus();
        await page.keyboard.press('Shift+Tab');
        await expect(point).toBeFocused();
        await expect(point.getByRole('tooltip')).toContainText('Anterior:');
        await page.keyboard.press('Escape');
        await expect(point.getByRole('tooltip')).toBeHidden();
        await page.goto(prototype + '#avaliacoes');
        await page.getByRole('button', { name: 'Filtros', exact: true }).click();
        await page.getByLabel('Nota').selectOption('1');
        await page.getByRole('button', { name: 'Aplicar filtros' }).click();
        await expect(page.getByRole('heading', { name: 'Nenhuma avaliação encontrada' })).toBeVisible();
        await page.getByRole('button', { name: 'Limpar filtros' }).click();
        await expect(page.getByRole('heading', { name: 'Histórico de avaliações' })).toBeVisible();
        await page.goto(prototype + '#auditoria');
        await expect(page.getByText('catalog.product.updated')).toBeHidden();
        await page.getByText('Referências técnicas', { exact: true }).first().focus();
        await page.keyboard.press('Enter');
        await expect(page.getByText('catalog.product.updated')).toBeVisible();
        await page.goto(prototype + '#categorias');
        await page.locator('summary').filter({ hasText: 'Sobremesas' }).focus();
        await page.keyboard.press('Space');
        await expect(page.getByText('Lua Caramelizada')).toBeVisible();
    });

    test('toque em gráfico e drawer em viewport móvel', async ({ browser }) => {
        const context = await browser.newContext({
            viewport: { width: 390, height: 844 },
            isMobile: true,
            hasTouch: true,
            colorScheme: 'dark'
        });
        try {
            const page = await context.newPage();
            await page.goto('http://127.0.0.1:8765' + prototype);
            const point = page.locator('.plot-points').first().getByRole('button', { name: '2 dez. 2026' });
            await point.tap();
            await expect(point).toHaveAttribute('aria-pressed', 'true');
            await expect(point.getByRole('tooltip')).toBeVisible();
            await point.tap();
            await expect(point.getByRole('tooltip')).toBeHidden();
            await page.getByRole('button', { name: 'Expandir menu' }).tap();
            const drawer = page.getByRole('dialog', { name: 'Navegação' });
            await drawer.getByRole('link', { name: 'Categorias' }).tap();
            await expect(drawer).toBeHidden();
            await expect(page.locator('h1')).toHaveText('Categorias');
        } finally {
            await context.close();
        }
    });

    for (const theme of ['dark', 'light']) {
        test('axe · ' + theme + ' · módulos e diálogo de filtros', async ({ page }) => {
            await page.emulateMedia({ colorScheme: theme });
            for (const section of sections) {
                await page.goto(prototype + '#' + section);
                expect(await runAxe(page)).toEqual([]);
            }
            await page.goto(prototype);
            await page.getByRole('button', { name: 'Filtros', exact: true }).click();
            expect(await runAxe(page)).toEqual([]);
        });
    }

    test('movimento reduzido remove animações e transições', async ({ page }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.goto(prototype + '#categorias');
        await page.getByText('Sobremesas', { exact: true }).click();
        await page.getByRole('button', { name: 'Recolher menu' }).click();
        expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
        for (const selector of ['.layout', '.details-body', '.category summary::after']) {
            const [target, pseudo] = selector.split('::');
            const settings = await page
                .locator(target)
                .first()
                .evaluate((element, name) => {
                    const style = getComputedStyle(element, name ? '::' + name : null);
                    return [style.animationName, style.transitionProperty];
                }, pseudo);
            expect(settings).toEqual(['none', 'none']);
        }
    });

    test('sondagem local de quadros na transição da sidebar', async ({ page }, info) => {
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.goto(prototype);
        const metrics = await page.evaluate(
            () =>
                new Promise((resolve) => {
                    const times = [];
                    const frames = (time) => {
                        times.push(time);
                        if (times.length === 1) document.querySelector('#toggle').click();
                        if (time - times[0] < 260) requestAnimationFrame(frames);
                        else {
                            const intervals = times.slice(1).map((stamp, index) => stamp - times[index]);
                            resolve({ frames: intervals.length, maxIntervalMs: Math.round(Math.max(...intervals)) });
                        }
                    };
                    requestAnimationFrame(frames);
                })
        );
        await info.attach('quadros.json', { body: JSON.stringify(metrics), contentType: 'application/json' });
        console.log('Sondagem de quadros:', metrics);
        expect(metrics.frames).toBeGreaterThan(2);
    });

    test('capturas desktop, mobile e demonstração da navegação', async ({ page }) => {
        test.skip(process.env.QA_V988_CAPTURE !== '1', 'Capturas atualizadas somente quando solicitadas.');
        await page.emulateMedia({ reducedMotion: 'reduce' });
        for (const [device, width, height] of [
            ['desktop', 1440, 900],
            ['mobile', 390, 844]
        ]) {
            await page.setViewportSize({ width, height });
            for (const section of sections) {
                await page.goto(prototype + '?captura=' + device + '-' + section + '#' + section);
                await page.screenshot({ path: captureDirectory + section + '-' + device + '.png', fullPage: true });
            }
        }
        await page.getByRole('button', { name: 'Expandir menu' }).click();
        await page.screenshot({ path: captureDirectory + 'drawer-mobile.png' });
        await page.keyboard.press('Escape');
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.goto(prototype);
        await page.getByRole('button', { name: 'Ativar tema claro' }).click();
        await page.getByRole('button', { name: 'Recolher menu' }).click();
        await page.screenshot({ path: captureDirectory + 'relatorios-claro-sidebar-recolhida.png' });
    });
});
