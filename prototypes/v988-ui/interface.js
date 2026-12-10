const $ = (selector) => document.querySelector(selector);
const sections = {
    relatorios: ['Relatórios', 'Acompanhe faturamento, pedidos e os padrões da operação.', 'chart'],
    avaliacoes: ['Avaliações', 'Acompanhe a satisfação dos clientes e o histórico de feedback.', 'star'],
    auditoria: ['Auditoria', 'Consulte as alterações administrativas em ordem cronológica.', 'audit'],
    categorias: ['Categorias', 'Consulte produtos e disponibilidade por categoria.', 'box']
};
const paymentTypes = ['Pix', 'Cartão', 'Dinheiro'];
const modes = ['Entrega', 'Retirada', 'Salão'];
const products = ['Decola Bacon', 'Eclipse', 'Missão Crocante', 'Anéis de Saturno', 'Lua Caramelizada'];
const statuses = ['Concluído', 'Em preparo', 'Cancelado'];
const weekdays = ['Qua.', 'Qui.', 'Sex.', 'Sáb.', 'Dom.', 'Seg.', 'Ter.'];
const orders = [];
const volumes = [31, 43, 38, 56, 47, 61, 52, 36, 54, 45, 77, 56, 83, 91];
for (const [day, volume] of volumes.entries()) {
    for (let index = 0; index < volume; index++) {
        orders.push({
            day,
            amount: 26 + ((day * 17 + index * 31) % 68),
            mode: modes[index % 7 < 4 ? 0 : index % 7 < 6 ? 1 : 2],
            payment: paymentTypes[index % 12 < 6 ? 0 : index % 12 < 11 ? 1 : 2],
            status: statuses[index % 13 < 10 ? 0 : index % 13 < 12 ? 1 : 2],
            hour: 17 + [0, 1, 2, 2, 3, 3, 4, 5, 3, 2, 4][(index + day) % 11],
            product: products[[0, 0, 1, 0, 2, 1, 3, 2, 1, 4, 0, 2, 3][(index + day) % 13]]
        });
    }
}
const reviews = [
    [8, 5, 'ORB-0891', 'Pedido chegou quente e no horário combinado.', 'Entrega'],
    [8, 5, 'ORB-0884', 'O Eclipse estava no ponto. Vou pedir de novo.', 'Retirada'],
    [7, 4, 'ORB-0873', 'Equipe atenciosa e retirada rápida.', 'Retirada'],
    [7, 5, 'ORB-0869', 'Sanduíche muito bom e embalagem bem cuidada.', 'Entrega'],
    [6, 3, 'ORB-0857', 'Gostei do lanche. A entrega demorou um pouco.', 'Entrega'],
    [6, 5, 'ORB-0844', 'Atendimento ágil no salão.', 'Salão'],
    [5, 2, 'ORB-0839', 'O pedido chegou com um item faltando.', 'Entrega'],
    [4, 5, 'ORB-0821', 'Pedido pronto quando cheguei.', 'Retirada'],
    [3, 5, 'ORB-0810', 'As batatas chegaram crocantes.', 'Entrega'],
    [1, 4, 'ORB-0783', 'Pedido bem embalado.', 'Retirada'],
    [0, 5, 'ORB-0770', 'Ótimo atendimento no salão.', 'Salão']
];
const audit = [
    [
        8,
        '20:41',
        'Disponibilidade alterada',
        'Operação de Catálogo',
        'Missão Crocante',
        'catalog.product.updated',
        'produto-demo-03'
    ],
    [8, '18:09', 'Pedido concluído', 'Operação de Pedidos', 'ORB-0891', 'order.completed', 'pedido-demo-09'],
    [
        7,
        '19:32',
        'Categoria revisada',
        'Comando Órbita',
        'Hambúrgueres',
        'catalog.category.updated',
        'categoria-demo-01'
    ],
    [7, '17:56', 'Avaliação recebida', 'Sistema de avaliações', 'ORB-0873', 'review.received', 'avaliacao-demo-03']
];
const categories = [
    [
        'Hambúrgueres',
        'box',
        [
            ['Decola Bacon', true],
            ['Eclipse', true],
            ['Missão Crocante', true]
        ]
    ],
    [
        'Entradas',
        'chart',
        [
            ['Anéis de Saturno', true],
            ['Batata Cheddar', false]
        ]
    ],
    ['Sobremesas', 'star', [['Lua Caramelizada', false]]]
];
const defaults = {
    relatorios: { period: 'current', mode: 'all', compare: true },
    avaliacoes: { period: 'current', stars: 'all', mode: 'all' }
};
const filters = structuredClone(defaults);
const titles = { current: '2 a 8 dez. 2026', previous: '25 nov. a 1 dez. 2026', empty: '9 a 15 dez. 2026' };
const dateLabel = (day) => (day ? day + ' dez. 2026' : '30 nov. 2026');
const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const number = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
const percent = (value) => number.format(value) + '%';
const icon = (name, symbol = '') => '<i class="icon i-' + name + '" aria-hidden="true">' + symbol + '</i>';
const sum = (rows) => rows.reduce((total, row) => total + row.amount, 0);
const panelHead = (name, description, extra = '') =>
    '<header class="panel-head"><div><h2>' +
    name +
    '</h2><p class="muted">' +
    description +
    '</p></div>' +
    extra +
    '</header>';
