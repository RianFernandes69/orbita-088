import { consultarMesmaOrigem } from './requisicao.js';
import { registrarFalha } from './diagnostico.js';
import { formatarMoeda } from './monetario.js';

const ENDPOINT = '/api/v1/catalog';
const CACHE = 'orbita088-catalogo-homologacao-v1';
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const emHomologacao = typeof location !== 'undefined' && location.pathname.startsWith('/homologacao/');

const cents = (value) => Number.isSafeInteger(value) && value >= 0 && value <= 99_999_999;
const image = /^(categorias|produtos|v811|biblioteca)\/[a-zA-Z0-9_-]+\.(webp|png|jpg|jpeg)$/;
const record = (value) => value && typeof value.name === 'string' && uuid.test(value.id);

function validGroups(groups) {
    return ['product', 'category'].every(
        (source) =>
            Array.isArray(groups?.[source]) &&
            groups[source].every(
                (group) =>
                    typeof group?.name === 'string' &&
                    ['variation', 'addon'].includes(group.kind) &&
                    Number.isInteger(group.minimum) &&
                    Number.isInteger(group.maximum) &&
                    group.minimum >= 0 &&
                    group.minimum <= group.maximum &&
                    Array.isArray(group.options) &&
                    group.options.every((option) => typeof option?.name === 'string' && cents(option.surcharge_cents))
            )
    );
}

function valido(snapshot) {
    if (
        !uuid.test(snapshot?.release_id) ||
        !['categories', 'products', 'combos'].every((key) => Array.isArray(snapshot[key])) ||
        !snapshot.categories.every(record)
    )
        return false;
    const categories = new Set(snapshot.categories.map(({ id }) => id));
    const products = new Set(snapshot.products.map((item) => item?.id));
    const component = (item) =>
        products.has(item?.product_id) && Number.isInteger(item.quantity) && item.quantity > 0 && item.quantity <= 30;
    const item = (value) =>
        record(value) &&
        cents(value.price_cents) &&
        typeof value.description === 'string' &&
        (value.image === null ||
            (typeof value.image === 'string' && value.image.length <= 220 && image.test(value.image)));
    return (
        snapshot.products.every(
            (value) =>
                item(value) &&
                categories.has(value.category_id) &&
                cents(value.effective_cents) &&
                validGroups(value.groups)
        ) &&
        snapshot.combos.every(
            (value) =>
                item(value) &&
                Array.isArray(value.fixed) &&
                value.fixed.every(component) &&
                Array.isArray(value.groups) &&
                value.groups.every(
                    (group) =>
                        typeof group?.name === 'string' &&
                        Array.isArray(group.options) &&
                        group.options.length > 0 &&
                        group.options.every(component)
                )
        )
    );
}

export async function carregarPublicado() {
    if (!emHomologacao) return null;
    try {
        const { ok, status, data: snapshot } = await consultarMesmaOrigem(ENDPOINT, { cache: 'no-cache' });
        if (!ok) registrarFalha('catalogo-http-' + status);
        else if (!valido(snapshot)) registrarFalha('catalogo-resposta-invalida');
        else {
            try {
                localStorage.setItem(CACHE, JSON.stringify(snapshot));
            } catch {
                /* Cache opcional. */
            }
            return { snapshot, offline: false };
        }
    } catch {
        registrarFalha('catalogo-rede-ou-timeout');
    }
    try {
        const snapshot = JSON.parse(localStorage.getItem(CACHE));
        if (valido(snapshot)) return { snapshot, offline: true };
    } catch {
        /* Cache inválido ou indisponível. */
    }
    return { snapshot: null, offline: true };
}

export function codificarCatalogo(snapshot) {
    if (!snapshot) return [];
    const products = new Map(snapshot.products.map((item) => [item.id, item]));
    const categories = new Map(snapshot.categories.map((item) => [item.id, item.name]));
    return [...snapshot.products, ...snapshot.combos]
        .map((item) => {
            const combo = Array.isArray(item.fixed);
            return {
                id: item.id,
                cat: combo ? 'Combos' : categories.get(item.category_id),
                nome: item.name,
                desc: item.description,
                img: item.image ? ENDPOINT + '/images/' + item.image.split('/').map(encodeURIComponent).join('/') : '',
                preco: (item.effective_cents ?? item.price_cents) / 100,
                publicado: { item, combo, products }
            };
        })
        .filter(({ cat }) => cat);
}

