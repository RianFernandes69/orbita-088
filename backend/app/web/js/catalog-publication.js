import { api } from './api.js';
import { action } from './catalog-library.js';
import { byId, element } from './dashboard-ui.js';
import { formatMoney } from './money-field.js';

const ENDPOINT = '/admin/catalog/publication';

export function setupPublication(showError) {
    const panel = byId('catalog-publication');
    const status = element('p', '', 'muted');
    status.setAttribute('role', 'status');
    const preview = element('div');
    const history = element('ul', undefined, 'data-list');
    const controls = element('div', undefined, 'catalog-actions');
    let busy = false;
    let digest = null;

    async function load() {
        if (busy) return;
        busy = true;
        digest = null;
        publish.disabled = true;
        refresh.disabled = true;
        status.textContent = 'Carregando catálogo para publicação…';
        try {
            const [draft, releases] = await Promise.all([api.get(ENDPOINT + '/preview'), api.get(ENDPOINT)]);
            const { categories, products, combos } = draft.catalog;
            preview.replaceChildren();
            for (const category of categories) {
                const section = element('details', undefined, 'catalog-category');
                const items = products.filter(({ category_id }) => category_id === category.id);
                const list = element('ul', undefined, 'data-list');
                list.append(
                    ...items.map((item) => element('li', item.name + ' · ' + formatMoney(item.effective_cents)))
                );
                section.append(element('summary', category.name + ' · ' + items.length), list);
                preview.append(section);
            }
            if (combos.length) {
                const section = element('details', undefined, 'catalog-category');
                const list = element('ul', undefined, 'data-list');
                list.append(
                    ...combos.map(({ name, price_cents }) => element('li', name + ' · ' + formatMoney(price_cents)))
                );
                section.append(element('summary', 'Combos · ' + combos.length), list);
                preview.append(section);
            }
            history.replaceChildren(
                ...releases.map((release) => {
                    const item = element('li');
                    const stamp = new Date(release.created_at).toLocaleString('pt-BR');
                    item.append(element('strong', stamp + (release.active ? ' · Ativa' : '')));
                    if (!release.active)
                        item.append(
                            action('Restaurar', () => {
                                if (window.confirm('Restaurar esta versão como catálogo publicado?')) {
                                    void write('/' + release.id + '/restore', {}, 'Versão restaurada.');
                                }
                            })
                        );
                    return item;
                })
            );
            if (!releases.length) history.append(element('li', 'Nenhuma versão publicada.'));
            digest = products.length ? draft.digest : null;
            status.textContent = digest ? 'Prévia atualizada.' : 'Ative ao menos um produto para publicar.';
        } catch (error) {
            preview.replaceChildren();
            history.replaceChildren();
            status.textContent = 'Não foi possível carregar a publicação.';
            showError(error);
        } finally {
            busy = false;
            refresh.disabled = false;
            publish.disabled = !digest;
        }
    }

    async function write(path, body, success) {
        if (busy) return;
        busy = true;
        publish.disabled = refresh.disabled = true;
        try {
            await api.post(ENDPOINT + path, body);
        } catch (error) {
            showError(error);
            success = '';
        } finally {
            busy = false;
        }
        await load();
        if (success && digest) status.textContent = success;
    }

    const refresh = action('Atualizar prévia', () => void load());
    const publish = action(
        'Publicar catálogo',
        () => {
            if (digest && window.confirm('Publicar a versão exibida na prévia?')) {
                void write('', { digest }, 'Catálogo publicado.');
            }
        },
        true
    );
    publish.disabled = true;
    controls.append(refresh, publish);
    panel.append(
        element('h2', 'Publicação do catálogo'),
        element(
            'p',
            'A prévia mostra o que será publicado. Restaurar uma versão anterior não altera os produtos cadastrados.',
            'muted'
        ),
        controls,
        status,
        preview,
        element('h3', 'Histórico de versões'),
        history
    );
    return load;
}
