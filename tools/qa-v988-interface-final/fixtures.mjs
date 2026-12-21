const created = '2026-12-08T22:41:00Z';

export function session(role = 'OWNER') {
    const order = {
        id: 'demo-order',
        code: 'ORB-0891',
        created_at: created,
        customer: 'Cliente de demonstração',
        status: 'preparing',
        fulfillment: 'delivery',
        payment: 'pix',
        total_cents: 11270,
        subtotal_cents: 11470,
        delivery_cents: 600,
        discount_cents: 800,
        revision: 4,
        note: 'Priorizar a entrega no horário combinado.',
        external_reference: 'DEMO-41',
        is_test: false,
        items: [
            {
                quantity: 2,
                name: 'Decola Bacon',
                line_cents: 8590,
                choices: [
                    { group: 'Adicional', name: 'Cheddar extra' },
                    { group: 'Ponto', name: 'Bem passado' }
                ],
                components: [],
                note: 'Um sanduíche sem cebola.'
            },
            { quantity: 1, name: 'Anéis de Saturno', line_cents: 2880, choices: [], components: [] }
        ],
        next_statuses: ['ready', 'cancelled'],
        history: [
            { status: 'pending', actor: 'Operação de pedidos', created_at: '2026-12-08T22:41:00Z' },
            { status: 'confirmed', actor: 'Operação de pedidos', created_at: '2026-12-08T22:43:00Z' },
            {
                status: 'preparing',
                actor: 'Equipe de cozinha',
                reason: 'Itens encaminhados à estação de preparo.',
                created_at: '2026-12-08T22:46:00Z'
            }
        ]
    };
    return { role, order, archived: false, moderation: new Map() };
}

const products = [
    {
        id: 'demo-p-1',
        name: 'Decola Bacon',
        category_active: true,
        category_id: 'demo-c-1',
        price_cents: 3990,
        active: true,
        effective_active: true,
        revision: 1
    },
    {
        id: 'demo-p-2',
        name: 'Eclipse',
        category_active: true,
        category_id: 'demo-c-1',
        price_cents: 4190,
        active: true,
        effective_active: true,
        revision: 1
    },
    {
        id: 'demo-p-3',
        name: 'Missão Crocante',
        category_active: true,
        category_id: 'demo-c-1',
        price_cents: 3690,
        active: false,
        effective_active: false,
        revision: 1
    },
    {
        id: 'demo-p-4',
        name: 'Anéis de Saturno',
        category_active: true,
        category_id: 'demo-c-2',
        price_cents: 2880,
        active: true,
        effective_active: true,
        revision: 1
    }
];

const categories = [
    { id: 'demo-c-1', name: 'Hambúrgueres', active: true, product_count: 3, position: 0, revision: 1 },
    { id: 'demo-c-2', name: 'Entradas', active: true, product_count: 1, position: 1, revision: 1 },
    { id: 'demo-c-3', name: 'Sobremesas', active: false, product_count: 0, position: 2, revision: 1 }
];

const audits = [
    ['order_status_changed', 'Operação de pedidos', 'ORB-0891', created, true],
    ['catalog_product_updated', 'Catálogo', 'Decola Bacon', '2026-12-08T20:46:00Z', true],
    ['order_status_changed', 'Equipe de cozinha', 'ORB-0873', '2026-12-07T21:10:00Z', true],
    ['review_moderated', 'Supervisão', 'ORB-0869', '2026-12-07T20:09:00Z', false]
].map(([action, actor_name, resource_name, created_at, success], index) => ({
    id: 'demo-event-' + index,
    action,
    actor_name,
    resource_name,
    created_at,
    success,
    request_id: 'demo-request-' + index
}));

