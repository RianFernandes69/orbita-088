/* =========================================================
   ÓRBITA 088 — MISSION CONTROL
   V9.2.1 | Camada de comunicação com a API
   ========================================================= */

/* ==================== CONFIGURAÇÕES ==================== */

const API_BASE_URL = '/api/v1';

const REQUEST_TIMEOUT = 15000;

/* ==================== ERROS PERSONALIZADOS ==================== */

export class ApiError extends Error {
    constructor({ message, status = 0, code = 'UNKNOWN_ERROR', requestId = null, retryAfter = null }) {
        super(message);

        this.name = 'ApiError';
        this.status = status;
        this.code = code;
        this.requestId = requestId;
        this.retryAfter = retryAfter;
    }
}

/* ==================== MENSAGENS PADRÃO ==================== */

function getDefaultMessage(status) {
    const messages = {
        400: 'Não foi possível processar a solicitação.',

        401: 'Credenciais inválidas ou sessão expirada.',

        403: 'Você não possui autorização para esta operação.',

        404: 'O recurso solicitado não foi encontrado.',

        409: 'A solicitação apresenta um conflito.',

        413: 'A solicitação excede o tamanho permitido.',

        422: 'Verifique os dados informados.',

        429: 'Muitas tentativas. Aguarde antes de tentar novamente.',

        500: 'Ocorreu um erro interno no servidor.',

        502: 'O servidor está temporariamente indisponível.',

        503: 'O serviço está temporariamente indisponível.'
    };

    return messages[status] || 'Não foi possível concluir a operação.';
}

/* ==================== INTERPRETAÇÃO DA RESPOSTA ==================== */

async function parseResponse(response) {
    if (response.status === 204 || response.status === 205) {
        return null;
    }

    const contentType = response.headers.get('Content-Type') || '';

    if (contentType.includes('application/json')) {
        return await response.json();
    }

    return null;
}

/* ==================== REQUISIÇÕES HTTP ==================== */

export async function apiRequest(endpoint, { method = 'GET', body = undefined, signal } = {}) {
    if (
        typeof endpoint !== 'string' ||
        !endpoint.startsWith('/') ||
        endpoint.startsWith('//') ||
        endpoint.includes('\\')
    ) {
        throw new ApiError({
            message: 'Endpoint inválido.',

            code: 'INVALID_ENDPOINT'
        });
    }

    const url = new URL(`${API_BASE_URL}${endpoint}`, window.location.origin);

    if (url.origin !== window.location.origin || !url.pathname.startsWith(`${API_BASE_URL}/`)) {
        throw new ApiError({
            message: 'Endpoint não autorizado.',

            code: 'INVALID_ENDPOINT'
        });
    }

    const controller = new AbortController();

    const cancel = () => controller.abort();
    const timeout = setTimeout(cancel, REQUEST_TIMEOUT);
    if (signal?.aborted) cancel();
    else signal?.addEventListener('abort', cancel, { once: true });

    const headers = {
        Accept: 'application/json',

        'X-Mission-Control': '1'
    };

    const options = {
        method: method.toUpperCase(),

        headers,

        credentials: 'same-origin',

        cache: 'no-store',

        redirect: 'error',

        signal: controller.signal
    };

    try {
        if (body !== undefined) {
            headers['Content-Type'] = body instanceof Blob ? 'application/octet-stream' : 'application/json';

            options.body = body instanceof Blob ? body : JSON.stringify(body);
        }

        const response = await fetch(url, options);

        const requestId = response.headers.get('X-Request-ID');

        let data = null;

        try {
            data = await parseResponse(response);
        } catch (error) {
            if (error.name === 'AbortError') {
                throw error;
            }

            if (response.ok) {
                throw new ApiError({
                    message: 'O servidor retornou uma resposta inválida.',

                    status: response.status,

                    code: 'INVALID_RESPONSE',

                    requestId
                });
            }
        }

        /* ==================== ERROS HTTP ==================== */

        if (!response.ok) {
            throw new ApiError({
                message: getDefaultMessage(response.status),

                status: response.status,

                code: typeof data?.code === 'string' ? data.code : `HTTP_${response.status}`,

                requestId: requestId || data?.request_id || null,

                retryAfter: response.headers.get('Retry-After')
            });
        }

        /* ==================== RESPOSTA VÁLIDA ==================== */

        return data;
    } catch (error) {
        if (error instanceof ApiError) {
            throw error;
        }

        /* ==================== TEMPO LIMITE ==================== */

        if (error.name === 'AbortError') {
            throw new ApiError({
                message: 'O servidor demorou para responder. Tente novamente.',

                code: 'REQUEST_TIMEOUT'
            });
        }

        /* ==================== FALHA DE CONEXÃO ==================== */

        throw new ApiError({
            message: 'Não foi possível comunicar-se com o servidor.',

            code: 'NETWORK_ERROR'
        });
    } finally {
        clearTimeout(timeout);
        signal?.removeEventListener('abort', cancel);
    }
}

/* ==================== MÉTODOS HTTP ==================== */

export const api = Object.freeze({
    get(endpoint, { signal } = {}) {
        return apiRequest(endpoint, {
            method: 'GET',
            signal
        });
    },

    post(endpoint, body) {
        return apiRequest(endpoint, {
            method: 'POST',

            body
        });
    },

    patch(endpoint, body) {
        return apiRequest(endpoint, {
            method: 'PATCH',

            body
        });
    },

    delete(endpoint) {
        return apiRequest(endpoint, {
            method: 'DELETE'
        });
    }
});
