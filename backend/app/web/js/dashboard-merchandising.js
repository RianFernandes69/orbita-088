import { setupPublication } from './catalog-publication.js';
import { api, ApiError } from './api.js';
import { action, field, selectField, setupLibrary } from './catalog-library.js';
import { setupOfferEditor } from './catalog-offer-editor.js';
import { byId, dateTime, element, message, showFeedback } from './dashboard-ui.js';
import { formatMoney } from './money-field.js';

const BASE = '/admin/catalog/offers/';
const PAGE = 12;
const STATES = {
    all: 'Todas',
    active: 'Ativas',
    inactive: 'Inativas',
    scheduled: 'Agendadas',
    ended: 'Encerradas',
    archived: 'Arquivadas'
};

function buildOffers(kind, open, showError) {
    const panel = byId('catalog-' + kind);
    const promotion = kind === 'promotions';
    const label = promotion ? 'promoção' : 'combo';
    const heading = element('div', undefined, 'panel-heading');
    heading.append(
        element('h2', promotion ? 'Promoções' : 'Combos'),
        action(promotion ? 'Nova promoção' : 'Novo combo', () => void open(kind), true)
    );
    const filters = element('form', undefined, 'catalog-filters');
    const search = element('input');
    search.type = 'search';
    search.maxLength = 120;
    const states = Object.entries(STATES).filter(([key]) => promotion || !['scheduled', 'ended'].includes(key));
    const state = selectField(states);
    const sort = selectField([
        ['name', 'Nome'],
        promotion ? ['recent', 'Início mais recente'] : ['position', 'Ordem de exibição']
    ]);
    filters.append(
        field('Pesquisar pelo nome', search),
        field('Situação', state.wrapper),
        field('Ordenar por', sort.wrapper),
        element('button', 'Filtrar', 'button')
    );
    const list = element('ul', undefined, 'data-list');
    const status = element('p', '', 'muted');
    status.setAttribute('role', 'status');
    const navigation = element('div', undefined, 'pagination');
    const previous = action('Anterior', () => {
        offset -= PAGE;
        void load();
    });
    const next = action('Próxima', () => {
        offset += PAGE;
        void load();
    });
    navigation.append(previous, next);
    panel.replaceChildren(heading, filters, status, list, navigation);
    let offset = 0;
    let request = 0;

    function renderOffer(offer) {
        const row = element('li');
        const info = element('div');
        info.append(
            element('strong', offer.name),
            element(
                'small',
                {
                    active: 'Ativo',
                    inactive: 'Inativo',
                    scheduled: 'Agendado',
                    ended: 'Encerrado',
                    archived: 'Arquivado'
                }[offer.state]
            )
        );
        if (promotion) {
            const discount = offer.mode === 'percent' ? offer.amount + '%' : formatMoney(offer.amount);
            info.append(
                element(
                    'small',
                    discount +
                        ' · ' +
                        dateTime.format(new Date(offer.starts_at)) +
                        ' a ' +
                        dateTime.format(new Date(offer.ends_at))
                )
            );
        } else {
            info.append(
                element('small', formatMoney(offer.price_cents) + (offer.summary.available ? '' : ' · Indisponível'))
            );
        }
        row.append(info);
        if (offer.state === 'archived') return row;
        const actions = element('div', undefined, 'catalog-actions');
        actions.append(action('Editar ' + offer.name, () => void open(kind, offer)));
        if (!promotion || offer.state === 'ended') {
            const archive = action('Arquivar ' + offer.name, async () => {
                if (archive.dataset.confirm !== 'true') {
                    archive.dataset.confirm = 'true';
                    archive.textContent = 'Confirmar arquivamento';
                    return;
                }
                archive.disabled = true;
                try {
                    await api.post(BASE + kind + '/' + offer.id + '/archive', { revision: offer.revision });
                    await load();
                } catch (error) {
                    archive.disabled = false;
                    showError(error);
                }
            });
            actions.append(archive);
        }
        row.append(actions);
        return row;
    }

    async function load() {
        const id = ++request;
        status.textContent = 'Carregando…';
        list.replaceChildren();
        navigation.hidden = true;
        const params = new URLSearchParams({
            q: search.value,
            status: state.control.value,
            sort: sort.control.value,
            limit: PAGE,
            offset
        });
        try {
            const { items, total } = await api.get(BASE + kind + '?' + params);
            if (id !== request) return;
            if (!items.length && offset) {
                offset = Math.max(0, offset - PAGE);
                await load();
                return;
            }
            list.replaceChildren(...items.map(renderOffer));
            status.textContent = items.length
                ? total + ' registro(s)'
                : 'Nenhum registro encontrado para ' + label + '.';
            previous.disabled = offset === 0;
            next.disabled = offset + PAGE >= total;
            navigation.hidden = total <= PAGE;
        } catch (error) {
            if (request === id) {
                status.textContent = 'Falha ao carregar dados.';
                showError(error);
            }
        }
    }

    filters.addEventListener('submit', (event) => {
        event.preventDefault();
        offset = 0;
        void load();
    });
    return load;
}

export function setupMerchandising({ onExpired, canCatalog }) {
    function showError(error, target) {
        if (error instanceof ApiError && error.status === 401) {
            onExpired(error);
            return;
        }
        const text = error instanceof Error && !(error instanceof ApiError) ? error.message : message(error);
        showFeedback(text, { target });
    }

    const tabs = [...document.querySelectorAll('[data-catalog-tab]')];
    const storageKey = 'mission-control.catalog-tab';
    let selected = 'products';
    try {
        selected = sessionStorage.getItem(storageKey) || selected;
    } catch {
        // O catálogo continua navegável se o navegador bloquear armazenamento.
    }
    const library = setupLibrary(showError);
    const reloads = { images: library.load, publication: setupPublication(showError) };
    const open = setupOfferEditor(library.pickImage, showError, () => reloads[selected]?.());
    reloads.promotions = buildOffers('promotions', open, showError);
    reloads.combos = buildOffers('combos', open, showError);

    const visibleTabs = () =>
        tabs.filter((tab) => {
            const section = tab.dataset.catalogTab;
            if (section === 'products') return true;
            if (section === 'publication') return canCatalog('publish');
            if (section === 'promotions') return canCatalog('promotions');
            return canCatalog('write');
        });

    function activate(name, focus = false) {
        const visible = visibleTabs();
        const active = visible.find((tab) => tab.dataset.catalogTab === name) ?? visible[0];
        selected = active.dataset.catalogTab;
        for (const tab of tabs) {
            tab.hidden = !visible.includes(tab);
            tab.setAttribute('aria-selected', String(tab === active));
            tab.tabIndex = tab === active ? 0 : -1;
            byId(tab.getAttribute('aria-controls')).hidden = tab !== active;
        }
        try {
            sessionStorage.setItem(storageKey, selected);
        } catch {
            // A seleção da tela atual permanece disponível.
        }
        showFeedback('');
        if (focus) active.focus();
        void reloads[selected]?.();
    }

    for (const tab of tabs) {
        tab.addEventListener('click', () => activate(tab.dataset.catalogTab));
        tab.addEventListener('keydown', (event) => {
            const visible = visibleTabs();
            const index = visible.indexOf(tab);
            const destination = {
                ArrowLeft: (index + visible.length - 1) % visible.length,
                ArrowRight: (index + 1) % visible.length,
                Home: 0,
                End: visible.length - 1
            }[event.key];
            if (destination === undefined) return;
            event.preventDefault();
            activate(visible[destination].dataset.catalogTab, true);
        });
    }

    return { pickImage: library.pickImage, restore: () => activate(selected) };
}
