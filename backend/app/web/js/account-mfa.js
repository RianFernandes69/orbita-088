import { api } from './api.js';
import { byId } from './dashboard-ui.js';

export function setupAccountMfa() {
    const form = byId('mfa-form');
    const status = byId('mfa-status');
    const submit = byId('mfa-submit');
    const cancel = byId('mfa-cancel');
    const details = byId('mfa-setup-details');
    const codeField = byId('mfa-code-field');
    const qr = byId('mfa-qr');
    const secret = byId('mfa-manual-secret');
    const recovery = byId('mfa-recovery');
    const recoveryCodes = byId('mfa-recovery-codes');
    let enabled = false;
    let setup;
    let busy = false;
    let version = 0;

    function showFields() {
        details.hidden = !setup;
        cancel.hidden = !setup;
        codeField.hidden = !setup && !enabled;
        form.elements.code.required = !codeField.hidden;
        submit.textContent = enabled ? 'Desativar' : setup ? 'Confirmar ativação' : 'Configurar';
    }

    function clearSetup() {
        setup = undefined;
        form.reset();
        qr.width = qr.height = 1;
        secret.value = '';
        showFields();
    }

    function clearRecovery() {
        recoveryCodes.value = '';
        recovery.hidden = true;
    }

    function clear() {
        version += 1;
        clearSetup();
        clearRecovery();
        form.hidden = true;
    }

    async function load() {
        const current = ++version;
        try {
            const result = await api.get('/auth/mfa');
            if (version !== current) return;
            enabled = result.enabled;
            form.hidden = !result.available;
            status.textContent = enabled ? 'Ativa.' : result.available ? 'Desativada.' : 'Indisponível neste ambiente.';
            showFields();
        } catch (error) {
            if (version === current) status.textContent = error.message;
        }
    }

    function draw(matrix) {
        const border = 4;
        qr.width = qr.height = matrix.length + border * 2;
        const ctx = qr.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, qr.width, qr.height);
        ctx.fillStyle = '#000';
        for (const [y, row] of matrix.entries()) {
            for (let x = 0; x < row.length; x += 1) {
                if (row[x] === '1') ctx.fillRect(x + border, y + border, 1, 1);
            }
        }
    }

    cancel.addEventListener('click', clearSetup);
    byId('mfa-recovery-dismiss').addEventListener('click', clearRecovery);
    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (busy) return;
        const current = version;
        const data = { current_password: form.elements.password.value };
        const code = form.elements.code.value.trim();
        const stage = enabled ? 'disable' : setup ? 'enable' : 'setup';
        if (stage !== 'setup') data.code = code;
        if (stage === 'enable') data.setup = setup;
        busy = submit.disabled = cancel.disabled = true;
        form.elements.password.value = '';
        try {
            const result = await api.post('/auth/mfa/' + stage, data);
            if (version !== current) return;
            if (stage === 'setup') {
                setup = result.setup;
                secret.value = result.secret;
                draw(result.matrix);
                status.textContent = 'Cadastre a chave no autenticador e confirme com sua senha e o código.';
                showFields();
                form.elements.password.focus();
            } else {
                enabled = stage === 'enable';
                clearSetup();
                status.textContent = enabled
                    ? 'Ativa. Outras sessões foram encerradas.'
                    : 'Desativada. Outras sessões foram encerradas.';
                if (enabled) {
                    recoveryCodes.value = result.recovery_codes.join('\n');
                    recovery.hidden = false;
                    recoveryCodes.focus();
                }
            }
        } catch (error) {
            if (version === current) {
                status.textContent =
                    error.code === 'mfa_invalid'
                        ? error.message
                        : error.status === 401
                          ? 'Não foi possível confirmar sua senha ou sessão.'
                          : error.message;
            }
        } finally {
            busy = submit.disabled = cancel.disabled = false;
        }
    });
    return { load, clear };
}
