import { expect, test } from '@playwright/test';

test('categorias usam símbolos próprios, herdam a cor e preservam os filtros no celular', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await page.goto('/');
    const nomes = ['Hambúrgueres', 'Entradas', 'Sanduíches', 'Bebidas', 'Sucos', 'Sobremesas'];
    const icones = ['burger', 'fries', 'sandwich', 'drink', 'juice', 'ice-cream'];
    const chips = page.locator('#chips');
    await expect(chips.getByRole('button')).toHaveCount(nomes.length);
    for (const [i, nome] of nomes.entries()) {
        const chip = chips.getByRole('button', { name: nome, exact: true });
        const svg = chip.locator('svg');
        await expect(svg.locator('use')).toHaveAttribute('href', '#i-cat-' + icones[i]);
        await expect(svg).toHaveAttribute('aria-hidden', 'true');
        await expect(svg).toHaveCSS('width', '17px');
        await chip.click();
        await expect(chip).toHaveAttribute('aria-pressed', 'true');
        await expect(chips.locator('[aria-pressed="true"]')).toHaveCount(1);
        await expect(svg).toHaveCSS('stroke', 'rgb(23, 11, 0)');
        await expect(page.locator('#grid > :visible').first()).toBeVisible();
    }
    await expect(chips.getByRole('button', { name: nomes[0], exact: true }).locator('svg')).not.toHaveCSS(
        'stroke',
        'rgb(23, 11, 0)'
    );
});
