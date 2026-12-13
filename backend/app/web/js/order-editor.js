import { setupItemPicker } from './order-item-picker.js';
import { openDialog } from './modal.js';
import { api, ApiError } from './api.js';
import { action, field, selectField } from './catalog-library.js';
import { byId, element, message, showFeedback } from './dashboard-ui.js';
import { bindInteger } from './form-controls.js';
import { bindMoney, formatMoney, MAX_CATALOG_CENTS, readMoney, setMoney } from './money-field.js';

export const ORDERS = '/admin/orders';
const dialog = byId('order-editor');
const form = byId('order-form');
const lines = byId('order-lines');
const total = byId('order-quote-output');
const liveTotal = byId('order-live-total');
const save = byId('order-save');
const quote = byId('order-quote');
export function orderAmounts(order) {
    const summary = element('dl', undefined, 'order-amounts');
    for (const [label, value] of [
        ['Subtotal', order.subtotal_cents],
        ['Taxa', order.delivery_cents],
        ['Desconto', order.discount_cents],
        ['Total', order.total_cents]
    ]) {
        const row = element('div', undefined, label === 'Total' ? 'order-grand-total' : undefined);
        row.append(element('dt', label), element('dd', formatMoney(value)));
        summary.append(row);
    }
    return summary;
}

function choiceGroups(container, record, preset) {
    const readers = [];
    for (const [source, groups] of Object.entries(record.groups)) {
        for (const [index, group] of groups.entries()) {
            if (!group.active) continue;
            const groupField = element('fieldset', undefined, 'catalog-editor-fields order-options');
            groupField.append(element('legend', group.name));
            const available = group.options.filter((option) => option.active);
            if (
                preset?.variation &&
                preset.variant_group === group.name &&
                available.some((option) => option.name === preset.variation) &&
                group.kind === 'variation'
            ) {
                groupField.append(element('p', preset.variation + ' · incluído no combo', 'muted'));
                preset = undefined;
                container.append(groupField);
                continue;
            }
            if (group.maximum === 1) {
                const { control, wrapper } = selectField([
                    ['', group.minimum ? 'Selecione uma opção' : 'Sem seleção'],
                    ...available.map((option) => [option.name, optionLabel(option)])
                ]);
                control.required = group.minimum > 0;
                groupField.append(field('Opção de ' + group.name, wrapper));
                readers.push(() => ({ source, group: index, options: control.value ? [control.value] : [] }));
            } else {
                groupField.append(element('small', `Selecione de ${group.minimum} a ${group.maximum}`, 'muted'));
                const controls = available.map((option) => {
                    const input = element('input');
                    input.type = 'checkbox';
                    input.value = option.name;
                    const label = element('label', undefined, 'form-choice');
                    label.classList.add('order-choice');
                    label.append(
                        input,
                        element('span', option.name),
                        element(
                            'strong',
                            option.surcharge_cents ? '+' + formatMoney(option.surcharge_cents) : 'Incluído'
                        )
                    );
                    groupField.append(label);
                    return input;
                });
                const validate = () => {
                    const selected = controls.filter((control) => control.checked).length;
                    for (const control of controls) control.disabled = !control.checked && selected >= group.maximum;
                    controls[0]?.setCustomValidity(
                        selected < group.minimum
                            ? `Selecione pelo menos ${group.minimum} opção(ões) em ${group.name}.`
                            : ''
                    );
                };
                groupField.addEventListener('input', validate);
                validate();
                readers.push(() => ({
                    source,
                    group: index,
                    options: controls.filter((c) => c.checked).map((c) => c.value)
                }));
            }
            container.append(groupField);
        }
    }
    return () => readers.map((read) => read()).filter(({ options }) => options.length);
}

function optionLabel(option) {
    return option.name + (option.surcharge_cents ? ' · +' + formatMoney(option.surcharge_cents) : '');
}

