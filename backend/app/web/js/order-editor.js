import { openDialog, requestDialogClose } from './modal.js';
import { api, ApiError } from './api.js';
import { action, field, selectField, setThumbnail, thumbnail } from './catalog-library.js';
import { byId, element, message, showFeedback } from './dashboard-ui.js';
import { bindInteger } from './form-controls.js';
import { bindMoney, formatMoney, MAX_CATALOG_CENTS, readMoney, setMoney } from './money-field.js';

export const ORDERS = '/admin/orders';
const dialog = byId('order-editor');
const form = byId('order-form');
const lines = byId('order-lines');
const total = byId('order-quote-output');
const save = byId('order-save');
const quote = byId('order-quote');
const kind = byId('order-kind');
const query = byId('order-product-query');
const product = byId('order-catalog-option');
const productPhoto = thumbnail();
product.closest('.select-field').after(productPhoto);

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
                    label.append(input, element('span', optionLabel(option)));
                    groupField.append(label);
                    return input;
                });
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
    block.append(element('legend', record.name + ' · base ' + formatMoney(record.price_cents)));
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
    const fields = element('div', undefined, 'catalog-fields-row');
    fields.append(number, field('Observação do item', note));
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
    const add = byId('order-add-line');
    const catalogStatus = byId('order-catalog-status');
    bindMoney(f.delivery_cents, { max: MAX_CATALOG_CENTS });
    bindMoney(f.discount_cents, { max: MAX_CATALOG_CENTS });
    let catalog = [];
    let catalogRequest = 0;
    let quoteToken;
    let idempotencyKey;
    let locked = false;
    let automaticQuote;

    function invalidate() {
        quoteToken = null;
        save.disabled = true;
        total.replaceChildren();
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

    async function search() {
        const id = ++catalogRequest;
        const searchValue = query.value.trim();
        catalog = [];
        setThumbnail(productPhoto, null);
        product.replaceChildren(new Option('Carregando…', ''));
        add.disabled = true;
        catalogStatus.textContent = '';
        try {
            const params = new URLSearchParams({ kind: kind.value, q: searchValue, limit: 40 });
            const result = await api.get(ORDERS + '/catalog?' + params);
            if (id !== catalogRequest) return;
            catalog = result.items;
            product.replaceChildren(
                new Option('Selecione um item', ''),
                ...catalog.map((item, index) => {
                    const option = new Option(item.name + ' · ' + formatMoney(item.price_cents), String(index));
                    option.disabled =
                        item.kind === 'combo' &&
                        (item.fixed.some(({ product }) => !product?.available) ||
                            item.groups.some((group) => !group.options.some(({ product }) => product?.available)));
                    return option;
                })
            );
            catalogStatus.textContent =
                result.total === 0
                    ? 'Nenhum item encontrado.'
                    : result.total > catalog.length
                      ? 'Mostrando os primeiros 40 resultados. Refine a busca pelo nome.'
                      : '';
        } catch (error) {
            if (id !== catalogRequest) return;
            product.replaceChildren(new Option('Catálogo indisponível', ''));
            errorFeedback(error);
        }
    }

    function updateFulfillment() {
        const delivery = f.fulfillment.value === 'delivery';
        byId('order-address').hidden = byId('order-delivery-field').hidden = !delivery;
        f.address.required = delivery;
        f.address.disabled = f.delivery_cents.disabled = !delivery;
    }

    function orderInput() {
        const items = Array.from(lines.children, (line) => line.readOrderLine());
        if (!items.length) throw new Error('Adicione ao menos um item.');
        return {
            fulfillment: f.fulfillment.value,
            lines: items,
            delivery_cents: f.delivery_cents.disabled ? 0 : readMoney(f.delivery_cents),
            discount_cents: f.discount_cents.disabled ? 0 : readMoney(f.discount_cents)
        };
    }

    function setBusy(busy) {
        locked = busy;
        quote.disabled = close.disabled = busy;
        save.disabled = busy || !quoteToken;
    }

    async function operate(register, { automatic = false } = {}) {
        if (locked || (register && !quoteToken)) return;
        if (!(automatic ? form.checkValidity() : form.reportValidity())) return;
        clearTimeout(automaticQuote);
        showFeedback('', { target: errorBox });
        setBusy(true);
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
                    note: revision.get('note'),
                    external_reference: revision.get('external_reference')?.trim() || null
                });
                dialog.close();
                await onCreated(result);
            } else {
                const result = await api.post(ORDERS + '/quote', data);
                if (!dialog.open || JSON.stringify(orderInput()) !== JSON.stringify(data)) return;
                quoteToken = result.quote_token;
                total.replaceChildren(
                    ...result.items.map((item) =>
                        element(
                            'p',
                            `${item.quantity} × ${item.name}: ${formatMoney(item.line_cents)}` +
                                (item.promotion_id ? ' · promoção aplicada' : ''),
                            'muted'
                        )
                    ),
                    element(
                        'p',
                        `Itens ${formatMoney(result.subtotal_cents)} · Taxa ${formatMoney(result.delivery_cents)} · Desconto ${formatMoney(result.discount_cents)}`
                    ),
                    element('strong', 'Total ' + formatMoney(result.total_cents))
                );
            }
        } catch (error) {
            if (error.status === 409) invalidate();
            errorFeedback(error);
        } finally {
            setBusy(false);
        }
    }

    byId('order-product-search').addEventListener('click', () => void search());
    kind.addEventListener('change', () => void search());
    query.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            void search();
        }
    });
    product.addEventListener('change', () => {
        add.disabled = product.value === '';
        const selected = catalog[product.value];
        setThumbnail(
            productPhoto,
            selected?.image ? '/api/v1' + ORDERS + '/catalog/products/' + selected.id + '/image' : null
        );
    });
    add.addEventListener('click', () => {
        const item = catalog[product.value];
        if (!item || lines.children.length >= 30) return;
        const line = lineCard(item, changed);
        lines.append(line);
        line.querySelector('input:not([type="checkbox"]), select, button').focus();
        changed();
    });
    f.fulfillment.addEventListener('change', () => {
        updateFulfillment();
        changed();
    });
    lines.addEventListener('input', changed);
    f.delivery_cents.addEventListener('input', changed);
    f.discount_cents.addEventListener('input', changed);
    dialog.addEventListener('cancel', (event) => {
        if (locked) event.preventDefault();
    });
    dialog.addEventListener('close', () => clearTimeout(automaticQuote));
    close.addEventListener('click', () => requestDialogClose(dialog));
    quote.addEventListener('click', () => void operate(false));
    form.addEventListener('submit', (event) => {
        event.preventDefault();
        void operate(true);
    });

    return () => {
        form.reset();
        lines.replaceChildren();
        invalidate();
        showFeedback('', { target: errorBox });
        setMoney(f.delivery_cents, 0);
        setMoney(f.discount_cents, 0);
        f.discount_cents.disabled = byId('order-discount-field').hidden = !isOwner();
        updateFulfillment();
        idempotencyKey = crypto.randomUUID();
        openDialog(dialog);
        void search();
    };
}
