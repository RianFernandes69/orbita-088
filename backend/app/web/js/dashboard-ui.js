import { ApiError } from './api.js';

export const byId = (id) => document.getElementById(id);

export function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
}

export function icon(path) {
    const namespace = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(namespace, 'svg');
    const shape = document.createElementNS(namespace, 'path');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    shape.setAttribute('d', path);
    svg.append(shape);
    return svg;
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