function comboControls(wrapper, combo, invalidate) {
    const readers = [];
    for (const [index, option] of combo.fixed.entries()) {
        const block = element('fieldset', undefined, 'catalog-editor-fields form-stack');
        block.append(element('legend', `${option.quantity} × ${option.product.name}`));
        const selections = choiceGroups(block, option.product, option);
        readers.push(() => ({ group: -1, option: index, selections: selections() }));
        wrapper.append(block);
    }
    for (const [index, group] of combo.groups.entries()) {
        const block = element('fieldset', undefined, 'catalog-editor-fields form-stack');
        block.append(element('legend', group.name));
        const { control, wrapper: select } = selectField([
            ['', 'Selecione uma opção'],
            ...group.options.flatMap((option, offset) =>
                option.product?.available ? [[String(offset), `${option.quantity} × ${option.product.name}`]] : []
            )
        ]);
        control.required = true;
        const nested = element('div', undefined, 'form-stack');
        let selections = () => [];
        control.addEventListener('change', () => {
            nested.replaceChildren();
            const chosen = group.options[control.value];
            selections = chosen ? choiceGroups(nested, chosen.product, chosen) : () => [];
            invalidate();
        });
        block.append(field('Componente de ' + group.name, select), nested);
        wrapper.append(block);
        readers.push(() => ({ group: index, option: Number(control.value), selections: selections() }));
    }
    return () => readers.map((read) => read());
}

function lineCard(record, invalidate) {
    const block = element('fieldset', undefined, 'catalog-editor-fields form-stack order-line');
    block.append(element('legend', record.name));
    const note = element('input');
    note.maxLength = 600;
    const quantity = element('input');
    quantity.inputMode = 'numeric';
    quantity.dataset.min = '1';
    quantity.dataset.max = '99';
    quantity.required = true;
    quantity.value = '1';
    const number = element('div', undefined, 'integer-field');
    const label = element('label', 'Quantidade');
    label.dataset.integerLabel = '';
    number.append(label, quantity);
    bindInteger(quantity);
    const fields = element('div', undefined, 'order-line-fields');
    const price = element('div', undefined, 'order-base-price');
    price.append(element('small', 'Preço base unitário'), element('strong', formatMoney(record.price_cents)));
    fields.append(price, number, field('Observação do item', note));
    block.append(fields);
    const readOptions =
        record.kind === 'combo' ? comboControls(block, record, invalidate) : choiceGroups(block, record);
    block.append(
        action('Remover ' + record.name, () => {
            block.remove();
            invalidate();
        })
    );
    block.readOrderLine = () => ({
        kind: record.kind,
        catalog_id: record.id,
        revision: record.revision,
        quantity: Number(quantity.value),
        note: note.value,
        [record.kind === 'combo' ? 'components' : 'selections']: readOptions()
    });
    return block;
}

