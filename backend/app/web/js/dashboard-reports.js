import { element } from './dashboard-ui.js';
import { formatMoney } from './money-field.js';

const palette = ['#c79845', '#778bb0', '#72a597', '#ae8199', '#9e946e', '#657e92', '#b77969'];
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

function series(title, rows, key, format, hasData) {
    const article = panel(title);
    if (!hasData) {
        article.append(empty());
        return article;
    }

    const graph = element('canvas', undefined, 'analytics-line');
    graph.width = 640;
    graph.height = 200;
    graph.setAttribute('aria-hidden', 'true');
    const slider = element('input');
    slider.type = 'range';
    slider.min = 0;
    slider.max = rows.length - 1;
    slider.value = slider.max;
    const label = element('label', 'Dia em destaque');
    label.append(slider);
    const reading = element('output');
    reading.setAttribute('aria-live', 'polite');
    const ctx = graph.getContext('2d');
    const max = Math.max(1, ...rows.map((row) => row[key]));
    const x = (index) => (rows.length === 1 ? 320 : 18 + (604 * index) / (rows.length - 1));
    const y = (value) => 180 - (156 * value) / max;
    function draw(index) {
        const row = rows[index];
        slider.value = index;
        reading.textContent = shortDate(row.date) + ' · ' + format(row[key]);
        ctx.clearRect(0, 0, 640, 200);
        ctx.lineWidth = 1;
        ctx.strokeStyle = '#8886';
        for (const line of [24, 76, 128, 180]) {
            ctx.beginPath();
            ctx.moveTo(18, line);
            ctx.lineTo(622, line);
            ctx.stroke();
        }
        ctx.beginPath();
        ctx.strokeStyle = '#b78635';
        ctx.lineWidth = 3;
        rows.forEach((entry, i) => {
            if (i) ctx.lineTo(x(i), y(entry[key]));
            else ctx.moveTo(x(i), y(entry[key]));
        });
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x(index), y(row[key]), 7, 0, 2 * Math.PI);
        ctx.fillStyle = palette[0];
        ctx.fill();
    }
    slider.addEventListener('input', () => draw(Number(slider.value)));
    graph.addEventListener('pointermove', (event) => {
        const index = Math.round((((event.offsetX / graph.clientWidth) * 640 - 18) / 604) * (rows.length - 1));
        draw(Math.max(0, Math.min(rows.length - 1, index)));
    });
    draw(rows.length - 1);
    const dates = element('p', shortDate(rows[0].date) + ' — ' + shortDate(rows.at(-1).date), 'muted');
    article.append(graph, dates, reading);
    if (rows.length > 1) article.append(label);
    return article;
}

function statusChart(stats, labels) {
    const article = panel('Distribuição por status', 'Status atual dos pedidos registrados no período');
    if (!stats.total) {
        article.append(empty());
        return article;
    }
    const graph = element('canvas', undefined, 'analytics-donut');
    graph.width = graph.height = 192;
    graph.setAttribute('aria-hidden', 'true');
    const ctx = graph.getContext('2d');
    const legend = element('ul', undefined, 'analytics-legend');
    const output = element('output', stats.total + ' pedidos');
    const segments = Object.entries(labels);
    function draw(selected) {
        ctx.clearRect(0, 0, 192, 192);
        let angle = -Math.PI / 2;
        segments.forEach(([key], index) => {
            const end = angle + (2 * Math.PI * stats.counts[key]) / stats.total;
            ctx.beginPath();
            ctx.strokeStyle = palette[index];
            ctx.globalAlpha = selected === undefined || selected === index ? 1 : 0.22;
            ctx.lineWidth = 28;
            ctx.arc(96, 96, 68, angle, end);
            ctx.stroke();
            angle = end;
        });
        output.textContent =
            selected === undefined
                ? stats.total + ' pedidos'
                : labels[segments[selected][0]] +
                  ' · ' +
                  percent.format(stats.counts[segments[selected][0]] / stats.total);
    }
    segments.forEach(([key, name], index) => {
        const item = element('li');
        const button = element('button', name + ' · ' + stats.counts[key], 'button');
        button.type = 'button';
        button.title = percent.format(stats.counts[key] / stats.total) + ' dos pedidos';
        button.setAttribute('aria-pressed', 'false');
        button.addEventListener('click', () => {
            const active = button.getAttribute('aria-pressed') === 'true';
            for (const peer of legend.querySelectorAll('button')) peer.setAttribute('aria-pressed', 'false');
            button.setAttribute('aria-pressed', String(!active));
            draw(active ? undefined : index);
        });
        item.append(button);
        legend.append(item);
    });
    draw();
    article.append(graph, output, legend);
    return article;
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

export function renderReports(container, data, status, payment, fulfillment) {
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
    const button = element('button', 'Exportar CSV', 'button');
    button.type = 'button';
    button.addEventListener('click', () => exportCSV(data, groups));
    toolbar.append(button);
    const rankedRevenue = data.top_product_revenue.map(({ name, revenue_cents }) => [name, revenue_cents]);
    container.append(
        toolbar,
        series('Evolução do faturamento operacional', data.daily, 'revenue_cents', formatMoney, data.completed),
        series('Evolução dos pedidos registrados', data.daily, 'orders', String, data.total),
        comparison(data),
        statusChart(data, status),
        barsPanel(
            'Produtos e combos mais vendidos',
            data.top_products.map(({ name, quantity }) => [name, quantity])
        ),
        barsPanel(
            'Itens com maior receita',
            rankedRevenue,
            formatMoney,
            'Valores dos itens após promoções, antes do desconto geral e da entrega.'
        ),
        barsPanel(
            'Horários de maior movimento',
            groups.hora_registro.filter(([, count]) => count > 0),
            String,
            'Pelo horário local de registro'
        ),
        barsPanel('Pagamento registrado', groups.pagamento_registrado),
        barsPanel('Modalidade de atendimento', groups.atendimento)
    );
}
