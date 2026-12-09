import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';
import { criarServidor } from '../../tools/servidor.mjs';
import { abrirCarrinho, abrirSite, adicionar, expect, selecionarRetirada, test } from '../navegador.js';

const referencias = [];
let base, cardapioDefinitivo;

async function servirReferencia(revisao) {
    const pasta = mkdtempSync(join(tmpdir(), 'orbita-visual-'));
    const referencia = { pasta, servidor: null };
    referencias.push(referencia);
    const arquivo = execFileSync('git', ['archive', revisao], { maxBuffer: 32 * 1024 * 1024 });
    execFileSync('tar', ['-x', '-C', pasta], { input: arquivo });
    const servidor = await criarServidor(pasta);
    referencia.servidor = servidor;
    servidor.listen(0, '127.0.0.1');
    await once(servidor, 'listening');
    return `http://127.0.0.1:${servidor.address().port}`;
}

test.beforeAll(async () => {
    base = await servirReferencia('f179c1133e2e0787a9ac127c8de02ec5fe681025');
    cardapioDefinitivo = await servirReferencia('3e3d43bb2b7667f1d0136edd70673268a44deadc');
});

test.afterAll(async () => {
    for (const { pasta, servidor } of referencias) {
        if (servidor) await new Promise((resolve) => servidor.close(resolve));
        rmSync(pasta, { force: true, recursive: true });
    }
});

async function capturar(page, url) {
    await abrirSite(page, undefined, url);
    await page.evaluate(() => document.fonts.ready);
    await page.locator('#inicio, #beneficios').evaluateAll((elementos) => elementos.forEach((el) => el.remove()));
    const telas = new Map();
    const quadro = async (nome, seletor) => {
        const alvo = page.locator(seletor).first();
        for (const img of await alvo.locator('img').all()) {
            await img.evaluate((e) => {
                e.loading = 'eager';
                return e.decode();
            });
        }
        telas.set(nome, await alvo.screenshot({ animations: 'disabled' }));
    };
    await quadro('categorias', '.categorias-fixas');
    await quadro('cardapio', '.card:not([hidden])');
    await adicionar(page, 2);
    await expect(page.locator('#toast')).not.toHaveClass(/\bon\b/);
    await abrirCarrinho(page);
    await quadro('carrinho', '.cart-h');
    await quadro('agrupados', '#itens');
    await page.locator('[data-personalizar-unidades]').click();
    await page.locator('[data-alternar-adicionais]').first().click();
    await quadro('personalizacao', '#itens');
    await selecionarRetirada(page);
    await page.getByText('Pix', { exact: true }).click();
    await quadro('checkout', '#dados-pagamento');
    await quadro('finalizar', '#finalizar');
    await quadro('copiar', '#preparar-sem-url');
    await page.goto(new URL('/privacidade.html', page.url()).href);
    await page.evaluate(() => document.fonts.ready);
    await quadro('privacidade', 'main');
    return telas;
}

for (const largura of [390, 1440]) {
    test(`compara catálogo e checkout com a V8.12.4 em ${largura} px`, async ({ page }, info) => {
        await page.setViewportSize({ width: largura, height: 850 });
        const antes = await capturar(page, base);
        const depois = await capturar(page, '/');
        const divergencias = [];
        for (const [nome, original] of antes) {
            const atual = depois.get(nome);
            const a = PNG.sync.read(original),
                b = PNG.sync.read(atual);
            if (a.width !== b.width || a.height !== b.height) {
                divergencias.push({ nome, dimensoes: [a.width, a.height, b.width, b.height] });
            } else {
                const dif = new PNG({ width: a.width, height: a.height });
                const pixels = pixelmatch(a.data, b.data, dif.data, a.width, a.height, {
                    threshold: 0.1,
                    includeAA: true
                });
                if (!pixels) continue;
                divergencias.push({ nome, pixels });
                await info.attach(nome + '-diff', { body: PNG.sync.write(dif), contentType: 'image/png' });
            }
            await info.attach(nome + '-antes', { body: original, contentType: 'image/png' });
            await info.attach(nome + '-depois', { body: atual, contentType: 'image/png' });
        }
        expect(divergencias).toEqual([]);
    });
}

