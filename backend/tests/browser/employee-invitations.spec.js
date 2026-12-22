import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

const owner = process.env.MC_TEST_OWNER;
const password = process.env.MC_TEST_PASSWORD;

test('proprietário convida e funcionário aceita no celular', async ({ page, browser }) => {
    test.skip(!owner || !password, 'Configure uma conta OWNER descartável.');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/mission-control/login');
    await page.locator('#email').fill(owner);
    await page.locator('#password').fill(password);
    await page.locator('#login-button').click();
    await expect(page).toHaveURL(/\/mission-control\/dashboard$/);
    await page.goto('/mission-control/dashboard#equipe');

    const email = 'invite-' + randomUUID() + '@example.test';
    await page.locator('#employee-invite-form input[name="name"]').fill('Funcionário teste');
    await page.locator('#employee-invite-form input[name="email"]').fill(email);
    await page.getByRole('button', { name: 'Gerar convite' }).click();
    const link = page.locator('#employee-invite-link');
    await expect(link).toHaveValue(/\/mission-control\/convite#token=/);
    await expect(page.locator('#employee-invite-list li').filter({ hasText: email })).toContainText('Pendente');
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    try {
        const guest = await context.newPage();
        await guest.goto(await link.inputValue());
        await expect(guest).toHaveURL(/\/mission-control\/convite$/);
        await guest.getByLabel('Nome', { exact: true }).fill('Funcionário teste');
        await guest.getByLabel('E-mail', { exact: true }).fill(email);
        await guest.getByLabel('Senha', { exact: true }).fill(password);
        await guest.getByRole('button', { name: 'Aceitar convite' }).click();
        await expect(guest.getByRole('heading', { name: 'Conta criada!' })).toBeVisible();
        await guest.getByRole('link', { name: 'Ir para o login' }).click();
        await guest.locator('#email').fill(email);
        await guest.locator('#password').fill(password);
        await guest.locator('#login-button').click();
        await expect(guest.locator('#profile-role')).toHaveText('Funcionário');
    } finally {
        await context.close();
    }
    await page.reload();
    await expect(page.locator('#employee-invite-list li').filter({ hasText: email })).toContainText('Aceito');
});
