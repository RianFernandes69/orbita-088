import { api } from './api.js';
import { action, field, selectField, thumbnail } from './catalog-library.js';
import { element } from './dashboard-ui.js';
import { formatMoney } from './money-field.js';

const normalize = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR').trim();

function canAdd(item) {
    return (
        item.kind === 'product' ||
        (item.fixed.every(({ product }) => product?.available) &&
            item.groups.every(({ options }) => options.some(({ product }) => product?.available)))
    );
}

export function setupItemPicker(container, endpoint, { onAdd, onExpired }) {
    const query = element('input');
    query.type = 'search';
    query.maxLength = 120;
    query.placeholder = 'Ex.: hambúrguer';
    const kind = selectField([
        ['all', 'Tudo'],
        ['product', 'Produtos'],
        ['combo', 'Combos']
    ]);
    const category = selectField([['', 'Todas']]);
    const filters = element('div', undefined, 'order-picker-filters');
    filters.append(field('Buscar item', query), field('Tipo', kind.wrapper), field('Categoria', category.wrapper));
    const status = element('p', '', 'muted');
    status.setAttribute('role', 'status');
    const results = element('div', undefined, 'order-picker-results');
    const retry = action('Tentar novamente', () => void load());
    retry.hidden = true;
    container.append(filters, status, retry, results);
    let items = [];
    let catalogCount = 0;
    let generation = 0;

    function render() {
        const term = normalize(query.value);
        const categoryId = category.control.value;
        const selectedType = kind.control.value;
        const groups = new Map();
        let found = 0;
        for (const item of items) {
            if (
                (selectedType !== 'all' && item.kind !== selectedType) ||
                (categoryId && item.category_id !== categoryId) ||
                !normalize(item.name).includes(term)
            )
                continue;
            const key = item.category_id ?? 'combos';
            if (!groups.has(key))
                groups.set(key, { name: item.category_name ?? 'Combos', list: element('ul', undefined, 'data-list') });
            const row = element('li', undefined, 'order-picker-item');
            if (item.image)
                row.append(
                    thumbnail(
                        '/api/v1' +
                            endpoint +
                            '/' +
                            (item.kind === 'combo' ? 'combos' : 'products') +
                            '/' +
                            item.id +
                            '/image'
                    )
                );
            const details = element('div');
            details.append(
                element('strong', item.name),
                element('p', formatMoney(item.price_cents), 'order-picker-price')
            );
            const add = action('Adicionar', () => onAdd(item));
            add.setAttribute('aria-label', 'Adicionar ' + item.name);
            row.append(details, add);
            groups.get(key).list.append(row);
            found++;
        }
        results.replaceChildren(
            ...Array.from(groups.values(), ({ name, list }) => {
                const section = element('section');
                section.append(element('h3', name), list);
                return section;
            })
        );
        status.textContent = found
            ? found + ' item(ns) encontrado(s).'
            : items.length
              ? 'Nenhum item corresponde à busca ou aos filtros.'
              : catalogCount
                ? 'O catálogo tem produtos, mas nenhum item está disponível para pedidos.'
                : 'O catálogo está vazio.';
    }

    async function fetchKind(kind, current) {
        const loaded = [];
        const limit = 100;
        let total;
        let catalogCount;
        do {
            const page = await api.get(endpoint + '?' + new URLSearchParams({ kind, limit, offset: loaded.length }));
            if (current !== generation) break;
            loaded.push(...page.items);
            total = page.total;
            catalogCount = page.catalog_count;
            if (!page.items.length) break;
        } while (loaded.length < total && loaded.length <= 100000);
        return { loaded, catalogCount };
    }

    async function load() {
        const current = ++generation;
        items = [];
        results.replaceChildren();
        retry.hidden = true;
        filters.hidden = true;
        status.textContent = 'Carregando catálogo…';
        results.setAttribute('aria-busy', 'true');
        try {
            const [products, combos] = await Promise.all([fetchKind('product', current), fetchKind('combo', current)]);
            if (current !== generation) return;
            catalogCount = products.catalogCount;
            items = [...products.loaded, ...combos.loaded.filter(canAdd)];
            const categories = new Map(products.loaded.map((item) => [item.category_id, item.category_name]));
            category.control.replaceChildren(
                new Option('Todas', ''),
                ...Array.from(categories, ([id, name]) => new Option(name, id))
            );
            filters.hidden = false;
            render();
        } catch (error) {
            if (current !== generation) return;
            if (error.status === 401) onExpired();
            status.textContent =
                error.status === 403
                    ? 'Sua conta não tem acesso ao catálogo de pedidos.'
                    : 'Não foi possível carregar o catálogo.';
            retry.hidden = false;
        } finally {
            if (current === generation) results.removeAttribute('aria-busy');
        }
    }

    query.addEventListener('input', render);
    query.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') event.preventDefault();
    });
    kind.control.addEventListener('change', () => {
        category.control.disabled = kind.control.value === 'combo';
        if (category.control.disabled) category.control.value = '';
        render();
    });
    category.control.addEventListener('change', render);
    return {
        load() {
            query.value = '';
            kind.control.value = 'all';
            category.control.disabled = false;
            return load();
        }
    };
}
