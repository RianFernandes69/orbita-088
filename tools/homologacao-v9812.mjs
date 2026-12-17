import { randomUUID } from 'node:crypto';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { chromium, request } from '@playwright/test';
import axe from 'axe-core';

const api = '/api/v1';
const orders = api + '/admin/orders';
const health = api + '/health/ready';
const cookie = 'mission_control_session';
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const preview = /^https:\/\/[a-z0-9-]+\.vercel\.app$/;
const input = [];
for await (const chunk of process.stdin) input.push(chunk);
const config = JSON.parse(Buffer.concat(input).toString('utf8'));
if (!preview.test(config.origin) || !preview.test(config.unique) || !uuid.test(config.run)) process.exit(2);

const bypass = { 'x-vercel-protection-bypass': config.bypass };
const headers = { ...bypass, Origin: config.origin, 'X-Mission-Control': '1' };
const results = {};
const report = {
    contexto: { run: config.run, unique: config.unique, origin: config.origin },
    results,
    cleanup: false
};
class CheckFailure extends Error {}
const sessions = new Set();
const ordersFile = join(config.directory, 'pedidos-sinteticos.json');
let owner;
let browser;

function assert(condition, label) {
    if (!condition) throw new CheckFailure(label);
}

async function save(path, data) {
    await writeFile(path + '.tmp', JSON.stringify(data, null, 2), { mode: 0o600 });
    await rename(path + '.tmp', path);
}

async function capture(label, action) {
    try {
        await action();
        results[label] = 'aprovado';
    } catch (error) {
        results[label] = 'reprovado';
        if (config.verifyCheckout || config.isolated) {
            const detail = error instanceof CheckFailure ? error.message : error.name;
            report.failures ??= {};
            report.failures[label] = detail;
        }
    }
}

async function call(client, path, status, options = {}) {
    assert(path.startsWith('/api/v1/'), 'Rota inválida');
    const response = await client.fetch(config.unique + path, { ...options, headers, maxRedirects: 0, timeout: 15000 });
    assert(response.status() === status, 'Status inesperado');
    return response;
}

async function login(credentials, role) {
    const client = await request.newContext();
    sessions.add(client);
    const response = await call(client, api + '/auth/login', 200, {
        method: 'POST',
        data: { email: credentials[0], password: credentials[1] }
    });
    assert((await response.json()).role === role, 'Perfil incorreto');
    const session = (await client.storageState()).cookies.find((item) => item.name === cookie);
    assert(session?.secure && session.httpOnly && session.sameSite === 'Strict', 'Cookie inseguro');
    assert((await (await call(client, api + '/auth/me', 200)).json()).role === role, 'Sessão inválida');
    return client;
}

async function closeSession(client) {
    try {
        const session = (await client.storageState()).cookies.find((item) => item.name === cookie);
        if (!session) return false;
        await call(client, api + '/auth/logout', 204, { method: 'POST' });
        const response = await client.get(config.unique + api + '/auth/me', {
            headers: { ...headers, Cookie: cookie + '=' + session.value },
            maxRedirects: 0
        });
        return response.status() === 401;
    } catch {
        return false;
    } finally {
        await client.dispose();
    }
}

async function removeOrder({ key, settleAfter }) {
    assert(uuid.test(key), 'Chave sintética inválida');
    const marker = 'qa-v9812-' + config.run + '-' + key;
    const list = await (await call(owner, orders + '?q=' + marker, 200)).json();
    assert(list.total <= 1 && list.items.length === list.total, 'Correspondência ambígua');
    if (!list.total) {
        assert(Date.now() >= settleAfter, 'A escrita anterior ainda pode concluir');
        return;
    }
    const order = list.items[0];
    assert(uuid.test(order.id), 'Identificador inválido');
    const inspected = await (await call(owner, orders + '/' + order.id, 200)).json();
    assert(inspected.is_test === true && inspected.external_reference === marker, 'Pedido fora do escopo sintético');
    await call(owner, orders + '/' + order.id + '/test/delete', 204, {
        method: 'POST',
        data: { revision: inspected.revision, confirmed: true, reason: 'Arquivamento de homologação ' + config.run }
    });
    await call(owner, orders + '/' + order.id, 404);
}

