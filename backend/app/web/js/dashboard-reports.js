import { element, icon } from './dashboard-ui.js';
import { moduleState } from './module-states.js';
import { formatMoney } from './money-field.js';

const percent = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1 });

function panel(title, caption) {
    const article = element('article', undefined, 'panel analytics-panel');
    article.append(element('h2', title));
    if (caption) article.append(element('p', caption, 'muted'));
    return article;
}

export function bars(entries, format = String) {
    const list = element('ul', undefined, 'analytics-bars');
    const maximum = Math.max(1, ...entries.map(([, value]) => value));
    for (const [name, value] of entries) {
        const row = element('li');
        const label = element('span', name);
        const meter = element('meter');
        meter.min = 0;
        meter.max = maximum;
        meter.value = value;
        meter.setAttribute('aria-label', name);
        meter.setAttribute('aria-valuetext', format(value));
        row.title = name + ' · ' + format(value);
        row.append(label, element('strong', format(value)), meter);
        list.append(row);
    }
    return list;
}

function barsPanel(title, rows, format, caption) {
    const article = panel(title, caption);
    article.append(rows.some(([, value]) => value > 0) ? bars(rows, format) : empty());
    return article;
}

function empty() {
    return element('p', 'Nenhum dado para este período.', 'analytics-empty muted');
}

export function shortDate(day) {
    return day.split('-').reverse().join('/');
}

const chartPainters = new WeakMap();
const axisNumber = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });

function series(
    title,
    rows,
    key,
    format,
    hasData,
    { columns = false, label = shortDate, caption, highlightPeak = false } = {}
) {
    const article = panel(title, caption);
    if (!hasData || !rows.length) {
        article.append(empty());
        return article;
    }

    const plot = element('div', undefined, 'report-plot');
    plot.classList.toggle('report-single-point', rows.length === 1);
    const axis = element('div', undefined, 'report-axis');
    axis.setAttribute('aria-hidden', 'true');
    const graph = element('canvas', undefined, 'analytics-line');
    graph.width = 840;
    graph.height = 220;
    graph.setAttribute('aria-hidden', 'true');
    const graphic = element('div', undefined, 'report-graphic');
    const tooltip = element('span', undefined, 'report-hover');
    tooltip.setAttribute('aria-hidden', 'true');
    graphic.append(graph, tooltip);
    const slider = element('input');
    slider.type = 'range';
    slider.min = 0;
    slider.max = rows.length - 1;
    slider.value = slider.max;
    const control = element('label', 'Ponto em destaque', 'report-chart-control');
    control.append(slider);
    const reading = element('output', undefined, 'report-reading');
    reading.setAttribute('aria-live', 'polite');
    const ctx = graph.getContext('2d');
    const max = Math.max(1, ...rows.map((row) => row[key]));
    const magnitude = 10 ** Math.floor(Math.log10(max));
    const interval =
        key === 'revenue_cents'
            ? (Math.ceil(max / ((3 * magnitude) / 2)) * magnitude) / 2
            : Math.max(1, Math.ceil(max / 3));
    const ceiling = interval * 3;
    for (const value of [ceiling, interval * 2, interval, 0]) {
        axis.append(
            element('span', key === 'revenue_cents' ? axisNumber.format(value / 100) : axisNumber.format(value))
        );
    }
    const cell = 816 / rows.length;
    const x = (index) => 12 + cell * (index + 0.5);
    const y = (value) => 211 - (202 * value) / ceiling;
    let selected = highlightPeak
        ? rows.reduce((best, row, index) => (row[key] > rows[best][key] ? index : best), 0)
        : rows.length - 1;
    function draw() {
        const style = getComputedStyle(article);
        const accent = style.getPropertyValue('--brand-ink').trim();
        const axes = style.getPropertyValue('--color-border-hover').trim();
        const surface = style.getPropertyValue('--color-surface').trim();
        if (!ctx || !accent) return;
        ctx.clearRect(0, 0, 840, 220);
        ctx.lineWidth = 1;
        ctx.strokeStyle = axes;
        for (const value of [ceiling, interval * 2, interval, 0]) {
            ctx.beginPath();
            ctx.moveTo(0, y(value));
            ctx.lineTo(840, y(value));
            ctx.stroke();
        }
        if (columns) {
            const bar = Math.min(54, cell * 0.63);
            rows.forEach((row, index) => {
                ctx.fillStyle = accent;
                ctx.globalAlpha = selected === index ? 1 : 0.67;
                ctx.fillRect(x(index) - bar / 2, y(row[key]), bar, 211 - y(row[key]));
            });
            ctx.globalAlpha = 1;
        } else if (rows.length > 1) {
            const trace = () =>
                rows.forEach((row, index) => {
                    if (index) ctx.lineTo(x(index), y(row[key]));
                    else ctx.moveTo(x(index), y(row[key]));
                });
            ctx.beginPath();
            trace();
            ctx.lineTo(x(rows.length - 1), 211);
            ctx.lineTo(x(0), 211);
            ctx.closePath();
            const wash = ctx.createLinearGradient(0, 9, 0, 211);
            wash.addColorStop(0, accent);
            wash.addColorStop(1, surface);
            ctx.globalAlpha = 0.22;
            ctx.fillStyle = wash;
            ctx.fill();
            ctx.globalAlpha = 1;
            ctx.beginPath();
            trace();
            ctx.lineWidth = 3;
            ctx.strokeStyle = accent;
            ctx.stroke();
        }
        ctx.beginPath();
        ctx.arc(x(selected), y(rows[selected][key]), columns ? 4 : 5, 0, Math.PI * 2);
        ctx.fillStyle = accent;
        ctx.fill();
    }
    function select(index) {
        selected = index;
        const row = rows[index];
        const value = label(row.date) + ' · ' + format(row[key]);
        slider.value = index;
        slider.setAttribute('aria-valuetext', value);
        reading.textContent = value;
        tooltip.textContent = value;
        tooltip.style.setProperty('--report-point', x(index) / 8.4 + '%');
        draw();
    }
    slider.addEventListener('input', () => select(Number(slider.value)));
    function pick(event) {
        const rect = graph.getBoundingClientRect();
        const position = (((event.clientX - rect.left) * 840) / rect.width - 12) / cell;
        const index = Math.max(0, Math.min(rows.length - 1, Math.floor(position)));
        if (index !== selected) select(index);
    }
    graph.addEventListener('pointerdown', pick);
    graph.addEventListener('pointermove', (event) => {
        if (event.pointerType === 'mouse') pick(event);
    });
    const dates = element('div', undefined, 'report-axis-labels');
    const marks = [...new Set([0, Math.floor(rows.length / 2), rows.length - 1])];
    dates.append(...marks.map((index) => element('span', label(rows[index].date))));
    plot.append(axis, graphic, dates);
    article.append(plot, reading);
    if (rows.length > 1) article.append(control);
    select(selected);
    chartPainters.set(article, draw);
    return article;
}