export async function cotarPublicado(snapshot, carrinho) {
    if (!snapshot || !carrinho.size) throw new Error('O catálogo ainda não está disponível para pedidos.');
    const lines = [...carrinho.values()].map(({ produtoId, quantidade, publicado }) => {
        if (!publicado || publicado.release !== snapshot.release_id) {
            throw new Error('O catálogo mudou. Retire os itens antigos e adicione-os novamente.');
        }
        return { ...publicado.line, catalog_id: produtoId, quantity: quantidade };
    });
    let response;
    try {
        response = await consultarMesmaOrigem(ENDPOINT + '/quote', {
            method: 'POST',
            cache: 'no-store',
            headers: { 'Content-Type': 'application/json', 'X-Mission-Control': '1' },
            body: JSON.stringify({ release_id: snapshot.release_id, lines })
        });
    } catch {
        throw new Error('Não foi possível validar o carrinho. Tente novamente quando a conexão voltar.');
    }
    if ([409, 422].includes(response.status)) {
        throw new Error(
            'Preços, opções ou disponibilidade mudaram. Atualize o cardápio e adicione novamente os itens afetados.'
        );
    }
    if (!response.ok) throw new Error('Não foi possível validar o carrinho. Tente novamente.');
    const quote = response.data;
    if (
        quote?.release_id !== snapshot.release_id ||
        !Array.isArray(quote.items) ||
        quote.items.length !== lines.length ||
        quote.subtotal_cents !== lines.reduce((sum, line) => sum + line.expected_unit_cents * line.quantity, 0) ||
        !quote.items.every(
            (item, index) =>
                item?.catalog_id === lines[index].catalog_id &&
                item.unit_cents === lines[index].expected_unit_cents &&
                item.quantity === lines[index].quantity &&
                item.line_cents === item.unit_cents * item.quantity
        )
    ) {
        throw new Error('A cotação não corresponde ao carrinho. Atualize o cardápio e tente novamente.');
    }
}

function controles(form, groups, preset, nomes) {
    const leitores = [];
    for (const [source, collection] of Object.entries(groups)) {
        for (const [group, spec] of collection.entries()) {
            if (spec.kind === 'variation' && spec.name === preset?.variant_group) {
                nomes.push(preset.variation);
                continue;
            }
            const fieldset = document.createElement('fieldset');
            const legend = document.createElement('legend');
            legend.textContent = spec.name + ' (' + spec.minimum + '–' + spec.maximum + ')';
            const list = document.createElement('div');
            list.className = 'adicionais-lista';
            fieldset.append(legend, list);
            const options = spec.options.map((option) => {
                const label = document.createElement('label');
                label.className = 'adicional-item';
                const input = document.createElement('input');
                input.type = 'checkbox';
                const control = document.createElement('span');
                control.className = 'adicional-controle';
                control.setAttribute('aria-hidden', 'true');
                const name = document.createElement('span');
                name.textContent = option.name;
                label.append(input, control, name);
                if (option.surcharge_cents) {
                    const price = document.createElement('span');
                    price.className = 'adicional-preco';
                    price.textContent = '+ ' + formatarMoeda(option.surcharge_cents / 100);
                    label.append(price);
                }
                list.append(label);
                return { input, option };
            });
            form.append(fieldset);
            leitores.push(() => {
                const chosen = options.filter(({ input }) => input.checked).map(({ option }) => option);
                if (chosen.length < spec.minimum || chosen.length > spec.maximum)
                    throw new Error('Confira a quantidade de opções em ' + spec.name + '.');
                return {
                    selection: chosen.length ? { source, group, options: chosen.map(({ name }) => name) } : null,
                    cents: chosen.reduce((sum, option) => sum + option.surcharge_cents, 0),
                    names: chosen.map(({ name }) => name)
                };
            });
        }
    }
    return () => {
        const rows = leitores.map((read) => read());
        return {
            selections: rows.flatMap(({ selection }) => (selection ? [selection] : [])),
            cents: rows.reduce((sum, row) => sum + row.cents, 0),
            names: [...nomes, ...rows.flatMap((row) => row.names)]
        };
    };
}

