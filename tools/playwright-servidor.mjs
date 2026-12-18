import { criarServidor } from './servidor.mjs';

// Keep the HTTP server in the runner process: on Windows Playwright's webServer
// uses a shell and taskkill to terminate the child tree.
export async function iniciarServidor(servidor, porta) {
    await new Promise((resolve, reject) => {
        servidor.once('error', reject);
        servidor.listen(porta, '127.0.0.1', resolve);
    });
    return async () => {
        await new Promise((resolve, reject) => {
            servidor.close((erro) => (erro ? reject(erro) : resolve()));
            servidor.closeAllConnections();
        });
    };
}

export default async function setup() {
    return iniciarServidor(await criarServidor(), Number(process.env.PORT || 4173));
}
