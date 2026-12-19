/* IMPORTAÇÕES */

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';

/* ARQUIVOS E ROTAS PÚBLICAS */

const tipos = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.txt': 'text/plain; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.webp': 'image/webp',
    '.woff2': 'font/woff2'
};
const publico = /^\/(?:index\.html|privacidade\.html|robots\.txt|(?:js|css|images|fonts)\/.+)$/;
const extensoesCompactaveis = new Set(['.html', '.js', '.css', '.txt', '.svg']);
const compactar = promisify(gzip);

function aceitaGzip(acceptEncoding = '') {
    const codificacoes = acceptEncoding
        .toLowerCase()
        .split(',')
        .map((item) => {
            const [nome, ...parametros] = item.trim().split(';');
            const qualidade = parametros.map((p) => p.trim()).find((p) => p.startsWith('q='));
            return [nome.trim(), qualidade ? Number(qualidade.slice(2)) : 1];
        });
    const ofertas = new Map(codificacoes);
    return (ofertas.get('gzip') ?? ofertas.get('*') ?? 0) > 0;
}

/* SERVIDOR DE DESENVOLVIMENTO */

export async function criarServidor(diretorio = '.') {
    const raiz = resolve(diretorio);
    const regras = JSON.parse(await readFile(resolve(raiz, 'vercel.json'), 'utf8')).headers;

    return createServer(async (req, res) => {
        if (!['GET', 'HEAD'].includes(req.method)) {
            res.writeHead(405).end();
            return;
        }

        try {
            const caminho = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
            const arquivo = caminho === '/' ? '/index.html' : caminho;
            const destino = resolve(raiz, '.' + arquivo);
            const extensao = extname(destino);
            const tipo = tipos[extensao];
            if (!publico.test(arquivo) || !destino.startsWith(raiz + sep) || !tipo) {
                res.writeHead(404).end();
                return;
            }

            let corpo = await readFile(destino);
            for (const regra of regras) {
                const { source } = regra;
                if (source === caminho || (source.endsWith('(.*)') && caminho.startsWith(source.slice(0, -4)))) {
                    for (const { key, value } of regra.headers) res.setHeader(key, value);
                }
            }
            if (extensoesCompactaveis.has(extensao)) {
                res.setHeader('Vary', 'Accept-Encoding');
                if (aceitaGzip(req.headers['accept-encoding'])) {
                    corpo = await compactar(corpo);
                    res.setHeader('Content-Encoding', 'gzip');
                }
            }
            res.writeHead(200, {
                'Content-Type': res.getHeader('Content-Type') || tipo,
                'Content-Length': corpo.length
            });
            res.end(req.method === 'HEAD' ? undefined : corpo);
        } catch (erro) {
            res.writeHead(erro.code === 'ENOENT' ? 404 : 400).end();
        }
    });
}

if (import.meta.main) {
    const porta = Number(process.env.PORT || 4173);
    const servidor = await criarServidor();
    servidor.listen(porta, '127.0.0.1', () => console.log(`Órbita 088 · http://127.0.0.1:${porta}`));
}
