import { api } from './api.js';
import { renderReports, shortDate } from './dashboard-reports.js';
import { FULFILLMENT, PAYMENT, STATUS } from './dashboard-orders.js';
import { byId, dateTime, element, icon, message, showFeedback } from './dashboard-ui.js';
import { formatMoney } from './money-field.js';

const count = new Intl.NumberFormat('pt-BR');
const dayLabel = (day) => day.slice(5).split('-').reverse().join('/');

function meter(value, maximum, label) {
    const bar = element('meter');
    bar.max = Math.max(1, maximum);
    bar.value = value;
    bar.setAttribute('aria-label', label);
    return bar;
}

function renderTrend(data) {
    const container = byId('overview-trend');
    if (!data?.total || !data.daily?.length) {
        container.replaceChildren(
            element('p', data ? 'Nenhum pedido registrado neste período.' : '—', 'overview-empty')
        );
        return;
    }
    const size = Math.ceil(data.daily.length / 7);
    const groups = [];
    for (let i = 0; i < data.daily.length; i += size) {
        const days = data.daily.slice(i, i + size);
        const start = dayLabel(days[0].date);
        const label = days.length === 1 ? start : start + '–' + dayLabel(days.at(-1).date);
        groups.push([label, days.reduce((total, day) => total + day.orders, 0)]);
    }
    const max = Math.max(...groups.map(([, value]) => value));
    const rows = element('ul', undefined, 'overview-trend-bars');
    for (const [label, value] of groups) {
        const row = element('li');
        row.append(element('span', label), meter(value, max, label), element('strong', count.format(value)));
        rows.append(row);
    }
    container.replaceChildren(rows);
}

function renderOperations(data, unavailable) {
    renderTrend(data);
    byId('overview-order-status').replaceChildren(
        ...Object.entries(STATUS).map(([key, label]) => {
            const row = element('div');
            const value = data?.counts[key];
            const number = element('dd', value == null ? '—' : count.format(value));
            row.dataset.status = key;
            row.append(element('dt', label), number);
            return row;
        })
    );
    byId('overview-recent').replaceChildren(
        ...(data?.recent.length
            ? data.recent.map((order) => {
                  const row = element('li');
                  const identity = element('div');
                  const created = element('time', dateTime.format(new Date(order.created_at)));
                  created.dateTime = order.created_at;
                  identity.append(element('strong', order.code), created);
                  row.append(identity, element('span', STATUS[order.status], 'overview-status-chip'));
                  row.dataset.status = order.status;
                  return row;
              })
            : [element('li', unavailable ? 'Pedidos indisponíveis.' : data ? 'Nenhum pedido no período.' : '—')])
    );
    byId('overview-top-products').replaceChildren(
        ...(data?.top_products?.length
            ? data.top_products.map(({ name, quantity }) =>
                  element('li', name + ' · ' + count.format(quantity) + (quantity === 1 ? ' unidade' : ' unidades'))
              )
            : [element('li', unavailable ? 'Ranking indisponível.' : 'Nenhum item vendido no período.')])
    );
}

function renderCards(container, cards, unavailable) {
    container.replaceChildren(
        ...cards.map(([label, symbol, value, detail], index) => {
            const card = element('article', undefined, 'panel metric');
            const heading = element('div', undefined, 'metric-heading');
            heading.append(icon(symbol), element('h2', label));
            if (index === 0) card.classList.add('metric-primary');
            card.append(
                heading,
                element('strong', String(value)),
                element('small', unavailable ? 'Indisponível' : detail)
            );
            return card;
        })
    );
}

export function setupOverview({ onExpired, isOwner }) {
    const period = byId('period');
    const periodDates = byId('period-dates');
    const periodStatus = byId('period-status');
    const status = byId('overview-status');
    const operations = byId('overview-operational');
    const reports = byId('report-charts');
    const reportMetrics = byId('report-metrics');
    let request = 0;
    let custom;

    function render(data, unavailable = false) {
        const registered = ['Total de pedidos', 'bag', data?.total ?? '—', 'Registrados no período'];
        const pending = ['Pedidos pendentes', 'clock', data?.counts.pending ?? '—', 'Aguardando confirmação'];
        const cancelled = ['Pedidos cancelados', 'circleX', data?.counts.cancelled ?? '—', 'Registrados no período'];
        const financial = isOwner()
            ? [
                  [
                      'Faturamento operacional',
                      'wallet',
                      data ? formatMoney(data.revenue_cents) : '—',
                      'Por data de conclusão'
                  ],
                  ['Pedidos concluídos', 'circleCheck', data?.completed ?? '—', 'Concluídos no período'],
                  [
                      'Ticket médio',
                      'receipt',
                      data?.completed ? formatMoney(data.average_cents) : '—',
                      'Por pedido concluído'
                  ]
              ]
            : [];

        if (!operations.hidden) {
            renderCards(byId('metrics'), [registered, ...(isOwner() ? financial : [pending, cancelled])], unavailable);
            renderOperations(data, unavailable);
        }
        if (!reports.hidden) {
            const [revenue, completed, average] = financial;
            renderCards(
                reportMetrics,
                [
                    revenue,
                    completed,
                    ['Pagamentos conciliados', 'wallet', '—', 'Conciliação indisponível'],
                    average,
                    registered,
                    cancelled,
                    pending
                ].filter(Boolean),
                unavailable
            );
            renderReports(reports, isOwner() ? data : null, STATUS, PAYMENT, FULFILLMENT);
        }
    }

    async function load() {
        const id = ++request;
        const selected = period.value;
        const query = new URLSearchParams({
            period: selected === 'custom' && !custom ? 'today' : selected,
            ...(selected === 'custom' && custom ? custom : {})
        });
        status.textContent = 'Carregando indicadores…';
        operations.setAttribute('aria-busy', 'true');
        reports.replaceChildren();
        if (operations.hidden || !byId('metrics').childElementCount) render(null);
        try {
            const data = await api.get('/admin/orders/metrics?' + query);
            if (id !== request) return;
            periodStatus.textContent = data?.period
                ? shortDate(data.period.start) + ' a ' + shortDate(data.period.end) + ' · America/Fortaleza'
                : '';
            render(data);
            status.textContent =
                selected === 'custom' && !custom ? 'Indicadores de hoje. Selecione as datas para filtrar.' : '';
        } catch (error) {
            if (id !== request) return;
            periodStatus.textContent = '';
            render(null, true);
            status.textContent = 'Falha ao carregar indicadores.';
            if (error.status === 401) onExpired();
            else showFeedback(message(error));
        } finally {
            if (id === request) operations.removeAttribute('aria-busy');
        }
    }

    period.addEventListener('change', () => {
        periodDates.hidden = period.value !== 'custom';
        if (period.value !== 'custom') custom = null;
        void load();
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
        void load();
    });
    return load;
}
