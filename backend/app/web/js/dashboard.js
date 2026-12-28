import { setupOverview } from './dashboard-overview.js';
import { setupReviews } from './dashboard-reviews.js';
import { setupOrders } from './dashboard-orders.js';
import { setupCatalog } from './dashboard-catalog.js';
import { api } from './api.js';
import { auth } from './auth.js';
import { setupTeam } from './dashboard-team.js?v=9.8.12-team.1';
import { setupAccountMfa } from './account-mfa.js';
import {
    byId,
    dateTime,
    element,
    icon,
    message,
    renderDashboardIcons,
    showFeedback
} from './dashboard-ui.js?v=9.8.12-mobile.3';

// NAVEGAÇÃO E PERMISSÕES

const sections = {
    'visao-geral': ['Visão geral', 'Acompanhe a operação da Órbita 088.', 'dashboard'],
    pedidos: ['Pedidos', 'Registre e acompanhe os pedidos da operação.', 'bag'],
    produtos: ['Produtos', 'Gerencie o cardápio e a disponibilidade.', 'package', null, true],
    relatorios: ['Relatórios', 'Analise o desempenho da operação por período.', 'bars', null, true],
    equipe: ['Equipe', 'Gerencie contas administrativas e consulte atividades.', 'team', null, true],
    avaliacoes: ['Avaliações', 'Acompanhe o retorno dos clientes.', 'star'],
    configuracoes: ['Configurações', 'Gerencie sua conta, sessão e preferências.', 'settings']
};

const phoneRoutes = ['pedidos', 'produtos', 'relatorios', 'visao-geral', 'equipe', 'avaliacoes', 'configuracoes'];

const shell = byId('console');
const gate = byId('session-gate');
const sidebar = byId('sidebar');
const drawer = byId('mobile-nav');
const toggle = byId('toggle-nav');
const openNav = byId('open-nav');
const mobile = window.matchMedia('(max-width: 860px)');
const nav = byId('nav');
const phoneNav = byId('phone-nav');
const navTooltip = byId('nav-tooltip');
let currentUser;
let activeRoute;
let phonePointerRoute;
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

const canCatalog = (permission) => {
    const role = currentUser?.role;
    if (role === 'OWNER') return true;
    if (permission === 'publish' && role === 'MANAGER') return false;
    return role === 'MANAGER' || currentUser?.delegated_permissions?.includes('catalog:' + permission);
};

function allowed(route) {
    return (
        Object.hasOwn(sections, route) &&
        (!sections[route][4] ||
            auth.isOwner(currentUser) ||
            (route === 'produtos' && ['prices', 'promotions', 'availability', 'publish'].some(canCatalog)) ||
            (route === 'equipe' && currentUser?.role === 'MANAGER'))
    );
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
    getUser: () => currentUser,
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
    byId('account-name').textContent = user.name;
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
            .map(([id, [label, , iconName]]) => {
                const link = element('a');
                link.href = '#' + id;
                link.setAttribute('aria-label', label);
                link.title = label;
                const showTooltip = () => {
                    if (
                        mobile.matches ||
                        !shell.hasAttribute('data-collapsed') ||
                        !CSS.supports('anchor-name: --nav-tooltip')
                    )
                        return;
                    navTooltip.textContent = label;
                    navTooltip.hidden = false;
                };
                const hideTooltip = () => {
                    navTooltip.hidden = true;
                };
                link.addEventListener('pointerenter', showTooltip);
                link.addEventListener('focus', showTooltip);
                link.addEventListener('pointerleave', hideTooltip);
                link.addEventListener('blur', hideTooltip);
                link.append(icon(iconName), element('span', label, 'sidebar-label'));
                link.addEventListener('click', () => {
                    if (drawer.open) drawer.close();
                    if (activeRoute === id) byId('title').focus();
                });
                return link;
            })
    );
    phoneNav.replaceChildren(
        ...phoneRoutes.filter(allowed).map((route) => {
            const [label, , iconName] = sections[route];
            const link = element('a');
            link.href = '#' + route;
            link.setAttribute('aria-label', label);
            link.title = label;
            link.append(icon(route === 'visao-geral' ? 'home' : iconName));
            return link;
        })
    );
    for (const panel of shell.querySelectorAll('[data-owner]')) panel.hidden = !auth.isOwner(currentUser);
}

const isOwner = () => auth.isOwner(currentUser);
const loadReviews = setupReviews({
    onExpired: goToLogin,
    canModerate: () => isOwner() || currentUser?.role === 'MANAGER'
});
const loadCatalog = setupCatalog(goToLogin, canCatalog);
const orders = setupOrders({ onExpired: goToLogin, isOwner });
const loadOverview = setupOverview({ onExpired: goToLogin, isOwner });

const accountMfa = setupAccountMfa();