export function metrics(period) {
    const volumes = [12, 21, 18, 28, 32, 26, 41];
    const day = (value, index) => ({
        date: '2026-12-0' + (index + 2),
        orders: value,
        completed: value - 3,
        revenue_cents: (value - 3) * (4550 + index * 110)
    });
    let daily = volumes.map(day);
    if (period === 'today' || period === 'yesterday') daily = [daily.at(period === 'today' ? -1 : -2)];
    if (period === 'custom') daily = [{ date: '2025-01-01', orders: 0, completed: 0, revenue_cents: 0 }];
    const total = daily.reduce((sum, value) => sum + value.orders, 0);
    const completed = daily.reduce((sum, value) => sum + value.completed, 0);
    const revenue_cents = daily.reduce((sum, value) => sum + value.revenue_cents, 0);
    const cancelled = total - completed ? Math.floor((total - completed) / 2) : 0;
    const hours = Object.fromEntries(
        Array.from({ length: 24 }, (_, hour) => [
            hour,
            hour === 20
                ? total - 4 * Math.floor(total / 6)
                : [17, 18, 19, 21].includes(hour)
                  ? Math.floor(total / 6)
                  : 0
        ])
    );
    const top_products = total
        ? [
              {
                  name: 'Decola Bacon',
                  quantity: Math.floor(completed * 0.6),
                  revenue_cents: Math.floor(revenue_cents * 0.5)
              },
              {
                  name: 'Eclipse',
                  quantity: Math.floor(completed * 0.4),
                  revenue_cents: Math.floor(revenue_cents * 0.4)
              },
              {
                  name: 'Anéis de Saturno',
                  quantity: Math.floor(completed * 0.35),
                  revenue_cents: Math.floor(revenue_cents * 0.23)
              }
          ]
        : [];
    return {
        daily,
        total,
        completed,
        revenue_cents,
        average_cents: completed ? Math.round(revenue_cents / completed) : 0,
        cancellation_rate: total ? cancelled / total : 0,
        recent: [],
        top_products,
        top_product_revenue: top_products,
        counts: {
            pending: total - completed - cancelled,
            confirmed: 0,
            preparing: 0,
            ready: 0,
            out_for_delivery: 0,
            completed,
            cancelled
        },
        payment: {
            pix: Math.floor(total / 2),
            credit: Math.floor(total / 3),
            debit: 0,
            cash: total - Math.floor(total / 2) - Math.floor(total / 3)
        },
        fulfillment: { delivery: Math.ceil(total / 2), pickup: Math.floor(total / 2) },
        hours,
        period: { start: daily[0].date, end: daily.at(-1).date, timezone: 'America/Fortaleza' },
        previous: {
            start: daily.length > 1 ? '2026-11-25' : '2026-12-07',
            end: daily.length > 1 ? '2026-12-01' : '2026-12-07',
            total: 0,
            completed: 0,
            revenue_cents: 0,
            average_cents: 0,
            cancellation_rate: 0
        }
    };
}

const reviewIds = ['00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002'];
const initialModeration = { revision: 2, status: 'pending', reply: '' };

function reviews(query, moderation) {
    const empty = query.get('q') || (query.has('rating') && query.get('rating') !== '5');
    const nominal = [
        {
            id: reviewIds[0],
            order_id: 'demo-review-1',
            code: 'ORB-0887',
            name: 'Cliente Demo',
            rating: 5,
            comment: 'A entrega foi pontual e o pedido chegou bem embalado.'
        },
        {
            id: reviewIds[1],
            order_id: 'demo-review-2',
            code: 'ORB-0873',
            name: 'Operação Demo',
            rating: 3,
            comment: 'Gostei do lanche. A retirada poderia ser mais rápida.'
        }
    ];
    const items = empty
        ? []
        : nominal.filter((item) => !query.has('rating') || item.rating === Number(query.get('rating')));
    const entries = items.map((item) => ({
        ...item,
        ...(moderation.get(item.id) ?? initialModeration),
        created_at: created
    }));
    return {
        items: entries,
        total: items.length,
        average: items.length ? items.reduce((sum, item) => sum + item.rating, 0) / items.length : null,
        pending: entries.filter((item) => item.status === 'pending').length,
        evolution: [],
        distribution: Object.fromEntries(
            Array.from({ length: 10 }, (_, index) => {
                const rating = (index + 1) / 2;
                return [rating, items.filter((item) => item.rating === rating).length];
            })
        )
    };
}

