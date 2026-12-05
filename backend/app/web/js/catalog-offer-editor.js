import { openDialog, requestDialogClose, resetDialogBaseline } from './modal.js';
import { api } from './api.js';
import { action, field, imageUrl, selectField, setThumbnail, thumbnail } from './catalog-library.js';
import { byId, element, showFeedback } from './dashboard-ui.js';
import { bindInteger } from './form-controls.js';
import { bindMoney, formatMoney, MAX_CATALOG_CENTS, readMoney, setMoney } from './money-field.js';

const BASE = '/admin/catalog';
const form = byId('offer-form');
const dialog = byId('offer-editor');
const fields = byId('offer-fields');
const preview = byId('offer-preview');
const errorBox = byId('offer-error');
const submit = form.querySelector('[type="submit"]');
const cancel = byId('offer-cancel');
const quote = byId('offer-quote');

const localTime = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/Fortaleza',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
});
const formatSavings = (cents) => (cents < 0 ? '−' : '') + formatMoney(Math.abs(cents));
const localInput = (date) => (date ? localTime.format(new Date(date)).replace(' ', 'T') : '');

async function referenceData() {
    const categories = await api.get(BASE + '/categories');
    const products = [];
    let matched;
    do {
        const result = await api.get(BASE + '/products?limit=100&offset=' + products.length);
        products.push(...result.items);
        matched = result.matched;
        if (!result.items.length) break;
    } while (products.length < matched);
    return { categories, products };
}

function targetGroup(label, name, records, selected) {
    const group = element('fieldset', undefined, 'catalog-editor-fields');
    group.append(element('legend', label));
    for (const record of records) {
        const choice = element('input');
        choice.type = 'checkbox';
        choice.name = name;
        choice.value = record.id;
        choice.checked = selected.includes(record.id);
        const line = element('label', undefined, 'form-choice');
        line.append(choice, element('span', record.name));
        group.append(line);
    }
    if (!records.length) group.append(element('p', 'Nenhum item disponível para seleção.', 'muted'));
    return group;
}

function promotionFields(record, { products, categories }) {
    const f = form.elements;
    bindInteger(f.percent);
    bindMoney(f.amount, { max: MAX_CATALOG_CENTS });
    f.mode.value = record?.mode ?? 'percent';
    f.percent.value = record?.mode === 'percent' ? record.amount : 10;
    f.percent.dispatchEvent(new Event('input'));
    if (record && record.mode !== 'percent') setMoney(f.amount, record.amount);
    f.starts_at.value = localInput(record?.starts_at);
    f.ends_at.value = localInput(record?.ends_at);
    const updateMode = () => {
        const percent = f.mode.value === 'percent';
        for (const [input, show] of [
            [f.percent, percent],
            [f.amount, !percent]
        ]) {
            input.closest(input === f.percent ? '.integer-field' : 'label').hidden = !show;
            input.disabled = !show;
            input.required = show;
        }
    };
    f.mode.addEventListener('change', updateMode);
    updateMode();
    byId('offer-targets').append(
        targetGroup('Produtos', 'product_ids', products, record?.product_ids ?? []),
        targetGroup('Categorias', 'category_ids', categories, record?.category_ids ?? [])
    );
    return () => {
        const data = new FormData(form);
        return {
            product_ids: data.getAll('product_ids'),
            category_ids: data.getAll('category_ids'),
            mode: f.mode.value,
            amount: f.mode.value === 'percent' ? Number(f.percent.value) : readMoney(f.amount),
            starts_at: f.starts_at.value || null,
            ends_at: f.ends_at.value
        };
    };
}

