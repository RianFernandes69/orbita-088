import { api } from './api.js';
import { byId, element, message } from './dashboard-ui.js';

const endpoint = '/admin/employee-invitations';
const statuses = { pending: 'Pendente', accepted: 'Aceito', expired: 'Expirado', revoked: 'Revogado' };
const pageSize = 20;

export function setupInvitations(onExpired) {
    const form = byId('employee-invite-form');
    const status = byId('employee-invite-status');
    const list = byId('employee-invite-list');
    const submit = form.querySelector('button');
    const previous = byId('employee-invite-prev');
    const next = byId('employee-invite-next');
    const link = byId('employee-invite-link');
    const box = byId('employee-invite-link-box');
    let offset = 0;
    let busy = false;

    function fail(error) {
        if (error.status === 401) onExpired();
        status.textContent = error.status === 409
            ? 'Já existe uma conta ou convite ativo para este e-mail, ou o convite não está pendente.'
            : message(error);
    }

    async function load(position = 0) {
        if (busy) return;
        busy = true;
        previous.disabled = next.disabled = true;
        try {
            const records = await api.get(endpoint + '?limit=21&offset=' + position);
            list.replaceChildren(...records.slice(0, pageSize).map((record) => {
                const row = element('li');
                const info = element('div', undefined, 'form-stack');
                info.append(element('strong', record.email),
                    element('small', statuses[record.status]),
                    element('small', 'Validade: ' + new Date(record.expires_at).toLocaleString('pt-BR')));
                if (record.status === 'pending') {
                    const revoke = element('button', 'Revogar', 'button');
                    revoke.type = 'button';
                    revoke.addEventListener('click', async () => {
                        revoke.disabled = true;
                        try {
                            await api.post(endpoint + '/' + record.id + '/revoke');
                            link.value = '';
                            box.hidden = true;
                            status.textContent = 'Convite revogado.';
                            await load(offset);
                        } catch (error) {
                            fail(error);
                            revoke.disabled = false;
                        }
                    });
                    info.append(revoke);
                }
                row.append(info);
                return row;
            }));
            offset = position;
            previous.disabled = offset === 0;
            next.disabled = records.length <= pageSize || offset + pageSize > 100000;
        } catch (error) {
            list.replaceChildren();
            fail(error);
        } finally {
            busy = false;
        }
    }

    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (submit.disabled) return;
        submit.disabled = true;
        link.value = '';
        box.hidden = true;
        try {
            const issued = await api.post(endpoint, { email: form.elements.email.value, role: 'EMPLOYEE' });
            link.value = new URL('/mission-control/convite#token=' + issued.token, location.origin).href;
            box.hidden = false;
            status.textContent = 'Convite criado.';
            form.reset();
            await load();
        } catch (error) {
            fail(error);
        } finally {
            submit.disabled = false;
        }
    });
    byId('employee-invite-copy').addEventListener('click', async () => {
        try {
            await navigator.clipboard.writeText(link.value);
            status.textContent = 'Link copiado.';
        } catch {
            link.select();
            status.textContent = 'Selecione e copie o link.';
        }
    });
    previous.addEventListener('click', () => void load(offset - pageSize));
    next.addEventListener('click', () => void load(offset + pageSize));
    return load;
}
