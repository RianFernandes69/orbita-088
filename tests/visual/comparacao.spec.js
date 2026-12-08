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
let base, heroAprovada;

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
    base = await servirReferencia('b2f20cee5b8d4f7c78e696dc54f4e0fd0959b1dd');
    heroAprovada = await servirReferencia('7cf75402b11f0cc18c4acd5b9783c591ba57626e');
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
    const telas = new Map();
    const quadro = async (nome, seletor) => {
        const alvo = page.locator(seletor).first();
        for (const img of await alvo.locator('img').all()) {
            await img.evaluate((e) => {
                e.loading = 'eager';
                return e.decode();
            });
        }
        // A referência histórica precede os desenhos gastronômicos. Só os SVGs são mascarados.
        const mask = nome === 'categorias' ? [alvo.locator('.chip .ic')] : [];
        telas.set(nome, await alvo.screenshot({ animations: 'disabled', mask }));
    };
    if (url === '/') await quadro('inicio', '#inicio');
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
    test(`compara a Hero com o V13 e os demais quadros com a V8.11.5 em ${largura} px`, async ({ page }, info) => {
        await page.setViewportSize({ width: largura, height: 850 });
        const antes = await capturar(page, base);
        await abrirSite(page, undefined, `${heroAprovada}/?orbita=fluxo-v13`);
        await expect(page.locator('.orbit-v8-base')).toBeVisible();
        await page.evaluate(() => document.fonts.ready);
        antes.set('inicio', await page.locator('#inicio').screenshot({ animations: 'disabled' }));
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
