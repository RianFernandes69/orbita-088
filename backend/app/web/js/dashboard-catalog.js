import { moduleLoading, moduleState } from './module-states.js';
import { imageUrl, setThumbnail, thumbnail } from './catalog-library.js';
import { openDialog, requestDialogClose } from './modal.js';
import { setupMerchandising } from './dashboard-merchandising.js';
import { api, ApiError } from './api.js';
import { loadGroups, readGroups } from './catalog-groups.js';
import { bindInteger, setInteger } from './form-controls.js';
import { byId, element, icon, message, showFeedback } from './dashboard-ui.js';
import { bindMoney, MAX_CATALOG_CENTS, readMoney, setMoney } from './money-field.js';

// CONSULTA E AÇÕES DO CATÁLOGO

const ENDPOINT = '/admin/catalog';
const PAGE = 100;
const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const filters = byId('catalog-filters');
const form = byId('catalog-form');
bindMoney(form.elements.price, { max: MAX_CATALOG_CENTS });
bindInteger(form.elements.position);
const dialog = byId('catalog-editor');
const formError = byId('catalog-editor-error');
const rows = byId('catalog-rows');
const status = byId('catalog-status');
const categoryNavigation = byId('catalog-category-navigation');
const photo = thumbnail();
photo.alt = 'Fotografia atual do produto';
byId('catalog-photo-preview').append(photo);
const categoryIcons = [
    [/burger|hamb[uú]rguer/i, 'burger'],
    [/bebida|drink|refri|suco/i, 'drink'],
    [/batata|porç|acompanh/i, 'fries'],
    [/sobremesa|doce/i, 'dessert'],
    [/combo/i, 'layers']
];

const collapsed = new Set();
const retry = byId('catalog-retry');
const pagination = byId('catalog-pagination');
const prev = byId('catalog-previous');
const next = byId('catalog-next');
const create = byId('catalog-create');
const catalog = byId('catalog');
let categories = [];
let activeFilters = new URLSearchParams();
let offset = 0;
let requestNumber = 0;
let busy = false;
let editing;

function button(label, handler) {
    const control = element('button', label, 'button');
    control.type = 'button';
    control.addEventListener('click', handler);
    return control;
}

function fillCategories(control, placeholder) {
    const current = control.value;
    control.replaceChildren(
        new Option(placeholder, ''),
        ...categories.map(
            (category) => new Option(category.active ? category.name : `${category.name} (inativa)`, category.id)
        )
    );
    control.value = categories.some(({ id }) => id === current) ? current : '';
}

function categoryHeading(category, total, availability) {
    const summary = element('summary');
    const symbol = categoryIcons.find(([pattern]) => pattern.test(category.name))?.[1] ?? 'package';
    const identity = element('span', undefined, 'category-identity');
    const marker = element('span', undefined, 'category-icon');
    marker.append(icon(symbol));
    identity.append(marker, element('strong', category.name));
    const metadata = element('span', undefined, 'category-meta');
    metadata.append(element('span', total), availability);
    const chevron = element('span', undefined, 'category-chevron');
    chevron.setAttribute('aria-hidden', 'true');
    summary.append(identity, metadata, chevron);
    return summary;
}

function categoryRow(category, onError) {
    const row = element('li');
    const details = element('details', undefined, 'catalog-category category-directory');
    const availability = element('span', category.active ? 'Ativa' : 'Inativa', 'category-availability');
    const summary = categoryHeading(
        category,
        category.product_count + (category.product_count === 1 ? ' item' : ' itens'),
        availability
    );
    const actions = element('div', undefined, 'catalog-actions');
    const body = element('div', undefined, 'category-directory-body');
    const items = element('div');
    const viewProducts = button('Ver produtos', () => {
        byId('tab-products').click();
        filters.reset();
        filters.elements.category_id.value = category.id;
        filters.requestSubmit();
    });
    actions.append(
        button('Editar', () => openEditor('categories', category)),
        viewProducts
    );
    body.append(items, actions);
    details.append(summary, body);
    row.append(details);
    let loaded = false;
    let busy = false;

    async function loadPreview() {
        if (busy || loaded) return;
        if (!category.product_count) {
            items.replaceChildren(moduleState('Categoria sem produtos'));
            loaded = true;
            return;
        }
        busy = true;
        items.replaceChildren(moduleLoading('Carregando produtos…'));
        try {
            const query = new URLSearchParams({ category_id: category.id, limit: '8' });
            const [page, available] = await Promise.all([
                api.get(ENDPOINT + '/products?' + query),
                category.active
                    ? api.get(
                          ENDPOINT +
                              '/products?' +
                              new URLSearchParams({
                                  category_id: category.id,
                                  availability: 'available',
                                  limit: '1'
                              })
                      )
                    : null
            ]);
            const list = element('ul', undefined, 'category-preview-list');
            for (const product of page.items) {
                const entry = element('li');
                entry.append(
                    element('strong', product.name),
                    element('span', currency.format(product.price_cents / 100))
                );
                const active = product.effective_active;
                const status = element('small', active ? 'Disponível' : 'Indisponível');
                status.dataset.active = String(active);
                entry.append(status);
                list.append(entry);
            }
            items.replaceChildren(list);
            if (page.matched > page.items.length) {
                items.append(
                    element(
                        'p',
                        page.items.length + ' de ' + page.matched + ' itens. Abra Produtos para ver a lista completa.',
                        'muted'
                    )
                );
            }
            if (available) {
                availability.textContent = available.matched + ' disponíveis';
                availability.dataset.active = String(available.matched > 0);
            }
            loaded = true;
        } catch (error) {
            items.replaceChildren();
            if (error.status === 401) onError(error);
            else
                items.append(
                    moduleState('Produtos indisponíveis', message(error), {
                        label: 'Tentar novamente',
                        run: () => void loadPreview()
                    })
                );
        } finally {
            busy = false;
        }
    }
    details.addEventListener('toggle', () => {
        if (details.open) void loadPreview();
    });
    return row;
}

