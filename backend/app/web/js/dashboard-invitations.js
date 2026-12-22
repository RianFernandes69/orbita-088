import { api } from './api.js';
import { auth } from './auth.js';
import { byId, element, message } from './dashboard-ui.js';

const endpoint = '/admin/employee-invitations';
const statuses = { pending: 'Pendente', accepted: 'Aceito', expired: 'Expirado', revoked: 'Revogado' };
const pageSize = 20;
const timeFormat = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Fortaleza',
    dateStyle: 'short',
    timeStyle: 'short'
});

export function setupInvitations(onExpired, getUser) {
    const form = byId('employee-invite-form');
    const status = byId('employee-invite-status');
    const list = byId('employee-invite-list');
    const submit = form.querySelector('button');
    const previous = byId('employee-invite-prev');
    const next = byId('employee-invite-next');
    const pagination = byId('employee-invite-pagination');
    const empty = byId('employee-invite-empty');
    const link = byId('employee-invite-link');
    const share = byId('employee-invite-share');
    const box = byId('employee-invite-link-box');
    let offset = 0;
    let busy = false;

    function fail(error) {
        if (error.status === 401) onExpired();
        status.textContent =
            error.status === 409
                ? 'Já existe uma conta ou convite ativo para este e-mail, ou o convite não está pendente.'
                : message(error);
    }

    async function load(position = 0) {
        if (busy) return;
        busy = true;
        previous.disabled = next.disabled = true;
        list.setAttribute('aria-busy', 'true');
        empty.hidden = true;
        try {
            const records = await api.get(endpoint + '?limit=21&offset=' + position);
            list.replaceChildren(
                ...records.slice(0, pageSize).map((record) => {
                    const row = element('li', undefined, 'employee-invite-row');
                    const info = element('div', undefined, 'employee-invite-identity');
                    const pending = record.status === 'pending';
                    const timestamp = pending ? record.expires_at : record.created_at;
                    const time = element(
                        'time',
                        (pending ? 'Vence em ' : 'Criado em ') + timeFormat.format(new Date(timestamp))
                    );
                    time.dateTime = timestamp;
                    info.append(element('strong', record.name || record.email));
                    if (record.name) info.append(element('small', record.email));
                    info.append(element('small', auth.getRoleLabel(record)), time);
                    const badge = element('span', statuses[record.status], 'employee-invite-state');
                    badge.dataset.status = record.status;
                    row.append(info, badge);
                    if (pending) {
                        const revoke = element('button', 'Revogar', 'button');
                        revoke.type = 'button';
                        revoke.addEventListener('click', async () => {
                            revoke.disabled = true;
                            try {
                                await api.post(endpoint + '/' + record.id + '/revoke');
                                link.value = '';
                                share.removeAttribute('href');
                                box.hidden = true;
                                status.textContent = 'Convite revogado.';
                                await load(offset);
                            } catch (error) {
                                fail(error);
                                revoke.disabled = false;
                            }
                        });
                        row.append(revoke);
                    }
                    return row;
                })
            );
            empty.hidden = records.length > 0 || position > 0;
            offset = position;
            previous.disabled = offset === 0;
            next.disabled = records.length <= pageSize || offset + pageSize > 100000;
        } catch (error) {
            list.replaceChildren();
            fail(error);
        } finally {
            pagination.hidden = previous.disabled && next.disabled;
            list.removeAttribute('aria-busy');
            busy = false;
        }
    }

    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (submit.disabled) return;
        submit.disabled = true;
        link.value = '';
        share.removeAttribute('href');
        box.hidden = true;
        try {
            const issued = await api.post(endpoint, Object.fromEntries(new FormData(form)));
            link.value = new URL('/mission-control/convite#token=' + issued.token, location.origin).href;
            share.href =
                'https://wa.me/?text=' +
                encodeURIComponent('Seu convite para o Mission Control do Órbita 088: ' + link.value);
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
    return () => {
        const allowed = getUser().role === 'OWNER';
        form.elements.role.options.namedItem('invite-manager').disabled = !allowed;
        if (!allowed) form.elements.role.value = 'EMPLOYEE';
        return load();
    };
}