export function demoResponse(state, method, url, body) {
    const path = url.pathname.replace(/^\/api\/v1/, '');
    const query = url.searchParams;
    if (method === 'GET') {
        switch (path) {
            case '/auth/me':
                return [
                    200,
                    { id: 'demo-owner', name: 'Operação Demo', role: state.role, email: 'demo@example.invalid' }
                ];
            case '/health/ready':
                return [200, {}];
            case '/admin/orders/metrics':
                return [200, metrics(query.get('period'))];
            case '/admin/orders':
                return [200, { total: Number(!state.archived), items: state.archived ? [] : [state.order] }];
            case '/admin/orders/demo-order':
                return state.archived ? [404, {}] : [200, state.order];
            case '/admin/reviews':
                return [200, reviews(query, state.moderation)];
            case '/admin/employee-invitations':
                return [200, []];
            case '/admin/users':
                return [
                    200,
                    [
                        {
                            id: 'demo-owner',
                            name: 'Operação Demo',
                            email: 'demo@example.invalid',
                            role: 'OWNER',
                            active: true
                        }
                    ]
                ];
            case '/admin/establishment':
                return [
                    200,
                    {
                        revision: 1,
                        name: 'Órbita 088 · Demonstração',
                        city: 'Tianguá',
                        whatsapp: '',
                        opens_at: '18:00',
                        closes_at: '02:00'
                    }
                ];
            case '/admin/audit':
                return [200, query.get('q') ? [] : audits];
            case '/admin/catalog/categories':
                return [200, categories];
            case '/admin/catalog/products': {
                const matches = products.filter(
                    (product) =>
                        (!query.has('category_id') || product.category_id === query.get('category_id')) &&
                        (query.get('availability') !== 'available' || product.active)
                );
                return [
                    200,
                    {
                        items: matches
                            .slice(0, Number(query.get('limit') || 20))
                            .map((product) => ({ ...product, groups: [] })),
                        matched: matches.length,
                        total: products.length,
                        available: products.filter((product) => product.active).length
                    }
                ];
            }
        }
    }
    if (state.role !== 'OWNER') return [403, {}];
    if (method === 'PATCH' && path.startsWith('/admin/reviews/')) {
        const id = path.slice('/admin/reviews/'.length);
        if (!reviewIds.includes(id)) return [404, {}];
        const current = state.moderation.get(id) ?? initialModeration;
        if (body.revision !== current.revision) return [409, {}];
        const revision = current.revision + 1;
        state.moderation.set(id, { revision, status: body.status, reply: body.reply });
        return [200, { revision }];
    }
    const classify = method === 'PATCH' && path === '/admin/orders/demo-order/test';
    const archive = method === 'POST' && path === '/admin/orders/demo-order/test/delete';
    const transition = method === 'PATCH' && path === '/admin/orders/demo-order/status';
    if (classify || archive || transition) {
        if (
            state.archived ||
            body.revision !== state.order.revision ||
            (archive && !state.order.is_test) ||
            (classify && state.order.is_test)
        )
            return [409, {}];
        if (
            ((archive || classify) && (!body.confirmed || !body.reason?.trim())) ||
            (transition &&
                (!state.order.next_statuses.includes(body.status) ||
                    (body.status === 'cancelled' && !body.reason?.trim())))
        )
            return [422, {}];
        if (transition) {
            state.order.status = body.status;
            state.order.next_statuses = body.status === 'ready' ? ['out_for_delivery', 'cancelled'] : [];
        }
        state.order.revision++;
        state.order.history.push({
            status: state.order.status,
            actor: 'Operação Demo',
            created_at: created,
            reason: body.reason,
            action: archive ? 'test_deleted' : classify ? 'test_classified' : 'status'
        });
        state.order.is_test ||= classify;
        state.archived = archive;
        return archive ? [204] : [200, state.order];
    }
    return [404, { code: 'demo_route_unavailable' }];
}
