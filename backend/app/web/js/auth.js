/* =========================================================
   ÓRBITA 088 — MISSION CONTROL
   V9.2.1 | Gerenciamento de autenticação
   ========================================================= */

/* ==================== IMPORTAÇÕES ==================== */

import { api, ApiError } from './api.js';

/* ==================== CONFIGURAÇÕES ==================== */

const AUTH_ENDPOINTS = Object.freeze({
    LOGIN: '/auth/login',

    LOGOUT: '/auth/logout',

    ME: '/auth/me',

    REFRESH: '/auth/refresh',

    CHANGE_PASSWORD: '/auth/change-password'
});

const AUTH_PAGES = Object.freeze({
    LOGIN: '/mission-control/login',

    DASHBOARD: '/mission-control/dashboard'
});

/* ==================== LOGIN ==================== */

async function login(email, password, secondFactor) {
    return await api.post(AUTH_ENDPOINTS.LOGIN, {
        email: email.trim().toLowerCase(),

        password,
        second_factor: secondFactor || undefined
    });
}

/* ==================== USUÁRIO AUTENTICADO ==================== */

async function getCurrentUser() {
    try {
        return await api.get(AUTH_ENDPOINTS.ME);
    } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
            return null;
        }

        throw error;
    }
}

/* ==================== VALIDAÇÃO DE SESSÃO ==================== */

async function isAuthenticated() {
    const user = await getCurrentUser();

    return user !== null;
}

/* ==================== PROTEÇÃO DE PÁGINAS ==================== */

async function requireAuth() {
    const user = await getCurrentUser();

    if (!user) {
        redirectToLogin();

        return null;
    }

    return user;
}

/* ==================== RENOVAÇÃO DE SESSÃO ==================== */

async function refreshSession() {
    await api.post(AUTH_ENDPOINTS.REFRESH);
}

/* ==================== LOGOUT ==================== */

async function logout() {
    try {
        await api.post(AUTH_ENDPOINTS.LOGOUT);
    } catch (error) {
        if (!(error instanceof ApiError) || error.status !== 401) {
            throw error;
        }
    }

    redirectToLogin();
}

/* ==================== ALTERAÇÃO DE SENHA ==================== */

async function changePassword(currentPassword, newPassword) {
    await api.post(AUTH_ENDPOINTS.CHANGE_PASSWORD, {
        current_password: currentPassword,

        new_password: newPassword
    });

    redirectToLogin();
}

/* ==================== PERFIS DE ACESSO ==================== */

function isOwner(user) {
    return user?.role === 'OWNER';
}

function isEmployee(user) {
    return user?.role === 'EMPLOYEE';
}

function getRoleLabel(user) {
    const labels = {
        OWNER: 'Proprietário',

        MANAGER: 'Gerente',
        EMPLOYEE: 'Funcionário'
    };

    return labels[user?.role] || 'Desconhecido';
}

/* ==================== NAVEGAÇÃO ==================== */

function redirectToLogin() {
    window.location.replace(AUTH_PAGES.LOGIN);
}

function redirectToDashboard() {
    window.location.replace(AUTH_PAGES.DASHBOARD);
}

/* ==================== INTERFACE PÚBLICA ==================== */

export const auth = Object.freeze({
    login,

    logout,

    getCurrentUser,

    isAuthenticated,

    requireAuth,

    refreshSession,

    changePassword,

    isOwner,

    isEmployee,

    getRoleLabel,

    redirectToLogin,

    redirectToDashboard
});
