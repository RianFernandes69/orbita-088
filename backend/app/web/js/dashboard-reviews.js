import { bars } from './dashboard-reports.js';
import { moduleLoading, moduleState } from './module-states.js';
import { api } from './api.js';
import { dateTime, byId, element, message, showFeedback } from './dashboard-ui.js';

const endpoint = '/admin/reviews';
const pageSize = 20;
const labels = {
    pending: 'Em moderação',
    published: 'Publicada',
    rejected: 'Rejeitada',
    hidden: 'Oculta'
};
const number = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
const ratings = Array.from({ length: 10 }, (_, index) => (10 - index) / 2);

export function reviewSummary(total, distribution) {
    const counts = Object.fromEntries(ratings.map((rating) => [rating, distribution[rating] ?? 0]));
    const positive = ratings.filter((rating) => rating >= 4).reduce((sum, rating) => sum + counts[rating], 0);
    const negative = ratings.filter((rating) => rating < 3).reduce((sum, rating) => sum + counts[rating], 0);
    return {
        counts,
        positive,
        neutral: total - positive - negative,
        negative,
        satisfaction: total ? (100 * positive) / total : null
    };
}

export function reviewFilterParams(entries, offset = 0) {
    const query = new URLSearchParams({ offset });
    for (const [key, value] of entries) {
        if (value) query.set(key, value);
    }
    const advancedCount = ['start', 'end', 'rating', 'status'].filter((key) => query.has(key)).length;
    return { query, advancedCount };
}

