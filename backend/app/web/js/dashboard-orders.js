import { renderReports, shortDate } from './dashboard-reports.js';
import { openDialog, requestDialogClose, resetDialogBaseline } from './modal.js';
import { api } from './api.js';
import { action } from './catalog-library.js';
import { byId, dateTime, element, icon, message, showFeedback } from './dashboard-ui.js';
import { moduleLoading, moduleState } from './module-states.js';
import { formatMoney } from './money-field.js';
import { ORDERS, orderAmounts, setupOrderEditor } from './order-editor.js';

const STATUS = {
    pending: 'Pendente',
    confirmed: 'Confirmado',
    preparing: 'Em preparo',
    ready: 'Pronto',
    out_for_delivery: 'Saiu para entrega',
    completed: 'Concluído',
    cancelled: 'Cancelado'
};
const STATUS_ICON = { pending: 'clock', preparing: 'preparing', completed: 'circleCheck', cancelled: 'circleX' };
const detailIcons = { ...STATUS_ICON, confirmed: 'circleCheck', ready: 'packageCheck', out_for_delivery: 'bag' };
const date = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium', timeZone: 'America/Fortaleza' });
const time = new Intl.DateTimeFormat('pt-BR', { timeStyle: 'short', timeZone: 'America/Fortaleza' });
const PAYMENT = { cash: 'Dinheiro', pix: 'Pix', credit: 'Crédito', debit: 'Débito' };
const FULFILLMENT = { pickup: 'Retirada', delivery: 'Entrega' };
const PAGE = 15;

function recordDescription(record) {
    return [
        record.code,
        ...(record.is_test ? ['Teste'] : []),
        STATUS[record.status],
        dateTime.format(new Date(record.created_at))
    ].join(' · ');
}

function lineDetails(item) {
    const result = element('li', undefined, 'order-detail-item');
    const heading = element('div', undefined, 'order-price-row');
    const name = element('span', undefined, 'order-item-name');
    name.append(element('span', `${item.quantity} ×`, 'order-quantity'), element('strong', item.name));
    heading.append(name, element('strong', formatMoney(item.line_cents)));
    result.append(heading);
    const choices = (value) => value.map(({ group, name }) => group + ': ' + name).join(' · ');
    if (item.promotion_id) result.append(element('small', 'Promoção aplicada · Base ' + formatMoney(item.base_cents)));
    if (item.choices.length) result.append(element('small', choices(item.choices), 'order-item-options'));
    for (const component of item.components) {
        const label = [`${component.quantity} × ${component.name}`, choices(component.choices)]
            .filter(Boolean)
            .join(' · ');
        result.append(element('small', component.group ? component.group + ' · ' + label : label));
    }
    if (item.note) result.append(element('small', 'Observação · ' + item.note, 'order-note'));
    return result;
}

