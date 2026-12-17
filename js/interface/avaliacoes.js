import { consultarMesmaOrigem } from '../requisicao.js';
import { comportamentoRolagem } from './dom.js';

const section = document.querySelector('#avaliacoes');
const dialog = document.querySelector('#form-avaliacao');
const form = dialog.querySelector('form');
const track = section.querySelector('[data-review-track]');
const summary = section.querySelector('[data-review-summary]');
const emptyStars = section.querySelector('[data-review-empty]');
const previous = section.querySelector('[data-review-prev]');
const next = section.querySelector('[data-review-next]');
const more = section.querySelector('[data-review-more]');
const feedback = form.querySelector('[data-review-feedback]');
const submit = form.querySelector('[type="submit"]');
const open = section.querySelector('[data-review-open]');
const closeButtons = [...dialog.querySelectorAll('[data-review-close]')];
const cancel = form.querySelector('[data-review-close]');
const heading = dialog.querySelector('h2');
const ratingDescription = form.querySelector('#review-rating-description');
const fields = [
    [form.elements.token, 'Use os 43 caracteres do código recebido no convite.'],
    [form.elements.name, 'Informe o nome ou apelido que deseja exibir.']
];
const ratingLabels = [
    '1 estrela · Muito ruim',
    '2 estrelas · Ruim',
    '3 estrelas · Regular',
    '4 estrelas · Boa',
    '5 estrelas · Excelente'
];
const touched = new Set();
const endpoint = '/api/v1/reviews';
let sent = false;
let sending = false;
let returnFocus;

function node(tag, text) {
    const element = document.createElement(tag);
    element.textContent = text;
    return element;
}

function stars(rating) {
    const count = Math.round(rating);
    const label = node('span', '★'.repeat(count) + '☆'.repeat(5 - count));
    label.className = 'review-stars';
    label.setAttribute('role', 'img');
    label.setAttribute('aria-label', `${rating.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} de 5 estrelas`);
    return label;
}

function updateControls() {
    previous.hidden = next.hidden = track.scrollWidth <= track.clientWidth + 1;
    previous.disabled = track.scrollLeft <= 1;
    next.disabled = track.scrollLeft + track.clientWidth >= track.scrollWidth - 1;
}

function step(direction) {
    track.scrollBy({ left: direction * track.clientWidth, behavior: comportamentoRolagem() });
}

async function load() {
    more.disabled = true;
    try {
        const { ok, data } = await consultarMesmaOrigem(
            endpoint + '?' + new URLSearchParams({ offset: track.childElementCount }),
            {},
            15000
        );
        if (!ok || !Array.isArray(data?.items)) throw new Error();
        const { items, average, total } = data;
        emptyStars.hidden = total !== 0;
        summary.replaceChildren();
        if (total) {
            summary.append(
                stars(average),
                ` ${average.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} de 5 · ${total} ${total === 1 ? 'avaliação publicada' : 'avaliações publicadas'}`
            );
        } else {
            summary.textContent = 'Ainda não há avaliações publicadas.';
        }
        for (const item of items) {
            const article = node('article', '');
            article.append(stars(item.rating), node('h3', item.name));
            if (item.comment) article.append(node('p', item.comment));
            if (item.reply) {
                const reply = node('blockquote', '');
                reply.append(node('strong', 'Resposta da Órbita 088'), node('p', item.reply));
                article.append(reply);
            }
            track.append(article);
        }
        const count = track.childElementCount;
        track.hidden = !count;
        more.hidden = count >= total || !items.length;
        section.hidden = false;
        updateControls();
    } catch {
        if (!section.hidden) summary.textContent = 'Não foi possível carregar mais avaliações. Tente novamente.';
    } finally {
        more.disabled = false;
    }
}

previous.addEventListener('click', () => step(-1));
next.addEventListener('click', () => step(1));
more.addEventListener('click', () => void load());
track.addEventListener('scroll', updateControls, { passive: true });
window.addEventListener('resize', updateControls, { passive: true });
function updateForm() {
    const name = form.elements.name;
    name.setCustomValidity(name.value && !name.value.trim() ? fields[1][1] : '');
    for (const [field, message] of fields) {
        const invalid = touched.has(field) && !field.validity.valid;
        if (invalid) field.setAttribute('aria-invalid', 'true');
        else field.removeAttribute('aria-invalid');
        form.querySelector('#' + field.id + '-error').textContent = invalid ? message : '';
    }
    const rating = Number(form.elements.rating.value);
    const description = ratingLabels[rating - 1] || 'Selecione de 1 a 5 estrelas.';
    if (ratingDescription.textContent !== description) ratingDescription.textContent = description;
    submit.disabled = sent || sending || !form.checkValidity();
}

function showReview(opener = open) {
    returnFocus = opener;
    touched.clear();
    updateForm();
    dialog.showModal();
    heading.focus();
}

function reviewFeedback(state, message) {
    feedback.dataset.state = state;
    feedback.textContent = message;
}

open.addEventListener('click', () => showReview(open));
form.addEventListener('input', updateForm);
form.addEventListener('focusout', (event) => {
    if (!fields.some(([field]) => field === event.target)) return;
    touched.add(event.target);
    updateForm();
});
for (const button of closeButtons)
    button.addEventListener('click', () => {
        if (!sending) dialog.close();
    });
dialog.addEventListener('cancel', (event) => {
    if (sending) event.preventDefault();
});
dialog.addEventListener('close', () => {
    if (returnFocus?.isConnected) returnFocus.focus();
});
form.addEventListener('submit', async (event) => {
    event.preventDefault();
    updateForm();
    if (submit.disabled || sending) return;
    const input = Object.fromEntries(new FormData(form));
    sending = true;
    for (const button of closeButtons) button.disabled = true;
    submit.textContent = 'Enviando…';
    updateForm();
    reviewFeedback('loading', 'Enviando avaliação…');
    try {
        const response = await consultarMesmaOrigem(
            endpoint,
            {
                method: 'POST',
                cache: 'no-store',
                headers: { 'Content-Type': 'application/json', 'X-Mission-Control': '1' },
                body: JSON.stringify({ ...input, rating: Number(input.rating) })
            },
            15000
        );
        if (response.ok) {
            sent = true;
            form.reset();
            touched.clear();
            reviewFeedback('success', 'Avaliação recebida e encaminhada para moderação.');
        } else {
            reviewFeedback(
                'error',
                response.status === 422
                    ? 'Confira os dados e use um convite válido de um pedido concluído.'
                    : response.status === 429
                      ? 'Muitas tentativas. Aguarde um minuto para tentar novamente.'
                      : 'Não foi possível enviar a avaliação. Tente novamente.'
            );
        }
    } catch {
        reviewFeedback('error', 'Não foi possível confirmar o envio. Verifique a conexão.');
    } finally {
        sending = false;
        for (const button of closeButtons) button.disabled = false;
        submit.textContent = 'Enviar avaliação';
        updateForm();
        if (sent) cancel.focus();
    }
});

const fragment = new URLSearchParams(location.hash.slice(1));
const convite = fragment.get('convite');
if (convite && /^[A-Za-z0-9_-]{43}$/.test(convite)) {
    history.replaceState(history.state, '', location.pathname + location.search + '#avaliacoes');
    form.elements.token.value = convite;
    await load();
    if (!section.hidden) showReview();
} else if (location.pathname.startsWith('/homologacao/')) {
    void load();
}
