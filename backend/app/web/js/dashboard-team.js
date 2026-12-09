import { openDialog, requestDialogClose } from './modal.js';
import { api } from './api.js';
import { auth } from './auth.js';
import { byId, dateTime, element, message, showFeedback } from './dashboard-ui.js';

// EQUIPE E AUDITORIA

const PAGE_SIZE = 20;
const users = { key: 'team', endpoint: 'users', list: 'user-list', offset: 0, busy: false };
const audit = { key: 'audit', endpoint: 'audit', list: 'audit-list', offset: 0, busy: false };

const actions = {
    login: 'Acesso realizado',
    login_invalid: 'Tentativa de login',
    logout: 'Sessão encerrada',
    password_changed: 'Senha alterada',
    password_change_denied: 'Alteração de senha recusada',
    catalog_imported: 'Catálogo importado',
    catalog_category_created: 'Categoria criada',
    catalog_category_updated: 'Categoria atualizada',
    catalog_product_created: 'Produto criado',
    catalog_product_updated: 'Produto atualizado',
    catalog_product_availability: 'Disponibilidade de produto alterada',
    catalog_promotion_created: 'Promoção criada',
    catalog_promotion_updated: 'Promoção atualizada',
    catalog_promotion_archived: 'Promoção arquivada',
    catalog_combo_created: 'Combo criado',
    catalog_combo_updated: 'Combo atualizado',
    catalog_combo_archived: 'Combo arquivado',
    catalog_image_uploaded: 'Imagem enviada',
    catalog_image_deleted: 'Imagem removida',
    user_created: 'Conta criada',
    user_edited: 'Conta editada',
    establishment_updated: 'Dados do estabelecimento atualizados',
    user_activated: 'Conta ativada',
    user_deactivated: 'Conta desativada',
    role_changed: 'Função alterada',
    access_denied: 'Acesso recusado',
    session_denied: 'Sessão inválida'
};

function rowButton(label, handler) {
    const button = element('button', label, 'button');
    button.type = 'button';
    button.addEventListener('click', handler);
    return button;
}

function userRow(user) {
    const row = element('li');
    const info = element('div');
    info.append(
        element('strong', user.name),
        element('small', user.email),
        element('small', `${auth.getRoleLabel(user)} · ${user.active ? 'Ativa' : 'Inativa'}`)
    );
    const controls = element('div', undefined, 'row-actions');
    controls.append(
        rowButton('Editar', () => openUserDialog('edit', user)),
        rowButton(user.active ? 'Desativar' : 'Ativar', () => openUserDialog('status', user))
    );
    row.append(info, controls);
    return row;
}

function auditRow(event) {
    const row = element('li');
    const info = element('div');
    info.append(
        element('strong', actions[event.action] || event.action),
        element('small', `${dateTime.format(new Date(event.created_at))} · ${event.success ? 'Concluído' : 'Recusado'}`)
    );
    for (const [label, value] of [
        ['Responsável', event.actor_id],
        ['Recurso', event.review_order_id || event.catalog_resource_id || event.resource_id],
        ['Referência', event.request_id]
    ]) {
        if (value) info.append(element('small', `${label} · ${value}`));
    }
    row.append(info);
    return row;
}

async function loadPage(page, row, onExpired, offset = page.offset) {
    if (page.busy) return;
    const status = byId(`${page.key}-status`);
    const list = byId(page.list);
    const previous = byId(`${page.key}-prev`);
    const next = byId(`${page.key}-next`);
    page.busy = true;
    const controls = [previous, next].map((button) => button.disabled);
    previous.disabled = next.disabled = true;
    list.setAttribute('aria-busy', 'true');
    status.textContent = 'Carregando…';
    try {
        const entries = await api.get(`/admin/${page.endpoint}?limit=${PAGE_SIZE + 1}&offset=${offset}`);
        list.replaceChildren(...entries.slice(0, PAGE_SIZE).map(row));
        page.offset = offset;
        previous.disabled = offset === 0;
        next.disabled = entries.length <= PAGE_SIZE || offset + PAGE_SIZE > 100000;
        status.textContent = entries.length ? `Página ${offset / PAGE_SIZE + 1}` : 'Nenhum registro encontrado.';
    } catch (error) {
        if (error.status === 401) onExpired();
        if (error.status === 403) list.replaceChildren();
        else [previous.disabled, next.disabled] = controls;
        status.textContent = message(error);
    } finally {
        list.removeAttribute('aria-busy');
        page.busy = false;
    }
}

