import { setupCatalog } from './dashboard-catalog.js';
import { api } from './api.js';
import { auth } from './auth.js';
import { setupTeam } from './dashboard-team.js';
import { byId, dateTime, element, icon, message, showFeedback } from './dashboard-ui.js';

// NAVEGAÇÃO E PERMISSÕES

const sections = {
    'visao-geral': [
        'Visão geral',
        'Acompanhe a operação da Órbita 088.',
        'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z'
    ],
    pedidos: [
        'Pedidos',
        'Acompanhe os pedidos da operação.',
        'M4 7h16l1 14H3L4 7zm4 2V6a4 4 0 0 1 8 0v3',
        'O painel ainda não registra pedidos do WhatsApp. O fluxo comercial atual segue pelo WhatsApp.'
    ],
    produtos: [
        'Produtos',
        'Gerencie o cardápio e a disponibilidade.',
        'M3 7l9-4 9 4v10l-9 4-9-4V7zm0 0l9 4 9-4m-9 4v10',
        null,
        true
    ],
    relatorios: [
        'Relatórios',
        'Analise o desempenho da operação.',
        'M4 4v16h16M8 15l4-4 3 2 5-6',
        'Os relatórios serão habilitados quando houver um histórico operacional de vendas.',
        true
    ],
    equipe: [
        'Equipe',
        'Gerencie contas administrativas e consulte atividades.',
        'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-4M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0zm4-4a4 4 0 0 1 0 8',
        null,
        true
    ],
    avaliacoes: [
        'Avaliações',
        'Acompanhe o retorno dos clientes.',
        'M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-2.9-5.6 2.9 1.1-6.2L3 9.6l6.2-.9L12 3z',
        'O painel ainda não possui uma fonte de avaliações conectada.'
    ],
    configuracoes: [
        'Configurações',
        'Gerencie sua conta, sessão e preferências.',
        'M4 6h16M4 12h16M4 18h16M8 3v6m8 0v6m-6 0v6'
    ]
};

const shell = byId('console');
const gate = byId('session-gate');
const sidebar = byId('sidebar');
const drawer = byId('mobile-nav');
const toggle = byId('toggle-nav');
const mobile = window.matchMedia('(max-width: 860px)');
const nav = byId('nav');
let currentUser;
let activeRoute;
let lastRefresh = Date.now();
let lastActivity = Date.now();
let sessionCheck;
let endingSession = false;
let accountBusy = false;

document.querySelector('.skip-link').addEventListener('click', (event) => {
    event.preventDefault();
    byId('main').focus();
});
window.addEventListener('pageshow', (event) => {
    if (event.persisted) {
        shell.hidden = true;
        window.location.reload();
    }
});

function allowed(route) {
    return Object.hasOwn(sections, route) && (!sections[route][4] || auth.isOwner(currentUser));
}

function goToLogin() {
    endingSession = true;
    for (const dialog of shell.querySelectorAll('dialog[open]')) dialog.close();
    shell.hidden = true;
    gate.hidden = false;
    byId('session-status').textContent = 'Sessão encerrada. Redirecionando…';
    auth.redirectToLogin();
}

const loadTeam = setupTeam({
    onExpired: goToLogin,
    async onAccountChanged(id) {
        if (id !== currentUser.id) return true;
        const user = await auth.getCurrentUser();
        if (!user) {
            goToLogin();
            return false;
        }
        updateIdentity(user);
        return true;
    }
});

function updateIdentity(user) {
    currentUser = user;
    shell.dataset.role = user.role;
    byId('initials').textContent = user.name
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((name) => Array.from(name)[0])
        .join('')
        .toUpperCase();
    byId('header-profile').title = user.name;
    byId('profile-name').textContent = user.name;
    byId('profile-role').textContent = auth.getRoleLabel(user);
    byId('account-email').textContent = user.email;
    byId('account-role').textContent = auth.getRoleLabel(user);
    byId('account-login').textContent = user.last_login_at
        ? dateTime.format(new Date(user.last_login_at))
        : 'Sem registro';
}

function buildNavigation() {
    nav.replaceChildren(
        ...Object.entries(sections)
            .filter(([id]) => allowed(id))
            .map(([id, [label, , path]]) => {
                const link = element('a');
                link.href = '#' + id;
                link.setAttribute('aria-label', label);
                link.title = label;
                link.append(icon(path), element('span', label, 'sidebar-label'));
                link.addEventListener('click', () => {
                    if (drawer.open) drawer.close();
                    if (activeRoute === id) byId('title').focus();
                });
                return link;
            })
    );
    for (const panel of shell.querySelectorAll('[data-owner]')) panel.hidden = !auth.isOwner(currentUser);
}

const loadCatalog = setupCatalog(goToLogin);

