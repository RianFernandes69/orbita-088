import axe from 'axe-core';
import { abrirSite, expect, selecionarRetirada, test } from '../navegador.js';

const abrir = (page) => page.getByRole('button', { name: 'Iniciar a missão' });

async function escolherBebida(page, id) {
    const lista = page.locator('#missao-bebidas');
    if (!(await lista.evaluate((details) => details.open))) await lista.locator('summary').click();
    await lista.locator(`input[value="${id}"]`).check();
}

async function escolherVibe(page, vibe) {
    await abrir(page).click();
    await page.getByRole('button', { name: 'Começar' }).click();
    await page.getByRole('button', { name: vibe }).click();
}

for (const [vibe, id] of [
    ['O clássico que nunca falha.', 7],
    ['Muito bacon e intensidade.', 5],
    ['Fome de outro planeta.', 14]
]) {
    test(`recomenda o produto real para ${vibe} nos dois formatos`, async ({ page }) => {
        await abrirSite(page);
        const url = page.url();
        await escolherVibe(page, vibe);
        const produto = await page.evaluate(async (idProduto) => {
            const { porBase } = await import('/js/catalogo.js');
            const moeda = new Intl.NumberFormat('pt-BR', { currency: 'BRL', style: 'currency' });
            const p = porBase(idProduto);
            const bebida = porBase(300).opcoes.find((o) => o.id === 303).preco;
            return { ...p, valor: moeda.format(p.preco), combo: moeda.format(p.preco + bebida) };
        }, id);
        await page.getByRole('button', { name: 'Só o hambúrguer.' }).click();
        await expect(page.locator('#missao-nome')).toHaveText(produto.nome);
        await expect(page.locator('#missao-descricao')).toHaveText(produto.desc);
        await expect(page.locator('#missao-preco')).toHaveText(produto.valor);
        const foto = page.getByRole('img', { name: produto.nome });
        await expect(foto).toHaveAttribute('src', produto.foto);
        await foto.evaluate((img) => img.decode());
        await page.getByRole('button', { name: 'Voltar', exact: true }).click();
        await expect(page.getByRole('button', { name: 'Só o hambúrguer.' })).toHaveAttribute('aria-pressed', 'true');
        await page.getByRole('button', { name: 'Voltar', exact: true }).click();
        await expect(page.getByRole('button', { name: vibe })).toHaveAttribute('aria-pressed', 'true');
        await page.getByRole('button', { name: vibe }).click();
        await page.getByRole('button', { name: 'Experiência completa (combo).' }).click();
        const confirmar = page.getByRole('button', { name: 'Confirmar e adicionar ao carrinho' });
        await expect(confirmar).toBeDisabled();
        await escolherBebida(page, '303');
        await expect(page.locator('#missao-preco')).toHaveText(produto.combo);
        await expect(confirmar).toBeEnabled();
        await expect(page.locator('#badge')).toHaveText('0');
        await page.getByRole('button', { name: 'Explorar outra missão' }).click();
        await expect(page.getByRole('dialog', { name: 'Qual é a sua vibe hoje?' })).toBeVisible();
        await page.getByRole('button', { name: 'Continuar navegando' }).click();
        await expect(abrir(page)).toBeFocused();
        await expect(page).toHaveURL(url);
    });
}

test('mantém foco por teclado, cabe na tela e permite cancelar com Escape', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 410 });
    await abrirSite(page);
    await abrir(page).focus();
    await page.keyboard.press('Enter');
    const dialogo = page.getByRole('dialog', { name: 'Sua próxima missão começa aqui' });
    await expect(dialogo).toBeVisible();
    await expect(dialogo.getByRole('heading')).toBeFocused();
    await expect(dialogo.getByRole('heading')).toHaveCSS('outline-style', 'none');
    const orbita = dialogo.locator('.missao-orbita');
    expect(await orbita.evaluate((svg) => svg.animationsPaused())).toBe(true);
    await expect(orbita.locator('.missao-halo')).toHaveCSS('animation-name', 'none');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await expect.poll(() => orbita.evaluate((svg) => svg.animationsPaused())).toBe(false);
    const particula = orbita.locator('circle:has(animateMotion)').first();
    const posicao = () => particula.evaluate((circle) => circle.getCTM().e);
    const antes = await posicao();
    await expect.poll(posicao).not.toBe(antes);
    await expect(dialogo.getByRole('progressbar')).toHaveAttribute('value', '1');
    await expect(dialogo.locator('.missao-segmentos span').first()).toHaveCSS('background-image', /linear-gradient/);
    expect(await dialogo.evaluate((el) => el.scrollWidth === el.clientWidth)).toBe(true);
    await page.keyboard.press('Tab');
    expect(await dialogo.evaluate((el) => el.contains(document.activeElement))).toBe(true);
    expect(await dialogo.evaluate(() => getComputedStyle(document.activeElement).outlineStyle)).not.toBe('none');
    await page.keyboard.press('Escape');
    await expect(dialogo).toBeHidden();
    await expect(abrir(page)).toBeFocused();
});

