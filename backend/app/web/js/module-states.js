import { element } from './dashboard-ui.js';

export function moduleLoading(label) {
    const node = element('div', undefined, 'module-loading');
    node.setAttribute('role', 'status');
    node.append(element('span', label));
    const skeleton = element('span', undefined, 'module-skeleton');
    skeleton.setAttribute('aria-hidden', 'true');
    node.append(skeleton);
    return node;
}

export function moduleState(title, detail, action) {
    const node = element('div', undefined, 'module-state');
    node.append(element('strong', title));
    if (detail) node.append(element('p', detail, 'muted'));
    if (action) {
        const button = element('button', action.label, 'button');
        button.type = 'button';
        button.addEventListener('click', action.run);
        node.append(button);
    }
    return node;
}
