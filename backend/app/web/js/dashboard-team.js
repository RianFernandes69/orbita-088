import { setupInvitations } from './dashboard-invitations.js';
import { moduleLoading, moduleState } from './module-states.js';
import { openDialog, requestDialogClose } from './modal.js';
import { api } from './api.js';
import { auth } from './auth.js';
import { byId, element, icon, message, showFeedback } from './dashboard-ui.js';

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
    owner_bootstrap: 'Proprietário inicial criado',
    catalog_published: 'Cardápio publicado',
    catalog_restored: 'Publicação restaurada',
    catalog_imported: 'Catálogo importado',
    catalog_encoding_repaired: 'Codificação do catálogo corrigida',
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
    employee_invite_created: 'Convite de funcionário emitido',
    employee_invite_revoked: 'Convite de funcionário revogado',
    employee_invite_accepted: 'Convite de funcionário aceito',
    user_edited: 'Conta editada',
    establishment_updated: 'Dados do estabelecimento atualizados',
    user_activated: 'Conta ativada',
    user_deactivated: 'Conta desativada',
    user_deleted: 'Conta excluída',
    role_changed: 'Função alterada',
    permissions_changed: 'Acessos extras alterados',
    catalog_product_price_changed: 'Preço base alterado',
    access_denied: 'Acesso recusado',
    session_denied: 'Sessão inválida',
    review_invited: 'Convite de avaliação emitido',
    review_pending: 'Avaliação em moderação',
    review_published: 'Avaliação publicada',
    review_hidden: 'Avaliação ocultada',
    review_rejected: 'Avaliação rejeitada',
    order_test_created: 'Pedido criado como teste',
    order_test_classified: 'Pedido classificado como teste',
    order_test_deleted: 'Pedido de teste arquivado'
};

function rowButton(label, handler) {
    const button = element('button', label, 'button');
    button.type = 'button';
    button.addEventListener('click', handler);
    return button;
}

function userRow(user, actor) {
    const row = element('li', undefined, 'team-person');
    const initials = user.name
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => Array.from(part)[0])
        .join('')
        .toLocaleUpperCase('pt-BR');
    const avatar = element('span', initials, 'team-avatar');
    avatar.setAttribute('aria-hidden', 'true');
    const info = element('div', undefined, 'team-identity');
    info.append(element('strong', user.name), element('small', user.email));
    info.append(
        element(
            'small',
            user.last_login_at
                ? 'Último acesso · ' +
                      auditTime.format(new Date(user.last_login_at)) +
                      ', ' +
                      auditDate.format(new Date(user.last_login_at))
                : 'Sem acesso registrado'
        )
    );
    const role = element('span', auth.getRoleLabel(user), 'team-role');
    const status = element('span', user.active ? 'Ativa' : 'Inativa', 'team-account-state');
    status.dataset.active = String(user.active);
    const badges = element('div', undefined, 'team-badges');
    badges.append(role, status);
    const controls = element('div', undefined, 'row-actions');
    controls.setAttribute('role', 'group');
    controls.setAttribute('aria-label', 'Ações de ' + user.name);
    controls.append(
        rowButton('Editar', () => openUserDialog('edit', user, actor)),
        rowButton(user.active ? 'Desativar' : 'Ativar', () => openUserDialog('status', user, actor))
    );
    if (actor.role === 'OWNER' && user.id !== actor.id && (user.role !== 'OWNER' || !user.active)) {
        const remove = rowButton('Excluir', () => openUserDialog('delete', user, actor));
        remove.classList.add('team-delete');
        controls.append(remove);
    }
    row.append(avatar, info, badges, controls);
    return row;
}

const auditDate = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Fortaleza', dateStyle: 'long' });
const auditTime = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Fortaleza', timeStyle: 'short' });

function auditRow(event) {
    const row = element('li', undefined, 'audit-event');
    const symbol = event.action.startsWith('catalog_')
        ? 'package'
        : event.action.startsWith('order_')
          ? 'bag'
          : event.action.startsWith('review_')
            ? 'star'
            : event.action.startsWith('user_')
              ? 'account'
              : 'lock';
    const badge = element('span', undefined, 'audit-event-icon');
    badge.append(icon(symbol));
    const info = element('div');
    const heading = element('div', undefined, 'audit-event-heading');
    const outcome = element('span', event.success ? 'Concluído' : 'Recusado', 'audit-outcome');
    outcome.dataset.success = String(event.success);
    const timestamp = element('time', auditTime.format(new Date(event.created_at)));
    timestamp.dateTime = event.created_at;
    heading.append(element('strong', actions[event.action] || event.action), outcome, timestamp);
    info.append(heading);
    const context = element('dl', undefined, 'audit-context');
    for (const [label, value] of [
        ['Responsável', event.actor_name || (event.actor_id ? 'Nome indisponível' : 'Sistema')],
        ['Recurso', event.resource_name || 'Sem identificação']
    ]) {
        const field = element('div');
        field.append(element('dt', label), element('dd', value));
        context.append(field);
    }
    info.append(context);
    const technical = element('details', undefined, 'audit-references');
    technical.append(element('summary', 'Referências técnicas'));
    const values = element('dl');
    for (const [label, value] of [
        ['Evento', event.id],
        ['Responsável', event.actor_id],
        [
            'Recurso',
            event.review_id || event.order_id || event.review_order_id || event.catalog_resource_id || event.resource_id
        ],
        ['Requisição', event.request_id]
    ]) {
        if (!value) continue;
        const field = element('dd');
        const copy = rowButton('Copiar', async () => {
            try {
                await navigator.clipboard.writeText(value);
                showFeedback('Referência copiada.', { success: true });
            } catch {
                showFeedback('Selecione e copie a referência.');
            }
        });
        copy.setAttribute('aria-label', 'Copiar referência de ' + label.toLowerCase());
        field.append(element('code', value), copy);
        values.append(element('dt', label), field);
    }
    technical.append(values);
    info.append(technical);
    row.append(badge, info);
    return row;
}