function renderRoute({ focus = true } = {}) {
    const hash = window.location.hash.slice(1);
    const route = allowed(hash) ? hash : 'visao-geral';
    if (hash && hash !== route && hash !== 'main') history.replaceState(null, '', '#' + route);
    if (activeRoute === route) return;

    const [label, description, path, unavailable] = sections[route];
    activeRoute = route;
    const title = byId('title');
    title.textContent = byId('breadcrumb').textContent = label;
    byId('description').textContent = description;
    document.title = `${label} | Mission Control`;
    showFeedback('');
    for (const link of nav.querySelectorAll('a')) {
        if (link.hash === '#' + route) link.setAttribute('aria-current', 'page');
        else link.removeAttribute('aria-current');
    }

    byId('overview').hidden = route !== 'visao-geral';
    byId('team').hidden = route !== 'equipe';
    byId('catalog').hidden = route !== 'produtos';
    byId('settings').hidden = route !== 'configuracoes';
    byId('unavailable').hidden = !unavailable;
    if (unavailable) {
        byId('module-icon').replaceChildren(icon(path));
        byId('unavailable-detail').textContent = unavailable;
    }
    if (route === 'equipe') void loadTeam();
    if (route === 'produtos') void loadCatalog();
    if (focus) title.focus();
}

function updateNavButton() {
    const expanded = mobile.matches ? drawer.open : !shell.hasAttribute('data-collapsed');
    toggle.setAttribute('aria-expanded', String(expanded));
    toggle.setAttribute('aria-label', expanded ? 'Recolher menu' : 'Expandir menu');
}

toggle.addEventListener('click', () => {
    if (mobile.matches) {
        drawer.append(sidebar);
        drawer.showModal();
        byId('close-nav').focus();
    } else {
        shell.toggleAttribute('data-collapsed');
    }
    updateNavButton();
});

byId('close-nav').addEventListener('click', () => drawer.close());
drawer.addEventListener('click', (event) => {
    if (event.target === drawer) drawer.close();
});
drawer.addEventListener('close', () => {
    byId('sidebar-host').append(sidebar);
    updateNavButton();
});
mobile.addEventListener('change', () => {
    if (!mobile.matches && drawer.open) drawer.close();
    updateNavButton();
});

// VISÃO GERAL E PREFERÊNCIAS

function renderMetrics() {
    const metrics = [
        ['Faturamento', sections.relatorios[2], true],
        ['Total de pedidos', sections.pedidos[2]],
        ['Ticket médio', sections.relatorios[2], true],
        ['Pedidos pendentes', 'M12 8v4l3 2m6-2a9 9 0 1 1-18 0 9 9 0 0 1 18 0z']
    ];
    byId('metrics').replaceChildren(
        ...metrics
            .filter(([, , owner]) => !owner || auth.isOwner(currentUser))
            .map(([label, path]) => {
                const card = element('article', undefined, 'panel metric');
                const value = element('strong', '—');
                value.setAttribute('aria-hidden', 'true');
                card.append(icon(path), element('h2', label), value, element('small', 'Indisponível'));
                return card;
            })
    );
}

const period = byId('period');
const dates = byId('period-dates');
const periodStatus = byId('period-status');
period.addEventListener('change', () => {
    dates.hidden = period.value !== 'custom';
    periodStatus.textContent = dates.hidden
        ? `${period.value} · Sem registros integrados para consultar.`
        : 'Informe as datas para selecionar o período.';
});
dates.addEventListener('submit', (event) => {
    event.preventDefault();
    const { start, end } = Object.fromEntries(new FormData(dates));
    if (end < start) {
        periodStatus.textContent = 'A data final deve ser igual ou posterior à inicial.';
        dates.elements.end.focus();
        return;
    }
    const format = (value) => value.split('-').reverse().join('/');
    periodStatus.textContent = `${format(start)} a ${format(end)} · Sem registros integrados para consultar.`;
});

const lightPreference = matchMedia('(prefers-color-scheme: light)');
const themeKey = 'orbita-mission-control-theme';

function applyTheme(theme) {
    shell.dataset.theme = theme;
    byId('theme').setAttribute('aria-label', theme === 'light' ? 'Ativar tema escuro' : 'Ativar tema claro');
}

function preferredTheme() {
    try {
        const saved = localStorage.getItem(themeKey);
        if (saved === 'dark' || saved === 'light') return saved;
    } catch {
        // A preferência do sistema continua disponível sem armazenamento.
    }
    return lightPreference.matches ? 'light' : 'dark';
}

applyTheme(preferredTheme());
lightPreference.addEventListener('change', () => applyTheme(preferredTheme()));
byId('theme').addEventListener('click', () => {
    const theme = shell.dataset.theme === 'light' ? 'dark' : 'light';
    applyTheme(theme);
    try {
        localStorage.setItem(themeKey, theme);
    } catch {
        // O tema continua aplicado nesta página.
    }
});

function updateDate() {
    const date = new Date();
    byId('date').dateTime = date.toISOString();
    byId('date').textContent = new Intl.DateTimeFormat('pt-BR', {
        dateStyle: 'full',
        timeZone: 'America/Fortaleza'
    }).format(date);
}

