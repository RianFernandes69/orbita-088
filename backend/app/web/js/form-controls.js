import { element, icon } from './dashboard-ui.js';

// CAMPOS INTEIROS COM LIMITES

const controls = new WeakMap();
let nextId = 1;

function stepButton(label, direction) {
    const button = element('button', undefined, 'button');
    button.type = 'button';
    button.tabIndex = -1;
    button.setAttribute('aria-label', `${direction < 0 ? 'Diminuir' : 'Aumentar'} ${label}`);
    button.append(icon(direction < 0 ? 'minus' : 'plus'));
    return button;
}

export function bindInteger(field) {
    if (controls.has(field)) return;
    const min = Number(field.dataset.min);
    const max = Number(field.dataset.max);
    if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max) || min < 0 || max < min) {
        throw new RangeError('Configure os limites do campo inteiro.');
    }
    const label = field.parentElement.querySelector('[data-integer-label]');
    field.id ||= `integer-field-${nextId++}`;
    label.htmlFor = field.id;
    field.setAttribute('role', 'spinbutton');
    field.setAttribute('aria-valuemin', String(min));
    field.setAttribute('aria-valuemax', String(max));

    const decrease = stepButton(label.textContent.trim(), -1);
    const increase = stepButton(label.textContent.trim(), 1);
    const wrapper = element('div', undefined, 'integer-control');
    field.before(wrapper);
    wrapper.append(decrease, field, increase);

    let previous = field.value;

    function sync() {
        if (/\D/.test(field.value)) field.value = previous;
        else previous = field.value;
        const raw = field.value;
        const value = Number(raw);
        const valid = /^\d+$/.test(raw) && Number.isSafeInteger(value) && value >= min && value <= max;
        field.setCustomValidity(raw && !valid ? `Informe um número inteiro entre ${min} e ${max}.` : '');
        if (valid) field.setAttribute('aria-valuenow', String(value));
        else field.removeAttribute('aria-valuenow');
        decrease.disabled = field.matches(':disabled') || (valid && value === min);
        increase.disabled = field.matches(':disabled') || (valid && value === max);
    }

    function step(direction) {
        const value = field.value ? Number(field.value) : NaN;
        field.value = String(Math.min(max, Math.max(min, Number.isFinite(value) ? value + direction : min)));
        field.dispatchEvent(new Event('input', { bubbles: true }));
        field.dispatchEvent(new Event('change', { bubbles: true }));
        field.focus();
    }

    decrease.addEventListener('click', () => step(-1));
    increase.addEventListener('click', () => step(1));
    field.addEventListener('keydown', (event) => {
        if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
        event.preventDefault();
        step(event.key === 'ArrowUp' ? 1 : -1);
    });
    field.addEventListener('beforeinput', (event) => {
        if (event.cancelable && event.inputType.startsWith('insert') && event.data !== null && /\D/.test(event.data)) {
            event.preventDefault();
        }
    });
    field.addEventListener('paste', (event) => {
        const text = event.clipboardData?.getData('text/plain') ?? '';
        if (!/^\d+$/.test(text)) event.preventDefault();
    });
    field.addEventListener('input', sync);
    controls.set(field, sync);
    sync();
}

export function setInteger(field, value) {
    field.value = String(value);
    controls.get(field)();
}
