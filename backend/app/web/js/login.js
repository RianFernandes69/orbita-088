/* =========================================================
   ÓRBITA 088 — MISSION CONTROL
   V9.2.1 | Controle da interface de autenticação
   ========================================================= */

/* ==================== IMPORTAÇÕES ==================== */

import { auth } from './auth.js';
import { ApiError } from './api.js';

/* ==================== ELEMENTOS DA INTERFACE ==================== */

const elements = {
    form: document.getElementById('login-form'),
    email: document.getElementById('email'),
    password: document.getElementById('password'),
    togglePassword: document.getElementById('toggle-password'),
    feedback: document.getElementById('login-feedback'),
    secondFactor: document.getElementById('login-second-factor'),
    button: document.getElementById('login-button'),
    buttonText: document.getElementById('login-button-text'),
    spinner: document.getElementById('login-spinner')
};

/* ==================== ESTADO DA INTERFACE ==================== */

const state = {
    submitting: false,
    initializing: true
};

const DEFAULT_BUTTON_TEXT = 'Entrar no Mission Control';

/* ==================== MENSAGENS DE FEEDBACK ==================== */

function showFeedback(message, type = 'error') {
    elements.feedback.textContent = message;
    elements.feedback.dataset.state = type;
    elements.feedback.hidden = false;
}

function clearFeedback() {
    elements.feedback.textContent = '';
    elements.feedback.hidden = true;

    delete elements.feedback.dataset.state;
}

/* ==================== VALIDAÇÃO DO FORMULÁRIO ==================== */

function isFormValid() {
    return (
        elements.email.value.trim().length > 0 &&
        elements.email.validity.valid &&
        elements.password.value.length > 0 &&
        elements.password.validity.valid &&
        (elements.secondFactor.closest('label').hidden || elements.secondFactor.value.trim().length >= 6)
    );
}

function updateButtonState() {
    elements.button.disabled = state.initializing || state.submitting || !isFormValid();
}

/* ==================== ESTADO DE CARREGAMENTO ==================== */

function setLoading(loading) {
    state.submitting = loading;

    elements.form.setAttribute('aria-busy', String(loading));

    elements.button.setAttribute('aria-busy', String(loading));

    elements.email.disabled = loading;
    elements.password.disabled = loading;
    elements.secondFactor.disabled = loading;
    elements.togglePassword.disabled = loading;

    elements.spinner.hidden = !loading;

    elements.buttonText.textContent = loading ? 'Autenticando...' : DEFAULT_BUTTON_TEXT;

    updateButtonState();
}

/* ==================== VISIBILIDADE DA SENHA ==================== */

function togglePasswordVisibility() {
    const isHidden = elements.password.type === 'password';

    elements.password.type = isHidden ? 'text' : 'password';

    elements.togglePassword.setAttribute('aria-pressed', String(isHidden));

    elements.togglePassword.setAttribute('aria-label', isHidden ? 'Ocultar senha' : 'Mostrar senha');
}

/* ==================== TRATAMENTO DE ERROS ==================== */

function handleLoginError(error) {
    if (!(error instanceof ApiError)) {
        showFeedback('Ocorreu um erro inesperado. Tente novamente.');

        return;
    }

    if (['mfa_required', 'mfa_invalid'].includes(error.code)) {
        elements.secondFactor.closest('label').hidden = false;
        showFeedback(error.message);
        return;
    }

    let message;
    let type = 'error';

    switch (error.status) {
        case 401:
            message = 'E-mail ou senha incorretos.';
            break;

        case 403:
            message = 'Não foi possível autorizar o acesso. Verifique a configuração do ambiente.';
            break;

        case 422:
            message = 'Verifique os dados informados.';
            break;

        case 429:
            message = 'Muitas tentativas de acesso. Aguarde antes de tentar novamente.';
            type = 'warning';
            break;

        default:
            message = error.message;
    }

    if (error.requestId) {
        message += ` Referência: ${error.requestId}`;
    }

    showFeedback(message, type);
}

/* ==================== ENVIO DO FORMULÁRIO ==================== */

async function handleLogin(event) {
    event.preventDefault();

    if (state.initializing || state.submitting) {
        return;
    }

    clearFeedback();

    if (!isFormValid()) {
        elements.form.reportValidity();

        showFeedback('Preencha corretamente os campos de acesso.', 'warning');

        return;
    }

    const email = elements.email.value.trim().toLowerCase();
    const password = elements.password.value;

    setLoading(true);

    let redirecting = false;

    try {
        await auth.login(email, password, elements.secondFactor.value.trim());

        elements.password.value = '';

        // O dashboard verifica a nova sessão antes de exibir conteúdo autenticado.
        showFeedback('Autenticação realizada com sucesso.', 'success');

        auth.redirectToDashboard();

        redirecting = true;
    } catch (error) {
        handleLoginError(error);
    } finally {
        if (!redirecting) {
            setLoading(false);
            if (!elements.secondFactor.closest('label').hidden) elements.secondFactor.focus();
        }
    }
}

/* ==================== EVENTOS DOS CAMPOS ==================== */

function handleInput() {
    if (!state.submitting) {
        clearFeedback();
    }

    updateButtonState();
}

/* ==================== VERIFICAÇÃO DE SESSÃO ==================== */

async function checkExistingSession() {
    let redirecting = false;

    try {
        const user = await auth.getCurrentUser();

        if (user) {
            auth.redirectToDashboard();

            redirecting = true;
        }
    } catch (error) {
        showFeedback('Não foi possível verificar a sessão atual. Você pode tentar realizar o login.', 'warning');
    } finally {
        if (!redirecting) {
            state.initializing = false;

            updateButtonState();
        }
    }
}

/* ==================== INICIALIZAÇÃO ==================== */

function initialize() {
    const requiredElements = Object.values(elements);

    if (requiredElements.some((element) => !element)) {
        console.error('[Mission Control] Não foi possível inicializar a interface de autenticação.');

        return;
    }

    elements.form.addEventListener('submit', handleLogin);

    elements.email.addEventListener('input', handleInput);

    elements.password.addEventListener('input', handleInput);
    elements.secondFactor.addEventListener('input', handleInput);
    elements.email.addEventListener('change', () => {
        elements.secondFactor.value = '';
        elements.secondFactor.closest('label').hidden = true;
        updateButtonState();
    });

    elements.togglePassword.addEventListener('click', togglePasswordVisibility);

    updateButtonState();

    checkExistingSession();
}

/* ==================== EXECUÇÃO ==================== */

initialize();
