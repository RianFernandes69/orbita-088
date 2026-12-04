// CAMPOS MONETÁRIOS · BRL EM CENTAVOS

export const MAX_CATALOG_CENTS = 9_999_999;

const fields = new WeakMap();
const digits = (text) => text.replace(/\D/g, '');
const prefix = 'R$ ';
const formatted = /^R\$ (\d{1,3}(?:\.\d{3})*),(\d{2})$/;

export function formatMoney(cents) {
    if (!Number.isSafeInteger(cents) || cents < 0) throw new RangeError('Use centavos inteiros não negativos.');
    const value = String(cents).padStart(3, '0');
    const whole = value.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return `${prefix}${whole},${value.slice(-2)}`;
}

function pasteCents(text) {
    const value = text.trim().replace(/^R\$\s*/, '');
    const brl = /^(\d+|\d{1,3}(?:\.\d{3})+)(?:,(\d{1,2}))?$/.exec(value);
    const decimal = /^(\d+)\.(\d{1,2})$/.exec(value);
    const parts = brl || decimal;
    return parts ? Number(digits(parts[1]) + (parts[2] || '').padEnd(2, '0')) : NaN;
}

function inRange(state, cents) {
    return Number.isSafeInteger(cents) && cents >= state.min && cents <= state.max;
}

function write(field, cents, right = 0) {
    const state = fields.get(field);
    state.value = cents == null ? '' : formatMoney(cents);
    field.value = state.value;
    field.setCustomValidity(cents == null || inRange(state, cents) ? '' : state.error);
    let cursor = field.value.length;
    while (cursor > prefix.length && right > 0) {
        if (/\d/.test(field.value[--cursor])) right--;
    }
    field.setSelectionRange(cursor, cursor);
}

function replace(field, cents, right = 0) {
    const state = fields.get(field);
    if (cents !== null && !inRange(state, cents)) {
        field.value = state.value;
        field.setCustomValidity(state.error);
        return;
    }
    write(field, cents, right);
    field.dispatchEvent(new Event('input', { bubbles: true }));
}

function edit(field, event) {
    const { inputType: type, data } = event;
    if (!event.cancelable || !/^(insert|delete)/.test(type)) return;
    event.preventDefault();
    const inserting = type.startsWith('insert');
    if (inserting && (type !== 'insertText' || !/^\d+$/.test(data ?? ''))) return;

    const from = field.selectionStart;
    const to = field.selectionEnd;
    let left = digits(field.value.slice(0, from));
    let right = digits(field.value.slice(to));
    if (!inserting && from === to) {
        if (type.endsWith('Backward')) left = type === 'deleteContentBackward' ? left.slice(0, -1) : '';
        if (type.endsWith('Forward')) right = type === 'deleteContentForward' ? right.slice(1) : '';
    }
    const number = left + (inserting ? data : '') + right;
    replace(field, number && (inserting || Number(number) !== 0) ? Number(number) : null, right.length);
}

export function bindMoney(field, { min = 0, max } = {}) {
    if (fields.has(field)) return;
    if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max) || min < 0 || max < min) {
        throw new RangeError('Configure limites válidos em centavos.');
    }
    fields.set(field, {
        min,
        max,
        value: '',
        error: `Informe um valor entre ${formatMoney(min)} e ${formatMoney(max)}.`
    });
    field.addEventListener('beforeinput', (event) => edit(field, event));
    field.addEventListener('paste', (event) => {
        event.preventDefault();
        const cents = pasteCents(event.clipboardData?.getData('text/plain') ?? '');
        if (!Number.isNaN(cents)) replace(field, cents);
    });
    field.addEventListener('drop', (event) => event.preventDefault());
    field.addEventListener('input', (event) => {
        const state = fields.get(field);
        if (field.value === state.value) return;
        // Alguns teclados móveis não permitem cancelar beforeinput.
        const value = field.value;
        if (!value) return write(field, null);
        const deletable = event.inputType?.startsWith('delete') && /^[R$\d., ]+$/.test(value);
        const cents = formatted.test(value) || /^\d+$/.test(value) || deletable ? Number(digits(value)) : NaN;
        if (inRange(state, cents)) {
            write(field, cents, digits(value.slice(field.selectionEnd)).length);
        } else {
            field.value = state.value;
            if (!Number.isNaN(cents)) field.setCustomValidity(state.error);
        }
    });
}

export function setMoney(field, cents) {
    write(field, cents);
}

export function readMoney(field) {
    const state = fields.get(field);
    const cents = Number(digits(field.value));
    if (!inRange(state, cents) || !formatted.test(field.value) || field.value !== formatMoney(cents)) {
        throw new Error(state.error);
    }
    return cents;
}