const layout = $('.layout');
const rail = $('.rail');
const toggle = $('#toggle');
const drawer = $('#drawer');
const filterDialog = $('#filters');
const content = $('#content');
const mobile = matchMedia('(max-width: 860px)');
const systemTheme = matchMedia('(prefers-color-scheme: light)');
const canvases = new Map();
const resizeCharts = new ResizeObserver((entries) => {
    for (const { target } of entries) canvases.get(target)?.();
});
let route;

function kpi(label, value, detail, symbol) {
    return (
        '<article class="panel kpi">' +
        icon(symbol) +
        '<h2>' +
        label +
        '</h2><strong>' +
        value +
        '</strong><p>' +
        detail +
        '</p></article>'
    );
}
function empty(symbol, label, text) {
    return (
        '<section class="panel empty">' +
        icon(symbol) +
        '<h2>' +
        label +
        '</h2><p class="muted">' +
        text +
        '</p><button class="button" type="button" data-reset>Limpar filtros</button></section>'
    );
}
function bars(rows, format = number.format, palette = 'var(--gold)') {
    const max = Math.max(1, ...rows.map(([, value]) => value));
    return (
        '<ul class="bars">' +
        rows
            .map(
                ([label, value]) =>
                    '<li><div class="bar-label"><span>' +
                    label +
                    '</span><strong>' +
                    format(value) +
                    '</strong></div>' +
                    '<div class="track" aria-hidden="true"><span style="--value:' +
                    (100 * value) / max +
                    '%;--series:' +
                    palette +
                    '"></span></div></li>'
            )
            .join('') +
        '</ul>'
    );
}
function counts(rows, field, keys) {
    return keys.map((key) => [key, rows.filter((row) => row[field] === key).length]);
}
function delta(current, previous) {
    if (!previous) return 'Sem base de comparação';
    const change = ((current - previous) * 100) / previous;
    return (
        '<span class="' +
        (change >= 0 ? 'positive' : 'negative') +
        '">' +
        (change > 0 ? '+' : '') +
        percent(change) +
        '</span> vs. período anterior'
    );
}
function chart(title, description, key, days, values, comparison, format) {
    const max = Math.max(1, ...values, ...comparison);
    const unit = key === 'revenue' ? 500 : 5;
    const ceiling = Math.ceil(max / (unit * 3)) * unit * 3;
    const axis = [ceiling, (ceiling * 2) / 3, ceiling / 3, 0];
    const axisFormat = (value) =>
        key === 'revenue' && value ? number.format(value / 1000) + ' mil' : number.format(value);
    const prior = comparison.length ? '<span><i class="dot" style="--series:var(--orange)"></i>Anterior</span>' : '';
    const markers = days
        .map((label, index) => {
            const current = 'Selecionado: ' + format(values[index]);
            const before = comparison.length ? '<br>Anterior: ' + format(comparison[index]) : '';
            return (
                '<button type="button" aria-label="' +
                label +
                '" aria-describedby="' +
                key +
                '-point-' +
                index +
                '" aria-pressed="false"><span class="tooltip" role="tooltip" id="' +
                key +
                '-point-' +
                index +
                '">' +
                '<strong>' +
                label +
                '</strong><br>' +
                current +
                before +
                '</span></button>'
            );
        })
        .join('');
    return (
        '<section class="panel">' +
        panelHead(
            title,
            description,
            '<div class="legend"><span><i class="dot"></i>Selecionado</span>' + prior + '</div>'
        ) +
        '<div class="plot"><div class="axis" aria-hidden="true">' +
        axis.map((value) => '<span>' + axisFormat(value) + '</span>').join('') +
        '</div><div class="graph"><canvas aria-hidden="true" data-series="' +
        key +
        '" data-values="' +
        values.join(',') +
        '" data-comparison="' +
        comparison.join(',') +
        '" data-ceiling="' +
        ceiling +
        '"></canvas>' +
        '<div class="plot-points" style="grid-template-columns:repeat(' +
        days.length +
        ',1fr)">' +
        markers +
        '</div><div class="plot-labels" aria-hidden="true" style="grid-template-columns:repeat(' +
        days.length +
        ',1fr)">' +
        weekdays.map((day) => '<span>' + day + '</span>').join('') +
        '</div></div></div></section>'
    );
}
function attachCharts() {
    for (const canvas of content.querySelectorAll('canvas')) {
        const values = canvas.dataset.values.split(',').map(Number);
        const comparison = canvas.dataset.comparison ? canvas.dataset.comparison.split(',').map(Number) : [];
        const ceiling = Number(canvas.dataset.ceiling);
        const draw = () => {
            const { width, height } = canvas.getBoundingClientRect();
            const ratio = window.devicePixelRatio || 1;
            canvas.width = Math.round(width * ratio);
            canvas.height = Math.round(height * ratio);
            const ctx = canvas.getContext('2d');
            ctx.scale(ratio, ratio);
            const colors = getComputedStyle(document.documentElement);
            const gold = colors.getPropertyValue('--gold');
            const orange = colors.getPropertyValue('--orange');
            const grid = colors.getPropertyValue('--grid');
            const top = 6;
            const base = height - 6;
            const cell = width / values.length;
            const y = (value) => base - (value * (base - top)) / ceiling;
            ctx.strokeStyle = grid;
            for (let index = 0; index <= 3; index++) {
                const line = y((ceiling * index) / 3);
                ctx.beginPath();
                ctx.moveTo(0, line);
                ctx.lineTo(width, line);
                ctx.stroke();
            }
            function series(data, color, dashed) {
                if (!data.length) return;
                if (canvas.dataset.series === 'count') {
                    ctx.fillStyle = color;
                    const barWidth = Math.min(24, cell / (comparison.length ? 3 : 2));
                    const offset = comparison.length ? (dashed ? -barWidth - 1 : 1) : -barWidth / 2;
                    data.forEach((value, index) =>
                        ctx.fillRect(cell * (index + 0.5) + offset, y(value), barWidth, base - y(value))
                    );
                    return;
                }
                const points = data.map((value, index) => [cell * (index + 0.5), y(value)]);
                ctx.beginPath();
                points.forEach(([x, position], index) => (index ? ctx.lineTo(x, position) : ctx.moveTo(x, position)));
                if (!dashed) {
                    ctx.save();
                    ctx.lineTo(points.at(-1)[0], base);
                    ctx.lineTo(points[0][0], base);
                    const gradient = ctx.createLinearGradient(0, top, 0, base);
                    gradient.addColorStop(0, color + '38');
                    gradient.addColorStop(1, color + '04');
                    ctx.fillStyle = gradient;
                    ctx.fill();
                    ctx.restore();
                    ctx.beginPath();
                    points.forEach(([x, position], index) =>
                        index ? ctx.lineTo(x, position) : ctx.moveTo(x, position)
                    );
                }
                ctx.lineWidth = 2;
                ctx.strokeStyle = color;
                ctx.setLineDash(dashed ? [4, 5] : []);
                ctx.stroke();
                if (!dashed) {
                    ctx.fillStyle = color;
                    for (const [x, position] of points) {
                        ctx.beginPath();
                        ctx.arc(x, position, 3, 0, Math.PI * 2);
                        ctx.fill();
                    }
                }
            }
            series(comparison, orange, true);
            series(values, gold, false);
        };
        canvases.set(canvas, draw);
        resizeCharts.observe(canvas);
    }
}
function donut(rows) {
    let position = 0;
    const total = rows.reduce((acc, [, value]) => acc + value, 0);
    const colors = ['var(--gold)', 'var(--green)', 'var(--orange)'];
    const segments = rows.map(([, value], index) => {
        const start = position;
        position += (value * 100) / total;
        return colors[index] + ' ' + start + '% ' + position + '%';
    });
    return (
        '<div class="donut" aria-hidden="true" style="--ring:conic-gradient(' +
        segments.join(',') +
        ')"><strong>' +
        number.format(total) +
        '<small>pedidos</small></strong></div><ul class="status-list">' +
        rows
            .map(
                ([label, value], index) =>
                    '<li><span><i class="dot" style="--series:' +
                    colors[index] +
                    '"></i>' +
                    label +
                    '</span><strong>' +
                    value +
                    ' · ' +
                    percent((value * 100) / total) +
                    '</strong></li>'
            )
            .join('') +
        '</ul>'
    );
}
function renderReports() {
    const { period, mode, compare } = filters.relatorios;
    const start = { current: 7, previous: 0, empty: 14 }[period];
    const scope = orders.filter((row) => mode === 'all' || row.mode === mode);
    const range = (first) => scope.filter(({ day }) => day >= first && day < first + 7);
    const current = range(start);
    if (!current.length)
        return empty(
            'chart',
            'Nenhum pedido neste período',
            'Escolha outro período ou limpe os filtros para consultar os indicadores.'
        );
    const previous = compare ? range(start - 7) : [];
    const revenue = (rows) => sum(rows.filter(({ status }) => status === 'Concluído'));
    const ticket = (rows) => revenue(rows) / (rows.filter(({ status }) => status === 'Concluído').length || 1);
    const daily = (first, format) =>
        Array.from({ length: 7 }, (_, index) => format(scope.filter(({ day }) => day === first + index)));
    const days =
        period === 'current'
            ? [2, 3, 4, 5, 6, 7, 8].map(dateLabel)
            : ['25 nov.', '26 nov.', '27 nov.', '28 nov.', '29 nov.', '30 nov.', '1 dez.'];
    const comparison = (format) => (previous.length ? daily(start - 7, format) : []);
    const detail = (currentValue, previousValue, fallback) => (compare ? delta(currentValue, previousValue) : fallback);
    const completed = current.filter(({ status }) => status === 'Concluído');
    const ranked = counts(completed, 'product', products).sort((a, b) => b[1] - a[1]);
    return (
        '<div class="grid kpis">' +
        kpi(
            'Faturamento',
            money.format(revenue(current)),
            detail(revenue(current), revenue(previous), 'Pedidos concluídos'),
            'chart'
        ) +
        kpi(
            'Pedidos',
            number.format(current.length),
            detail(current.length, previous.length, 'Todos os status'),
            'box'
        ) +
        kpi(
            'Ticket médio',
            money.format(ticket(current)),
            detail(ticket(current), ticket(previous), 'Por pedido concluído'),
            'chart'
        ) +
        '</div><div class="grid two">' +
        chart(
            'Evolução do faturamento',
            'Receita diária de pedidos concluídos',
            'revenue',
            days,
            daily(start, revenue),
            comparison(revenue),
            money.format
        ) +
        '<section class="panel">' +
        panelHead('Pedidos por status', 'Participação no período') +
        donut(counts(current, 'status', statuses)) +
        '</section></div><div class="grid two">' +
        chart(
            'Evolução dos pedidos',
            'Volume diário de pedidos registrados',
            'count',
            days,
            daily(start, (rows) => rows.length),
            comparison((rows) => rows.length),
            number.format
        ) +
        '<section class="panel">' +
        panelHead('Ranking de produtos', 'Itens em pedidos concluídos') +
        bars(ranked) +
        '</section></div><div class="grid report-breakdown"><section class="panel">' +
        panelHead('Horários de pico', 'Pedidos registrados · horário de Fortaleza') +
        bars(
            counts(current, 'hour', [17, 18, 19, 20, 21, 22]).map(([hour, count]) => [hour + 'h', count]),
            number.format,
            'var(--orange)'
        ) +
        '</section><section class="panel">' +
        panelHead('Formas de pagamento', 'Pedidos concluídos') +
        bars(counts(completed, 'payment', paymentTypes)) +
        '</section><section class="panel">' +
        panelHead('Modalidades de atendimento', 'Pedidos registrados') +
        bars(counts(current, 'mode', modes)) +
        '</section></div>'
    );
}
function renderReviews() {
    const { period, stars, mode } = filters.avaliacoes;
    const rows = reviews.filter(
        ([day, score, , , channel]) =>
            ((period === 'current' && day >= 2) || (period === 'previous' && day < 2)) &&
            (stars === 'all' || score === Number(stars)) &&
            (mode === 'all' || channel === mode)
    );
    if (!rows.length)
        return empty('star', 'Nenhuma avaliação encontrada', 'Ainda não há feedback que corresponda a esta seleção.');
    const mean = rows.reduce((acc, [, score]) => acc + score, 0) / rows.length;
    const positives = rows.filter(([, score]) => score >= 4).length;
    const neutrals = rows.filter(([, score]) => score === 3).length;
    const distribution = [5, 4, 3, 2, 1].map((star) => [
        star + (star === 1 ? ' estrela' : ' estrelas'),
        rows.filter(([, score]) => score === star).length
    ]);
    const history = rows
        .map(
            ([day, score, order, text, channel]) =>
                '<li><div class="review-meta"><strong>' +
                order +
                '</strong><span class="stars" role="img" aria-label="' +
                score +
                ' de 5 estrelas">' +
                '★'.repeat(score) +
                '☆'.repeat(5 - score) +
                '</span></div><p>' +
                text +
                '</p><p class="muted">' +
                dateLabel(day) +
                ' · ' +
                channel +
                '</p></li>'
        )
        .join('');
    return (
        '<div class="grid kpis">' +
        kpi('Nota média', number.format(mean) + ' / 5', 'Média das notas', 'star') +
        kpi('Avaliações', number.format(rows.length), 'Respostas recebidas', 'box') +
        kpi('Satisfação', percent((positives * 100) / rows.length), 'Notas de 4 a 5 estrelas', 'chart') +
        '</div><div class="grid two reviews"><section class="panel">' +
        panelHead('Distribuição por estrelas', 'Quantidade de avaliações por nota') +
        bars(distribution) +
        '</section><section class="panel review-summary"><h2>Sentimento</h2>' +
        [
            ['Positivas', positives, 'positive'],
            ['Neutras', neutrals, 'muted'],
            ['Negativas', rows.length - positives - neutrals, 'negative']
        ]
            .map(
                ([label, value, tone]) =>
                    '<div class="sentiment"><span class="' +
                    tone +
                    '">' +
                    label +
                    '</span><strong>' +
                    value +
                    '</strong></div>'
            )
            .join('') +
        '</section></div><section class="panel">' +
        panelHead('Histórico de avaliações', 'Mais recentes primeiro') +
        '<ul class="history">' +
        history +
        '</ul></section>'
    );
}
function renderAudit() {
    return [8, 7]
        .map(
            (day) =>
                '<section class="panel">' +
                panelHead(dateLabel(day), 'Horário de Fortaleza') +
                '<ol class="timeline">' +
                audit
                    .filter(([date]) => date === day)
                    .map(
                        ([, time, action, actor, resource, event, reference]) =>
                            '<li><p class="muted">' +
                            time +
                            '</p><h3>' +
                            action +
                            '</h3><p>' +
                            actor +
                            ' · ' +
                            resource +
                            '</p><details><summary>Referências técnicas</summary><div class="details-body muted">Evento <code>' +
                            event +
                            '</code><br>Recurso <code>' +
                            reference +
                            '</code></div></details></li>'
                    )
                    .join('') +
                '</ol></section>'
        )
        .join('');
}
function renderCategories() {
    return categories
        .map(([name, symbol, items], index) => {
            const active = items.filter(([, available]) => available).length;
            return (
                '<details class="panel category"' +
                (index === 0 ? ' open' : '') +
                '><summary><span class="category-icon">' +
                icon(symbol) +
                '</span><span><strong>' +
                name +
                '</strong><small>' +
                items.length +
                ' ' +
                (items.length === 1 ? 'item' : 'itens') +
                '</small></span><span class="muted">' +
                active +
                '/' +
                items.length +
                ' disponíveis</span></summary><div class="details-body"><ul class="status-list">' +
                items
                    .map(
                        ([product, available]) =>
                            '<li><span>' +
                            product +
                            '</span><span class="' +
                            (available ? 'positive' : 'negative') +
                            '">' +
                            (available ? 'Disponível' : 'Indisponível') +
                            '</span></li>'
                    )
                    .join('') +
                '</ul></div></details>'
            );
        })
        .join('');
}
const renderers = {
    relatorios: renderReports,
    avaliacoes: renderReviews,
    auditoria: renderAudit,
    categorias: renderCategories
};
function renderContent() {
    resizeCharts.disconnect();
    canvases.clear();
    const state = filters[route];
    $('#filter-open').hidden = !state;
    const labels = state ? [titles[state.period], state.mode === 'all' ? 'Todos os atendimentos' : state.mode] : [];
    if (state?.stars && state.stars !== 'all')
        labels.push(state.stars + (state.stars === '1' ? ' estrela' : ' estrelas'));
    if (state?.compare)
        labels.push(
            state.period === 'current' ? 'Comparação · ' + titles.previous : 'Comparação · sem dados anteriores'
        );
    $('#selection').replaceChildren(
        ...labels.map((label) => {
            const item = document.createElement('span');
            item.textContent = label;
            return item;
        })
    );
    content.innerHTML = renderers[route]();
    attachCharts();
}
function renderRoute(moveFocus) {
    const hash = location.hash.slice(1);
    const next = Object.hasOwn(sections, hash) ? hash : 'relatorios';
    if (next === route) return;
    route = next;
    const [name, description] = sections[route];
    $('#title').textContent = name;
    $('#crumb').textContent = name;
    $('#description').textContent = description;
    document.title = name + ' | Mission Control';
    for (const link of $('.nav').querySelectorAll('a')) {
        if (link.hash === '#' + route) link.setAttribute('aria-current', 'page');
        else link.removeAttribute('aria-current');
    }
    renderContent();
    if (moveFocus) $('#title').focus();
}
function updateToggle() {
    const expanded = mobile.matches ? drawer.open : !layout.classList.contains('collapsed');
    toggle.setAttribute('aria-expanded', String(expanded));
    toggle.setAttribute('aria-label', expanded ? 'Recolher menu' : 'Expandir menu');
    toggle.setAttribute('aria-controls', mobile.matches ? 'drawer' : 'menu');
}
function readTheme() {
    try {
        return localStorage.getItem('orbita-v988-qa-theme');
    } catch {
        return null;
    }
}
function setTheme(theme) {
    const dark = theme === 'dark';
    document.documentElement.dataset.theme = theme;
    $('#theme').innerHTML = icon('theme', dark ? '☼' : '☾');
    $('#theme').setAttribute('aria-label', dark ? 'Ativar tema claro' : 'Ativar tema escuro');
    for (const draw of canvases.values()) draw();
}
function usePreferredTheme() {
    setTheme(readTheme() || (systemTheme.matches ? 'light' : 'dark'));
}
function select(label, name, options, value) {
    return (
        '<label>' +
        label +
        '<select name="' +
        name +
        '">' +
        options
            .map(
                ([key, text]) =>
                    '<option value="' + key + '"' + (key === value ? ' selected' : '') + '>' + text + '</option>'
            )
            .join('') +
        '</select></label>'
    );
}
$('.nav').innerHTML = Object.entries(sections)
    .map(
        ([id, [name, , symbol]]) =>
            '<a href="#' +
            id +
            '" aria-label="' +
            name +
            '">' +
            icon(symbol) +
            '<span class="rail-label">' +
            name +
            '</span></a>'
    )
    .join('');