function productRow(product, { updateAvailability, editPrice, canCatalog }) {
    const row = element('li', undefined, 'catalog-row');
    const item = element('div', undefined, 'catalog-item');
    if (product.image) item.append(thumbnail(imageUrl(product.image)));
    else {
        const fallback = element('span', undefined, 'catalog-thumbnail-empty');
        fallback.setAttribute('aria-hidden', 'true');
        fallback.append(icon('package'));
        item.append(fallback);
    }
    const information = element('div');
    information.append(element('strong', product.name));
    const category = categories.find(({ id }) => id === product.category_id);
    const groups = [...product.groups, ...(category?.groups ?? [])].filter(({ active }) => active);
    const labels = [
        groups.some(({ kind }) => kind === 'variation') && 'Com variações',
        groups.some(({ kind }) => kind === 'addon') && 'Com adicionais'
    ].filter(Boolean);
    if (labels.length) information.append(element('small', labels.join(' · ')));
    item.append(information);
    const price = element('strong', currency.format(product.price_cents / 100));
    const availability = element(
        'span',
        product.effective_active ? 'Disponível' : !product.category_active ? 'Categoria inativa' : 'Indisponível',
        'catalog-state'
    );
    availability.toggleAttribute('data-available', product.effective_active);
    const actions = element('div', undefined, 'catalog-actions');
    if (canCatalog('write')) {
        const edit = button('Editar', () => openEditor('products', product));
        edit.setAttribute('aria-label', `Editar ${product.name}`);
        actions.append(edit);
    } else if (canCatalog('prices')) {
        const edit = button('Alterar preço', () => editPrice(product));
        edit.setAttribute('aria-label', `Alterar preço de ${product.name}`);
        actions.append(edit);
    }
    if (canCatalog('availability')) {
        const details = element('details');
        const summary = element('summary', 'Mais ações', 'button');
        summary.setAttribute('aria-label', `Mais ações de ${product.name}`);
        const menu = element('div', undefined, 'catalog-actions');
        menu.append(
            button(product.active ? 'Desativar' : 'Ativar', () => {
                details.open = false;
                summary.focus();
                void updateAvailability(product, summary);
            })
        );
        details.append(summary, menu);
        details.addEventListener('keydown', (event) => {
            if (event.key === 'Escape' && details.open) {
                details.open = false;
                summary.focus();
            }
        });
        actions.append(details);
    }
    row.append(item, price, availability, actions);
    return row;
}

function openEditor(kind, record) {
    editing = { kind, record };
    form.reset();
    const fields = form.elements;
    const product = kind === 'products';
    const productFields = byId('catalog-product-fields');
    productFields.hidden = !product;
    for (const control of productFields.querySelectorAll('input, select, textarea')) control.disabled = !product;
    if (product) {
        fillCategories(fields.category_id, 'Selecione uma categoria');
        fields.category_id.value = record?.category_id ?? '';
        fields.description.value = record?.description ?? '';
        fields.image.value = record?.image ?? '';
        setThumbnail(photo, record?.image ? imageUrl(record.image) : null);
        setMoney(fields.price, record?.price_cents ?? null);
    }
    fields.name.value = record?.name ?? '';
    setInteger(fields.position, record?.position ?? 0);
    fields.active.checked = record?.active ?? true;
    loadGroups(record?.groups ?? []);
    byId('catalog-editor-title').textContent = record
        ? product
            ? 'Editar produto'
            : 'Editar categoria'
        : product
          ? 'Novo produto'
          : 'Nova categoria';
    showFeedback('', { target: formError });
    openDialog(dialog);
    fields.name.focus();
}