// FORMULÁRIO DA CONTA

let selected;

function openUserDialog(mode, user) {
    const form = byId('user-form');
    form.reset();
    selected = { mode, user };
    const changingStatus = mode === 'status';
    const creating = mode === 'create';
    byId('user-fields').hidden = changingStatus;
    for (const input of byId('user-fields').querySelectorAll('input, select')) {
        input.disabled = changingStatus;
    }
    const fields = form.elements;
    byId('new-user-password').hidden = !creating;
    fields.password.disabled = !creating;
    fields.password.required = creating;
    if (mode === 'edit') {
        fields.name.value = user.name;
        fields.email.value = user.email;
        fields.role.value = user.role;
    }
    byId('dialog-title').textContent = changingStatus
        ? user.active
            ? 'Desativar conta'
            : 'Ativar conta'
        : creating
          ? 'Nova conta'
          : 'Editar conta';
    const detail = byId('dialog-detail');
    detail.hidden = !changingStatus;
    detail.textContent = changingStatus ? `Conta de ${user.name}.` : '';
    showFeedback('', { target: byId('dialog-error') });
    openDialog(byId('user-dialog'));
    (changingStatus ? byId('cancel-user') : fields.name).focus();
}

export function setupTeam({ onExpired, onAccountChanged }) {
    const loadUsers = (offset) => loadPage(users, userRow, onExpired, offset);
    const loadAudit = (offset) => {
        byId('audit-pagination').hidden = false;
        return loadPage(audit, auditRow, onExpired, offset);
    };
    byId('load-audit').addEventListener('click', () => loadAudit(0));
    for (const [page, load] of [
        [users, loadUsers],
        [audit, loadAudit]
    ]) {
        byId(`${page.key}-prev`).addEventListener('click', () => load(page.offset - PAGE_SIZE));
        byId(`${page.key}-next`).addEventListener('click', () => load(page.offset + PAGE_SIZE));
    }

    const dialog = byId('user-dialog');
    const form = byId('user-form');
    const confirm = form.querySelector('button[type="submit"]');
    const cancel = byId('cancel-user');
    const errorTarget = byId('dialog-error');
    byId('create-user').addEventListener('click', () => openUserDialog('create'));
    cancel.addEventListener('click', () => requestDialogClose(dialog));
    dialog.addEventListener('cancel', (event) => {
        if (confirm.disabled) event.preventDefault();
    });
    dialog.addEventListener('close', () => form.reset());

    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (confirm.disabled) return;
        showFeedback('', { target: errorTarget });
        const { mode, user } = selected;
        const data = Object.fromEntries(new FormData(form));
        if (mode !== 'status') {
            data.name = data.name.trim();
            if (!data.name) {
                showFeedback('Informe o nome da pessoa.', { target: errorTarget });
                form.elements.name.focus();
                return;
            }
        }
        confirm.disabled = cancel.disabled = true;
        form.setAttribute('aria-busy', 'true');
        try {
            if (mode === 'status') {
                await api.post(`/admin/users/${user.id}/${user.active ? 'deactivate' : 'activate'}`);
            } else if (mode === 'create') {
                await api.post('/admin/users', data);
            } else {
                await api.patch(`/admin/users/${user.id}`, data);
            }
            dialog.close();
            showFeedback('Conta atualizada.', { success: true });
            if (user && !(await onAccountChanged(user.id))) return;
            await loadUsers(mode === 'create' ? 0 : users.offset);
        } catch (error) {
            if (error.status === 401) return onExpired();
            const text =
                error.status === 409
                    ? message(error) + ' Confira o e-mail e se ainda haverá um proprietário ativo.'
                    : message(error);
            showFeedback(text, { target: dialog.open ? errorTarget : byId('feedback') });
        } finally {
            confirm.disabled = cancel.disabled = false;
            form.removeAttribute('aria-busy');
        }
    });

    return () => loadUsers();
}
