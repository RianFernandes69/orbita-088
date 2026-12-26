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
const picker = form.querySelector('[data-review-rating]');
const number = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
const ratingLabels = ['Muito ruim', 'Ruim', 'Regular', 'Boa', 'Excelente'];
const endpoint = '/api/v1/reviews';
const mobile = matchMedia('(max-width: 860px)');
let sent = false;
let sending = false;
let returnFocus;
let submissionKey;

function node(tag, text) {
    const element = document.createElement(tag);
    element.textContent = text;
    return element;
}

function starFill(rating, index) {
    return rating >= index ? 'full' : rating > index - 1 ? 'half' : 'empty';
}

function stars(rating) {
    const label = node('span', '');
    label.className = 'review-stars';
    label.setAttribute('role', 'img');
    label.setAttribute('aria-label', `${number.format(rating)} de 5 estrelas`);
    for (let index = 1; index <= 5; index += 1) {
        const star = node('span', '☆');
        star.dataset.fill = starFill(rating, index);
        star.setAttribute('aria-hidden', 'true');
        label.append(star);
    }
    return label;
}

for (let index = 1; index <= 5; index += 1) {
    const star = node('div', '');
    star.className = 'review-star-choice';
    star.dataset.fill = 'empty';
    const glyph = node('span', '☆');
    glyph.className = 'review-star-glyph';
    glyph.setAttribute('aria-hidden', 'true');
    star.append(glyph);
    for (const value of [index - 0.5, index]) {
        const control = document.createElement('input');
        control.type = 'radio';
        control.name = 'rating';
        control.value = String(value);
        control.required = true;
        control.setAttribute('aria-label', `${number.format(value)} de 5 estrelas`);
        star.append(control);
    }
    picker.append(star);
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
    if (more.disabled) return;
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
                ` ${number.format(average)} de 5 · ${total} ${total === 1 ? 'avaliação publicada' : 'avaliações publicadas'}`
            );
        } else {
            summary.textContent = 'Ainda não há avaliações publicadas.';
        }
        for (const item of items) {
            const article = node('article', '');
            article.append(
                stars(item.rating),
                node('h3', item.name),
                node('small', item.verified_purchase ? 'Compra verificada' : 'Sem compra verificada')
            );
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
        open.disabled = false;
        updateControls();
    } catch {
        if (!section.hidden)
            summary.textContent = track.childElementCount
                ? 'Não foi possível carregar mais avaliações. Tente novamente.'
                : 'As avaliações estão indisponíveis. Toque em Avaliações para tentar novamente.';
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
    const rating = Number(form.elements.rating.value);
    const description = rating
        ? `${number.format(rating)} de 5 · ${ratingLabels[Math.ceil(rating) - 1]}`
        : 'Selecione de 0,5 a 5 estrelas.';
    [...picker.children].forEach((star, index) => {
        star.dataset.fill = starFill(rating, index + 1);
    });
    if (ratingDescription.textContent !== description) ratingDescription.textContent = description;
    submit.disabled = sent || sending || !form.checkValidity();
}

function showReview(opener = open) {
    returnFocus = opener;
    updateForm();
    dialog.showModal();
    heading.focus();
}

function reviewFeedback(state, message) {
    feedback.dataset.state = state;
    feedback.textContent = message;
}

open.addEventListener('click', () => showReview(open));
form.addEventListener('input', () => {
    if (!sending) submissionKey = undefined;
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
    const payload = { rating: Number(input.rating) };
    for (const key of ['name', 'comment']) if (input[key]?.trim()) payload[key] = input[key].trim();
    submissionKey ??= crypto.randomUUID();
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
                headers: {
                    'Content-Type': 'application/json',
                    'X-Mission-Control': '1',
                    'Idempotency-Key': submissionKey
                },
                body: JSON.stringify(payload)
            },
            15000
        );
        if (response.ok) {
            sent = true;
            form.reset();
            reviewFeedback('success', 'Avaliação recebida e encaminhada para moderação.');
        } else {
            reviewFeedback(
                'error',
                response.status === 422
                    ? 'Confira a nota e os campos opcionais.'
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

function revealMobileReviews() {
    if (!mobile.matches || (!section.hidden && !open.disabled)) return;
    section.hidden = false;
    track.hidden = true;
    open.disabled = true;
    summary.textContent = 'Carregando avaliações…';
    void load();
}

document.querySelector('#nav a[href="#avaliacoes"]')?.addEventListener('click', revealMobileReviews);
window.addEventListener('hashchange', () => {
    if (location.hash === '#avaliacoes') revealMobileReviews();
});

const fragment = new URLSearchParams(location.hash.slice(1));
const convite = fragment.get('convite');
if (convite && /^[A-Za-z0-9_-]{43}$/.test(convite)) {
    history.replaceState(history.state, '', location.pathname + location.search + '#avaliacoes');
    await load();
    if (!section.hidden) showReview();
} else if (mobile.matches && location.hash === '#avaliacoes') {
    revealMobileReviews();
    requestAnimationFrame(() => section.scrollIntoView());
} else if (location.pathname.startsWith('/homologacao/')) {
    void load();
}