export function setupCatalog(onExpired, canCatalog) {
    function showError(error, target) {
        if (error.status === 401) return onExpired();
        const text =
            error.status === 409
                ? 'Houve um conflito. Atualize a listagem antes de editar novamente.'
                : error.status === 422
                  ? 'Confira os campos, a categoria, o caminho da imagem e os limites das opções.'
                  : error instanceof ApiError
                    ? message(error)
                    : error.message;
        const ref = error.requestId && [409, 422].includes(error.status) ? ` Referência: ${error.requestId}` : '';
        showFeedback(text + ref, { target });
    }

    let categoryRequest;

    function loadCategories(refresh) {
        if (refresh) {
            // A post-mutation refresh must supersede an earlier snapshot.
            const request = api
                .get(ENDPOINT + '/categories')
                .then((result) => {
                    if (categoryRequest === request) categories = result;
                    return result;
                })
                .finally(() => {
                    if (categoryRequest === request) categoryRequest = undefined;
                });
            categoryRequest = request;
        }
        return categoryRequest ?? categories;
    }

    async function load({ refreshCategories = false } = {}) {
        const id = ++requestNumber;
        status.textContent = 'Carregando catálogo…';
        rows.setAttribute('aria-busy', 'true');
        pagination.hidden = retry.hidden = true;
        try {
            const params = new URLSearchParams(activeFilters);
            params.set('grouped', 'true');
            if (!params.has('sort')) params.set('sort', 'category');
            params.set('offset', String(offset));
            params.set('limit', String(PAGE));
            const [data, updated] = await Promise.all([
                api.get(ENDPOINT + '/products?' + params),
                loadCategories(refreshCategories)
            ]);
            if (id !== requestNumber) return;
            categories = updated;
            fillCategories(filters.elements.category_id, 'Todas');
            byId('catalog-category-list').replaceChildren(
                ...categories.map((category) => categoryRow(category, showError))
            );
            create.hidden = !canCatalog('write');
            create.disabled = categories.length === 0;
            byId('catalog-total').textContent = data.total;
            byId('catalog-available').textContent = data.available;
            byId('catalog-unavailable').textContent = data.total - data.available;
            if (offset >= data.matched && offset > 0) {
                offset = Math.max(0, Math.floor((data.matched - 1) / PAGE) * PAGE);
                return await load();
            }
            const byCategory = new Map();
            for (const item of data.items) {
                if (!byCategory.has(item.category_id)) byCategory.set(item.category_id, []);
                byCategory.get(item.category_id).push(item);
            }
            const shortcuts = [];
            rows.replaceChildren(
                ...categories.flatMap((category) => {
                    const items = byCategory.get(category.id);
                    if (!items?.length) return [];
                    const section = element('details', undefined, 'catalog-category');
                    section.open = !collapsed.has(category.id);
                    section.addEventListener('toggle', () => {
                        if (section.open) collapsed.delete(category.id);
                        else collapsed.add(category.id);
                    });
                    const active = category.active ? items.filter((item) => item.active).length : 0;
                    const availability = element(
                        'span',
                        category.active ? active + ' disponíveis nesta lista' : 'Categoria inativa',
                        'category-availability'
                    );
                    availability.dataset.active = String(active > 0);
                    const summary = categoryHeading(
                        category,
                        items.length + (items.length === 1 ? ' item' : ' itens'),
                        availability
                    );
                    const list = element('ul', undefined, 'catalog-rows');
                    list.replaceChildren(
                        ...items.map((item) => productRow(item, { updateAvailability, editPrice, canCatalog }))
                    );
                    section.append(summary, list);
                    shortcuts.push(
                        button(category.name, () => {
                            section.open = true;
                            summary.focus({ preventScroll: true });
                            section.scrollIntoView({ block: 'nearest' });
                        })
                    );
                    return [section];
                })
            );
            categoryNavigation.replaceChildren(...shortcuts);
            status.textContent = data.matched
                ? `${offset + 1}–${offset + data.items.length} de ${data.matched} produto(s)`
                : data.total
                  ? 'Nenhum produto corresponde aos filtros.'
                  : 'Catálogo vazio. Cadastre uma categoria e seu primeiro produto.';
            pagination.hidden = data.matched <= PAGE;
            prev.disabled = offset === 0;
            next.disabled = offset + PAGE >= data.matched || offset + PAGE > 100000;
            return true;
        } catch (error) {
            if (id !== requestNumber) return;
            rows.replaceChildren();
            categoryNavigation.replaceChildren();
            status.textContent = 'Não foi possível carregar o catálogo.';
            retry.hidden = false;
            showError(error);
        } finally {
            if (id === requestNumber) rows.removeAttribute('aria-busy');
        }
    }

    async function updateAvailability(product, control) {
        if (busy) return;
        busy = true;
        control.setAttribute('aria-busy', 'true');
        showFeedback('');
        try {
            await api.patch(`${ENDPOINT}/products/${product.id}/availability`, {
                active: !product.active,
                revision: product.revision
            });
            const loaded = await load({ refreshCategories: true });
            if (loaded && !catalog.hidden) showFeedback('Disponibilidade atualizada.', { success: true });
        } catch (error) {
            showError(error);
        } finally {
            busy = false;
            control.removeAttribute('aria-busy');
        }
    }

    filters.addEventListener('submit', (event) => {
        event.preventDefault();
        showFeedback('');
        activeFilters = new URLSearchParams(new FormData(filters));
        if (!activeFilters.get('category_id')) activeFilters.delete('category_id');
        offset = 0;
        void load();
    });
    prev.addEventListener('click', () => {
        offset -= PAGE;
        void load();
    });
    next.addEventListener('click', () => {
        offset += PAGE;
        void load();
    });
    retry.addEventListener('click', () => {
        showFeedback('');
        void load({ refreshCategories: true });
    });
    create.addEventListener('click', () => openEditor('products'));
    byId('catalog-new-category').addEventListener('click', () => openEditor('categories'));
    const cancel = byId('catalog-cancel');
    const save = form.querySelector('button[type="submit"]');
    cancel.addEventListener('click', () => requestDialogClose(dialog));
    dialog.addEventListener('cancel', (event) => {
        if (save.disabled) event.preventDefault();
    });

    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (save.disabled || busy) return;
        showFeedback('', { target: formError });
        const fields = form.elements;
        const { kind, record } = editing;
        save.disabled = cancel.disabled = busy = true;
        try {
            const name = fields.name.value.trim();
            if (!name) throw new Error('Informe o nome.');
            const payload = {
                name,
                position: Number(fields.position.value),
                active: fields.active.checked,
                groups: readGroups()
            };
            if (kind === 'products')
                Object.assign(payload, {
                    category_id: fields.category_id.value,
                    price_cents: readMoney(fields.price),
                    description: fields.description.value,
                    image: fields.image.value.trim() || null
                });
            if (record) await api.patch(`${ENDPOINT}/${kind}/${record.id}`, { ...payload, revision: record.revision });
            else await api.post(`${ENDPOINT}/${kind}`, payload);
            dialog.close();
            const loaded = await load({ refreshCategories: true });
            if (loaded && !catalog.hidden) showFeedback('Alterações salvas.', { success: true });
        } catch (error) {
            showError(error, formError);
        } finally {
            save.disabled = cancel.disabled = busy = false;
        }
    });

    const priceDialog = byId('catalog-price-editor');
    const priceForm = byId('catalog-price-form');
    const priceInput = priceForm.elements.price;
    const priceError = byId('catalog-price-error');
    const priceSubmit = priceForm.querySelector('button[type="submit"]');
    const priceCancel = priceForm.querySelector('[data-modal-close]');
    priceCancel.addEventListener('click', () => requestDialogClose(priceDialog));
    bindMoney(priceInput, { max: MAX_CATALOG_CENTS });
    let priceRecord;
    function editPrice(product) {
        priceRecord = product;
        byId('catalog-price-product').textContent = product.name;
        setMoney(priceInput, product.price_cents);
        showFeedback('', { target: priceError });
        openDialog(priceDialog);
        priceInput.focus();
    }
    priceForm.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (priceSubmit.disabled) return;
        priceSubmit.disabled = priceCancel.disabled = true;
        showFeedback('', { target: priceError });
        try {
            await api.patch(`${ENDPOINT}/products/${priceRecord.id}/price`, {
                price_cents: readMoney(priceInput),
                revision: priceRecord.revision
            });
            priceDialog.close();
            if (await load()) showFeedback('Preço atualizado.', { success: true });
        } catch (error) {
            showError(error, priceError);
        } finally {
            priceSubmit.disabled = priceCancel.disabled = false;
        }
    });

    const merchandising = setupMerchandising({ onExpired, canCatalog });
    byId('catalog-pick-image').addEventListener('click', () =>
        merchandising.pickImage((asset) => {
            form.elements.image.value = asset;
            setThumbnail(photo, imageUrl(asset));
        })
    );
    form.elements.image.addEventListener('change', ({ target }) => {
        const asset = target.value.trim();
        setThumbnail(photo, asset ? imageUrl(asset) : null);
    });
    return () => {
        merchandising.restore();
        return load({ refreshCategories: true });
    };
}
