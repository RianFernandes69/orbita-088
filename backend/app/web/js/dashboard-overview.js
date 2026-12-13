import { moduleLoading, moduleState } from './module-states.js';
import { api } from './api.js';
import { renderReports, shortDate, stopReportPainting } from './dashboard-reports.js';
import { FULFILLMENT, orderStatusBadge, PAYMENT, STATUS } from './dashboard-orders.js';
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
    const daysWithOrders = data.daily.filter(({ orders }) => orders > 0);
    if (daysWithOrders.length === 1) {
        const [day] = daysWithOrders;
        const single = element('div', undefined, 'overview-single-day');
        const date = element('time', dayLabel(day.date));
        date.dateTime = day.date;
        single.append(
            icon('bars'),
            element('strong', count.format(day.orders)),
            element('span', day.orders === 1 ? 'pedido registrado' : 'pedidos registrados'),
            date
        );
        container.replaceChildren(single);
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
        ...Object.keys(STATUS).map((key) => {
            const row = element('div');
            const value = data?.counts[key];
            const number = element('dd', value == null ? '—' : count.format(value));
            row.dataset.status = key;
            const title = element('dt');
            title.append(orderStatusBadge(key));
            row.append(title, number);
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
                  row.append(identity, orderStatusBadge(order.status));
                  row.dataset.status = order.status;
                  return row;
              })
            : [
                  element(
                      'li',
                      unavailable ? 'Pedidos indisponíveis.' : data ? 'Nenhum pedido no período.' : '—',
                      'overview-empty muted'
                  )
              ])
    );
    const ranked = data?.top_products?.slice(0, 3) ?? [];
    const list = byId('overview-top-products');
    const empty = byId('overview-ranking-empty');
    empty.hidden = ranked.length > 0;
    empty.textContent = unavailable ? 'Ranking indisponível.' : 'As primeiras vendas concluídas aparecerão aqui.';
    list.replaceChildren(
        ...ranked.map(({ name, quantity, revenue_cents }, index) => {
            const item = element('li');
            const position = element('span', String(index + 1), 'ranking-position');
            position.setAttribute('aria-hidden', 'true');
            const title = element('strong', name, 'ranking-product');
            const units = element('span', count.format(quantity) + ' un.', 'ranking-units');
            const bar = meter(quantity, ranked[0].quantity, name);
            bar.setAttribute('aria-hidden', 'true');
            item.append(position, title, units, bar);
            if (Number.isInteger(revenue_cents))
                item.append(element('small', formatMoney(revenue_cents), 'ranking-revenue'));
            return item;
        })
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
    let request = 0;
    let pending;
    let custom;
    let invalidDates = false;
    let showRanking = false;

    byId('overview-ranking-link').addEventListener('click', (event) => {
        if (!event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) showRanking = true;
    });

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
            renderReports(reports, isOwner() ? data : null, STATUS, PAYMENT, FULFILLMENT);
            if (showRanking) {
                const target = reports.querySelector('#report-product-ranking h2, .report-period-empty');
                if (target) {
                    showRanking = false;
                    target.focus();
                }
            }
        }
    }

    async function load() {
        const id = ++request;
        if (reports.hidden) showRanking = false;
        const selected = period.value;
        const query = new URLSearchParams({
            period: selected === 'custom' && !custom ? 'today' : selected,
            ...(selected === 'custom' && custom ? custom : {})
        });
        status.textContent = operations.hidden ? '' : 'Carregando indicadores…';
        status.classList.toggle('rc-loading', !operations.hidden);
        operations.setAttribute('aria-busy', 'true');
        stopReportPainting(reports);
        reports.replaceChildren(...(reports.hidden ? [] : [moduleLoading('Carregando relatório…')]));
        if (!operations.hidden && !byId('metrics').childElementCount) render(null);
        try {
            const endpoint = '/admin/orders/metrics?' + query;
            if (pending?.endpoint !== endpoint) {
                pending?.controller.abort();
                const controller = new AbortController();
                pending = { endpoint, controller, result: api.get(endpoint, { signal: controller.signal }) };
            }
            const data = await pending.result;
            if (id !== request) return;
            if (!invalidDates) {
                periodStatus.textContent = data?.period
                    ? shortDate(data.period.start) + ' a ' + shortDate(data.period.end) + ' · America/Fortaleza'
                    : '';
            }
            render(data);
            status.textContent =
                selected === 'custom' && !custom ? 'Indicadores de hoje. Selecione as datas para filtrar.' : '';
        } catch (error) {
            if (id !== request) return;
            if (!invalidDates) periodStatus.textContent = '';
            render(null, true);
            status.textContent = operations.hidden && error.status !== 401 ? '' : 'Falha ao carregar indicadores.';
            if (error.status === 401) onExpired();
            else if (!reports.hidden) {
                reports.replaceChildren(
                    moduleState('Relatório indisponível', message(error), {
                        label: 'Tentar novamente',
                        run: () => void load()
                    })
                );
            } else showFeedback(message(error));
        } finally {
            if (id === request) {
                pending = undefined;
                operations.removeAttribute('aria-busy');
                status.classList.remove('rc-loading');
            }
        }
    }

    period.addEventListener('change', () => {
        invalidDates = false;
        periodDates.hidden = period.value !== 'custom';
        if (period.value !== 'custom') custom = null;
        void load();
    });
    periodDates.addEventListener('submit', (event) => {
        event.preventDefault();
        const { start, end } = Object.fromEntries(new FormData(periodDates));
        invalidDates = end < start;
        if (invalidDates) {
            periodStatus.textContent = 'A data final deve ser igual ou posterior à inicial.';
            periodDates.elements.end.focus();
            return;
        }
        custom = { start, end };
        void load();
    });
    return load;
}