function auditGroups(entries) {
    const groups = [];
    let previousDay;
    let list;
    for (const event of entries) {
        const day = auditDate.format(new Date(event.created_at));
        if (day !== previousDay) {
            const group = element('li', undefined, 'audit-day');
            list = element('ol');
            group.append(element('h3', day), list);
            groups.push(group);
            previousDay = day;
        }
        list.append(auditRow(event));
    }
    return groups;
}

async function loadPage(page, render, onExpired, offset = page.offset, filters) {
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
    status.classList.toggle('rc-loading', page === users);
    try {
        const query = new URLSearchParams(filters);
        query.set('limit', PAGE_SIZE + 1);
        query.set('offset', offset);
        const entries = await api.get('/admin/' + page.endpoint + '?' + query);
        list.replaceChildren(...render(entries.slice(0, PAGE_SIZE)));
        page.offset = offset;
        previous.disabled = offset === 0;
        next.disabled = entries.length <= PAGE_SIZE || offset + PAGE_SIZE > 100000;
        status.textContent = entries.length ? `Página ${offset / PAGE_SIZE + 1}` : 'Nenhum registro encontrado.';
        return entries.length;
    } catch (error) {
        if (error.status === 401) onExpired();
        if (error.status === 403) list.replaceChildren();
        else [previous.disabled, next.disabled] = controls;
        status.textContent = message(error);
        return null;
    } finally {
        list.removeAttribute('aria-busy');
        status.classList.remove('rc-loading');
        page.busy = false;
    }
}

// FORMULÁRIO DA CONTA

let selected;

function openUserDialog(mode, user, actor) {
    const form = byId('user-form');
    form.reset();
    selected = { mode, user, actor };
    const changingStatus = mode === 'status';
    const creating = mode === 'create';
    const deleting = mode === 'delete';
    const confirming = changingStatus || deleting;
    form.querySelector('button[type="submit"]').textContent = deleting
        ? 'Excluir conta'
        : mode === 'edit'
          ? 'Salvar alterações'
          : 'Confirmar';
    byId('user-fields').hidden = confirming;
    for (const input of byId('user-fields').querySelectorAll('input, select')) {
        input.disabled = confirming;
    }
    const fields = form.elements;
    byId('new-user-password').hidden = !creating;
    fields.password.disabled = !creating;
    fields.password.required = creating;
    for (const option of fields.role.options) {
        option.disabled = actor.role !== 'OWNER' && option.value !== 'EMPLOYEE';
    }
    fields.role.disabled = confirming || user?.id === actor.id;
    if (mode === 'edit') {
        fields.name.value = user.name;
        fields.email.value = user.email;
        fields.role.value = user.role;
    }
    const permissionFields = byId('employee-permissions');
    for (const input of permissionFields.querySelectorAll('input')) {
        input.checked = user?.delegated_permissions?.includes(input.value) ?? false;
    }
    updatePermissionFields();
    byId('dialog-title').textContent = changingStatus
        ? user.active
            ? 'Desativar conta'
            : 'Ativar conta'
        : creating
          ? 'Nova conta'
          : 'Editar conta';
    if (deleting) {
        byId('dialog-title').textContent =
            user.role === 'OWNER' ? 'Excluir proprietário inativo' : 'Excluir funcionário';
    }
    const detail = byId('dialog-detail');
    detail.hidden = !confirming;
    detail.textContent = deleting
        ? user.name + ' perderá o acesso e a conta não poderá ser reativada. O histórico será preservado.'
        : confirming
          ? 'Conta de ' + user.name + '.'
          : '';
    showFeedback('', { target: byId('dialog-error') });
    openDialog(byId('user-dialog'));
    (confirming ? byId('cancel-user') : fields.name).focus();
}

function updatePermissionFields() {
    const fieldset = byId('employee-permissions');
    fieldset.hidden = fieldset.disabled =
        selected?.mode !== 'edit' || selected.actor.role !== 'OWNER' || byId('user-role').value !== 'EMPLOYEE';
}