toggle.innerHTML = icon('menu');
$('#filter-open').innerHTML = icon('filter') + 'Filtros';
$('.skip').addEventListener('click', (event) => {
    event.preventDefault();
    $('#conteudo').focus();
});
$('.nav').addEventListener('click', (event) => {
    const link = event.target.closest('a');
    if (!link) return;
    if (drawer.open) drawer.close();
    if (link.hash.slice(1) === route) $('#title').focus();
});
toggle.addEventListener('click', () => {
    if (mobile.matches) {
        drawer.append(rail);
        drawer.showModal();
    } else layout.classList.toggle('collapsed');
    updateToggle();
});
drawer.addEventListener('close', () => {
    $('.rail-host').append(rail);
    updateToggle();
});
mobile.addEventListener('change', () => {
    if (!mobile.matches && drawer.open) drawer.close();
    updateToggle();
});
for (const dialog of document.querySelectorAll('dialog')) {
    dialog.addEventListener('click', (event) => {
        if (event.target.closest('[data-close]') || event.target === dialog) dialog.close();
    });
}
for (const button of document.querySelectorAll('[data-profile]')) {
    button.addEventListener('click', () => {
        if (drawer.open) {
            drawer.close();
            toggle.focus();
        }
        $('#profile').showModal();
    });
}
$('#theme').addEventListener('click', () => {
    const theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    setTheme(theme);
    try {
        localStorage.setItem('orbita-v988-qa-theme', theme);
    } catch {
        /* Mantém a preferência na página atual. */
    }
});
systemTheme.addEventListener('change', usePreferredTheme);
$('#filter-open').addEventListener('click', () => {
    const state = filters[route];
    $('#filter-fields').innerHTML =
        select('Período', 'period', Object.entries(titles), state.period) +
        select('Atendimento', 'mode', [['all', 'Todos'], ...modes.map((mode) => [mode, mode])], state.mode) +
        (route === 'avaliacoes'
            ? select(
                  'Nota',
                  'stars',
                  [
                      ['all', 'Todas'],
                      ...[5, 4, 3, 2, 1].map((star) => [String(star), star + (star === 1 ? ' estrela' : ' estrelas')])
                  ],
                  state.stars
              )
            : '<label><input type="checkbox" name="compare"' +
              (state.compare ? ' checked' : '') +
              '> Comparar com período anterior</label>');
    filterDialog.showModal();
});
$('#filter-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    Object.assign(filters[route], Object.fromEntries(data));
    if (route === 'relatorios') filters[route].compare = data.has('compare');
    filterDialog.close();
    renderContent();
});
content.addEventListener('click', (event) => {
    if (event.target.closest('[data-reset]')) {
        filters[route] = { ...defaults[route] };
        renderContent();
        $('#filter-open').focus();
    }
    const point = event.target.closest('.plot-points button');
    if (point) {
        delete point.dataset.dismissed;
        const pressed = point.getAttribute('aria-pressed') === 'true';
        for (const other of content.querySelectorAll('.plot-points [aria-pressed="true"]'))
            other.setAttribute('aria-pressed', 'false');
        point.setAttribute('aria-pressed', String(!pressed));
    }
});
content.addEventListener('keydown', (event) => {
    const point = event.target.closest('.plot-points button');
    if (point && event.key === 'Escape') {
        point.setAttribute('aria-pressed', 'false');
        point.dataset.dismissed = '';
    }
});
content.addEventListener('focusout', (event) => {
    if (event.target.matches('.plot-points button')) delete event.target.dataset.dismissed;
});
window.addEventListener('hashchange', () => renderRoute(true));
updateToggle();
usePreferredTheme();
renderRoute(false);
