import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { demoResponse, session } from './fixtures.mjs';

const web = new URL('../../backend/app/web/', import.meta.url);
const sessions = new Map();
const types = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml' };
const csp =
    "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'";
export const server = createServer(async (request, response) => {
    const url = new URL(request.url, 'http://localhost');
    const { pathname } = url;
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Robots-Tag', 'noindex, nofollow');
    response.setHeader('Content-Security-Policy', csp);
    if (pathname === '/') {
        response.writeHead(302, { Location: '/mission-control/dashboard#relatorios' }).end();
        return;
    }
    try {
        if (pathname.startsWith('/api/v1/')) {
            let id = /(?:^|; )v988_preview=([a-f0-9-]+)/.exec(request.headers.cookie || '')?.[1];
            if (!sessions.has(id)) {
                id = randomUUID();
                if (sessions.size >= 200) sessions.delete(sessions.keys().next().value);
                const role = request.headers.cookie?.includes('v988_role=employee') ? 'EMPLOYEE' : 'OWNER';
                sessions.set(id, session(role));
                response.setHeader('Set-Cookie', 'v988_preview=' + id + '; Path=/; HttpOnly; SameSite=Lax');
            }
            let body = '';
            for await (const chunk of request) {
                body += chunk;
                if (body.length > 32_768) return response.writeHead(413).end();
            }
            const [status, data] = demoResponse(sessions.get(id), request.method, url, body ? JSON.parse(body) : {});
            response.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(data));
            return;
        }
        const dashboard = pathname === '/mission-control/dashboard';
        const asset = pathname.match(/^\/mission-control\/assets\/((?:js|css|images)\/[\w.-]+\.(js|css|svg))$/);
        if (!dashboard && !asset) return response.writeHead(404).end();
        const file = await readFile(new URL(dashboard ? 'dashboard.html' : asset[1], web), 'utf8');
        const content = dashboard
            ? file.replace(
                  '<body class="dashboard">',
                  '<body class="dashboard"><p class="module-state" role="note">Demonstração local · Dados fictícios e ações simuladas</p>'
              )
            : file;
        response
            .writeHead(200, { 'Content-Type': (dashboard ? 'text/html' : types[asset[2]]) + '; charset=utf-8' })
            .end(content);
    } catch {
        response.writeHead(400).end();
    }
});
if (import.meta.main) {
    server.listen(Number(process.env.QA_V988_PORT || 8766), process.env.QA_V988_HOST || '127.0.0.1');
}
