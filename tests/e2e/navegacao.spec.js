import { expect, test } from '@playwright/test';

for (const [width, height] of [
    [1440, 900],
    [768, 1024],
    [390, 844]
]) {
    test(`acompanha Sobre e Contato na ida e na volta em ${width} × ${height}`, async ({ page }) => {
        await page.setViewportSize({ width, height });
        await page.goto('/');
        const nav = page.locator(width <= 860 ? '#nav-mobile' : '#nav');
        const current = nav.locator('[aria-current="location"]');
        await expect(current).toHaveAttribute('href', '#inicio');

        async function scrollTo(section) {
            await page.locator('#' + section).evaluate((target) => {
                const header = document.getElementById('topo').getBoundingClientRect().bottom;
                const rect = target.getBoundingClientRect();
                const midpoint = (innerHeight + header) / 2;
                window.scrollTo(0, Math.max(0, scrollY + rect.top - midpoint + Math.min(rect.height / 2, 100)));
            });
            await expect(current).toHaveAttribute('href', '#' + section);
        }

        await scrollTo('cardapio');
        await scrollTo('sobre');
        await page.evaluate(() => window.scrollTo(0, document.scrollingElement.scrollHeight));
        await expect(current).toHaveAttribute('href', '#contato');
        await scrollTo('sobre');
        await scrollTo('cardapio');
        await page.evaluate(() => window.scrollTo(0, 0));
        await expect(current).toHaveAttribute('href', '#inicio');
        const contact = nav.locator('a[href="#contato"]');
        await contact.click();
        await expect(current).toHaveAttribute('href', '#contato');
        await expect(current).toHaveCount(1);
    });
}

for (const [width, height] of [
    [1440, 900],
    [390, 844],
    [390, 1600]
]) {
    test(`preserva o destino do clique e retoma o scroll spy em ${width} × ${height}`, async ({ page }) => {
        await page.setViewportSize({ width, height });
        await page.emulateMedia({ reducedMotion: width < 768 ? 'reduce' : 'no-preference' });
        await page.goto('/');
        const nav = page.locator(width <= 860 ? '#nav-mobile' : '#nav');
        const current = nav.locator('[aria-current="location"]');
        await expect(current).toHaveAttribute('href', '#inicio');

        async function clickSection(section) {
            const link = nav.locator(`a[href="#${section}"]`);
            await link.click();
            await expect(page).toHaveURL(new RegExp('#' + section + '$'));
            await expect(current).toHaveAttribute('href', '#' + section);
            await expect(current).toHaveCount(1);
        }

        await clickSection('sobre');
        await expect(page.locator('#sobre')).toBeInViewport();
        if (height !== 844) {
            await expect
                .poll(() =>
                    page.evaluate(() => {
                        const doc = document.scrollingElement;
                        return Math.ceil(doc.scrollTop + doc.clientHeight) >= doc.scrollHeight;
                    })
                )
                .toBe(true);
        }
        await expect(current).toHaveAttribute('href', '#sobre');
        await page.keyboard.press('End');
        await expect(current).toHaveAttribute('href', '#contato');

        await clickSection('sobre');
        await clickSection('contato');
        await clickSection('sobre');
        await page.mouse.move(width / 2, height / 2);
        await page.mouse.wheel(0, -height);
        await expect(current).not.toHaveAttribute('href', '#sobre');
        await expect(current).toHaveCount(1);
    });
}

test('mantém Sobre ativo quando o começo do rodapé aparece abaixo do cabeçalho', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    const current = page.locator('#nav-mobile [aria-current="location"]');
    await expect(current).toHaveAttribute('href', '#inicio');
    await page.locator('#contato').evaluate((footer) => {
        const header = document.getElementById('topo').getBoundingClientRect().bottom;
        const middle = (innerHeight + header) / 2;
        // Deixa espaço para rolar após a entrada do rodapé no viewport.
        footer.style.minHeight = '120vh';
        window.scrollTo(0, scrollY + footer.getBoundingClientRect().top - middle + 20);
    });
    await expect(current).toHaveAttribute('href', '#sobre');
    await page.locator('#contato').evaluate((footer) => {
        const header = document.getElementById('topo').getBoundingClientRect().bottom;
        window.scrollTo(0, scrollY + footer.getBoundingClientRect().top - header);
    });
    await expect(current).toHaveAttribute('href', '#contato');
});

test('mantém busca e links do menu acessíveis após rotação e em janela baixa', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await page.locator('#busca-btn').click();

    for (const viewport of [
        { width: 390, height: 844 },
        { width: 667, height: 375 },
        { width: 667, height: 220 }
    ]) {
        await page.setViewportSize(viewport);
        const busca = page.locator('#busca-in');
        const menu = page.locator('#nav-mobile');
        await expect
            .poll(async () => {
                const [campo, nav] = await Promise.all([busca.boundingBox(), menu.boundingBox()]);
                return nav.y >= campo.y + campo.height && nav.y + nav.height <= viewport.height;
            })
            .toBe(true);
        await busca.click();
    }

    await page.locator('#nav-mobile a[href="#contato"]').click();
    await expect(page).toHaveURL(/#contato$/);
});

test('abre avaliações no mobile, envia ao endpoint existente e mantém a barra separada do carrinho', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.clock.setFixedTime(new Date('2026-12-20T22:00:00Z'));
    await page.route('**/api/v1/reviews*', (route) => route.request().method() === 'POST'
        ? route.fulfill({ status: 201, json: { status: 'pending' } })
        : route.fulfill({ json: { average: 4.5, total: 1, items: [
            { rating: 4.5, name: 'Cliente de demonstração', comment: 'Avaliação sintética' }
        ] } }));
    await page.goto('/');
    const nav = page.locator('#nav-mobile');
    await expect(page.locator('#nav')).toBeHidden();
    await nav.getByRole('link', { name: 'Avaliações' }).click();
    await expect(nav.locator('[aria-current="location"]')).toHaveAttribute('href', '#avaliacoes');
    await expect(page.getByText('Avaliação sintética')).toBeVisible();
    await page.getByRole('button', { name: 'Avaliar minha experiência' }).click();
    await page.getByRole('radio', { name: '4,5 de 5 estrelas', exact: true }).check();
    await page.getByRole('button', { name: 'Enviar avaliação' }).click();
    await expect(page.getByText('Avaliação recebida e encaminhada para moderação.')).toBeVisible();
    await page.keyboard.press('Escape');

    await nav.getByRole('link', { name: 'Cardápio' }).click();
    await page.getByRole('button', { name: /Adicionar .* ao carrinho/ }).first().click();
    const checkout = page.locator('#finalizacao-mobile');
    await expect(checkout).toHaveClass(/visivel/);
    await expect.poll(async () => {
        const [bar, cart] = await Promise.all([nav.boundingBox(), checkout.boundingBox()]);
        return Math.abs(bar.y - cart.y - cart.height);
    }).toBeLessThan(1);
    await page.locator('#abrir-carrinho').click();
    await expect(nav).toBeHidden();
    await expect(page.locator('#carrinho')).toHaveClass(/aberto/);
    await page.locator('#fechar-carrinho').click();
    await expect(nav).toBeVisible();
});
