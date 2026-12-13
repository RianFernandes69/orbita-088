import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { metrics } from './qa-v988-interface-final/fixtures.mjs';

const [inputOrigin, outputDir, phase] = process.argv.slice(2);
const origin = new URL(inputOrigin);
assert.equal(origin.hostname, '127.0.0.1');
assert.equal(origin.protocol, 'http:');
assert.match(phase, /^(antes|depois)$/);
await mkdir(outputDir, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE });
const modules = ['visao-geral', 'relatorios', 'pedidos', 'produtos', 'equipe', 'avaliacoes', 'configuracoes'];
const widths = [320, 390, 768, 1366, 1920, 2560];
const baseURL = origin.origin;
const dashboard = '/mission-control/dashboard';
const login = '/mission-control/login';
const quantiles = (values) => {
    const ordered = [...values].sort((a, b) => a - b);
    return Object.fromEntries(
        [0.5, 0.95].map((q) => ['p' + q * 100, Math.round(ordered[Math.ceil(q * values.length) - 1] * 10) / 10])
    );
};

try {
    const page = await browser.newPage({ baseURL, reducedMotion: 'reduce', viewport: { width: 1366, height: 900 } });
    const failures = [];
    page.on('pageerror', (error) => failures.push(error.message));
    const loginTimings = [];
    for (let i = 0; i < 12; i++) {
        await page.context().clearCookies();
        await page.goto(login);
        if (i === 0) await page.screenshot({ path: join(outputDir, `${phase}-login.jpg`), quality: 85 });
        await page.locator('#email').fill(process.env.MC_TEST_OWNER);
        await page.locator('#password').fill(process.env.MC_TEST_PASSWORD);
        const start = performance.now();
        await page.locator('#login-button').click();
        await page.locator('#console').waitFor();
        loginTimings.push(performance.now() - start);
    }

    const rapid = [];
    const render = [];
    const ttfb = [];
    const chrome = [];
    const dom = [];
    for (let i = 0; i < 20; i++) {
        const request = '**/api/v1/admin/orders/metrics?**';
        let count = 0;
        await page.route(request, async (route) => {
            count++;
            const response = await route.fetch();
            // Latência controlada para tornar a sobreposição reproduzível nas duas versões.
            await new Promise((resolve) => setTimeout(resolve, 160));
            await route.fulfill({ response });
        });
        await page.goto('about:blank');
        await Promise.all([page.waitForRequest(request), page.goto(dashboard + '#visao-geral')]);
        await page.evaluate(() => {
            performance.mark('module-switch');
            const report = document.querySelector('#report-charts');
            const title = document.querySelector('#title');
            const observer = new MutationObserver(() => {
                if (title.textContent === 'Relatórios' && !performance.getEntriesByName('module-title').length) {
                    performance.mark('module-title');
                }
                if (report.querySelector('.report-indicators')) {
                    performance.mark('report-dom');
                    observer.disconnect();
                }
            });
            observer.observe(title, { childList: true });
            observer.observe(report, { childList: true });
            location.hash = 'relatorios';
        });
        await page.locator('.report-indicators').waitFor();
        rapid.push(count);
        const timings = await page.evaluate(() => {
            const start = performance.getEntriesByName('module-switch')[0].startTime;
            const title = performance.getEntriesByName('module-title')[0].startTime;
            const ready = performance.getEntriesByName('report-dom')[0].startTime;
            const requests = performance
                .getEntriesByType('resource')
                .filter(({ name, responseEnd }) => name.includes('/admin/orders/metrics?') && responseEnd <= ready);
            return [title - start, ready - start, ready - requests.at(-1)?.responseEnd];
        });
        chrome.push(timings[0]);
        render.push(timings[1]);
        if (Number.isFinite(timings[2])) dom.push(timings[2]);
        await page.unrouteAll({ behavior: 'wait' });
        ttfb.push(
            await page.evaluate(async () => {
                const path = '/api/v1/admin/orders/metrics?period=week';
                const begin = performance.now();
                const response = await fetch(path, { cache: 'no-store' });
                if (!response.ok) throw new Error('Falha ao obter métricas para o benchmark');
                const headersReceived = performance.now();
                await response.json();
                return headersReceived - begin;
            })
        );
    }

    for (const width of widths) {
        for (const theme of ['dark', 'light']) {
            await page.setViewportSize({ width, height: 900 });
            await page.emulateMedia({ colorScheme: theme });
            await page.evaluate((selected) => localStorage.setItem('orbita-mission-control-theme', selected), theme);
            let fixture = 'week';
            await page.route('**/api/v1/admin/orders/metrics?**', (route) =>
                fixture === 'today' ? route.continue() : route.fulfill({ json: metrics(fixture) })
            );
            for (const mod of modules) {
                await page.goto(dashboard + '#' + mod);
                await page.locator('#title').waitFor();
                await page.waitForLoadState('networkidle');
                assert.equal(await page.evaluate(() => document.body.dataset.theme), theme);
                const excess = await page.evaluate(
                    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
                );
                if (excess) failures.push({ width, theme, mod, excess });
                if (
                    mod === 'relatorios' &&
                    ((width === 390 && theme === 'light') || (width === 1366 && theme === 'dark'))
                ) {
                    await page.locator('#period').selectOption('week');
                    await page.locator('.report-indicators').waitFor();
                    await page.evaluate(() => document.activeElement.blur());
                    await page.screenshot({
                        path: join(outputDir, `${phase}-relatorios-${width}.jpg`),
                        quality: 85,
                        fullPage: true
                    });
                }
            }
            for (const period of ['today', 'custom']) {
                fixture = period;
                await page.goto('about:blank');
                await page.goto(dashboard + '#relatorios');
                await page.locator('.report-indicators').waitFor();
                const excess = await page.evaluate(
                    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
                );
                if (excess) failures.push({ width, theme, period, excess });
            }
            await page.unrouteAll({ behavior: 'wait' });
        }
    }
    console.log(
        JSON.stringify(
            {
                phase,
                login: quantiles(loginTimings),
                firstLogin: loginTimings[0],
                ttfb: quantiles(ttfb),
                moduleTitle: quantiles(chrome),
                reportDomAfterResponse: dom.length ? quantiles(dom) : null,
                reportReadyWithDelay: quantiles(render),
                metricsRequests: rapid,
                failures
            },
            null,
            2
        )
    );
    assert.deepEqual(failures, []);
} finally {
    await browser.close();
}
