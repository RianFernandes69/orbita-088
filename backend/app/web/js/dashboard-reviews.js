import { setupReviewCalendar } from './review-calendar.js';
import { bars } from './dashboard-reports.js';
import { moduleLoading, moduleState } from './module-states.js';
import { api } from './api.js';
import { dateTime, byId, element, icon, message, showFeedback } from './dashboard-ui.js';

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
        const term = key === 'q' ? value.trim() : value;
        if (term) query.set(key, term);
    }
    const advancedCount = ['start', 'end', 'rating', 'status'].filter((key) => query.has(key)).length;
    return { query, advancedCount };
}

function reviewStars(rating) {
    const score = element('span', undefined, 'review-stars');
    score.setAttribute('aria-hidden', 'true');
    for (let index = 1; index <= 5; index += 1) {
        const fill = rating >= index ? 'full' : rating > index - 1 ? 'half' : 'empty';
        const star = element('span', fill === 'full' ? '★' : '☆');
        star.dataset.fill = fill;
        score.append(star);
    }
    return score;
}

export function setupReviews({ onExpired, canModerate }) {
    const filters = byId('review-filters');
    setupReviewCalendar(filters);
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
    let appliedFilters = false;

    function setAdvancedOpen(open) {
        advanced.hidden = !open;
        toggle.setAttribute('aria-expanded', String(open));
    }

    function updateFilterControls({ query, advancedCount }) {
        clear.hidden = !appliedFilters && !query.has('q') && !advancedCount;
        count.hidden = !advancedCount;
        count.textContent = advancedCount ? String(advancedCount) : '';
        toggle.dataset.filtered = String(Boolean(advancedCount));
    }

    function errorFeedback(error) {
        if (error.status === 401) onExpired();
        else showFeedback(message(error), { target: feedback });
    }

    function reviewCard(review) {
        const article = element('article', undefined, 'panel form-stack review-admin-card');
        article.dataset.review = review.id;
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
        heading.append(identity, reviewStars(review.rating));
        article.append(heading, element('p', review.comment || 'Sem comentário.'));
        if (!canModerate()) {
            if (review.reply) {
                const reply = element('div', undefined, 'review-readonly-reply');
                reply.append(element('strong', 'Resposta oficial'), element('p', review.reply));
                article.append(reply);
            }
            return article;
        }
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
        article.append(form);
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
        if (!total) {
            statistics.replaceChildren();
            return;
        }
        const trend = element('details', undefined, 'review-trend');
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
        for (const [symbol, label, value] of [
            ['star', 'Nota média', average === null ? '—' : number.format(average) + '/5'],
            ['receipt', 'Avaliações', number.format(total)],
            ['bars', 'Satisfação', satisfaction === null ? '—' : number.format(satisfaction) + '%'],
            ['clock', 'Pendentes de moderação', number.format(pending)]
        ]) {
            const card = element('div', undefined, 'review-scorecard');
            const term = element('dt');
            term.append(icon(symbol), element('span', label));
            card.append(term, element('dd', String(value)));
            cards.append(card);
        }
        statistics.replaceChildren(cards);
        const distributionPanel = element('section', undefined, 'review-distribution');
        const distributionBars = bars(
            ratings.map((rating) => [
                number.format(rating) + (rating === 1 ? ' estrela' : ' estrelas'),
                counts[rating]
            ])
        );
        for (const [index, row] of [...distributionBars.children].entries()) {
            row.firstElementChild.replaceWith(reviewStars(ratings[index]));
        }
        distributionPanel.append(element('h2', 'Distribuição por nota'), distributionBars);
        const composition = element('div', undefined, 'review-composition');
        composition.setAttribute('aria-hidden', 'true');
        const sentiment = element('dl', undefined, 'review-sentiment');
        for (const [tone, label, range, value] of [
            ['positive', 'Positivas', '4 a 5 estrelas', positive],
            ['neutral', 'Neutras', '3 a 3,5 estrelas', neutral],
            ['negative', 'Negativas', '0,5 a 2,5 estrelas', negative]
        ]) {
            if (value > 0) {
                const segment = element('span');
                segment.dataset.tone = tone;
                segment.style.flexGrow = String(value);
                composition.append(segment);
            }
            const item = element('div');
            item.dataset.tone = tone;
            const term = element('dt', label);
            term.append(element('small', range));
            const count = element('dd');
            count.append(
                element('strong', number.format(100 * value / total) + '%'),
                element('small', value === 1 ? '1 avaliação' : number.format(value) + ' avaliações')
            );
            item.append(term, count);
            sentiment.append(item);
        }
        const summary = element('section', undefined, 'review-sentiment-panel');
        summary.append(element('h2', 'Composição da satisfação'), composition, sentiment);
        const breakdown = element('div', undefined, 'review-breakdown');
        breakdown.append(distributionPanel, summary);
        statistics.append(breakdown, ...(evolution.length ? [trend] : []));
    }

    async function load() {
        const request = ++generation;
        const selection = reviewFilterParams(new FormData(filters), offset);
        const { query, advancedCount } = selection;
        const filtered = query.has('q') || advancedCount > 0;
        appliedFilters = filtered;
        updateFilterControls(selection);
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
            history.dataset.empty = String(!data.items.length);
            if (data.items.length) {
                results.replaceChildren(...data.items.map(reviewCard));
            } else {
                const empty = moduleState(
                    filtered ? 'Nenhuma avaliação corresponde aos filtros.' : 'Ainda não há avaliações.',
                    filtered
                        ? 'Ajuste a busca ou limpe os filtros para ver o histórico.'
                        : 'As notas e os gráficos aparecem aqui depois da primeira avaliação.'
                );
                const symbol = element('span', undefined, 'review-empty-icon');
                symbol.append(icon(filtered ? 'search' : 'star'));
                empty.prepend(symbol);
                results.replaceChildren(empty);
            }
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
    const syncFilters = () => updateFilterControls(reviewFilterParams(new FormData(filters)));
    filters.addEventListener('input', syncFilters);
    filters.addEventListener('change', syncFilters);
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