let pending = [];
async function recoverOrders() {
    try {
        pending = JSON.parse(await readFile(ordersFile, 'utf8'));
    } catch (error) {
        if (error.code !== 'ENOENT') throw error;
    }
    assert(
        Array.isArray(pending) &&
            pending.every((entry) => entry && uuid.test(entry.key) && Number.isSafeInteger(entry.settleAfter)),
        'Checkpoint de pedidos inválido'
    );
    while (pending.length) {
        await removeOrder(pending[0]);
        pending.shift();
        await save(ordersFile, pending);
    }
}

async function orderTest() {
    const { items } = await (await call(owner, orders + '/catalog?limit=100', 200)).json();
    const product = items.find((item) =>
        Object.values(item.groups).some((groups) =>
            groups.some(
                (group) => group.active && group.kind === 'addon' && group.options.some((option) => option.active)
            )
        )
    );
    assert(product, 'Catálogo sem adicional publicado no staging administrativo');
    const selections = Object.entries(product.groups).flatMap(([source, groups]) =>
        groups.flatMap((group, index) => {
            if (!group.active) return [];
            const quantity = Math.max(group.minimum, group.kind === 'addon' ? 1 : 0);
            const options = group.options
                .filter((option) => option.active)
                .slice(0, quantity)
                .map((option) => option.name);
            return options.length ? [{ source, group: index, options }] : [];
        })
    );
    const without = selections
        .map((item) => {
            const group = product.groups[item.source][item.group];
            return { ...item, options: item.options.slice(0, group.minimum) };
        })
        .filter((item) => item.options.length);
    const draft = {
        fulfillment: 'pickup',
        lines: [{ kind: 'product', catalog_id: product.id, revision: product.revision, quantity: 1, selections }]
    };
    const quote = await (await call(owner, orders + '/quote', 200, { method: 'POST', data: draft })).json();
    const base = await (
        await call(owner, orders + '/quote', 200, {
            method: 'POST',
            data: { ...draft, lines: [{ ...draft.lines[0], selections: without }] }
        })
    ).json();
    const adjustment = selections.reduce((sum, item) => {
        const group = product.groups[item.source][item.group];
        return (
            sum +
            item.options
                .slice(group.minimum)
                .reduce(
                    (total, name) => total + group.options.find((option) => option.name === name).surcharge_cents,
                    0
                )
        );
    }, 0);
    assert(quote.total_cents - base.total_cents === adjustment, 'Valor do adicional divergente');
    const key = randomUUID();
    // Se a resposta se perder, mantenha a referência até passar a janela da função.
    pending.push({ key, settleAfter: Date.now() + 16 * 60 * 1000 });
    await save(ordersFile, pending);
    const registration = {
        ...draft,
        is_test: true,
        customer: 'Cliente sintético QA',
        payment: 'pix',
        quote_token: quote.quote_token,
        idempotency_key: key,
        external_reference: 'qa-v9812-' + config.run + '-' + key
    };
    const responses = await Promise.allSettled(
        [1, 2].map(() =>
            owner.post(config.unique + orders, {
                headers,
                data: registration,
                maxRedirects: 0,
                timeout: 15000
            })
        )
    );
    assert(
        responses.every((result) => result.status === 'fulfilled'),
        'Resposta concorrente incompleta'
    );
    const responsesOk = responses.map((result) => result.value);
    assert(
        responsesOk
            .map((response) => response.status())
            .sort()
            .join(',') === '200,201',
        'Idempotência divergente'
    );
    const [first, second] = await Promise.all(responsesOk.map((response) => response.json()));
    pending.at(-1).settleAfter = 0;
    await save(ordersFile, pending);
    assert(first.id === second.id && first.is_test && first.total_cents === quote.total_cents, 'Pedido divergente');
    await call(owner, orders, 409, { method: 'POST', data: { ...registration, idempotency_key: randomUUID() } });
    await call(owner, api + '/admin/reviews/invitations/' + first.id, 409, { method: 'POST' });
}