function renderRoute({ focus = true } = {}) {
    const hash = window.location.hash.slice(1);
    const route = allowed(hash) ? hash : 'visao-geral';
    if (hash && hash !== route && hash !== 'main') history.replaceState(null, '', '#' + route);
    if (activeRoute === route) return;

    const [label, description, iconName, unavailable] = sections[route];
    activeRoute = route;
    const title = byId('title');
    title.textContent = byId('breadcrumb').textContent = label;
    byId('description').textContent = description;
    document.title = `${label} | Mission Control`;
    showFeedback('');
    for (const link of [...nav.children, ...phoneNav.children]) {
        if (link.hash === '#' + route) link.setAttribute('aria-current', 'page');
        else link.removeAttribute('aria-current');
    }

    const metricsVisible = route === 'visao-geral' || route === 'relatorios';
    byId('overview').hidden = !metricsVisible;
    byId('report-charts').hidden = route !== 'relatorios';
    byId('overview-operational').hidden = route !== 'visao-geral';
    byId('orders').hidden = route !== 'pedidos';
    byId('reviews').hidden = route !== 'avaliacoes';
    byId('team').hidden = route !== 'equipe';
    byId('catalog').hidden = route !== 'produtos';
    byId('settings').hidden = route !== 'configuracoes';
    if (route === 'configuracoes') void accountMfa.load();
    else accountMfa.clear();
    byId('unavailable').hidden = !unavailable;
    if (unavailable) {
        byId('module-icon').replaceChildren(icon(iconName));
        byId('unavailable-detail').textContent = unavailable;
    }
    if (metricsVisible) void loadOverview();
    if (route === 'configuracoes' && auth.isOwner(currentUser) && !establishmentRevision) void loadEstablishment();
    if (route === 'avaliacoes') void loadReviews();
    if (route === 'pedidos') void orders.load();
    if (route === 'equipe') void loadTeam();
    if (route === 'produtos') void loadCatalog();
    if (focus) title.focus();
}

phoneNav.addEventListener('click', (event) => {
    const link = event.target.closest('a');
    if (!link || event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (link.hash === '#' + activeRoute) {
        if (event.detail === 0) byId('title').focus();
    } else if (event.detail > 0) {
        phonePointerRoute = link.hash;
    }
});

function updateNavButton() {
    navTooltip.hidden = true;
    const expanded = !shell.hasAttribute('data-collapsed');
    toggle.setAttribute('aria-expanded', String(expanded));
    toggle.setAttribute('aria-label', expanded ? 'Recolher menu' : 'Expandir menu');
    openNav.setAttribute('aria-expanded', String(drawer.open));
}

toggle.addEventListener('click', () => {
    shell.toggleAttribute('data-collapsed');
    updateNavButton();
});

openNav.addEventListener('click', () => {
    drawer.append(sidebar);
    drawer.showModal();
    byId('close-nav').focus();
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

const lightPreference = matchMedia('(prefers-color-scheme: light)');
const themeKey = 'orbita-mission-control-theme';

function applyTheme(theme) {
    byId('theme').replaceChildren(icon(theme === 'light' ? 'moon' : 'sun'));
    document.body.dataset.theme = theme;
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
    const theme = document.body.dataset.theme === 'light' ? 'dark' : 'light';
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

byId('end-other-sessions').addEventListener('click', (event) => {
    void accountAction(
        event.currentTarget,
        async () => {
            await api.post('/auth/sessions/end-others', {});
            return true;
        },
        { success: 'Outras sessões encerradas.' }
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
        updateDate();
        updateNavButton();
        gate.hidden = true;
        shell.hidden = false;
        renderRoute({ focus: false });
        void checkReadiness();

        window.addEventListener('hashchange', () => {
            const focus = window.location.hash !== phonePointerRoute;
            phonePointerRoute = undefined;
            renderRoute({ focus });
        });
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
renderDashboardIcons();

const establishmentForm = byId('establishment-form');
const establishmentFields = byId('establishment-fields');
const establishmentStatus = byId('establishment-status');
const establishmentReload = byId('establishment-reload');
const establishmentPath = '/admin/establishment';
let establishmentRevision;

function showEstablishment(data) {
    establishmentRevision = data.revision;
    for (const input of establishmentFields.querySelectorAll('input')) {
        input.value = input.type === 'time' ? data[input.name].slice(0, 5) : data[input.name];
    }
}

async function loadEstablishment() {
    establishmentFields.disabled = true;
    establishmentReload.hidden = true;
    establishmentStatus.textContent = 'Carregando dados…';
    try {
        showEstablishment(await api.get(establishmentPath));
        establishmentFields.disabled = false;
        establishmentStatus.textContent = '';
    } catch (error) {
        if (error.status === 401) return goToLogin();
        establishmentStatus.textContent = 'Não foi possível carregar os dados.';
        establishmentReload.hidden = false;
    }
}

establishmentReload.addEventListener('click', loadEstablishment);
establishmentForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!establishmentRevision || establishmentFields.disabled) return;
    const data = Object.fromEntries(new FormData(establishmentForm));
    establishmentFields.disabled = true;
    establishmentStatus.textContent = 'Salvando dados…';
    try {
        showEstablishment(await api.patch(establishmentPath, { ...data, revision: establishmentRevision }));
        establishmentStatus.textContent = 'Dados salvos.';
    } catch (error) {
        if (error.status === 401) return goToLogin();
        establishmentStatus.textContent =
            error.status === 409
                ? 'Os dados foram alterados em outra sessão. Recarregue para editar.'
                : 'Não foi possível salvar. Confira os dados e os horários.';
        establishmentReload.hidden = error.status !== 409;
    } finally {
        establishmentFields.disabled = !establishmentReload.hidden;
    }
});

void initialize();