export function setupReviews(onExpired) {
    const filters = byId('review-filters');
    const feedback = byId('review-feedback');
    const statistics = byId('review-indicators');
    const results = byId('review-results');
    const history = byId('review-history').parentElement;
    const clear = byId('review-clear');
    const toggle = byId('review-filter-toggle');
    const advanced = byId('review-advanced-filters');
    const count = byId('review-filter-count');
    const previous = byId('review-previous');
    const next = byId('review-next');
    let offset = 0;
    let generation = 0;

    function setAdvancedOpen(open) {
        advanced.hidden = !open;
        toggle.setAttribute('aria-expanded', String(open));
    }

    function updateFilterCount(advancedCount) {
        count.hidden = !advancedCount;
        count.textContent = advancedCount ? String(advancedCount) : '';
        toggle.dataset.filtered = String(Boolean(advancedCount));
    }

    function errorFeedback(error) {
        if (error.status === 401) onExpired();
        else showFeedback(message(error), { target: feedback });
    }

    function reviewForm(review) {
        const article = element('article', undefined, 'panel form-stack review-admin-card');
        article.dataset.review = review.id;
        const form = element('form', undefined, 'form-stack');
        const state = element('select');
        for (const [value, label] of Object.entries(labels)) state.add(new Option(label, value));
        state.value = review.status;
        const statusLabel = element('label', 'Moderação');
        const select = element('span', undefined, 'select-field');
        select.append(state);
        statusLabel.append(select);
        const reply = element('textarea');
        reply.rows = 3;
        reply.maxLength = 1000;
        reply.value = review.reply;
        const replyLabel = element('label', 'Resposta oficial');
        replyLabel.append(reply);
        const submit = element('button', 'Salvar moderação', 'button primary');
        submit.type = 'submit';
        form.append(statusLabel, replyLabel, submit);
        const heading = element('header', undefined, 'review-history-heading');
        const identity = element('div');
        identity.append(
            element('h3', `${review.name} · ${number.format(review.rating)}/5`),
            element(
                'p',
                `${review.code || 'Sem compra verificada'} · ${dateTime.format(new Date(review.created_at))} · ${labels[review.status]}`,
                'muted'
            )
        );
        const score = element('span', undefined, 'review-stars');
        for (let index = 1; index <= 5; index += 1) {
            const star = element('span', '☆');
            star.dataset.fill = review.rating >= index ? 'full' : review.rating > index - 1 ? 'half' : 'empty';
            score.append(star);
        }
        score.setAttribute('aria-hidden', 'true');
        heading.append(identity, score);
        article.append(heading, element('p', review.comment || 'Sem comentário.'), form);
        form.addEventListener('submit', async (event) => {
            event.preventDefault();
            const moderation = { revision: review.revision, status: state.value, reply: reply.value };
            submit.disabled = state.disabled = reply.disabled = true;
            try {
                const { revision } = await api.patch(endpoint + '/' + review.id, moderation);
                review.revision = revision;
                if (!article.isConnected) return;
                if (!(await load())) return;
                showFeedback('Moderação registrada.', { target: feedback, success: true });
                const updated = [...results.children].find((card) => card.dataset.review === String(review.id));
                if (document.activeElement === document.body) updated?.querySelector('button[type="submit"]')?.focus();
            } catch (error) {
                if (article.isConnected) errorFeedback(error);
            } finally {
                submit.disabled = state.disabled = reply.disabled = false;
            }
        });
        return article;
    }

    function renderIndicators({ total, average, distribution, evolution, pending }) {
        const trend = element('details');
        const daily = element('ul', undefined, 'data-list');
        for (const { date, total, average } of evolution) {
            daily.append(
                element(
                    'li',
                    `${date.split('-').reverse().join('/')} · ${number.format(average)}/5 · ${total} avaliação(ões)`
                )
            );
        }
        trend.append(element('summary', 'Evolução diária dos últimos 90 dias com avaliações'), daily);
        const { positive, neutral, negative, satisfaction, counts } = reviewSummary(total, distribution);
        const cards = element('dl', undefined, 'review-scorecards');
        for (const [label, value] of [
            ['Nota média', average === null ? '—' : number.format(average) + '/5'],
            ['Avaliações', total],
            ['Satisfação', satisfaction === null ? '—' : number.format(satisfaction) + '%'],
            ['Pendentes de moderação', pending]
        ]) {
            const card = element('div', undefined, 'review-scorecard');
            card.append(element('dt', label), element('dd', String(value)));
            cards.append(card);
        }
        statistics.replaceChildren(cards);
        const distributionPanel = element('section', undefined, 'review-distribution');
        distributionPanel.append(
            element('h2', 'Distribuição por nota'),
            bars(
                ratings.map((rating) => [
                    number.format(rating) + (rating === 1 ? ' estrela' : ' estrelas'),
                    counts[rating]
                ])
            )
        );
        const sentiment = element('dl', undefined, 'review-sentiment');
        for (const [tone, label, value] of [
            ['positive', 'Positivas', positive],
            ['neutral', 'Neutras', neutral],
            ['negative', 'Negativas', negative]
        ]) {
            const item = element('div');
            item.dataset.tone = tone;
            const count = element('dd', String(value));
            if (total) {
                count.append(element('small', ' · ' + number.format(100 * value / total) + '%', 'muted'));
            }
            const meter = element('meter');
            meter.min = 0;
            meter.max = Math.max(1, total);
            meter.value = value;
            meter.setAttribute('aria-hidden', 'true');
            count.append(meter);
            item.append(element('dt', label), count);
            sentiment.append(item);
        }
        const summary = element('section', undefined, 'review-sentiment-panel');
        summary.append(
            element('h2', 'Satisfação'),
            sentiment,
            element(
                'small',
                total
                    ? 'Notas de 4 a 5 contam como positivas.'
                    : 'A satisfação será calculada quando houver avaliações.',
                'muted'
            )
        );
        const breakdown = element('div', undefined, 'review-breakdown');
        breakdown.classList.toggle('review-breakdown-empty', !total);
        breakdown.append(distributionPanel, summary);
        statistics.append(breakdown, ...(evolution.length ? [trend] : []));
    }

    async function load() {
        const request = ++generation;
        const { query, advancedCount } = reviewFilterParams(new FormData(filters), offset);
        updateFilterCount(advancedCount);
        const filtered = [...query.keys()].some((key) => key !== 'offset');
        results.replaceChildren();
        history.hidden = true;
        previous.hidden = next.hidden = true;
        statistics.replaceChildren(moduleLoading('Carregando avaliações…'));
        showFeedback('', { target: feedback });
        try {
            const data = await api.get(endpoint + '?' + query);
            if (request !== generation) return;
            if (offset && !data.items.length) {
                offset = Math.max(0, Math.floor((data.total - 1) / pageSize) * pageSize);
                return await load();
            }
            renderIndicators(data);
            results.replaceChildren(
                ...(data.items.length
                    ? data.items.map(reviewForm)
                    : [
                          moduleState(
                              filtered ? 'Nenhuma avaliação corresponde aos filtros.' : 'Ainda não há avaliações.',
                              filtered
                                  ? 'Ajuste a busca ou limpe os filtros para ver o histórico.'
                                  : 'As avaliações recebidas pelo cardápio aparecerão aqui.'
                          )
                      ])
            );
            history.hidden = false;
            previous.hidden = offset === 0;
            next.hidden = offset + pageSize >= data.total;
            showFeedback('', { target: feedback });
            return true;
        } catch (error) {
            if (request !== generation) return;
            statistics.replaceChildren();
            errorFeedback(error);
            if (error.status !== 401)
                statistics.append(
                    moduleState('Avaliações indisponíveis', null, {
                        label: 'Tentar novamente',
                        run: () => void load()
                    })
                );
        }
    }

    toggle.addEventListener('click', () => setAdvancedOpen(advanced.hidden));
    advanced.addEventListener('change', () => {
        updateFilterCount(reviewFilterParams(new FormData(filters)).advancedCount);
    });
    filters.addEventListener('submit', (event) => {
        event.preventDefault();
        offset = 0;
        void load();
    });
    clear.addEventListener('click', () => {
        filters.reset();
        setAdvancedOpen(false);
        offset = 0;
        filters.querySelector('input').focus();
        void load();
    });
    previous.addEventListener('click', () => {
        offset -= pageSize;
        void load();
    });
    next.addEventListener('click', () => {
        offset += pageSize;
        void load();
    });
    return () => {
        offset = 0;
        return load();
    };
}