async function checkUi(client) {
    browser = await chromium.launch();
    for (const width of [390, 1366]) {
        const state = await client.storageState();
        const sessionDomain = new URL(config.origin).hostname;
        const context = await browser.newContext({
            viewport: { width, height: 850 },
            reducedMotion: 'reduce',
            storageState: {
                origins: [],
                cookies: state.cookies
                    .filter((item) => item.name === cookie)
                    .map((item) => ({ ...item, domain: sessionDomain }))
            }
        });
        try {
            const page = await context.newPage();
            if (config.verifyCheckout || config.isolated) {
                page.setDefaultTimeout(12000);
                await page.clock.setFixedTime(new Date('2026-12-02T22:30:00Z'));
                await page.addInitScript(() => {
                    window.qaCheckout = { copied: '', destinations: [] };
                    Object.defineProperty(navigator, 'clipboard', {
                        value: {
                            writeText: async (message) => {
                                window.qaCheckout.copied = message;
                            }
                        }
                    });
                    window.open = () => ({
                        closed: false,
                        location: { replace: (destination) => window.qaCheckout.destinations.push(destination) },
                        close: () => {}
                    });
                });
            }
            let errors = 0;
            page.on('pageerror', () => {
                errors += 1;
            });
            await context.route('**/*', async (route) => {
                const url = new URL(route.request().url());
                if (url.origin !== config.origin) return route.abort();
                if (url.pathname === '/qa-orbita-axe.js')
                    return route.fulfill({ contentType: 'text/javascript', body: axe.source });
                const method = route.request().method();
                const quote =
                    (config.verifyCheckout || config.isolated) &&
                    method === 'POST' &&
                    url.pathname === api + '/catalog/quote';
                if (!quote && !['GET', 'HEAD'].includes(method)) return route.abort();
                const response = await route.fetch({
                    url: config.isolated ? config.unique + url.pathname + url.search : url.href,
                    headers: { ...(await route.request().allHeaders()), ...bypass },
                    maxRedirects: 0
                });
                if (quote) (report['cotacao_' + width] ??= []).push(response.status());
                const location = response.headers().location;
                if (location && new URL(location, url).origin !== config.origin) return route.abort();
                return route.fulfill({ response });
            });
            const catalog = page.waitForResponse((response) => new URL(response.url()).pathname === api + '/catalog');
            await page.goto(config.origin + '/homologacao/', { waitUntil: 'domcontentloaded' });
            assert((await catalog).status() === 200, 'Catálogo não carregado no navegador');
            await page.locator('#grid .card').first().waitFor();
            // Guarda somente a faixa estática. Nenhum dado administrativo entra nas capturas.
            await page.screenshot({
                path: join(config.directory, 'cardapio-' + width + '.png'),
                clip: { x: 0, y: 0, width, height: 92 },
                mask: [page.locator('img, input, [role="alert"], #grid')]
            });
            const simulated = await page.evaluate(async () => {
                const { criarUrlWhatsApp } = await import('/homologacao/js/pedido.js');
                const text = 'WEB-TESTE\nÓrbita fictícia 🍔 & café';
                const url = new URL(criarUrlWhatsApp(text));
                return (
                    criarUrlWhatsApp() === null &&
                    url.origin + url.pathname === 'https://wa.me/5588996344919' &&
                    url.searchParams.get('text') === text
                );
            });
            assert(simulated, 'Codificação do WhatsApp divergente');
            if (config.verifyCheckout || config.isolated) {
                report['checkout_' + width] = 'carrinho';
                const product = page.locator('#grid .adicionar-carrinho:visible').first();
                for (const quantity of [1, 2]) {
                    await product.click();
                    assert(!(await page.locator('dialog[open]').count()), 'Adicionar abriu um diálogo');
                    await page.waitForFunction(
                        (count) => Number(document.querySelector('#badge')?.textContent) === count,
                        quantity
                    );
                }
                if (width <= 1100) {
                    report['checkout_' + width] = 'gaveta';
                    const trigger = page.locator('#abrir-carrinho');
                    if ((await trigger.getAttribute('aria-expanded')) !== 'true')
                        await page.locator('#finalizar-mobile').click();
                }
                report['checkout_' + width] = 'adicionais';
                await page.locator('[data-personalizar-unidades]').click();
                const toggles = page.locator('button[data-alternar-adicionais]');
                assert((await toggles.count()) === 2, 'Unidades personalizáveis divergentes');
                await toggles.first().click();
                const opened = page.locator('[data-alternar-adicionais][aria-expanded="true"] + .painel-adicionais');
                const first = opened.locator('.adicional-item').first();
                const addonName = await first.locator('span').nth(1).innerText();
                const money = (text) => Number(text.replace(/[^\d,]/g, '').replace(',', '.'));
                const surcharge = money(await first.locator('.adicional-preco').innerText());
                const subtotal = page.locator('#itens .vl').first();
                const original = money(await subtotal.innerText());
                const checkbox = first.getByRole('checkbox');
                await checkbox.check();
                await page.waitForFunction(
                    (value) =>
                        Number(
                            document
                                .querySelector('#itens .vl')
                                .textContent.replace(/[^\d,]/g, '')
                                .replace(',', '.')
                        ) === value,
                    original + surcharge
                );
                await checkbox.uncheck();
                await page.waitForFunction(
                    (value) =>
                        Number(
                            document
                                .querySelector('#itens .vl')
                                .textContent.replace(/[^\d,]/g, '')
                                .replace(',', '.')
                        ) === value,
                    original
                );
                await checkbox.check();
                await toggles.last().click();
                assert(
                    !(await opened.locator('.adicional-item').first().getByRole('checkbox').isChecked()),
                    'Adicional copiado indevidamente para a segunda unidade'
                );
                await opened.locator('[data-confirmar-adicionais]').click();
                report['adicionais_' + width] = {
                    unidades: 2,
                    adicional_removivel: true,
                    acrescimo_centavos: Math.round(surcharge * 100)
                };
                report['checkout_' + width] = 'formulario';
                await page.locator('#cliente-nome').fill('Cliente QA');
                await page.getByText('Retirada', { exact: true }).click();
                await page.getByText('Pix', { exact: true }).click();
                report['checkout_' + width] = 'preparo';
                assert(await page.locator('#finalizar').isEnabled(), 'Finalização indisponível para o pedido fictício');
                await page.locator('#finalizar').click();
                await page.locator('#pedido-preparado').waitFor();
                assert(
                    await page.locator('#estado-pedido').evaluate((status) => document.activeElement === status),
                    'Foco do primeiro aviso divergente'
                );
                await page.keyboard.press('Tab');
                assert(
                    await page.locator('#whatsapp-preenchido').evaluate((button) => document.activeElement === button),
                    'Foco inicial do checkout divergente'
                );
                await page.keyboard.press('Tab');
                assert(
                    await page.locator('#copiar-pedido').evaluate((button) => document.activeElement === button),
                    'Ordem de foco da cópia divergente'
                );
                report['checkout_' + width] = 'copia';
                await page.locator('#copiar-pedido').click();
                await page.waitForFunction(() => Boolean(window.qaCheckout.copied));
                assert(
                    await page.evaluate((name) => window.qaCheckout.copied.includes(name), addonName),
                    'Adicional ausente no pedido copiado'
                );
                assert(await page.evaluate(() => window.qaCheckout.destinations.length === 0), 'Cópia abriu conversa');
                report['checkout_' + width] = 'envio';
                await page.locator('#whatsapp-preenchido').click();
                await page.waitForFunction(() => window.qaCheckout.destinations.length > 0);
                const validDestination = await page.evaluate(() => {
                    const [destination] = window.qaCheckout.destinations;
                    const url = new URL(destination);
                    return (
                        window.qaCheckout.destinations.length === 1 &&
                        url.origin + url.pathname === 'https://wa.me/5588996344919' &&
                        url.searchParams.get('text')?.split('*ITENS DO PEDIDO*')[1] ===
                            window.qaCheckout.copied.split('*ITENS DO PEDIDO*')[1] &&
                        url.searchParams.get('text')?.includes('*ITENS DO PEDIDO*')
                    );
                });
                assert(validDestination, 'Envio e cópia divergentes');
                report['checkout_' + width] = 'aprovado';
            }
            await page.goto(config.origin + '/mission-control/dashboard', { waitUntil: 'domcontentloaded' });
            await page.getByRole('heading', { name: 'Visão geral', exact: true }).waitFor();
            let violations = 0;
            for (const theme of ['dark', 'light']) {
                const body = page.locator('body.dashboard');
                if ((await body.getAttribute('data-theme')) !== theme) {
                    await page
                        .getByRole('button', { name: 'Ativar tema ' + (theme === 'dark' ? 'escuro' : 'claro') })
                        .click();
                }
                assert((await body.getAttribute('data-theme')) === theme, 'Tema não aplicado');
                assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Overflow');
                if (theme === 'dark') await page.addScriptTag({ url: '/qa-orbita-axe.js' });
                violations += await page.evaluate(async () => (await window.axe.run()).violations.length);
            }
            report['viewport_' + width] = { violations, page_errors: errors };
            assert(violations === 0 && errors === 0, 'Acessibilidade ou console');
        } finally {
            await context.close();
        }
    }
}

