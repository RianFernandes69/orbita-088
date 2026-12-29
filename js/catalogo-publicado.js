import { consultarMesmaOrigem } from './requisicao.js';
import { registrarFalha } from './diagnostico.js';
import { formatarMoeda } from './monetario.js';
import { normalizarBusca } from './util.js';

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

export const hamburguerPublicado = (produto) =>
    Boolean(produto?.publicado && !produto.publicado.combo && normalizarBusca(produto.cat) === 'hamburgueres');

export function gruposEditaveis(produto) {
    if (!hamburguerPublicado(produto)) return [];
    return Object.entries(produto.publicado.item.groups).flatMap(([source, groups]) =>
        groups.map((group, index) => ({
            source,
            index,
            nome: group.name,
            minimum: group.minimum,
            maximum: group.maximum,
            options: group.options.map((option, i) => ({
                id: `${source}-${index}-${i}`,
                nome: option.name,
                preco: option.surcharge_cents / 100,
                centavos: option.surcharge_cents
            }))
        }))
    );
}

export function selecoesEditaveis(produto, ids) {
    return gruposEditaveis(produto).map((group) => ({
        ...group,
        escolhidas: group.options.filter((option) => ids.includes(option.id))
    }));
}

export function migrarHamburguerPublicado(produto, publicado, release) {
    if (
        !hamburguerPublicado(produto) ||
        publicado.release !== release ||
        publicado.editavel ||
        publicado.line.kind !== 'product' ||
        !Array.isArray(publicado.line.selections)
    )
        return null;
    const selecionadas = [];
    const groups = gruposEditaveis(produto);
    for (const selection of publicado.line.selections) {
        const group = groups.find(({ source, index }) => selection?.source === source && selection.group === index);
        if (!group || !Array.isArray(selection.options)) return null;
        for (const name of selection.options) {
            const option = group.options.find(({ nome }) => nome === name);
            if (!option || selecionadas.includes(option)) return null;
            selecionadas.push(option);
        }
    }
    const base = publicado.line.expected_unit_cents - selecionadas.reduce((sum, item) => sum + item.centavos, 0);
    if (base < 0) return null;
    return {
        adicionais: selecionadas.map(({ id }) => id),
        publicado: {
            release,
            label: '',
            editavel: true,
            line: { kind: 'product', expected_unit_cents: base, selections: [] }
        }
    };
}

function linhasPublicadas(snapshot, carrinho, incluirObservacao = false) {
    if (!snapshot || !carrinho.size) throw new Error('O catálogo ainda não está disponível para pedidos.');
    const categories = new Map(snapshot.categories.map(({ id, name }) => [id, name]));
    const products = new Map(snapshot.products.map((item) => [item.id, item]));
    return [...carrinho.values()].map(({ produtoId, quantidade, publicado, adicionais, observacao }) => {
        if (!publicado || publicado.release !== snapshot.release_id) {
            throw new Error('O catálogo mudou. Retire os itens antigos e adicione-os novamente.');
        }
        const line = { ...publicado.line, catalog_id: produtoId, quantity: quantidade };
        if (incluirObservacao) line.note = observacao?.trim() || '';
        if (!publicado.editavel) return line;
        const item = products.get(produtoId);
        const groups = selecoesEditaveis({ cat: categories.get(item?.category_id), publicado: { item } }, adicionais);
        if (
            groups.some(
                ({ escolhidas, minimum, maximum }) => escolhidas.length < minimum || escolhidas.length > maximum
            ) ||
            groups.reduce((sum, group) => sum + group.escolhidas.length, 0) !== adicionais.length
        ) {
            throw new Error('Confira os adicionais no carrinho antes de finalizar.');
        }
        line.selections = groups
            .filter(({ escolhidas }) => escolhidas.length)
            .map(({ source, index, escolhidas }) => ({
                source,
                group: index,
                options: escolhidas.map(({ nome }) => nome)
            }));
        line.expected_unit_cents += groups.reduce(
            (sum, { escolhidas }) => sum + escolhidas.reduce((total, item) => total + item.centavos, 0),
            0
        );
        return line;
    });
}