async function checkReadiness() {
    const availability = byId('availability');
    try {
        await api.get('/health/ready');
        availability.dataset.state = 'online';
        availability.textContent = 'Sistema disponível';
    } catch (error) {
        availability.dataset.state = error.status === 503 ? 'offline' : 'unknown';
        availability.textContent = error.status === 503 ? 'Sistema indisponível' : 'Estado desconhecido';
        if (error.requestId) availability.title = `Referência: ${error.requestId}`;
        return;
    }
    availability.removeAttribute('title');
}

// SESSÃO E CONFIGURAÇÕES DA CONTA

function withSessionLock(task) {
    return navigator.locks ? navigator.locks.request('orbita-mission-control-session', task) : task();
}

function checkSession({ renew = false } = {}) {
    if (endingSession) return Promise.resolve(false);
    if (sessionCheck) return sessionCheck;
    const verify = async () => {
        if (renew) {
            try {
                await auth.refreshSession();
                lastRefresh = Date.now();
            } catch (error) {
                if (error.status !== 401) throw error;
                // Outra aba pode ter renovado a sessão enquanto a requisição estava em trânsito.
            }
        }
        const user = await auth.getCurrentUser();
        if (!user) {
            goToLogin();
            return false;
        }
        if (endingSession) return false;
        if (user.id !== currentUser.id || user.role !== currentUser.role) {
            window.location.reload();
            return false;
        }
        updateIdentity(user);
        return true;
    };
    sessionCheck = (renew ? withSessionLock(verify) : verify()).finally(() => {
        sessionCheck = undefined;
    });
    return sessionCheck;
}

async function accountAction(control, task, { redirecting = false, success, onError } = {}) {
    if (accountBusy || endingSession) return;
    accountBusy = control.disabled = true;
    showFeedback('');
    try {
        if (redirecting && sessionCheck && !(await sessionCheck)) return;
        const completed = await (redirecting ? withSessionLock(task) : task());
        if (completed !== false && success) showFeedback(success, { success: true });
        if (redirecting) {
            endingSession = true;
            shell.hidden = true;
            gate.hidden = false;
            byId('session-status').textContent = 'Redirecionando…';
        }
    } catch (error) {
        if (error.status === 401 && !onError) goToLogin();
        else if (onError) await onError(error);
        else showFeedback(message(error));
    } finally {
        accountBusy = control.disabled = false;
    }
}

byId('logout').addEventListener('click', (event) => {
    if (drawer.open) drawer.close();
    void accountAction(event.currentTarget, auth.logout, { redirecting: true });
});

byId('refresh').addEventListener('click', (event) => {
    void accountAction(
        event.currentTarget,
        async () => {
            if (sessionCheck && !(await sessionCheck)) return false;
            return checkSession({ renew: true });
        },
        { success: 'Sessão renovada.' }
    );
});

byId('password-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    if (data.get('next') !== data.get('confirm')) {
        showFeedback('As novas senhas precisam ser iguais.');
        form.elements.confirm.focus();
        return;
    }
    void accountAction(
        form.querySelector('button'),
        async () => {
            await auth.changePassword(data.get('current'), data.get('next'));
            form.reset();
        },
        {
            redirecting: true,
            async onError(error) {
                if (error.status === 401) {
                    try {
                        if (await checkSession()) {
                            showFeedback('Confira a senha atual e tente novamente.');
                            form.elements.current.focus();
                        }
                    } catch (failure) {
                        showFeedback(message(failure));
                    }
                } else showFeedback(message(error));
            }
        }
    );
});

async function maintainSession() {
    if (document.hidden || endingSession || accountBusy) return;
    const now = Date.now();
    try {
        await checkSession({ renew: now - lastRefresh >= 300000 && now - lastActivity < 120000 });
    } catch (error) {
        showFeedback(message(error));
    }
}

async function initialize() {
    const retry = byId('session-retry');
    const status = byId('session-status');
    retry.hidden = true;
    status.textContent = 'Verificando a sessão…';
    try {
        const user = await auth.requireAuth();
        if (!user) return;
        updateIdentity(user);
        buildNavigation();
        renderMetrics();
        updateDate();
        updateNavButton();
        gate.hidden = true;
        shell.hidden = false;
        renderRoute({ focus: false });
        void checkReadiness();

        window.addEventListener('hashchange', () => renderRoute());
        document.addEventListener('visibilitychange', () => {
            if (!document.hidden) {
                void maintainSession();
                void checkReadiness();
                updateDate();
            }
        });
        for (const type of ['keydown', 'pointerdown']) {
            document.addEventListener(
                type,
                () => {
                    lastActivity = Date.now();
                },
                { passive: true }
            );
        }
        setInterval(maintainSession, 60000);
        setInterval(() => {
            if (!document.hidden && !endingSession) {
                void checkReadiness();
                updateDate();
            }
        }, 120000);
    } catch (error) {
        shell.hidden = true;
        gate.hidden = false;
        status.textContent = message(error);
        retry.hidden = false;
        retry.focus();
    }
}

byId('session-retry').addEventListener('click', initialize);
void initialize();