export function setupOrders({ onExpired, isOwner }) {
    const filters = byId('order-filters');
    const rows = byId('order-rows');
    const pagination = byId('order-pagination');
    const orderStatus = byId('orders-status');
    const detail = byId('order-detail');
    const content = byId('order-detail-content');
    const detailError = byId('order-detail-error');
    const transition = byId('order-transition');
    const management = byId('order-management');
    const managementActions = byId('order-management-actions');
    const confirmation = byId('order-confirm');
    const confirmForm = byId('order-confirm-form');
    const confirmSubmit = byId('order-confirm-submit');
    const confirmBack = byId('order-confirm-back');
    const confirmClose = confirmation.querySelector('[data-modal-close]');
    const confirmError = byId('order-confirm-error');
    let pendingOperation;
    const submit = transition.querySelector('button[type="submit"]');
    const detailClose = byId('order-detail-close');
    const previous = byId('order-prev');
    const next = byId('order-next');
    const period = byId('period');
    const periodDates = byId('period-dates');
    const periodStatus = byId('period-status');
    const overviewStatus = byId('overview-status');
    let offset = 0;
    let listRequest = 0;
    let detailRequest = 0;
    let metricsRequest = 0;
    let currentOrder;
    let custom;
    let saving = false;

    function showError(error, target) {
        if (error.status === 401) onExpired();
        else showFeedback(message(error), { target });
    }

    async function load() {
        filters.elements.q.placeholder = isOwner() ? 'Código, nome, telefone ou referência' : 'Código ou primeiro nome';
        const id = ++listRequest;
        const params = new URLSearchParams(new FormData(filters));
        for (const [key, value] of [...params]) if (!value.trim()) params.delete(key);
        params.set('limit', PAGE);
        params.set('offset', offset);
        orderStatus.textContent = 'Carregando pedidos…';
        pagination.hidden = true;
        rows.replaceChildren();
        try {
            const result = await api.get(ORDERS + '?' + params);
            if (id !== listRequest) return;
            if (!result.items.length && offset) {
                offset = Math.max(0, offset - PAGE);
                await load();
                return;
            }
            orderStatus.textContent = result.total ? `${result.total} pedido(s)` : 'Nenhum pedido encontrado.';
            previous.disabled = offset === 0;
            next.disabled = offset + PAGE >= result.total;
            pagination.hidden = result.total <= PAGE;
            for (const order of result.items) {
                const row = element('li');
                const label = element('div');
                label.append(
                    element('strong', order.customer),
                    element('small', recordDescription(order)),
                    element('small', FULFILLMENT[order.fulfillment] + ' · ' + formatMoney(order.total_cents))
                );
                row.append(
                    label,
                    action('Ver pedido ' + order.code, () => void openDetail(order.id))
                );
                rows.append(row);
            }
        } catch (error) {
            if (id === listRequest) {
                orderStatus.textContent = 'Falha ao carregar pedidos.';
                showError(error);
            }
        }
    }

    function displayDetail(order) {
        currentOrder = order;
        const items = element('ul', undefined, 'order-detail-items');
        items.replaceChildren(...order.items.map(lineDetails));
        const history = element('ol', undefined, 'order-history');
        for (const entry of order.history) {
            const row = element('li');
            row.dataset.status = entry.status;
            const marker = element('span', undefined, 'order-history-marker');
            marker.append(icon(entry.action?.startsWith('test_') ? 'layers' : detailIcons[entry.status] || 'clock'));
            const description = element('div');
            const stamp = element('time', dateTime.format(new Date(entry.created_at)));
            stamp.dateTime = entry.created_at;
            description.append(
                element(
                    'strong',
                    {
                        test_created: 'Criado como teste',
                        test_classified: 'Classificado como teste',
                        test_deleted: 'Teste arquivado'
                    }[entry.action] || STATUS[entry.status]
                ),
                stamp,
                element('small', entry.actor || 'Sistema')
            );
            if (entry.reason) description.append(element('p', entry.reason, 'order-history-reason'));
            row.append(marker, description);
            history.append(row);
        }
        const identity = element('header', undefined, 'order-identity');
        const customer = element('div');
        const code = element('p', order.code, 'order-code');
        if (order.is_test) code.append(element('span', 'Teste', 'order-test-tag'));
        customer.append(code, element('h3', order.customer));
        const chip = element('span', undefined, 'order-status-chip');
        chip.dataset.status = order.status;
        chip.append(icon(detailIcons[order.status] || 'clock'), STATUS[order.status]);
        const context = element('dl', undefined, 'order-context');
        const created = new Date(order.created_at);
        for (const [label, value] of [
            ['Data', date.format(created)],
            ['Horário', time.format(created)],
            ['Modalidade', FULFILLMENT[order.fulfillment]],
            ['Pagamento', PAYMENT[order.payment]],
            ['Telefone', order.phone],
            ['Endereço', order.address],
            ['Referência WhatsApp', order.external_reference]
        ]) {
            if (!value) continue;
            const field = element('div');
            field.append(element('dt', label), element('dd', value));
            context.append(field);
        }
        identity.append(customer, chip, context);
        const products = element('section', undefined, 'order-detail-panel order-detail-products');
        products.append(
            element('h3', 'Itens registrados'),
            items.children.length ? items : element('p', 'Nenhum item registrado.', 'muted')
        );
        const finance = element('section', undefined, 'order-detail-panel order-detail-finance');
        finance.append(element('h3', 'Resumo financeiro'), orderAmounts(order));
        const timeline = element('section', undefined, 'order-detail-panel order-detail-history');
        timeline.append(
            element('h3', 'Histórico de status'),
            history.children.length ? history : element('p', 'Nenhuma alteração registrada.', 'muted')
        );
        const grid = element('div', undefined, 'order-detail-grid');
        grid.append(products, finance, timeline);
        content.replaceChildren(
            identity,
            ...(order.note ? [element('p', 'Observação do pedido · ' + order.note, 'order-note')] : []),
            grid
        );
        managementActions.replaceChildren();
        if (isOwner()) managementActions.append(testOrderAction(order));
        if (order.status === 'completed' && !order.is_test) {
            const invitation = action('Gerar convite para avaliação', async () => {
                invitation.disabled = true;
                showFeedback('', { target: detailError });
                try {
                    const { token } = await api.post('/admin/reviews/invitations/' + order.id);
                    if (!detail.open || currentOrder?.id !== order.id) return;
                    const link = new URL('/homologacao/', location.origin);
                    link.hash = new URLSearchParams({ convite: token }).toString();
                    const label = element('label', 'Copie e compartilhe em privado com o cliente');
                    const input = element('input');
                    input.readOnly = true;
                    input.value = link.href;
                    label.append(input);
                    invitation.after(label);
                    invitation.remove();
                    input.focus();
                    input.select();
                } catch (error) {
                    invitation.disabled = false;
                    if (detail.open && currentOrder?.id === order.id) {
                        if (error.status === 409) {
                            showFeedback('Este pedido já tem uma avaliação.', { target: detailError });
                        } else showError(error, detailError);
                    }
                }
            });
            managementActions.append(invitation);
        }
        transition.reset();
        const status = transition.elements.status;
        status.replaceChildren(...order.next_statuses.map((value) => new Option(STATUS[value], value)));
        transition.hidden = !order.next_statuses.length;
        management.hidden = transition.hidden && !managementActions.children.length;
        updateTransition();
        resetDialogBaseline(detail);
    }

    function openConfirmation(order, { mode, label, description, reason = '' }) {
        pendingOperation = { order, mode };
        confirmForm.reset();
        confirmForm.elements.reason.value = reason;
        byId('order-confirm-title').textContent = label;
        byId('order-confirm-description').textContent = description;
        byId('order-confirm-label').textContent = 'Confirmo a operação para ' + order.code;
        confirmSubmit.textContent = label;
        confirmSubmit.classList.toggle('module-danger', mode !== 'classify');
        confirmSubmit.classList.toggle('primary', mode === 'classify');
        showFeedback('', { target: confirmError });
        openDialog(confirmation);
    }

    function testOrderAction(order) {
        const archive = order.is_test;
        const label = archive ? 'Arquivar pedido de teste' : 'Classificar como teste';
        const options = element('div', undefined, 'test-order-controls');
        const trigger = action(label, () =>
            openConfirmation(order, {
                mode: archive ? 'archive' : 'classify',
                label,
                description: archive
                    ? 'O pedido sairá da operação. O código e o histórico serão preservados.'
                    : 'O pedido sairá dos indicadores comerciais e perderá o acesso a avaliações.'
            })
        );
        trigger.classList.toggle('module-danger', archive);
        options.append(trigger);
        return options;
    }

    confirmBack.addEventListener('click', () => requestDialogClose(confirmation));
    confirmForm.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (saving || !pendingOperation || pendingOperation.order !== currentOrder) return;
        const { order, mode } = pendingOperation;
        if (mode !== 'cancel' && !isOwner()) return;
        if (mode === 'cancel' && !order.next_statuses.includes('cancelled')) return;
        const reason = confirmForm.elements.reason;
        const confirmed = confirmForm.elements.confirmed.checked;
        if (!confirmed) return;
        if (!reason.value.trim()) {
            showFeedback('Informe a justificativa.', { target: confirmError });
            reason.focus();
            return;
        }
        const controls = [confirmSubmit, confirmBack, confirmClose, submit, detailClose];
        saving = true;
        for (const control of controls) control.disabled = true;
        showFeedback('', { target: confirmError });
        const path = ORDERS + '/' + order.id + '/test';
        const payload = { revision: order.revision, confirmed, reason: reason.value.trim() };
        try {
            if (mode === 'archive') {
                await api.post(path + '/delete', payload);
                confirmation.close();
                detail.close();
                showFeedback('Pedido de teste arquivado.', { success: true });
            } else {
                const cancelled = mode === 'cancel';
                const updated = cancelled
                    ? await api.patch(ORDERS + '/' + order.id + '/status', {
                          status: 'cancelled',
                          revision: order.revision,
                          reason: payload.reason
                      })
                    : await api.patch(path, payload);
                confirmation.close();
                if (!detail.open) return;
                displayDetail(updated);
                (managementActions.querySelector('button') || detailClose).focus();
                showFeedback(cancelled ? 'Pedido cancelado.' : 'Pedido classificado como teste.', {
                    target: detailError,
                    success: true
                });
            }
            await load();
        } catch (error) {
            if (error.status === 409) {
                confirmation.close();
                await openDetail(order.id);
                showError(error, detailError);
            } else showError(error, confirmError);
        } finally {
            saving = false;
            for (const control of controls) control.disabled = false;
        }
    });

    async function openDetail(id) {
        const request = ++detailRequest;
        currentOrder = undefined;
        content.replaceChildren(moduleLoading('Carregando pedido…'));
        management.hidden = true;
        transition.hidden = true;
        showFeedback('', { target: detailError });
        if (!detail.open) openDialog(detail);
        try {
            const order = await api.get(ORDERS + '/' + id);
            if (detail.open && request === detailRequest) displayDetail(order);
        } catch (error) {
            if (detail.open && request === detailRequest) {
                content.replaceChildren(
                    moduleState('Detalhes indisponíveis', null, {
                        label: 'Tentar novamente',
                        run: () => void openDetail(id)
                    })
                );
                showError(error, detailError);
            }
        }
    }

    const openEditor = setupOrderEditor({
        onExpired,
        isOwner,
        async onCreated(order) {
            await load();
            await openDetail(order.id);
        }
    });
    byId('order-new').addEventListener('click', openEditor);
    detail.addEventListener('close', () => {
        if (confirmation.open) confirmation.close();
        content.replaceChildren();
        currentOrder = undefined;
    });
    detail.addEventListener('cancel', (event) => {
        if (saving) event.preventDefault();
    });
    for (const [value, label] of Object.entries(STATUS)) filters.elements.status.add(new Option(label, value));
    filters.addEventListener('submit', (event) => {
        event.preventDefault();
        offset = 0;
        void load();
    });
    previous.addEventListener('click', () => {
        offset -= PAGE;
        void load();
    });
    next.addEventListener('click', () => {
        offset += PAGE;
        void load();
    });
    function updateTransition() {
        const cancelled = transition.elements.status.value === 'cancelled';
        transition.elements.reason.required = cancelled;
        submit.classList.toggle('module-danger', cancelled);
        submit.classList.toggle('primary', !cancelled);
        submit.textContent = cancelled ? 'Revisar cancelamento' : 'Atualizar status';
    }
    transition.elements.status.addEventListener('change', updateTransition);
    transition.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (saving || !currentOrder) return;
        const { id, revision } = currentOrder;
        const { status, reason } = Object.fromEntries(new FormData(transition));
        if (status === 'cancelled') {
            openConfirmation(currentOrder, {
                mode: 'cancel',
                label: 'Cancelar pedido',
                description: 'O pedido será encerrado como cancelado. A justificativa ficará no histórico.',
                reason
            });
            return;
        }
        showFeedback('', { target: detailError });
        saving = submit.disabled = detailClose.disabled = true;
        try {
            displayDetail(await api.patch(ORDERS + '/' + id + '/status', { status, revision, reason }));
            await load();
        } catch (error) {
            if (error.status === 409) await openDetail(id);
            showError(error, detailError);
        } finally {
            saving = submit.disabled = detailClose.disabled = false;
        }
    });

    function renderMetrics(data, unavailable) {
        const metrics = [
            ...(isOwner()
                ? [
                      [
                          'Faturamento operacional',
                          'wallet',
                          data ? formatMoney(data.revenue_cents) : '—',
                          'Por data de conclusão'
                      ],
                      ['Pedidos concluídos', 'circleCheck', data?.completed ?? '—', 'Concluídos no período'],
                      ['Pagamentos conciliados', 'wallet', '—', 'Conciliação indisponível'],
                      [
                          'Ticket médio',
                          'receipt',
                          data?.completed ? formatMoney(data.average_cents) : '—',
                          'Por pedido concluído'
                      ]
                  ]
                : []),
            ['Total de pedidos', 'bag', data?.total ?? '—', 'Registrados no período'],
            ['Pedidos cancelados', 'circleX', data?.counts.cancelled ?? '—', 'Registrados no período'],
            ['Pedidos pendentes', 'clock', data?.counts.pending ?? '—', 'Aguardando confirmação']
        ];
        byId('metrics').replaceChildren(
            ...metrics.map(([label, symbol, value, detail]) => {
                const card = element('article', undefined, 'panel metric');
                card.append(
                    icon(symbol),
                    element('h2', label),
                    element('strong', String(value)),
                    element('small', unavailable ? 'Indisponível' : detail)
                );
                return card;
            })
        );
        byId('overview-order-status').replaceChildren(
            ...Object.entries(STATUS).map(([key, label]) => {
                const row = element('div');
                const title = element('dt');
                if (STATUS_ICON[key]) title.append(icon(STATUS_ICON[key]));
                title.append(label);
                row.append(title, element('dd', String(data?.counts[key] ?? '—')));
                return row;
            })
        );
        byId('overview-recent').replaceChildren(
            ...(data?.recent.length
                ? data.recent.map((order) => element('li', recordDescription(order)))
                : [element('li', unavailable ? 'Pedidos indisponíveis.' : 'Nenhum pedido no período.')])
        );
        byId('overview-top-products').replaceChildren(
            ...(data?.top_products?.length
                ? data.top_products.map(({ name, quantity }) =>
                      element('li', `${name} · ${quantity} ${quantity === 1 ? 'unidade' : 'unidades'}`)
                  )
                : [element('li', unavailable ? 'Ranking indisponível.' : 'Nenhum item vendido no período.')])
        );
        periodStatus.textContent = data?.period
            ? shortDate(data.period.start) + ' a ' + shortDate(data.period.end) + ' · America/Fortaleza'
            : '';
        const reports = byId('report-charts');
        if (!reports.hidden) renderReports(reports, isOwner() ? data : null, STATUS, PAYMENT, FULFILLMENT);
    }

    async function loadOverview() {
        const id = ++metricsRequest;
        const selected = period.value;
        const query = new URLSearchParams({
            period: selected === 'custom' && !custom ? 'today' : selected,
            ...(selected === 'custom' && custom ? custom : {})
        });
        overviewStatus.textContent = 'Carregando indicadores…';
        const report = byId('report-charts');
        report.replaceChildren(...(report.hidden ? [] : [moduleLoading('Carregando relatório…')]));
        try {
            const data = await api.get(ORDERS + '/metrics?' + query);
            if (id !== metricsRequest) return;
            renderMetrics(data, false);
            overviewStatus.textContent =
                selected === 'custom' && !custom ? 'Indicadores de hoje. Selecione as datas para filtrar.' : '';
        } catch (error) {
            if (id !== metricsRequest) return;
            renderMetrics(null, true);
            overviewStatus.textContent = 'Falha ao carregar indicadores.';
            if (!report.hidden && error.status !== 401) {
                report.replaceChildren(
                    moduleState('Relatório indisponível', message(error), {
                        label: 'Tentar novamente',
                        run: () => void loadOverview()
                    })
                );
            } else showError(error);
        }
    }

    period.addEventListener('change', () => {
        periodDates.hidden = period.value !== 'custom';
        if (period.value !== 'custom') custom = null;
        void loadOverview();
    });
    periodDates.addEventListener('submit', (event) => {
        event.preventDefault();
        const { start, end } = Object.fromEntries(new FormData(periodDates));
        if (end < start) {
            periodStatus.textContent = 'A data final deve ser igual ou posterior à inicial.';
            periodDates.elements.end.focus();
            return;
        }
        custom = { start, end };
        void loadOverview();
    });

    return { load, loadOverview };
}
