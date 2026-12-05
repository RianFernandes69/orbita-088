import { cpSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const target = new URL('backend/app/homologacao_assets/', root);
mkdirSync(target, { recursive: true });
for (const entry of ['index.html', 'privacidade.html', 'css', 'fonts', 'images', 'js']) {
    cpSync(fileURLToPath(new URL(entry, root)), fileURLToPath(new URL(entry, target)), { recursive: true });
}