function vercelAuthCallback(value, requested) {
    try {
        const target = new URL(value);
        const urls = target.searchParams.getAll('url');
        const nonces = target.searchParams.getAll('nonce');
        return (
            target.origin === 'https://vercel.com' &&
            !target.username &&
            !target.password &&
            !target.hash &&
            target.pathname === '/sso-api' &&
            urls.length === 1 &&
            urls[0] === requested &&
            nonces.length === 1 &&
            Boolean(nonces[0])
        );
    } catch {
        return false;
    }
}

async function protectedReadiness(client, label, base) {
    const url = base + health;
    const denied = await client.get(url, {
        headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' },
        maxRedirects: 0,
        timeout: 15000
    });
    const status = denied.status();
    const headers = denied.headers();
    const evidence = { status, comprovada: false };
    report['protecao_' + label] = evidence;
    assert(headers['x-vercel-id'], 'Sem sinal de edge Vercel');
    if ([302, 303, 307, 308].includes(status)) {
        evidence.comprovada = vercelAuthCallback(headers.location, url);
    } else if (status === 401 && headers['content-type']?.split(';')[0].trim() === 'application/json') {
        const body = await denied.json();
        evidence.comprovada =
            body?.error?.code === '401' &&
            body?.protection?.vercel_auth_enabled === true &&
            vercelAuthCallback(body?.protection?.vercel_auth_callback, url);
    }
    assert(evidence.comprovada, 'Proteção anônima');
}

