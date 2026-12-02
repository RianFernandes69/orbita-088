import { readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const arquivos = ['eslint.config.js', 'playwright.config.js'];
for (const pasta of ['js', 'tools', 'tests']) {
    for (const arquivo of readdirSync(pasta, { recursive: true })) {
        if (/\.(?:js|mjs)$/.test(arquivo)) arquivos.push(`${pasta}/${arquivo}`);
    }
}
for (const arquivo of arquivos) execFileSync(process.execPath, ['--check', arquivo], { stdio: 'inherit' });