export function configurarPublicado(product, release, submit) {
    const { item, combo, products } = product.publicado;
    const dialog = document.createElement('dialog');
    dialog.className = 'detalhes-modal configuracao-publicada';
    const form = document.createElement('form');
    const title = document.createElement('h2');
    title.id = 'titulo-configuracao-publicada';
    title.textContent = item.name;
    dialog.setAttribute('aria-labelledby', title.id);
    const options = document.createElement('div');
    options.className = 'painel-adicionais-conteudo';
    const panel = document.createElement('div');
    panel.className = 'painel-adicionais';
    panel.append(options);
    const feedback = document.createElement('p');
    feedback.setAttribute('role', 'alert');
    const actions = document.createElement('div');
    actions.className = 'adicionais-rodape';
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'alternar-adicionais';
    close.textContent = 'Cancelar';
    close.addEventListener('click', () => dialog.close());
    const add = document.createElement('button');
    add.className = 'confirmar-adicionais';
    add.textContent = 'Adicionar ao carrinho';
    actions.append(close, add);
    form.append(title, panel, feedback, actions);
    dialog.append(form);
    const leitores = [];
    if (combo) {
        function component(group, index, spec, panel) {
            const p = products.get(spec.product_id);
            const names = [spec.quantity + ' × ' + p.name];
            const read = controles(panel, p.groups, spec, names);
            return () => {
                const result = read();
                return {
                    ...result,
                    cents: result.cents * spec.quantity,
                    component: { group, option: index, selections: result.selections }
                };
            };
        }
        item.fixed.forEach((spec, index) => {
            const panel = document.createElement('section');
            const title = document.createElement('h3');
            title.textContent = spec.quantity + ' × ' + products.get(spec.product_id).name;
            panel.append(title);
            options.append(panel);
            leitores.push(component(-1, index, spec, panel));
        });
        item.groups.forEach((group, index) => {
            const label = document.createElement('label');
            label.className = 'campo-pedido';
            label.textContent = group.name;
            const select = document.createElement('select');
            select.append(...group.options.map((spec, i) => new Option(products.get(spec.product_id).name, String(i))));
            label.append(select);
            const panel = document.createElement('section');
            options.append(label, panel);
            let read;
            const update = () => {
                panel.replaceChildren();
                const choice = Number(select.value);
                read = component(index, choice, group.options[choice], panel);
            };
            select.addEventListener('change', update);
            update();
            leitores.push(() => read());
        });
    } else {
        leitores.push(controles(options, item.groups, null, []));
    }
    function config() {
        const rows = leitores.map((read) => read());
        return {
            release,
            label: rows.flatMap((row) => row.names).join(' · '),
            line: {
                kind: combo ? 'combo' : 'product',
                expected_unit_cents:
                    (item.effective_cents ?? item.price_cents) + rows.reduce((sum, row) => sum + row.cents, 0),
                ...(combo ? { components: rows.map(({ component }) => component) } : { selections: rows[0].selections })
            }
        };
    }
    if (!combo && Object.values(item.groups).every((group) => !group.length)) return submit(config());

    const total = document.createElement('p');
    total.className = 'adicionais-total';
    total.setAttribute('role', 'status');
    actions.prepend(total);
    function updateTotal() {
        try {
            total.textContent = 'Valor por unidade: ' + formatarMoeda(config().line.expected_unit_cents / 100);
        } catch {
            total.textContent = 'Escolha as opções obrigatórias para conferir o valor.';
        }
    }
    form.addEventListener('change', updateTotal);
    updateTotal();
    return new Promise((resolve) => {
        dialog.addEventListener('cancel', (event) => {
            if (add.disabled) event.preventDefault();
        });
        form.addEventListener('submit', async (event) => {
            event.preventDefault();
            if (add.disabled) return;
            add.disabled = close.disabled = true;
            try {
                if (!(await submit(config()))) {
                    feedback.textContent = 'Não foi possível adicionar. Confira a quantidade no carrinho.';
                    return;
                }
                dialog.close();
                resolve(true);
            } catch (error) {
                feedback.textContent = error.message;
            } finally {
                add.disabled = close.disabled = false;
            }
        });
        dialog.addEventListener(
            'close',
            () => {
                dialog.remove();
                resolve(false);
            },
            { once: true }
        );
        document.body.append(dialog);
        dialog.showModal();
    });
}
