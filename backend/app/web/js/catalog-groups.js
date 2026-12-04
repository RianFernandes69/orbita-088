import { bindInteger, setInteger } from './form-controls.js';
import { byId } from './dashboard-ui.js';
import { bindMoney, MAX_CATALOG_CENTS, readMoney, setMoney } from './money-field.js';

// PREÇOS E GRUPOS DE OPÇÕES

const groupHost = byId('catalog-groups');
const field = (node, name) => node.querySelector(`[data-field="${name}"]`);
const clone = (name) => byId(`catalog-${name}-template`).content.firstElementChild.cloneNode(true);

function addOption(host, values = { name: '', surcharge_cents: 0, active: true }) {
    const node = clone('option');
    field(node, 'name').value = values.name;
    const price = field(node, 'price');
    bindMoney(price, { max: MAX_CATALOG_CENTS });
    setMoney(price, values.surcharge_cents);
    field(node, 'active').checked = values.active;
    node.querySelector('button').addEventListener('click', () => {
        node.remove();
        host.closest('.catalog-group').querySelector('[data-action="option"]').focus();
    });
    host.append(node);
    return node;
}

export function addGroup(values = { name: '', kind: 'variation', minimum: 1, maximum: 1, active: true, options: [] }) {
    const node = clone('group');
    for (const name of ['name', 'kind']) field(node, name).value = values[name];
    for (const name of ['minimum', 'maximum']) {
        const input = field(node, name);
        bindInteger(input);
        setInteger(input, values[name]);
    }
    field(node, 'active').checked = values.active;
    const host = node.querySelector('.catalog-options');
    for (const option of values.options) addOption(host, option);
    node.querySelector('[data-action="option"]').addEventListener('click', () => {
        if (host.children.length < 60) field(addOption(host), 'name').focus();
    });
    node.querySelector('[data-action="remove"]').addEventListener('click', () => {
        node.remove();
        byId('catalog-add-group').focus();
    });
    groupHost.append(node);
    return node;
}

export function loadGroups(groups) {
    groupHost.replaceChildren();
    for (const group of groups) addGroup(group);
}

export function readGroups() {
    return Array.from(groupHost.children, (node) => {
        const group = {
            name: field(node, 'name').value.trim(),
            kind: field(node, 'kind').value,
            minimum: Number(field(node, 'minimum').value),
            maximum: Number(field(node, 'maximum').value),
            active: field(node, 'active').checked,
            options: Array.from(node.querySelectorAll('.catalog-option'), (option) => ({
                name: field(option, 'name').value.trim(),
                surcharge_cents: readMoney(field(option, 'price')),
                active: field(option, 'active').checked
            }))
        };
        if (!group.name || group.options.some((option) => !option.name)) {
            throw new Error('Informe um nome para cada grupo e opção.');
        }
        if (new Set(group.options.map(({ name }) => name.toLocaleLowerCase('pt-BR'))).size !== group.options.length) {
            throw new Error(`O grupo ${group.name} tem opções com o mesmo nome.`);
        }
        if (
            group.minimum > group.maximum ||
            group.maximum > group.options.length ||
            (group.active && group.minimum > group.options.filter((option) => option.active).length)
        ) {
            throw new Error(`Confira os limites e as opções disponíveis do grupo ${group.name}.`);
        }
        return group;
    });
}

byId('catalog-add-group').addEventListener('click', () => {
    if (groupHost.children.length < 12) {
        const group = addGroup();
        addOption(group.querySelector('.catalog-options'));
        field(group, 'name').focus();
    }
});
