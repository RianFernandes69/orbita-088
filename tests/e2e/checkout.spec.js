import { abrirCarrinho, abrirSite, adicionar, expect, selecionarRetirada, test } from '../navegador.js';

for (const largura of [320, 375, 390, 430, 768, 1024, 1440]) {
    test.describe(`${largura} px`, () => {
        test.use({ viewport: { width: largura, height: 850 }, isMobile: largura < 768, hasTouch: largura < 768 });

        test('catálogo, busca, agrupamento, quantidades, adicionais e remoção', async ({ page }) => {
            await abrirSite(page);
            expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(largura);
            await expect(page.locator('.categorias-fixas')).toHaveCSS('position', 'sticky');
            await page.getByRole('button', { name: 'Entradas' }).click();
            await expect(page.locator('.card:not([hidden])').first()).toHaveAttribute('data-cat', 'Entradas');
            await page.locator('#busca-btn').click();
            await page.locator('#busca-in').fill('Abduzido');
            await expect(page.locator('.card:not([hidden])')).toHaveCount(1);
            await adicionar(page, 2);
            if (largura <= 860) await expect(page.locator('#finalizacao-mobile')).toBeVisible();
            await abrirCarrinho(page);
            await expect(page.locator('#itens .item')).toHaveCount(1);
            await page.locator('[data-mais]').click();
            await expect(page.locator('#badge')).toHaveText('3');
            await page.locator('[data-menos]').click();
            await expect(page.locator('#badge')).toHaveText('2');
            await page.locator('[data-personalizar-unidades]').click();
            await page.locator('[data-alternar-adicionais]').first().click();
            await page.locator('[data-item-adicional]').first().check();
            await page.locator('[data-obs-item]').first().fill('Sem cebola');
            await expect(page.locator('[data-resumo-unidade]').first()).toContainText('Sem cebola');
            await expect(page.locator('[data-resumo-unidade]').last()).toHaveText('Sem adicionais');
            await page.locator('button[data-menos]').click();
            const escolha = page.locator('[data-escolher-remocao]');
            await escolha.selectOption({ index: 0 });
            await page.locator('[data-remover-unidade]').click();
            await expect(page.locator('#badge')).toHaveText('1');
            await expect(page.locator('[data-obs-item]')).toHaveValue('');
            await page.locator('.remover-item').click();
            await expect(page.locator('#badge')).toHaveText('0');
        });

        test('entrega, retirada, quatro pagamentos, máscara e WhatsApp', async ({ page, pedidos }) => {
            await abrirSite(page);
            await adicionar(page);
            await abrirCarrinho(page);
            const finalizar = page.locator('#finalizar');
            await expect(finalizar).toBeDisabled();
            await page.locator('#cliente-nome').fill('Cliente Teste');
            await page.locator('#cliente-cidade').selectOption('outra');
            await expect(page.locator('#aviso-cidade')).toBeVisible();
            await page.locator('#cliente-cidade').selectOption('tiangua');
            await page.locator('#regiao-entrega').selectOption('centro');
            await page.locator('#cliente-rua').fill('Rua de Teste');
            await page.locator('#cliente-numero').fill('10');
            await page.locator('#cliente-bairro').fill('Centro');
            for (const [forma, texto] of [
                ['Pix', /Pix/],
                ['Crédito', /crédito/],
                ['Débito', /débito/],
                ['Dinheiro', /dinheiro/]
            ]) {
                await page.getByText(forma, { exact: true }).click();
                await expect(page.locator('#info-pagamento')).toHaveText(texto);
            }
            await page.getByText('Sim, preciso de troco', { exact: true }).click();
            const valor = page.locator('#valor-troco');
            await valor.pressSequentially('10000');
            await expect(valor).toHaveValue('100,00');
            await expect(page.locator('#troco-calculado')).toBeVisible();
            await expect(finalizar).toBeEnabled();
            await finalizar.click();
            await expect(page.locator('#pedido-preparado')).toBeVisible();
            expect(pedidos).toHaveLength(0);
            await page.locator('#whatsapp-preenchido').click();
            await expect.poll(() => pedidos[0]?.searchParams.get('text')).toContain('Código do pedido: WEB-');
            const resumoEntrega = pedidos[0].searchParams.get('text');
            expect(resumoEntrega).toContain('Modalidade: Entrega');
            expect(resumoEntrega).not.toContain('Cliente Teste');
            expect(resumoEntrega).not.toContain('Rua de Teste');
            await selecionarRetirada(page);
            await expect(page.locator('#cliente-rua')).toHaveValue('');
            await expect(page.locator('#aviso-privacidade-pedido')).toBeVisible();
            await finalizar.click();
            await expect(page.locator('#pedido-preparado')).toBeVisible();
            await page.locator('#whatsapp-preenchido').click();
            await expect.poll(() => pedidos[1]?.searchParams.get('text')).toContain('Modalidade: Retirada');
            const codigo = (destino) => destino.searchParams.get('text').split('\n')[0];
            expect(codigo(pedidos[1])).not.toBe(codigo(pedidos[0]));
            await page.locator('#limpar').click();
            await expect(page.locator('#badge')).toHaveText('0');
            if (largura <= 1100) await page.keyboard.press('Escape');
            await page.getByRole('link', { name: 'Privacidade', exact: true }).click();
            await expect(page.getByRole('heading', { name: 'Aviso de privacidade' })).toBeVisible();
            await expect(
                page.getByText('O link para o WhatsApp contém o resumo comercial', { exact: false })
            ).toBeVisible();
            expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(largura);
        });
    });
}

test('estabelecimento fechado bloqueia finalização e preparo', async ({ page, pedidos }) => {
    await abrirSite(page, '2026-12-02T15:00:00Z');
    await adicionar(page);
    await abrirCarrinho(page);
    await selecionarRetirada(page);
    await page.getByText('Pix', { exact: true }).click();
    await expect(page.locator('#finalizar')).toBeDisabled();
    await expect(page.locator('#aviso-funcionamento')).toBeVisible();
    expect(pedidos).toHaveLength(0);
});

test('falha de carregamento do catálogo mantém aviso e bloqueia finalização', async ({ page }) => {
    await page.route('**/js/produtos.js', (route) => route.abort());
    await page.goto('/');
    await expect(page.locator('#erro-cardapio')).toBeVisible();
    await expect(page.locator('#finalizar')).toBeDisabled();
});