function statusChart(stats, labels) {
    const article = panel('Distribuição por status', 'Status atual dos pedidos registrados no período');
    article.classList.add('report-status-card');
    if (!stats.total) {
        article.append(empty());
        return article;
    }
    const ring = element('div', undefined, 'report-ring');
    ring.setAttribute('aria-hidden', 'true');
    const reading = element('span', String(stats.total));
    ring.append(reading, element('small', 'pedidos'));
    const legend = element('ul', undefined, 'report-status-list');
    const inactive = element('ul', undefined, 'report-status-list');
    let position = 0;
    const segments = Object.entries(labels).map(([key, name], index) => {
        const count = stats.counts[key] ?? 0;
        const ratio = count / stats.total;
        const color = 'var(--report-segment-' + index + ')';
        const start = position;
        position += ratio * 100;
        const item = element('li');
        const button = element('button', undefined, 'button');
        button.type = 'button';
        button.setAttribute('aria-pressed', 'false');
        const swatch = element('span', undefined, 'report-swatch');
        swatch.style.setProperty('--swatch', color);
        swatch.setAttribute('aria-hidden', 'true');
        button.append(swatch, element('span', name + ' · ' + count), element('strong', percent.format(ratio)));
        button.addEventListener('click', () => {
            const active = button.getAttribute('aria-pressed') === 'true';
            segments.forEach(({ control }) => control.setAttribute('aria-pressed', 'false'));
            button.setAttribute('aria-pressed', String(!active));
            paint(active ? null : index);
        });
        item.append(button);
        (count ? legend : inactive).append(item);
        return { color, start, end: position, control: button, count };
    });
    function paint(selected) {
        const wedges = segments.map(({ color, start, end }, index) => {
            const fill =
                selected === null || selected === index
                    ? color
                    : 'color-mix(in srgb, ' + color + ' 25%, var(--color-surface-elevated))';
            return fill + ' ' + start + '% ' + end + '%';
        });
        ring.style.setProperty('--report-ring', 'conic-gradient(' + wedges.join(',') + ')');
        reading.textContent = String(selected === null ? stats.total : segments[selected].count);
    }
    paint(null);
    article.append(ring, legend);
    if (inactive.children.length) {
        const disclosure = element('details', undefined, 'report-zero-status');
        const count = inactive.children.length;
        disclosure.append(
            element('summary', count === 1 ? '1 status sem pedidos' : count + ' status sem pedidos'),
            inactive
        );
        article.append(disclosure);
    }
    return article;
}