function componentRow(target, { products, categories }, record) {
    const row = element('div', undefined, 'catalog-fields-row combo-component');
    const options = [
        ['', 'Selecionar produto'],
        ...products.map((product) => [product.id, product.name + (product.effective_active ? '' : ' (indisponível)')])
    ];
    const productField = selectField(options);
    const photo = thumbnail();
    const productLabel = field('Produto', productField.wrapper);
    productLabel.append(photo);
    const variation = selectField([['', 'Preço base']]);
    productField.control.required = true;
    productField.control.value = record?.product_id ?? '';
    const variantOptions = () => {
        const product = products.find(({ id }) => id === productField.control.value);
        setThumbnail(photo, product?.image ? imageUrl(product.image) : null);
        const category = categories.find(({ id }) => id === product?.category_id);
        const groups = [...(product?.groups ?? []), ...(category?.groups ?? [])];
        const unique = new Map();
        for (const group of groups.filter(({ kind, active }) => kind === 'variation' && active)) {
            for (const option of group.options.filter(({ active }) => active)) {
                const key = JSON.stringify([group.name, option.name]);
                if (!unique.has(key)) unique.set(key, new Option(group.name + ' · ' + option.name, key));
            }
        }
        variation.control.replaceChildren(new Option('Preço base', ''), ...unique.values());
    };
    productField.control.addEventListener('change', variantOptions);
    variantOptions();
    if (record?.variation) {
        const selected = JSON.stringify([record.variant_group, record.variation]);
        if (![...variation.control.options].some(({ value }) => value === selected)) {
            variation.control.add(new Option(record.variation + ' (indisponível)', selected));
        }
        variation.control.value = selected;
    }
    const quantity = element('input');
    quantity.inputMode = 'numeric';
    quantity.required = true;
    quantity.dataset.min = '1';
    quantity.dataset.max = '30';
    quantity.value = record?.quantity ?? 1;
    const integer = element('div', undefined, 'integer-field');
    const label = element('label', 'Quantidade');
    label.dataset.integerLabel = '';
    integer.append(label, quantity);
    bindInteger(quantity);
    row.append(
        productLabel,
        field('Variação', variation.wrapper),
        integer,
        action('Remover componente', () => row.remove())
    );
    target.append(row);
    row.readComponent = () => {
        const [variant_group, selected] = JSON.parse(variation.control.value || '[null,null]');
        return {
            product_id: productField.control.value,
            quantity: Number(quantity.value),
            variant_group,
            variation: selected
        };
    };
}

function comboFields(record, references, pickImage) {
    const f = form.elements;
    bindMoney(f.price, { max: MAX_CATALOG_CENTS });
    if (record) setMoney(f.price, record.price_cents);
    f.position.value = record?.position ?? 0;
    bindInteger(f.position);
    f.image.value = record?.image ?? '';
    byId('combo-pick-image').addEventListener('click', () =>
        pickImage((asset) => {
            f.image.value = asset;
        })
    );
    byId('combo-clear-image').addEventListener('click', () => {
        f.image.value = '';
    });
    const fixed = byId('combo-fixed');
    const groups = byId('combo-groups');
    const readComponents = (section) => Array.from(section.children, (row) => row.readComponent());
    const addGroup = (group) => {
        const wrapper = element('fieldset', undefined, 'catalog-editor-fields form-stack');
        const name = element('input');
        name.required = true;
        name.maxLength = 120;
        name.value = group?.name ?? '';
        const options = element('div', undefined, 'form-stack');
        wrapper.append(
            element('legend', 'Grupo · escolha uma opção'),
            field('Nome do grupo', name),
            options,
            action('Adicionar substituição', () => componentRow(options, references)),
            action('Remover grupo', () => wrapper.remove())
        );
        for (const option of group?.options ?? [undefined]) componentRow(options, references, option);
        wrapper.readGroup = () => ({ name: name.value, options: readComponents(options) });
        groups.append(wrapper);
    };
    for (const option of record?.fixed ?? []) componentRow(fixed, references, option);
    for (const group of record?.groups ?? []) addGroup(group);
    byId('combo-add-fixed').addEventListener('click', () => componentRow(fixed, references));
    byId('combo-add-group').addEventListener('click', () => addGroup());
    return () => ({
        price_cents: readMoney(f.price),
        position: Number(f.position.value),
        image: f.image.value || null,
        fixed: readComponents(fixed),
        groups: Array.from(groups.children, (group) => group.readGroup())
    });
}

