import { execFileSync } from 'node:child_process';
import { expect, test } from '@playwright/test';

const owner = process.env.MC_TEST_OWNER;
const password = process.env.MC_TEST_PASSWORD;

test('inscreve o autenticador e entra com recuperação no celular', async ({ page, context }) => {
    test.skip(!owner || !password || !process.env.MISSION_CONTROL_MFA_KEY, 'Use a instância descartável com MFA.');
    await page.setViewportSize({ width: 390, height: 844 });

    async function submitPassword() {
        await page.goto('/mission-control/login');
        await page.locator('#email').fill(owner);
        await page.locator('#password').fill(password);
        await page.locator('#login-button').click();
    }

    await submitPassword();
    await expect(page).toHaveURL(/\/mission-control\/dashboard$/);
    await page.goto('/mission-control/dashboard#configuracoes');
    const form = page.locator('#mfa-form');
    const currentPassword = form.locator('input[name="password"]');
    const code = form.locator('input[name="code"]');
    await currentPassword.fill(password);
    await form.getByRole('button', { name: 'Configurar' }).click();
    await expect(page.locator('#mfa-qr')).toBeVisible();
    const key = await page.locator('#mfa-manual-secret').inputValue();
    const otp = execFileSync('python', ['-c', 'import sys, pyotp; print(pyotp.TOTP(sys.stdin.read()).now())'], {
        input: key,
        encoding: 'utf8'
    }).trim();
    await currentPassword.fill(password);
    await code.fill(otp);
    await form.getByRole('button', { name: 'Confirmar ativação' }).click();
    const recovery = page.locator('#mfa-recovery-codes');
    await expect(recovery).toBeVisible();
    const codes = (await recovery.inputValue()).split('\n');
    expect(codes.length).toBe(8);
    await page.getByRole('button', { name: 'Fechar códigos' }).click();
    await expect(recovery).toHaveValue('');
    await context.clearCookies();

    await submitPassword();
    const secondFactor = page.locator('#login-second-factor');
    await expect(secondFactor).toBeFocused();
    await secondFactor.fill(codes[0]);
    await page.locator('#login-button').click();
    await expect(page).toHaveURL(/\/mission-control\/dashboard$/);
    await page.goto('/mission-control/dashboard#configuracoes');
    await currentPassword.fill(password);
    await code.fill(codes[1]);
    await form.getByRole('button', { name: 'Desativar' }).click();
    await expect(page.locator('#mfa-status')).toHaveText('Desativada. Outras sessões foram encerradas.');
});