function paymentChart(rows) {
    const article = panel('Pagamento registrado', 'Participação entre pedidos com forma informada');
    const total = rows.reduce((sum, [, count]) => sum + count, 0);
    if (!total) {
        article.append(empty());
        return article;
    }
    const track = element('div', undefined, 'report-payment-track');
    track.setAttribute('aria-hidden', 'true');
    const legend = element('ul', undefined, 'report-payment-list');
    rows.forEach(([label, count], index) => {
        const color = 'var(--report-segment-' + [5, 2, 1, 3][index] + ')';
        if (count) {
            const segment = element('span');
            segment.style.setProperty('--segment-width', (count / total) * 100 + '%');
            segment.style.setProperty('--swatch', color);
            track.append(segment);
        }
        const item = element('li');
        const swatch = element('span', undefined, 'report-swatch');
        swatch.style.setProperty('--swatch', color);
        swatch.setAttribute('aria-hidden', 'true');
        item.append(swatch, element('span', label), element('strong', count + ' · ' + percent.format(count / total)));
        legend.append(item);
    });
    article.append(track, legend);
    return article;
}

function indicatorStrip(data) {
    const strip = element('dl', undefined, 'report-indicators');
    for (const [label, value, symbol] of [
        ['Faturamento operacional', formatMoney(data.revenue_cents), 'wallet'],
        ['Pedidos registrados', data.total, 'bag'],
        ['Concluídos', data.completed, 'circleCheck'],
        ['Ticket médio', data.completed ? formatMoney(data.average_cents) : '—', 'receipt']
    ]) {
        const item = element('div');
        const title = element('dt', label);
        title.append(icon(symbol));
        item.append(title, element('dd', String(value)));
        strip.append(item);
    }
    return strip;
}

function comparison(data) {
    const baseline = data.previous;
    const article = panel(
        'Comparação entre períodos',
        shortDate(baseline.start) + ' — ' + shortDate(baseline.end) + ' · mesmo número de dias'
    );
    const table = element('table', undefined, 'analytics-comparison');
    const headings = element('tr');
    for (const text of ['Indicador', 'Atual', 'Anterior']) {
        const header = element('th', text);
        header.scope = 'col';
        headings.append(header);
    }
    const thead = element('thead');
    thead.append(headings);
    const body = element('tbody');
    for (const [label, key, format] of [
        ['Registrados', 'total', String],
        ['Concluídos', 'completed', String],
        ['Faturamento', 'revenue_cents', formatMoney],
        ['Ticket médio', 'average_cents', formatMoney],
        ['Cancelamento', 'cancellation_rate', percent.format]
    ]) {
        const row = element('tr');
        const heading = element('th', label);
        heading.scope = 'row';
        row.append(
            heading,
            ...[data, baseline].map((period) =>
                element(
                    'td',
                    period[key] == null || (key === 'average_cents' && !period.completed) ? '—' : format(period[key])
                )
            )
        );
        body.append(row);
    }
    table.append(thead, body);
    article.append(table);
    return article;
}

function exportCSV(data, groups) {
    const csv = [
        ['grupo', 'referencia', 'quantidade', 'valor_centavos', 'taxa'],
        [
            'periodo',
            data.period.start + ' / ' + data.period.end + ' (' + data.period.timezone + ')',
            data.total,
            data.revenue_cents,
            data.cancellation_rate
        ],
        [
            'periodo_anterior',
            data.previous.start + ' / ' + data.previous.end,
            data.previous.total,
            data.previous.revenue_cents,
            data.previous.cancellation_rate
        ],
        ['ticket_medio', 'atual', data.completed, data.completed ? data.average_cents : null],
        [
            'ticket_medio',
            'anterior',
            data.previous.completed,
            data.previous.completed ? data.previous.average_cents : null
        ],
        ...data.daily.flatMap((row) => [
            ['registro_diario', row.date, row.orders],
            ['conclusao_diaria', row.date, row.completed, row.revenue_cents]
        ]),
        ...Object.entries(groups).flatMap(([group, rows]) => rows.map(([label, count]) => [group, label, count])),
        ...data.top_products.map((product) => [
            'ranking_quantidade',
            product.name,
            product.quantity,
            product.revenue_cents
        ]),
        ...data.top_product_revenue.map((product) => [
            'ranking_receita',
            product.name,
            product.quantity,
            product.revenue_cents
        ])
    ];
    const escapes = (value) => {
        const raw = String(value ?? '');
        const safe = typeof value === 'string' && /^[\s\u200B\uFEFF]*[=+@-]|^[\t\r\n]/.test(raw) ? "'" + raw : raw;
        return '"' + safe.replaceAll('"', '""') + '"';
    };
    const content = csv
        .map((row) => Array.from({ length: 5 }, (_, index) => escapes(row[index])).join(';'))
        .join('\r\n');
    const href = URL.createObjectURL(new Blob(['\uFEFF', content], { type: 'text/csv;charset=utf-8' }));
    const link = element('a');
    link.href = href;
    link.download = 'orbita-relatorio-' + data.period.start + '.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(href), 30000);
}

