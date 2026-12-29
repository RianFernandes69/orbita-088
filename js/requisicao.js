export async function consultarMesmaOrigem(path, { lerErro = false, ...options } = {}, limite = 8000) {
    const url = new URL(path, location.origin);
    if (url.origin !== location.origin) throw new Error('Origem inválida.');
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), limite);
    try {
        // O cookie da proteção do Preview só acompanha requisições à mesma origem.
        const response = await fetch(url, {
            ...options,
            credentials: 'same-origin',
            redirect: 'error',
            signal: controller.signal
        });
        const data = response.ok || lerErro ? await response.json().catch(() => null) : null;
        return { status: response.status, ok: response.ok, data };
    } finally {
        clearTimeout(timeout);
    }
}