export function setupOrderEditor({ isOwner, onExpired, onCreated }) {
    const f = form.elements;
    const errorBox = byId('order-editor-error');
    const close = byId('order-editor-close');
    bindMoney(f.delivery_cents, { max: MAX_CATALOG_CENTS });
    bindMoney(f.discount_cents, { max: MAX_CATALOG_CENTS });
    let quoteToken;
    let idempotencyKey;
    let locked = false;
    let registering = false;
    let generation = 0;
    let automaticQuote;

    function invalidate() {
        quoteToken = null;
        save.disabled = true;
        total.replaceChildren();
        liveTotal.hidden = true;
    }

    function changed() {
        invalidate();
        clearTimeout(automaticQuote);
        automaticQuote = setTimeout(() => {
            if (dialog.open && lines.children.length) void operate(false, { automatic: true });
        }, 400);
    }

    function errorFeedback(error) {
        if (error instanceof ApiError && error.status === 401) onExpired();
        else showFeedback(error instanceof ApiError ? message(error) : error.message, { target: errorBox });
    }

    function updateDeliveryConfirmation() {
        const needsConfirmation = !f.delivery_cents.disabled && f.delivery_cents.value === formatMoney(0);
        const confirmation = f.free_delivery_confirmed;
        confirmation.checked = false;
        confirmation.required = needsConfirmation;
        confirmation.disabled = byId('order-free-field').hidden = !needsConfirmation;
    }

    function updateFulfillment() {
        const delivery = f.fulfillment.value === 'delivery';
        byId('order-address').hidden = byId('order-delivery-field').hidden = !delivery;
        f.address.required = delivery;
        f.address.disabled = f.delivery_cents.disabled = !delivery;
        updateDeliveryConfirmation();
    }

    function orderInput() {
        const items = Array.from(lines.children, (line) => line.readOrderLine());
        if (!items.length) throw new Error('Adicione ao menos um item.');
        return {
            fulfillment: f.fulfillment.value,
            lines: items,
            free_delivery_confirmed: f.free_delivery_confirmed.checked,
            delivery_cents: f.delivery_cents.disabled ? 0 : readMoney(f.delivery_cents),
            discount_cents: f.discount_cents.disabled ? 0 : readMoney(f.discount_cents)
        };
    }

    function setBusy(busy) {
        locked = busy;
        quote.disabled = busy;
        close.disabled = busy && registering;
        save.disabled = busy || !quoteToken;
    }

    async function operate(register, { automatic = false } = {}) {
        if (locked || (register && !quoteToken)) return;
        if (automatic) {
            if (
                [...lines.querySelectorAll('input, select'), f.delivery_cents, f.free_delivery_confirmed, f.discount_cents].some(
                    (control) => !control.validity.valid
                )
            )
                return;
        } else if (!form.reportValidity()) return;
        clearTimeout(automaticQuote);
        showFeedback('', { target: errorBox });
        registering = register;
        setBusy(true);
        const current = generation;
        const revision = new FormData(form);
        try {
            const data = orderInput();
            if (register) {
                const result = await api.post(ORDERS, {
                    ...data,
                    idempotency_key: idempotencyKey,
                    quote_token: quoteToken,
                    customer: revision.get('customer'),
                    phone: revision.get('phone')?.trim() || null,
                    address: revision.get('address')?.trim() || null,
                    payment: revision.get('payment'),
                    is_test: revision.has('is_test'),
                    note: revision.get('note'),
                    external_reference: revision.get('external_reference')?.trim() || null
                });
                dialog.close();
                await onCreated(result);
            } else {
                const result = await api.post(ORDERS + '/quote', data);
                if (current !== generation || !dialog.open || !lines.children.length) return;
                if (JSON.stringify(orderInput()) !== JSON.stringify(data)) {
                    changed();
                    return;
                }
                quoteToken = result.quote_token;
                const items = element('ul', undefined, 'order-quote-items');
                for (const item of result.items) {
                    const row = element('li', undefined, 'order-price-row');
                    const name = `${item.quantity} × ${item.name}${item.promotion_id ? ' · promoção aplicada' : ''}`;
                    row.append(element('span', name), element('strong', formatMoney(item.line_cents)));
                    items.append(row);
                }
                total.replaceChildren(element('h3', 'Resumo financeiro'), items, orderAmounts(result));
                liveTotal.textContent = 'Total ' + formatMoney(result.total_cents);
                liveTotal.hidden = false;
            }
        } catch (error) {
            if (current === generation && dialog.open) {
                if (error.status === 409) invalidate();
                if (register && error.status === 409) {
                    showFeedback('Confira se o pedido já foi registrado e revise a cotação antes de tentar novamente.', {
                        target: errorBox
                    });
                } else errorFeedback(error);
            }
        } finally {
            if (current === generation) setBusy(false);
        }
    }

    const picker = setupItemPicker(byId('order-item-picker'), ORDERS + '/catalog', {
        onExpired,
        onAdd(item) {
            if (lines.children.length >= 30) {
                showFeedback('O pedido comporta até 30 itens diferentes.', { target: errorBox });
                return;
            }
            const line = lineCard(item, changed);
            lines.append(line);
            line.querySelector('input:not([type="checkbox"]), select, button').focus();
            changed();
        }
    });
    f.fulfillment.addEventListener('change', () => {
        updateFulfillment();
        changed();
    });
    lines.addEventListener('input', changed);
    f.delivery_cents.addEventListener('input', updateDeliveryConfirmation);
    f.delivery_cents.addEventListener('input', changed);
    f.free_delivery_confirmed.addEventListener('change', changed);
    f.discount_cents.addEventListener('input', changed);
    dialog.addEventListener('cancel', (event) => {
        if (registering && locked) event.preventDefault();
    });
    dialog.addEventListener('close', () => clearTimeout(automaticQuote));
    quote.addEventListener('click', () => void operate(false));
    form.addEventListener('submit', (event) => {
        event.preventDefault();
        void operate(true);
    });

    return () => {
        generation++;
        registering = false;
        setBusy(false);
        form.reset();
        lines.replaceChildren();
        invalidate();
        showFeedback('', { target: errorBox });
        setMoney(f.delivery_cents, 0);
        setMoney(f.discount_cents, 0);
        f.is_test.disabled = byId('order-test-field').hidden = !isOwner();
        f.discount_cents.disabled = byId('order-discount-field').hidden = !isOwner();
        updateFulfillment();
        idempotencyKey = crypto.randomUUID();
        openDialog(dialog);
        void picker.load();
    };
}