async function healthAndLatency() {
    const targets = [['deployment', config.unique]];
    if (!config.isolated) targets.push(['alias', config.origin]);
    for (const [label, base] of targets) {
        const anonymous = await request.newContext();
        try {
            await protectedReadiness(anonymous, label, base);
        } finally {
            await anonymous.dispose();
        }
    }
    const client = await request.newContext();
    try {
        for (const [label, base] of targets) {
            const ready = await client.get(base + health, {
                headers: { ...bypass, Accept: 'application/json' },
                maxRedirects: 0,
                timeout: 15000
            });
            report['readiness_' + label] = { status: ready.status() };
            assert(ready.status() === 200 && (await ready.json()).status === 'ok', 'Readiness autenticado');
        }
        for (const path of [health, api + '/catalog']) {
            const samples = [];
            for (let index = 0; index < 12; index += 1) {
                const started = performance.now();
                const result = await call(client, path, 200);
                await result.body();
                samples.push(Math.round(performance.now() - started));
            }
            const first = samples.shift();
            samples.sort((a, b) => a - b);
            const percentile = (value) => samples[Math.ceil(samples.length * value) - 1];
            report[path] = {
                first_ms: first,
                sample_count: samples.length,
                p50_ms: percentile(0.5),
                p95_ms: percentile(0.95)
            };
        }
    } finally {
        await client.dispose();
    }
}

try {
    await capture('readiness_catalogo_latencia', healthAndLatency);
    if (results.readiness_catalogo_latencia === 'aprovado') {
        await capture('autenticacao', async () => {
            owner = await login(config.owner, 'OWNER');
        });
        if (owner) {
            await capture('equipe_configuracoes_relatorios_avaliacoes', async () => {
                for (const path of [
                    '/admin/users',
                    '/admin/establishment',
                    '/admin/orders/metrics',
                    '/admin/reviews',
                    '/reviews'
                ])
                    await call(owner, api + path, 200);
            });
            await capture('permissoes', async () => {
                const employee = await login(config.employee, 'EMPLOYEE');
                await call(employee, orders, 200);
                await call(employee, api + '/admin/users', 403);
                await call(employee, api + '/admin/establishment', 403);
            });
            await capture('pedidos_adicionais_concorrencia_idempotencia', async () => {
                await recoverOrders();
                await orderTest();
            });
            await capture('desktop_mobile_temas_acessibilidade_whatsapp_simulado', () => checkUi(owner));
        }
    }
} finally {
    let cleaned = false;
    try {
        if (owner) {
            await recoverOrders();
            cleaned = true;
        }
    } catch {
        cleaned = false;
    }
    const closed = await Promise.all([...sessions].map(closeSession));
    report.cleanup = cleaned && closed.every(Boolean);
    await browser?.close();
    await save(join(config.directory, config.isolated ? 'suite-isolada.json' : 'suite.json'), report);
}
process.exitCode =
    report.cleanup &&
    Object.keys(results).length === 6 &&
    Object.values(results).every((status) => status === 'aprovado')
        ? 0
        : 2;
