import { ApiError } from './api.js';

export const byId = (id) => document.getElementById(id);

export function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
}

// ÍCONES LINEARES DO PAINEL

const ICONS = Object.freeze({
    trophy: 'M7 4h10v7a5 5 0 0 1-10 0V4zm0 2H3v2a4 4 0 0 0 4 4m10-6h4v2a4 4 0 0 1-4 4m-5 4v4m-4 0h8',
    burger: 'M4 9a8 6 0 0 1 16 0H4zm0 4h16M4 17h16v1a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM9 6h.1m5-1h.1',
    drink: 'M5 9h14l-2 12H7L5 9zm-1 0h16m-8 0 2-5 4-2',
    fries: 'M5 10h14l-2 11H7L5 10zm2 0V4h3v6m1 0V2h3v8m1 0V5h3v5',
    dessert: 'M7 12h10l-5 10-5-10zm0 0a5 5 0 1 1 10 0M9 16l5 2',
    home: 'M3.5 10.5 12 3l8.5 7.5M5.5 9v11a1 1 0 0 0 1 1H10v-6h4v6h3.5a1 1 0 0 0 1-1V9',
    dashboard: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    bag: 'M4 7h16l1 14H3L4 7zm4 2V6a4 4 0 0 1 8 0v3',
    package: 'M3 7l9-4 9 4v10l-9 4-9-4V7zm0 0l9 4 9-4m-9 4v10M7.5 5l9 4',
    packageCheck: 'M3 7l9-4 9 4v4M3 7v10l9 4m-9-14 9 4 9-4m-9 4v10M7.5 5l9 4m-2 8 2.5 2.5L22 14',
    packageX: 'M3 7l9-4 9 4v4M3 7v10l9 4m-9-14 9 4 9-4m-9 4v10M7.5 5l9 4m-1 5 6 6m0-6-6 6',
    bars: 'M4 4v16h16M8 16v-4m5 4V8m5 8v-6',
    trend: 'M4 4v16h16M8 15l4-4 3 2 5-6',
    team: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-4M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0zm4-4a4 4 0 0 1 0 8',
    star: 'M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-2.9-5.6 2.9 1.1-6.2L3 9.6l6.2-.9L12 3z',
    settings: 'M4 6h16M4 12h16M4 18h16M8 3v6m8 0v6m-6 0v6',
    calendar: 'M3 5h18v16H3zM3 9h18M7 3v4m10-4v4M7 13h2m3 0h2m3 0h1M7 17h2m3 0h2',
    search: 'M20 20l-4.6-4.6M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13',
    wallet: 'M20 9V7a2 2 0 0 0-2-2H6a3 3 0 0 0 0 6h14m0 6v2H6a3 3 0 0 1-3-3V8m18 3h-5a3 3 0 0 0 0 6h5zm-5 3h.1',
    receipt: 'M5 3l2 2 2-2 3 2 3-2 2 2 2-2v18l-2-2-2 2-3-2-3 2-2-2-2 2V3zm4 6h6m-6 4h6m-6 4h3',
    clock: 'M12 8v4l3 2m6-2a9 9 0 1 1-18 0 9 9 0 0 1 18 0z',
    preparing: 'M4 11h16a8 8 0 0 1-16 0zm2 10h12M8 7c-2-2 2-2 0-4m4 4c-2-2 2-2 0-4m4 4c-2-2 2-2 0-4',
    circleCheck: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zM8 12l3 3 5-6',
    circleX: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zM9 9l6 6m0-6-6 6',
    layers: 'M12 3l9 5-9 5-9-5 9-5zm-9 9 9 5 9-5m-18 4 9 5 9-5',
    logout: 'M10 17l5-5-5-5m5 5H3m11-8h5a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-5',
    sidebar: 'M3 5h18v14H3zM9 5v14m7-10-3 3 3 3',
    menu: 'M4 6h16M4 12h16M4 18h16',
    plus: 'M5 12h14m-7-7v14',
    minus: 'M5 12h14',
    sun: 'M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0zM12 2v2m0 16v2M2 12h2m16 0h2M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2',
    moon: 'M20.5 15a8.5 8.5 0 0 1-11.5-11.5A9 9 0 1 0 20.5 15z',
    account: 'M15.5 8a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0zM5 20v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2',
    refresh: 'M20 11a8 8 0 0 0-14-5L3 9m0-5v5h5m-4 4a8 8 0 0 0 14 5l3-3m0 5v-5h-5',
    lock: 'M7 10h10a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2zm1 0V7a4 4 0 0 1 8 0v3m-4 5v2',
    store: 'M4 11v9h16v-9M3 8l2-4h14l2 4v2a2 2 0 0 1-4 0 2 2 0 0 1-5 0 2 2 0 0 1-5 0 2 2 0 0 1-4 0V8zm6 12v-5h6v5'
});

export function icon(name) {
    const namespace = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(namespace, 'svg');
    const shape = document.createElementNS(namespace, 'path');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.dataset.icon = name;
    shape.setAttribute('d', ICONS[name]);
    svg.append(shape);
    return svg;
}

export function renderDashboardIcons() {
    for (const placeholder of document.querySelectorAll('[data-icon-placeholder]')) {
        placeholder.replaceWith(icon(placeholder.dataset.iconPlaceholder));
    }
}

export function message(error) {
    if (!(error instanceof ApiError)) return 'Não foi possível concluir a operação. Tente novamente.';
    const reference = error.requestId ? ` Referência: ${error.requestId}` : '';
    return error.message + reference;
}

export const dateTime = new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'America/Fortaleza'
});

export function showFeedback(text, { target = byId('feedback'), success = false } = {}) {
    target.textContent = text;
    target.hidden = !text;
    target.toggleAttribute('data-success', success);
}