test('confirma o combo com a bebida selecionada e mantém o fluxo do WhatsApp', async ({ page, pedidos }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await abrirSite(page);
    await escolherVibe(page, 'Muito bacon e intensidade.');
    await page.getByRole('button', { name: 'Experiência completa (combo).' }).click();
    await escolherBebida(page, '305');
    await expect(page.locator('#missao-preco')).toHaveText('R$ 41,00');
    await escolherBebida(page, '303');
    await expect(page.locator('#missao-preco')).toHaveText('R$ 39,00');
    await expect(page.locator('#badge')).toHaveText('0');
    const confirmar = page.getByRole('button', { name: 'Confirmar e adicionar ao carrinho' });
    await confirmar.evaluate((button) => {
        button.click();
        button.click();
    });
    await expect(page.getByRole('dialog', { name: 'Seu Carrinho' })).toBeVisible();
    await expect(page.locator('#badge')).toHaveText('2');
    await expect(page.locator('#itens')).toContainText('Decola Bacon');
    const bebida = page.locator('#itens .item').filter({ hasText: 'Refrigerantes' });
    await expect(bebida.locator('[data-grupo-carrinho]')).toHaveValue('Coca-Cola Original');
    await expect(bebida.locator('[data-opcao-carrinho]')).toHaveValue('303');
    await selecionarRetirada(page);
    await page.getByText('Pix', { exact: true }).click();
    await page.locator('#finalizar').click();
    await expect(page.locator('#pedido-preparado')).toBeVisible();
    expect(pedidos).toHaveLength(0);
    await page.locator('#whatsapp-preenchido').click();
    await expect.poll(() => pedidos[0]?.searchParams.get('text')).toContain('Código do pedido: WEB-');
});

test('adiciona somente o hambúrguer e mantém o checkout bloqueado com a loja fechada', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await abrirSite(page, '2026-12-02T15:00:00Z');
    await escolherVibe(page, 'O clássico que nunca falha.');
    await page.getByRole('button', { name: 'Só o hambúrguer.' }).click();
    await expect(page.locator('#missao-fechada')).toBeVisible();
    await page.getByRole('button', { name: 'Confirmar e adicionar ao carrinho' }).click();
    await expect(page.locator('#badge')).toHaveText('1');
    await expect(page.locator('#itens')).toContainText('Eclipse');
    await selecionarRetirada(page);
    await page.getByText('Pix', { exact: true }).click();
    await expect(page.locator('#finalizar')).toBeDisabled();
});

test('preserva o carrinho inteiro quando um item do combo atinge o limite', async ({ page }) => {
    await page.addInitScript(() => {
        const item = { produtoId: 300, opcaoId: 303, grupo: 'Coca-Cola Original', quantidade: 99 };
        localStorage.setItem('orbita088-carrinho-v841', JSON.stringify({ itens: [[1, item]] }));
    });
    await abrirSite(page);
    await expect(page.locator('#badge')).toHaveText('99');
    await escolherVibe(page, 'Muito bacon e intensidade.');
    await page.getByRole('button', { name: 'Experiência completa (combo).' }).click();
    await escolherBebida(page, '303');
    await page.getByRole('button', { name: 'Confirmar e adicionar ao carrinho' }).click();
    await expect(page.locator('#missao-erro')).toContainText('Confira as quantidades');
    await expect(page.locator('#badge')).toHaveText('99');
    await expect(page.locator('#itens')).not.toContainText('Decola Bacon');
});

for (const width of [320, 390, 1366, 2560]) {
    test(`combo preserva bebida ao voltar e cabe em ${width} px`, async ({ page }) => {
        await page.setViewportSize({ width, height: width < 640 ? 640 : 900 });
        await abrirSite(page);
        await escolherVibe(page, 'Muito bacon e intensidade.');
        const combo = page.getByRole('button', { name: 'Experiência completa (combo).' });
        const confirmar = page.getByRole('button', { name: 'Confirmar e adicionar ao carrinho' });
        await combo.click();
        await expect(page.locator('#missao-total-rotulo')).toHaveText('Subtotal');
        await expect(page.locator('#missao-bebida-ajuda')).toBeVisible();
        await expect(confirmar).toBeDisabled();
        await escolherBebida(page, '305');
        await expect(page.getByRole('radio', { name: /Coca-Cola Original — 1 L/ })).toBeChecked();
        await expect(page.locator('#missao-preco-bebida')).toHaveText('R$ 11,00');
        await expect(page.locator('#missao-preco')).toHaveText('R$ 41,00');
        await page.getByRole('button', { name: 'Voltar', exact: true }).click();
        await combo.click();
        await expect(page.locator('#missao-bebida-rotulo')).toHaveText('Coca-Cola Original — 1 L');
        await expect(page.locator('#missao-total-rotulo')).toHaveText('Total');
        await expect(confirmar).toBeEnabled();
        const modal = page.getByRole('dialog', { name: 'Sua recomendação' });
        expect(await modal.evaluate((el) => el.scrollWidth === el.clientWidth)).toBe(true);
        await expect(modal.locator('img')).toHaveCSS('object-fit', 'contain');
        if (width === 390) {
            await modal.locator('summary').click();
            const violations = await page.evaluate(async (source) => {
                new Function(source)();
                const result = await window.axe.run('#missao-dialog', { runOnly: ['wcag2a', 'wcag2aa'] });
                return result.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(({ target }) => target) }));
            }, axe.source);
            expect(violations).toEqual([]);
        }
        await page.keyboard.press('Escape');
        await expect(abrir(page)).toBeFocused();
    });
}
