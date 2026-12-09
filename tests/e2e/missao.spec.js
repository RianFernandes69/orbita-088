import { abrirSite, expect, selecionarRetirada, test } from '../navegador.js';

const abrir = (page) => page.getByRole('button', { name: 'Iniciar a missão' });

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
            const bebida = Math.min(...porBase(300).opcoes.map((o) => o.preco));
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
        await page.getByRole('button', { name: 'Experiência completa (combo).' }).click();
        await expect(page.locator('#missao-preco')).toHaveText(`A partir de ${produto.combo}`);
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
    await expect(dialogo.locator('.missao-orbita span')).toHaveCSS('animation-name', 'none');
    expect(await dialogo.evaluate((el) => el.scrollWidth === el.clientWidth)).toBe(true);
    await page.keyboard.press('Tab');
    expect(await dialogo.evaluate((el) => el.contains(document.activeElement))).toBe(true);
    await page.keyboard.press('Escape');
    await expect(dialogo).toBeHidden();
    await expect(abrir(page)).toBeFocused();
});

test('adiciona combo, configura a bebida no carrinho e mantém o fluxo do WhatsApp', async ({ page, pedidos }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await abrirSite(page);
    await escolherVibe(page, 'Muito bacon e intensidade.');
    await page.getByRole('button', { name: 'Experiência completa (combo).' }).click();
    await page.getByRole('button', { name: 'Adicionar e configurar no carrinho' }).click();
    await expect(page.getByRole('dialog', { name: 'Seu Carrinho' })).toBeVisible();
    await expect(page.locator('#badge')).toHaveText('2');
    await expect(page.locator('#itens')).toContainText('Decola Bacon');
    const bebida = page.locator('#itens .item').filter({ hasText: 'Refrigerantes' });
    await bebida.locator('[data-grupo-carrinho]').selectOption('Coca-Cola Original');
    await bebida.locator('[data-opcao-carrinho]').selectOption('303');
    await selecionarRetirada(page);
    await page.getByText('Pix', { exact: true }).click();
    await page.locator('#finalizar').click();
    await expect.poll(() => pedidos[0]?.searchParams.get('text')).toContain('Decola Bacon');
    expect(pedidos[0].searchParams.get('text')).toContain('Coca-Cola Original');
});

test('adiciona somente o hambúrguer e mantém o checkout bloqueado com a loja fechada', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await abrirSite(page, '2026-12-02T15:00:00Z');
    await escolherVibe(page, 'O clássico que nunca falha.');
    await page.getByRole('button', { name: 'Só o hambúrguer.' }).click();
    await expect(page.locator('#missao-fechada')).toBeVisible();
    await page.getByRole('button', { name: 'Adicionar e configurar no carrinho' }).click();
    await expect(page.locator('#badge')).toHaveText('1');
    await expect(page.locator('#itens')).toContainText('Eclipse');
    await selecionarRetirada(page);
    await page.getByText('Pix', { exact: true }).click();
    await expect(page.locator('#finalizar')).toBeDisabled();
});

test('preserva o carrinho inteiro quando um item do combo atinge o limite', async ({ page }) => {
    await page.addInitScript(() => {
        const item = { produtoId: 300, opcaoId: null, quantidade: 99 };
        localStorage.setItem('orbita088-carrinho-v841', JSON.stringify({ itens: [[1, item]] }));
    });
    await abrirSite(page);
    await expect(page.locator('#badge')).toHaveText('99');
    await escolherVibe(page, 'Muito bacon e intensidade.');
    await page.getByRole('button', { name: 'Experiência completa (combo).' }).click();
    await page.getByRole('button', { name: 'Adicionar e configurar no carrinho' }).click();
    await expect(page.locator('#missao-erro')).toContainText('Confira as quantidades');
    await expect(page.locator('#badge')).toHaveText('99');
    await expect(page.locator('#itens')).not.toContainText('Decola Bacon');
});