export function setupOfferEditor(pickImage, showError, reload) {
    let current;
    let openRequest = 0;
    let busy = false;
    cancel.addEventListener('click', () => requestDialogClose(dialog));
    dialog.addEventListener('cancel', (event) => {
        if (busy) event.preventDefault();
    });
    dialog.addEventListener('close', () => {
        openRequest++;
    });
    function setBusy(value) {
        busy = submit.disabled = quote.disabled = cancel.disabled = value;
    }
    const operate = async (save) => {
        if (!current || busy || !form.reportValidity()) return;
        const { endpoint, record, read } = current;
        showFeedback('', { target: errorBox });
        setBusy(true);
        try {
            const { name, description, active } = form.elements;
            const payload = { name: name.value, description: description.value, active: active.checked, ...read() };
            if (save) {
                if (record) await api.patch(endpoint + '/' + record.id, { ...payload, revision: record.revision });
                else await api.post(endpoint, payload);
                dialog.close();
                await reload();
                return;
            }
            const values = await api.post(endpoint + '/preview', payload);
            if (Array.isArray(values)) {
                preview.replaceChildren(
                    ...values.map((item) =>
                        element(
                            'p',
                            item.name + ' · ' + formatMoney(item.original_cents) + ' → ' + formatMoney(item.final_cents)
                        )
                    )
                );
                if (!values.length) preview.textContent = 'Nenhum produto corresponde à seleção.';
            } else {
                preview.textContent = values.available
                    ? 'Produtos: ' +
                      formatMoney(values.original_min_cents) +
                      ' a ' +
                      formatMoney(values.original_max_cents) +
                      ' · Economia: ' +
                      formatSavings(values.savings_min_cents) +
                      ' a ' +
                      formatSavings(values.savings_max_cents)
                    : 'Combinação indisponível no catálogo atual.';
            }
        } catch (error) {
            showError(error, errorBox);
        } finally {
            setBusy(false);
        }
    };
    quote.addEventListener('click', () => void operate(false));
    form.addEventListener('submit', (event) => {
        event.preventDefault();
        void operate(true);
    });
    form.addEventListener('input', () => preview.replaceChildren());

    return async (kind, record) => {
        const token = ++openRequest;
        const promotion = kind === 'promotions';
        form.reset();
        current = null;
        showFeedback('', { target: errorBox });
        preview.textContent = 'Carregando catálogo…';
        fields.replaceChildren();
        byId('offer-title').textContent = (record ? 'Editar ' : 'Criar ') + (promotion ? 'promoção' : 'combo');
        submit.disabled = quote.disabled = true;
        form.elements.name.value = record?.name ?? '';
        form.elements.description.value = record?.description ?? '';
        form.elements.active.checked = record?.active ?? true;
        for (const name of ['name', 'description', 'active']) form.elements[name].disabled = true;
        openDialog(dialog);
        try {
            const references = await referenceData();
            if (token !== openRequest) return;
            const key = promotion ? 'promotion' : 'combo';
            fields.append(
                element(
                    'p',
                    promotion
                        ? 'Defina o período e os itens que recebem o desconto. Confira o resultado na prévia.'
                        : 'Adicione itens fixos ou grupos de escolha. O preço do combo é definido separadamente.',
                    'muted'
                )
            );
            fields.append(byId('offer-' + key + '-template').content.cloneNode(true));
            const read = promotion ? promotionFields(record, references) : comboFields(record, references, pickImage);
            for (const name of ['name', 'description', 'active']) form.elements[name].disabled = false;
            resetDialogBaseline(dialog);
            current = { endpoint: BASE + '/offers/' + kind, read, record };
            preview.replaceChildren();
            submit.disabled = quote.disabled = false;
        } catch (error) {
            if (token === openRequest) {
                preview.replaceChildren();
                showError(error, errorBox);
            }
        }
    };
}
