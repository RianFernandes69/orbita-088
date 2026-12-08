import { openDialog, requestDialogClose } from './modal.js';
import { api } from './api.js';
import { byId, element } from './dashboard-ui.js';

const ENDPOINT = '/admin/catalog/library';
const PAGE = 12;

export const imageUrl = (asset) => '/api/v1/admin/catalog/images/' + asset.split('/').map(encodeURIComponent).join('/');

export function thumbnail(src) {
    const image = element('img', undefined, 'catalog-thumb');
    image.alt = '';
    image.width = 56;
    image.height = 48;
    image.loading = 'lazy';
    image.decoding = 'async';
    image.addEventListener('error', () => (image.hidden = true));
    setThumbnail(image, src);
    return image;
}

export function setThumbnail(image, src) {
    image.hidden = !src;
    if (src) image.src = src;
    else image.removeAttribute('src');
}

export function action(label, handler, primary = false) {
    const button = element('button', label, primary ? 'button primary' : 'button');
    button.type = 'button';
    button.addEventListener('click', handler);
    return button;
}

export function field(text, control) {
    const label = element('label', text);
    label.append(control);
    return label;
}

export function selectField(options) {
    const control = document.createElement('select');
    control.replaceChildren(...options.map(([value, text]) => new Option(text, value)));
    const wrapper = element('span', undefined, 'select-field');
    wrapper.append(control);
    return { control, wrapper };
}

function buildLibrary(container, showError, selectImage) {
    const filters = element('form', undefined, 'library-controls');
    const search = element('input');
    search.type = 'search';
    search.maxLength = 120;
    const source = selectField([
        ['library', 'Biblioteca'],
        ['project', 'Arquivos do projeto']
    ]);
    const submit = element('button', 'Pesquisar imagens', 'button');
    filters.append(field('Nome da imagem', search), field('Origem', source.wrapper), submit);

    const upload = element('form', undefined, 'library-controls');
    const file = element('input');
    file.type = 'file';
    file.accept = 'image/jpeg,image/png,image/webp';
    file.required = true;
    const send = element('button', 'Enviar imagem', 'button primary');
    send.dataset.modalClose = '';
    const preview = element('canvas', undefined, 'library-preview');
    preview.hidden = true;
    preview.setAttribute('role', 'img');
    preview.setAttribute('aria-label', 'Prévia da foto escolhida');
    upload.append(field('Nova foto · JPG, PNG ou WebP, até 8 MiB', file), send, preview);

    const status = element('p', '', 'muted');
    status.setAttribute('role', 'status');
    const list = element('div', undefined, 'library-grid');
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
    container.replaceChildren(filters, upload, status, list, navigation);
    let offset = 0;
    let request = 0;

    async function load() {
        const id = ++request;
        navigation.hidden = true;
        status.textContent = 'Carregando imagens…';
        list.replaceChildren();
        const query = new URLSearchParams({ source: source.control.value, q: search.value, limit: PAGE, offset });
        try {
            const { items, total } = await api.get(ENDPOINT + '?' + query);
            if (id !== request) return;
            if (!items.length && offset) {
                offset = Math.max(0, offset - PAGE);
                await load();
                return;
            }
            for (const item of items) {
                const card = element('article', undefined, 'panel library-card form-stack');
                const photo = element('img');
                photo.src = imageUrl(item.asset);
                photo.alt = '';
                photo.loading = 'lazy';
                card.append(photo, element('strong', item.name));
                card.append(element('small', item.used ? 'Em uso' : 'Sem vínculos', 'muted'));
                if (selectImage) card.append(action('Selecionar ' + item.name, () => selectImage(item.asset)));
                if (item.managed && !item.used && !selectImage) {
                    const remove = action('Remover imagem', async () => {
                        if (remove.dataset.confirm !== 'true') {
                            remove.dataset.confirm = 'true';
                            remove.textContent = 'Confirmar remoção';
                            return;
                        }
                        remove.disabled = true;
                        try {
                            await api.delete(ENDPOINT + '/' + item.id);
                            await load();
                        } catch (error) {
                            showError(error);
                            remove.disabled = false;
                        }
                    });
                    card.append(remove);
                }
                list.append(card);
            }
            status.textContent = total ? total + ' imagem(ns)' : 'Nenhuma imagem encontrada.';
            previous.disabled = offset === 0;
            next.disabled = offset + PAGE >= total;
            navigation.hidden = total <= PAGE;
        } catch (error) {
            if (id === request) {
                status.textContent = 'Falha ao carregar imagens.';
                showError(error);
            }
        }
    }

    filters.addEventListener('submit', (event) => {
        event.preventDefault();
        offset = 0;
        void load();
    });
    source.control.addEventListener('change', () => filters.requestSubmit());
    file.addEventListener('change', async () => {
        const candidate = file.files[0];
        preview.hidden = true;
        if (!candidate || candidate.size > 8 * 1024 * 1024) return;
        try {
            const bitmap = await createImageBitmap(candidate, { resizeWidth: 240 });
            if (file.files[0] === candidate) {
                preview.width = bitmap.width;
                preview.height = bitmap.height;
                preview.getContext('2d').drawImage(bitmap, 0, 0);
                preview.hidden = false;
            }
            bitmap.close();
        } catch {
            // A API valida o conteúdo real e devolve o erro correspondente.
        }
    });
    upload.addEventListener('submit', async (event) => {
        event.preventDefault();
        const candidate = file.files[0];
        if (!candidate || send.disabled) return;
        if (candidate.size > 8 * 1024 * 1024) {
            status.textContent = 'Selecione uma foto de até 8 MiB.';
            return;
        }
        send.disabled = true;
        status.textContent = 'Enviando e processando a fotografia…';
        try {
            const result = await api.post(
                ENDPOINT + '?' + new URLSearchParams({ name: candidate.name.slice(-180) }),
                candidate
            );
            upload.reset();
            preview.hidden = true;
            if (selectImage) selectImage(result.asset);
            else {
                source.control.value = 'library';
                search.value = '';
                offset = 0;
                await load();
            }
        } catch (error) {
            status.textContent = 'Falha ao enviar a imagem.';
            showError(error);
        } finally {
            send.disabled = false;
        }
    });
    return load;
}

export function setupLibrary(showError) {
    const picker = byId('library-picker');
    byId('library-close').addEventListener('click', () => requestDialogClose(picker));
    return {
        load: buildLibrary(byId('catalog-images'), showError),
        pickImage(selectImage) {
            const load = buildLibrary(byId('library-picker-content'), showError, (asset) => {
                selectImage(asset);
                picker.close();
            });
            openDialog(picker);
            void load();
        }
    };
}
