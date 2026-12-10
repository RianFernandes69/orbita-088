import { bars } from './dashboard-reports.js';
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
const number = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });

export function setupReviews(onExpired) {
    const filters = byId('review-filters');
    const feedback = byId('review-feedback');
    const statistics = byId('review-indicators');
    const results = byId('review-results');
    const previous = byId('review-previous');
    const next = byId('review-next');
    let offset = 0;
    let generation = 0;

    function errorFeedback(error) {
        if (error.status === 401) onExpired();
        else showFeedback(message(error), { target: feedback });
    }

    function reviewForm(review) {
        const article = element('article', undefined, 'panel form-stack review-admin-card');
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
        article.append(
            element('h3', `${review.name} · ${review.rating}/5`),
            element(
                'p',
                `${review.code} · ${dateTime.format(new Date(review.created_at))} · ${labels[review.status]}`,
                'muted'
            ),
            element('p', review.comment || 'Sem comentário.'),
            form
        );
        form.addEventListener('submit', async (event) => {
            event.preventDefault();
            const moderation = { revision: review.revision, status: state.value, reply: reply.value };
            submit.disabled = state.disabled = reply.disabled = true;
            try {
                const { revision } = await api.patch(endpoint + '/' + review.order_id, moderation);
                review.revision = revision;
                if (!article.isConnected) return;
                await load();
                showFeedback('Moderação registrada.', { target: feedback, success: true });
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
        const positive = distribution[4] + distribution[5];
        const cards = element('dl', undefined, 'review-scorecards');
        for (const [label, value] of [
            ['Nota média', average === null ? '—' : number.format(average) + '/5'],
            ['Avaliações', total],
            ['Satisfação', total ? number.format((100 * positive) / total) + '%' : '—'],
            ['Pendentes de moderação', pending]
        ]) {
            const card = element('div', undefined, 'review-scorecard');
            card.append(element('dt', label), element('dd', String(value)));
            cards.append(card);
        }
        statistics.replaceChildren(cards);
        if (!total) {
            statistics.append(element('p', 'Nenhuma avaliação corresponde aos filtros.', 'analytics-empty muted'));
            return;
        }
        statistics.append(
            element('h3', 'Distribuição por nota'),
            bars(
                [5, 4, 3, 2, 1].map((rating) => [
                    rating + (rating === 1 ? ' estrela' : ' estrelas'),
                    distribution[rating]
                ])
            ),
            element(
                'p',
                `Positivas ${positive} · Neutras ${distribution[3]} · Negativas ${distribution[1] + distribution[2]}`
            ),
            element('small', 'Satisfação considera avaliações de quatro e cinco estrelas.', 'muted'),
            ...(evolution.length ? [trend] : [])
        );
    }

    async function load() {
        const request = ++generation;
        const query = new URLSearchParams({ offset });
        for (const [key, value] of new FormData(filters)) {
            if (value) query.set(key, value);
        }
        results.inert = true;
        showFeedback('Carregando avaliações…', { target: feedback });
        try {
            const data = await api.get(endpoint + '?' + query);
            if (request !== generation) return;
            if (offset && !data.items.length) {
                offset = Math.max(0, Math.floor((data.total - 1) / pageSize) * pageSize);
                return await load();
            }
            renderIndicators(data);
            results.replaceChildren(...data.items.map(reviewForm));
            previous.hidden = offset === 0;
            next.hidden = offset + pageSize >= data.total;
            showFeedback('', { target: feedback });
        } catch (error) {
            if (request === generation) errorFeedback(error);
        } finally {
            if (request === generation) results.inert = false;
        }
    }

    filters.addEventListener('submit', (event) => {
        event.preventDefault();
        offset = 0;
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