const reportThemes = new WeakMap();

export function stopReportPainting(container) {
    reportThemes.get(container)?.disconnect();
    reportThemes.delete(container);
}

export function renderReports(container, data, status, payment, fulfillment) {
    stopReportPainting(container);
    container.replaceChildren();
    if (!data?.daily || data.revenue_cents == null) return;
    const labeled = (labels, counts) => Object.entries(labels).map(([key, label]) => [label, counts[key] ?? 0]);
    const groups = {
        status: labeled(status, data.counts),
        pagamento_registrado: labeled(payment, data.payment),
        atendimento: labeled(fulfillment, data.fulfillment),
        hora_registro: Array.from({ length: 24 }, (_, hour) => [
            String(hour).padStart(2, '0') + 'h',
            data.hours[hour] ?? 0
        ])
    };
    const toolbar = element('div', undefined, 'analytics-toolbar');
    const summary = element('p', 'Faturamento por conclusão · Pedidos por registro', 'muted');
    const button = element('button', 'Exportar CSV', 'button');
    button.type = 'button';
    button.addEventListener('click', () => exportCSV(data, groups));
    toolbar.append(summary, button);
    const comparisonPanel = comparison(data);
    comparisonPanel.classList.add('report-comparison-card');
    container.append(toolbar, indicatorStrip(data));
    if (!data.total && !data.completed) {
        const state = moduleState('Nenhum dado para este período.');
        state.classList.add('report-period-empty');
        state.tabIndex = -1;
        container.append(state, comparisonPanel);
        return;
    }
    const rankedRevenue = data.top_product_revenue.map(({ name, revenue_cents }) => [name, revenue_cents]);
    const peak = groups.hora_registro.map(([date, orders]) => ({ date, orders }));
    const revenue = series(
        'Evolução do faturamento operacional',
        data.daily,
        'revenue_cents',
        formatMoney,
        data.completed,
        {
            caption: 'Receita em reais, por data de conclusão'
        }
    );
    const orders = series('Evolução dos pedidos registrados', data.daily, 'orders', String, data.total, {
        columns: true,
        caption: 'Pedidos por dia de registro'
    });
    const hourChart = series('Horários de maior movimento', peak, 'orders', String, data.total, {
        columns: true,
        label: (hour) => hour,
        highlightPeak: true,
        caption: 'Pedidos por hora local de registro'
    });
    hourChart.classList.add('report-hour-card');
    const ranking = barsPanel(
        'Produtos e combos mais vendidos',
        data.top_products.map(({ name, quantity }) => [name, quantity]),
        String,
        'Unidades dos pedidos concluídos.'
    );
    ranking.id = 'report-product-ranking';
    ranking.querySelector('h2').tabIndex = -1;
    const paymentPanel = paymentChart(groups.pagamento_registrado);
    const fulfillmentPanel = barsPanel(
        'Modalidade de atendimento',
        groups.atendimento,
        String,
        'Pedidos por modalidade de registro'
    );
    paymentPanel.classList.add('report-distribution-card');
    fulfillmentPanel.classList.add('report-distribution-card');
    container.append(
        revenue,
        orders,
        statusChart(data, status),
        paymentPanel,
        fulfillmentPanel,
        hourChart,
        comparisonPanel,
        ranking,
        barsPanel(
            'Itens com maior receita',
            rankedRevenue,
            formatMoney,
            'Após promoções, antes do desconto geral e da entrega.'
        )
    );
    const repaint = () => {
        for (const chart of [revenue, orders, hourChart]) chartPainters.get(chart)?.();
    };
    repaint();
    const observer = new MutationObserver(repaint);
    observer.observe(container.closest('[data-theme]'), { attributes: true, attributeFilter: ['data-theme'] });
    reportThemes.set(container, observer);
}