export function setupTeam({ onExpired, onAccountChanged, getUser }) {
    const teamForm = byId('team-filters');
    const teamSubmit = teamForm.querySelector('button');
    const selectedFilters = () => new URLSearchParams([...new FormData(teamForm)].filter(([, value]) => value.trim()));
    let teamFilters = selectedFilters();
    const loadUsers = async (offset) => {
        if (users.busy) return;
        teamSubmit.disabled = true;
        try {
            const count = await loadPage(
                users,
                (entries) => entries.map((entry) => userRow(entry, getUser())),
                onExpired,
                offset,
                teamFilters
            );
            const paging = !byId('team-prev').disabled || !byId('team-next').disabled;
            byId('team-pagination').hidden = !paging;
            if (count === 0) byId('team-status').textContent = 'Nenhuma conta encontrada para estes filtros.';
            if (count > 0 && !paging) byId('team-status').textContent = '';
        } finally {
            teamSubmit.disabled = false;
        }
    };
    teamForm.addEventListener('submit', (event) => {
        event.preventDefault();
        if (users.busy) return;
        teamFilters = selectedFilters();
        void loadUsers(0);
    });
    const auditForm = byId('audit-filters');
    const auditSubmit = byId('load-audit');
    const auditState = byId('audit-state');
    const auditList = byId('audit-list');
    let auditFilters = new URLSearchParams();
    for (const [key, label] of Object.entries(actions).sort((a, b) => a[1].localeCompare(b[1], 'pt-BR'))) {
        auditForm.elements.action.add(new Option(label, key));
    }
    const loadAudit = async (offset) => {
        if (audit.busy) return;
        byId('audit-pagination').hidden = false;
        auditSubmit.disabled = true;
        try {
            auditList.hidden = true;
            auditState.replaceChildren(moduleLoading('Carregando atividades…'));
            const count = await loadPage(audit, auditGroups, onExpired, offset, auditFilters);
            auditState.replaceChildren();
            if (count === null) {
                auditState.append(
                    moduleState('Atividades indisponíveis', null, {
                        label: 'Tentar novamente',
                        run: () => void loadAudit(offset)
                    })
                );
            } else if (!count) {
                auditState.append(moduleState('Nenhuma atividade', 'Ajuste os filtros para pesquisar novamente.'));
            } else auditList.hidden = false;
            byId('audit-pagination').hidden =
                count === null || (byId('audit-prev').disabled && byId('audit-next').disabled);
        } finally {
            auditSubmit.disabled = false;
        }
    };
    auditForm.addEventListener('submit', (event) => {
        event.preventDefault();
        auditFilters = new URLSearchParams([...new FormData(auditForm)].filter(([, value]) => value.trim()));
        void loadAudit(0);
    });
    for (const [page, load] of [
        [users, loadUsers],
        [audit, loadAudit]
    ]) {
        byId(`${page.key}-prev`).addEventListener('click', () => load(page.offset - PAGE_SIZE));
        byId(`${page.key}-next`).addEventListener('click', () => load(page.offset + PAGE_SIZE));
    }

    const dialog = byId('user-dialog');
    const form = byId('user-form');
    byId('user-role').addEventListener('change', updatePermissionFields);
    const confirm = form.querySelector('button[type="submit"]');
    const cancel = byId('cancel-user');
    const errorTarget = byId('dialog-error');
    byId('create-user').addEventListener('click', () => openUserDialog('create', undefined, getUser()));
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
        const formData = new FormData(form);
        const data = Object.fromEntries(formData);
        delete data.delegated_permissions;
        if (!byId('employee-permissions').disabled) {
            const grants = formData.getAll('delegated_permissions').sort();
            const previous = [...(user.delegated_permissions ?? [])].sort();
            if (grants.join() !== previous.join()) data.delegated_permissions = grants;
        }
        if (mode === 'create' || mode === 'edit') {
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
            if (mode === 'delete') {
                await api.delete('/admin/users/' + user.id);
            } else if (mode === 'status') {
                await api.post(`/admin/users/${user.id}/${user.active ? 'deactivate' : 'activate'}`);
            } else if (mode === 'create') {
                await api.post('/admin/users', data);
            } else {
                await api.patch(`/admin/users/${user.id}`, data);
            }
            dialog.close();
            showFeedback(mode === 'delete' ? 'Conta excluída.' : 'Conta atualizada.', { success: true });
            if (user && !(await onAccountChanged(user.id))) return;
            await loadUsers(mode === 'edit' ? users.offset : 0);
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

    const loadInvitations = setupInvitations(onExpired, getUser);
    return () => {
        const manager = getUser().role === 'MANAGER';
        teamForm.elements.role.options.namedItem('filter-owner').disabled = manager;
        teamForm.elements.role.options.namedItem('filter-manager').disabled = manager;
        return Promise.all([loadUsers(), loadInvitations()]);
    };
}