async function capturarFases(page, url) {
    await page.goto(url);
    const arte = page.locator('.art-p');
    await arte.locator('img').evaluate((img) => img.decode());
    await arte.scrollIntoViewIfNeeded();
    await page.waitForFunction(() => window.orbitaIntersecta === true, undefined, { polling: 25 });
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(async () => {
        document.querySelector('.hero-in').style.opacity = '0';
        document.querySelector('.deco').style.opacity = '0';
        document.querySelector('#topo').style.opacity = '0';
        document.querySelector('#inicio').style.background = '#090909';
        const animacoes = document.getAnimations();
        for (const animacao of animacoes) animacao.pause();
        await Promise.all(animacoes.map((animacao) => animacao.ready));
    });
    await page.evaluate(() => window.avancarQuadroOrbital(0));
    await expect(page.locator('.orbit-light path[d]')).toHaveCount(7);

    const quadros = [];
    for (let fase = 0; fase < 9; fase++) {
        await page.evaluate(async (indice) => {
            const tempo = (5000 * indice) / 9;
            // Entrega qualquer quadro reagendado com o último instante antes de avançar.
            window.avancarQuadroOrbital((5000 * Math.max(0, indice - 1)) / 9);
            window.avancarQuadroOrbital(tempo);
            for (const animacao of document.getAnimations()) {
                animacao.currentTime = tempo;
            }
            await window.aguardarPinturaOrbital();
        }, fase);
        const svg = await page.locator('.orbit-fx').evaluate((no) => no.outerHTML);
        const esfera = await page.locator('.pl2').evaluate((no) => {
            const estilo = getComputedStyle(no);
            return [estilo.animationDuration, estilo.opacity, estilo.transform];
        });
        const imagem = await arte.screenshot();
        quadros.push({ svg, esfera, imagem });
    }
    return quadros;
}

for (const largura of [390, 1366]) {
    test(`compara nove fases do Fluxo V13 em ${largura} px`, async ({ page }) => {
        await page.setViewportSize({ width: largura, height: 844 });
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        // Controla os callbacks sem depender da cadência do compositor para avançar a órbita.
        await page.addInitScript(() => {
            const agendar = window.requestAnimationFrame.bind(window);
            const quadro = new Map();
            let ultimoId = 0;
            window.requestAnimationFrame = (callback) => {
                quadro.set(++ultimoId, callback);
                return ultimoId;
            };
            window.cancelAnimationFrame = (id) => quadro.delete(id);
            window.avancarQuadroOrbital = (tempo) => {
                for (const id of [...quadro.keys()]) {
                    const callback = quadro.get(id);
                    quadro.delete(id);
                    callback?.(tempo);
                }
            };
            window.aguardarPinturaOrbital = () => new Promise((resolve) => agendar(() => agendar(resolve)));

            // A captura compara a órbita visível. O teste funcional cobre a suspensão real fora da tela.
            const Observador = window.IntersectionObserver;
            window.IntersectionObserver = class extends Observador {
                constructor(callback, opcoes) {
                    super((entradas, observador) => {
                        const entregues = entradas.filter((entrada) => {
                            if (!entrada.target.matches('.orbit-fx')) return true;
                            if (!entrada.isIntersecting || window.orbitaIntersecta) return false;
                            window.orbitaIntersecta = true;
                            return true;
                        });
                        if (entregues.length) callback(entregues, observador);
                    }, opcoes);
                }
            };
        });
        const antes = await capturarFases(page, cardapioDefinitivo);
        const depois = await capturarFases(page, '/');
        expect(new Set(antes.map((quadro) => quadro.svg)).size).toBe(9);
        for (const [i, quadro] of depois.entries()) {
            expect(quadro.svg, `SVG da fase ${i + 1} em ${largura} px`).toBe(antes[i].svg);
            expect(quadro.esfera).toEqual(antes[i].esfera);
            const a = PNG.sync.read(antes[i].imagem);
            const b = PNG.sync.read(quadro.imagem);
            expect([a.width, a.height]).toEqual([b.width, b.height]);
            const pixels = pixelmatch(a.data, b.data, null, a.width, a.height, { threshold: 0.1, includeAA: true });
            if (pixels) {
                await test.info().attach('referencia', { body: antes[i].imagem, contentType: 'image/png' });
                await test.info().attach('release', { body: quadro.imagem, contentType: 'image/png' });
            }
            expect(pixels, `fase ${i + 1} em ${largura} px`).toBe(0);
        }
    });
}
