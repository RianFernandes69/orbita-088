import { expect, test } from '@playwright/test';

test('login e painel usam o favicon administrativo; modal preserva edição até confirmação', async ({ page }) => {
    test.skip(!process.env.MC_TEST_OWNER || !process.env.MC_TEST_PASSWORD, 'Configure uma conta de teste.');
    await page.goto('/mission-control/login');
    const icon = '/mission-control/assets/images/mission-control.svg';
    await expect(page.locator('link[rel="icon"]')).toHaveAttribute('href', icon);
    expect((await page.request.get(icon)).ok()).toBe(true);
    await page.locator('#email').fill(process.env.MC_TEST_OWNER);
    await page.locator('#password').fill(process.env.MC_TEST_PASSWORD);
    await page.locator('#login-button').click();
    await expect(page.locator('link[rel="icon"]')).toHaveAttribute('href', icon);
    await page.getByRole('link', { name: 'Pedidos' }).click();
    await page.getByRole('button', { name: 'Novo pedido' }).click();
    const editor = page.locator('#order-editor');
    const close = editor.getByRole('button', { name: 'Fechar janela' });
    await expect(editor.locator('.modal-header')).toHaveCSS('position', 'sticky');
    const name = editor.getByLabel('Nome do cliente');
    await name.fill('Rascunho de teste');
    page.once('dialog', async (confirm) => {
        expect(confirm.message()).toContain('Descartar');
        await confirm.dismiss();
    });
    await close.click();
    await expect(editor).toBeVisible();
    await expect(name).toHaveValue('Rascunho de teste');
    page.once('dialog', (confirm) => confirm.accept());
    await page.keyboard.press('Escape');
    await expect(editor).not.toBeVisible();
    await page.getByRole('button', { name: 'Novo pedido' }).click();
    await expect(name).toHaveValue('');
    await close.click();
    await expect(editor).not.toBeVisible();
});
