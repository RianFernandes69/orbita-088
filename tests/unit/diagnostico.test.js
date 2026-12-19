import assert from 'node:assert/strict';
import test from 'node:test';
import { VERSAO } from '../../js/config.js';
import { diagnosticosEmitidos, registrarFalha } from '../../js/diagnostico.js';

test('diagnósticos têm versão e categoria e não registram entradas livres', (t) => {
    diagnosticosEmitidos.clear();
    const log = t.mock.method(console, 'warn', () => {});
    registrarFalha('catalogo-http-503');
    registrarFalha('catalogo-http-503');
    registrarFalha('gravacao-armazenamento');
    registrarFalha('Cliente fictício, Rua QA 88');
    registrarFalha({ password: 'ficticio' });
    assert.deepEqual(
        log.mock.calls.map(({ arguments: args }) => args[0]),
        [
            `Órbita 088 [${VERSAO}] [rede]: catalogo-http-503`,
            `Órbita 088 [${VERSAO}] [persistencia]: gravacao-armazenamento`,
            `Órbita 088 [${VERSAO}] [geral]: falha-desconhecida`
        ]
    );
    diagnosticosEmitidos.clear();
});