export async function cotarPublicado(snapshot, carrinho) {
    const lines = linhasPublicadas(snapshot, carrinho);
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

const CHAVE_TENTATIVA = 'orbita-tentativa-pedido';
let ultimaTentativa;

export function reiniciarTentativaPublicada() {
    ultimaTentativa = undefined;
    try {
        sessionStorage.removeItem(CHAVE_TENTATIVA);
    } catch {
        // Sem permissão de armazenamento, a tentativa permanece restrita à página.
    }
}

export async function registrarPedidoPublicado(snapshot, carrinho, pedido) {
    const payload = { ...pedido, release_id: snapshot.release_id, lines: linhasPublicadas(snapshot, carrinho, true) };
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(payload)));
    const identificador = Array.from(new Uint8Array(digest)).join('.');
    if (!ultimaTentativa) {
        try {
            ultimaTentativa = JSON.parse(sessionStorage.getItem(CHAVE_TENTATIVA));
        } catch {
            ultimaTentativa = null;
        }
    }
    if (ultimaTentativa?.identificador !== identificador || !uuid.test(ultimaTentativa?.codigo)) {
        ultimaTentativa = { identificador, codigo: crypto.randomUUID() };
        try {
            sessionStorage.setItem(CHAVE_TENTATIVA, JSON.stringify(ultimaTentativa));
        } catch {
            // A mesma tentativa ainda pode ser reenviada nesta página.
        }
    }

    let response;
    try {
        response = await consultarMesmaOrigem(ENDPOINT + '/orders', {
            lerErro: true,
            method: 'POST',
            cache: 'no-store',
            headers: { 'Content-Type': 'application/json', 'X-Mission-Control': '1' },
            body: JSON.stringify({ ...payload, attempt: ultimaTentativa.codigo })
        });
    } catch {
        throw new Error('Não foi possível confirmar se o pedido chegou. Tente de novo com os mesmos dados.');
    }
    if (response.data?.code === 'store_closed')
        throw new Error('A loja fechou antes de registrar o pedido. Os pedidos reabrem às 18h, no horário de Tianguá.');
    if (response.status === 409) throw new Error('Confira o pedido e atualize o cardápio antes de tentar de novo.');
    if (response.data?.code === 'address_not_verified')
        throw new Error('Não encontramos essa rua nesse bairro de Tianguá. Confira os nomes ou fale com a loja.');
    if (response.data?.code === 'address_lookup_unavailable')
        throw new Error('Não foi possível consultar o endereço agora. Tente novamente ou fale com a loja.');
    if (response.status === 422) throw new Error('Confira os dados do pedido, a região de entrega e o pagamento.');
    if (response.status === 429) throw new Error('Aguarde alguns minutos e tente novamente com os mesmos dados.');
    if (
        !response.ok ||
        !/^ORB-[0-9]{6,}$/.test(response.data?.code) ||
        response.data?.total_cents !== payload.expected_total_cents
    ) {
        throw new Error('Não foi possível confirmar se o pedido chegou. Tente de novo com os mesmos dados.');
    }
    return response.data.code;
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
            fieldset.append(legend);
            const options = spec.options.map((option) => {
                const label = document.createElement('label');
                const input = document.createElement('input');
                input.type = 'checkbox';
                label.append(
                    input,
                    ' ' +
                        option.name +
                        (option.surcharge_cents ? ' +' + formatarMoeda(option.surcharge_cents / 100) : '')
                );
                fieldset.append(label);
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
    dialog.className = 'configuracao-publicada';
    const form = document.createElement('form');
    const title = document.createElement('h2');
    title.id = 'titulo-configuracao-publicada';
    title.textContent = item.name;
    dialog.setAttribute('aria-labelledby', title.id);
    const options = document.createElement('div');
    const feedback = document.createElement('p');
    feedback.setAttribute('role', 'alert');
    const actions = document.createElement('div');
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = 'Cancelar';
    close.addEventListener('click', () => dialog.close());
    const add = document.createElement('button');
    add.textContent = 'Adicionar ao carrinho';
    actions.append(close, add);
    form.append(title, options, feedback, actions);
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
    total.setAttribute('role', 'status');
    options.after(total);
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
