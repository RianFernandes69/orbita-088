# Mission Control V9.8.9 · Desempenho avançado

Referências do ensaio. A é a versão publicada `3dcfe9c`. B é o primeiro patch de performance `d3dc0e0`. C é o patch complementar `73f72f6`. Ele acrescenta o limitador em lote, o snapshot de métricas em uma conexão e a instrumentação opcional. Somente PostgreSQL descartável e dados fictícios.

## Método e resultados

O gerador usa PostgreSQL 17 e Python 3.13 com CPU limitada a dois núcleos no ambiente Cloud. Distribui 120, 24 mil ou 240 mil pedidos por 90 dias, com estados cancelados e concluídos, 4% de pedidos de teste e valores consistentes. O cliente usa HTTP ASGI real e a mesma sessão OWNER. Os testes de concorrência mantêm até oito requisições em execução. Os testes de login usam o mesmo hash e a política Argon2 da versão, com blocos de até dez tentativas. O contador do banco descartável é zerado entre blocos para evitar 429 na medição de latência normal. O teste funcional concorrente cobre o 429 real.

Alternamos A–B–B–A e B–C–C–B, com 110 observações por bloco e P95/P99 pela posição mais próxima superior. As caudas com 220 observações são descritivas. As requisições concorrentes compartilham CPU, pool e filas, portanto não são tratadas como amostras independentes para inferência. O proxy TCP adiciona metade do RTT por trecho encaminhado em cada sentido. Os cenários 0, 30 e 120 ms simulam custo de viagens ao banco. Eles não medem o RTT São Paulo–Ohio e não simulam handshake TLS, tráfego da CDN ou inicialização do compute Neon. SQL inclui controle de savepoint instrumentado e exclui pre-ping e comandos de transação do driver.

### Reavaliação da versão publicada e do primeiro patch

Valores em milissegundos. Cada célula mostra P50 / P95 / P99, com 220 amostras por versão.

| Cenário                                        |                  A · Publicada |             B · Primeiro patch |
| ---------------------------------------------- | -----------------------------: | -----------------------------: |
| Login aquecido · 24 mil, RTT 0, concorrência 1 |        99,18 / 126,14 / 145,71 |        93,54 / 124,22 / 156,21 |
| Logout · 24 mil, RTT 0, concorrência 1         |             5,43 / 6,69 / 7,94 |             4,98 / 6,10 / 8,16 |
| Métricas · 24 mil, RTT 0, concorrência 1       |         72,13 / 82,23 / 126,69 |          59,70 / 69,48 / 92,52 |
| Métricas · 24 mil, RTT 30, concorrência 8      |     722,93 / 865,28 / 1.172,26 |       517,15 / 663,79 / 692,01 |
| Métricas · 240 mil, RTT 0, concorrência 8      | 5.284,01 / 6.505,52 / 6.910,66 | 4.409,40 / 5.480,95 / 6.094,19 |
| Perfil · 24 mil, RTT 30, concorrência 8        |       137,16 / 162,51 / 185,01 |       136,59 / 179,80 / 224,39 |
| Readiness · 24 mil, RTT 30, concorrência 8     |       166,59 / 214,76 / 308,87 |       166,25 / 234,37 / 242,07 |
| Equipe · 24 mil, RTT 30, concorrência 8        |       788,23 / 829,57 / 837,31 |       168,13 / 213,01 / 255,82 |
| Auditoria · 24 mil, RTT 30, concorrência 8     |       826,30 / 859,02 / 926,99 |       178,23 / 256,62 / 280,92 |
| Categorias · 24 mil, RTT 30, concorrência 8    |       792,08 / 808,61 / 834,69 |       167,87 / 210,56 / 238,07 |
| Produtos · 24 mil, RTT 30, concorrência 8      | 1.307,60 / 1.445,17 / 1.478,21 |       207,65 / 249,66 / 267,53 |
| Combos · 24 mil, RTT 30, concorrência 8        | 6.429,12 / 6.608,88 / 6.743,46 |       239,07 / 277,70 / 294,47 |

A primeira repetição ainda sofreu concorrência com tarefas locais. A remedição de login e métricas RTT 0 para 24 mil pedidos rodou separadamente com a matriz em série. A piora de p50 de login e p95 de métricas da análise anterior não se repetiu nesse controle. No login, os p95 por bloco ficaram em 130,19 e 124,36 ms em A, e 121,10 e 128,93 ms em B. Os intervalos se sobrepõem. O p99 de login subiu na amostra consolidada, com poucos pontos na cauda.

### Patch complementar

Valores em milissegundos. Cada célula mostra P50 / P95 / P99, com 220 amostras por versão, salvo o ensaio exploratório de login remoto simulado.

| Cenário                                         |             B · Primeiro patch |         C · Patch complementar | Comandos SQL |
| ----------------------------------------------- | -----------------------------: | -----------------------------: | -----------: |
| Login · 24 mil, RTT 0, concorrência 1           |        98,53 / 123,83 / 145,03 |       101,94 / 118,41 / 132,78 |        9 → 6 |
| Logout · 24 mil, RTT 0, concorrência 1          |             4,89 / 6,51 / 8,31 |             4,97 / 6,11 / 8,24 |        4 → 4 |
| Métricas · 24 mil, RTT 0, concorrência 1        |         59,16 / 74,25 / 103,75 |          42,14 / 49,43 / 64,98 |        7 → 7 |
| Métricas · 24 mil, RTT 30, concorrência 8       |       508,56 / 619,46 / 663,23 |       390,85 / 486,71 / 504,83 |        7 → 7 |
| Métricas · 120 pedidos, RTT 120, concorrência 8 | 1.626,19 / 1.781,04 / 1.800,18 | 1.251,52 / 1.395,20 / 1.403,69 |        7 → 7 |
| Métricas · 240 mil, RTT 0, concorrência 8       | 4.119,03 / 5.291,39 / 6.100,28 | 2.239,59 / 2.689,10 / 2.799,90 |        7 → 7 |
| Login · 24 mil, RTT 30, concorrência 1, n=80    |       553,35 / 615,44 / 731,68 |       458,43 / 506,42 / 630,67 |        9 → 6 |

O primeiro readiness com pool vazio a RTT 120 ficou em torno de 1,9 s em ambas as versões, com duas observações por versão nesse cenário. É um custo de conexão e inicialização do driver sob latência simulada, anterior a qualquer inferência sobre Vercel ou Neon.

No perfil instrumentado local com 40 chamadas por rota, a mediana do login foi 102,64 ms. A verificação Argon2 representou 92,97 ms. O SQL levou 2,93 ms, a chamada de commit 1,53 ms e a montagem da resposta 0,35 ms. Em métricas, 34,06 ms dos 39,92 ms observados foram consultas, com 0,27 ms para checkout e 0,56 ms para montagem. Essas fases podem se sobrepor.

A comparação da telemetria desligada e a 100% usou o mesmo coletor em memória e 220 amostras por rota e regime. O p95 de readiness foi 2,54 → 3,00 ms, o de perfil 3,01 → 3,03 ms e o de métricas 10,73 → 10,19 ms. O efeito variou entre rotas e a diferença observada de p95 nestes três casos ficou abaixo de 0,6 ms. O coletor local não mede custo de ingestão e retenção na plataforma.

### Inicialização fria e pool aquecido

Para o pool local, executamos 220 pares por versão em ordem B–C–C–B, abrindo um lifespan com engine novo para cada primeira chamada a readiness e repetindo imediatamente no mesmo pool. P50 / P95 / P99 em milissegundos:

| Estado do pool                          |                    B |                    C |
| --------------------------------------- | -------------------: | -------------------: |
| Novo, incluindo criação do engine local | 9,89 / 12,57 / 22,41 | 9,72 / 12,44 / 23,85 |
| Aquecido                                |   2,06 / 2,48 / 2,85 |   2,01 / 2,66 / 4,69 |

O perfil amostrado de C com RTT 120 registrou 1.869 ms no primeiro readiness e mediana de 625 ms nos 32 GETs aquecidos. No primeiro, checkout levou 1.362 ms, incluindo 259 ms de conexão do driver. Os comandos de readiness somaram 368 ms. Isso separa o custo inicial do pool, da negociação e da inicialização do dialeto. O primeiro checkout não representa somente a conexão TCP. Em métricas aquecidas, o perfil registrou mediana de um checkout, 991 ms de consultas e menos de 1 ms de montagem da resposta.

Em nove processos Python novos por versão, alternados, a mediana da entrada no import até readiness passou de 547,41 para 583,88 ms. É uma amostra exploratória, com sinal de possível piora e sem suporte para estimar o P99 de inicialização. Cold start de plataforma e retomada do Neon seguem sem medição remota.

### Decisões de backend

- **Login e logout.** Argon2 continua dominando o login local. O limitador atualiza os baldes global e por cliente em uma instrução, em ordem determinística, e confirma a transação antes do Argon2. Isso evita manter o lock global durante a verificação de senha. Recusa faz rollback da transação do limitador, que é a primeira operação nas rotas de login e avaliações. Preserva janelas, limites, limpeza e auditoria.
- **Métricas.** Autorização e relatório compartilham uma conexão em `REPEATABLE READ`, aberta antes da primeira leitura. Isso elimina uma devolução e nova aquisição de conexão. O ranking usa o comprimento real do array no operador lateral para reduzir a estimativa do plano, com todos os itens e a mesma ordenação. O teste usa 12 linhas e inclui uma venda concorrente entre consultas. Na comparação alternada dos planos, o ranking isolado passou de aproximadamente 49 para 17 ms em 24 mil pedidos e de 513 para 236 ms em 240 mil. O plano original chegou a estimar 4,9 milhões de linhas para cerca de 64 mil linhas de fato, acionando JIT e ordenação em disco. A otimização muda a estimativa sem mudar JIT, memória ou parâmetros do PostgreSQL.
- **Demais rotas.** Readiness continua validando o schema com timeout de 3 s. Os dois comandos têm funções distintas. Equipe, auditoria e catálogo mantêm a leitura atual e seus índices, consultas e contratos. A fase anterior retirou o lock de leitura por usuário. No experimento concorrente com a versão publicada, `pg_stat_activity` registrou esperas de transação e de tupla. Não houve mudança de tamanho, prazo ou reciclagem do pool, nem evidência suficiente para introduzir índices ou caches adicionais.

## Instrumentação

`MISSION_CONTROL_PERFORMANCE_SAMPLE_PERCENT` vai de 0 a 100, com padrão 0. A seleção usa o identificador gerado pelo servidor. Com a opção ativa, a primeira chamada à API por instância também é registrada, mesmo com amostragem baixa. Comece com 1–5% se houver aprovação para uma homologação remota. Os logs existentes de duração e status continuam correlacionados com `X-Request-ID`.

| Campos internos                                                          | Interpretação                                                                                                                                                                                                                                         |
| ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `duration_ms`, `instance_id`, `first_api_request`                        | Tempo no ASGI, ID efêmero do app e primeira chamada à API naquela instância. Os eventos `application_imported`, `application_configured` e `application_started` usam o mesmo ID e têm durações separadas.                                            |
| `auth_ms`, `rate_limit_ms`, `password_verify_ms`                         | Autorização ou login, limitador e verificação Argon2, incluindo eventual espera pelo semáforo de senhas. No login, os subtempos se sobrepõem ao total de autenticação.                                                                                |
| `db_query_ms`, `sql_count`                                               | Duração e quantidade de execuções observadas no cursor SQLAlchemy, incluindo I/O.                                                                                                                                                                     |
| `db_checkout_ms`, `db_checkouts`, `db_connect_ms`, `db_connection_opens` | Aquisição do pool, incluindo espera, pre-ping e abertura quando aplicáveis. O tempo de abertura é um subconjunto do checkout.                                                                                                                         |
| `db_commit_ms`, `db_rollback_ms`                                         | Chamadas ORM explícitas, incluindo flush no commit. Não representam os controles implícitos do driver.                                                                                                                                                |
| `response_build_ms`                                                      | Intervalo entre o retorno do handler e a resposta pronta nas rotas instrumentadas. Inclui validação, serialização e passagem de volta ao event loop. Para respostas construídas dentro do próprio handler, a construção já está no tempo do endpoint. |

Os eventos registram somente nomes de campos fixos e números, sem SQL, parâmetros, cookies, corpos, credenciais ou identificadores de usuários. `Server-Timing` foi avaliado e permanece desabilitado. Expor as fases por cliente acrescentaria informação sobre autenticação e banco sem necessidade para o diagnóstico. Para medir TTFB externamente, use a duração do cliente e correlacione pelo ID, mantendo a amostra detalhada nos logs protegidos.

## Reproduzir localmente

A partir de `backend/`, use o mesmo lock de Python, um banco recém-migrado em `127.0.0.1` por volume, com nomes `orbita_perf_low`, `orbita_perf_mid` e `orbita_perf_high`. Use `MISSION_CONTROL_DATABASE_URL` apenas para migrar o banco descartável e `MISSION_CONTROL_TEST_DATABASE_URL` para apontar o gerador ao mesmo destino. O script exige loopback, nome dedicado e fixture própria. Exemplo em PowerShell com o banco intermediário e PostgreSQL descartável local:

```powershell
$env:MISSION_CONTROL_TEST_DATABASE_URL = 'postgresql+psycopg://postgres@127.0.0.1:55493/orbita_perf_mid'
$env:MISSION_CONTROL_DATABASE_URL = $env:MISSION_CONTROL_TEST_DATABASE_URL
$env:PYTHONPATH = '.'
python -m alembic upgrade head
python tests/benchmark_performance.py --seed 24000
python tests/benchmark_performance.py --samples 110 --auth
python tests/benchmark_performance.py --samples 110 --rtt 30 --concurrency 8 --routes ready profile metrics team audit categories products combos
python tests/benchmark_performance.py --samples 110 --concurrency 1 --routes ready profile metrics --telemetry
```

Para A/B, aponte o mesmo script para cada checkout pelo caminho absoluto e execute-o com o diretório atual e `PYTHONPATH` daquele checkout. Use o mesmo banco restaurado ou a mesma fixture congelada, o mesmo SO e limites de CPU, sem concorrência com outras suítes. Faça uma rodada de cada lado em A–B–B–A e consolide `samples_ms` por versão. O cenário de login a RTT 30 usa 40 amostras por bloco e fornece uma comparação exploratória, com 80 observações por versão. O caso de RTT 120 usou `--concurrency 8 --routes metrics` no volume pequeno. Registre erros HTTP e interrompa se a fixture ou o contrato de receita falhar.

## Homologação remota autorizada

1. Fixe SHA, deployment, plano, região efetiva da função, região do banco, horário UTC e intervalo de suspensão do compute. Use um banco e contas descartáveis da homologação. Evite obter HAR com cookies ou credenciais. Configure a amostragem somente no ambiente autorizado.
2. Meça a origem canônica com o mesmo local de teste. Para rotas privadas, use uma sessão de teste autorizada no navegador e registre apenas duração, status e `X-Request-ID`. Para liveness/readiness, use curl 7.84 ou posterior quando a proteção do ambiente permitir; se a Vercel responder com autenticação própria, confirme a resposta da aplicação em uma sessão autorizada.
3. Separe séries frias e aquecidas. Primeiro acesso após deployment ou pausa longa indica uma **candidata** a instância fria. Confirme criação de instância nos logs da Vercel e nos eventos `application_*`; `first_api_request` sozinho não mede o provisionamento da plataforma. Aqueça a função por `/health/live`, que não abre conexão. Para testar retomada do Neon, confirme o compute suspenso pelas métricas operacionais, mantenha outras rotas de banco ociosas e faça a primeira chamada a `/health/ready`. Compare `db_connect_ms` com a transição suspenso → ativo. Repita com compute já ativo para obter o controle. O `x-vercel-id` ajuda na correlação, mas não certifica cold start.
4. Em regime aquecido, alterne dois deployments isolados com o mesmo banco e plano. Comece com concorrência 1 e aumente até 8 apenas com autorização e limites definidos. Colete ao menos 200 respostas por cenário para P50/P95/P99 descritivos. Registre 429 separadamente, preserve a limitação de login e interrompa em 5xx ou saturação. Compare conexão aberta/checkout, SQL, autenticação e resposta pronta. O TTFB do cliente inclui a rede e pode preceder o fim da aplicação. Para estimar o RTT com o Neon, meça vários `SELECT 1` na função de homologação com conexão já aberta e amostre também novas conexões. Não use a latência de uma estação local como proxy da latência da função.

```powershell
$base = (Read-Host 'Origem HTTPS da homologação isolada').TrimEnd('/')
if (([uri]$base).Scheme -ne 'https') { throw 'Use HTTPS.' }
$fmt = '%{http_code} %{content_type} %{time_namelookup} %{time_connect} %{time_appconnect} %{time_starttransfer} %{time_total} %{header{x-request-id}} %{header{x-vercel-id}}\n'
function Measure-OrbitaHttp([string]$path, [int]$samples = 1) {
    for ($i = 0; $i -lt $samples; $i++) {
        $result = curl.exe -sS --max-time 15 -o NUL -w $fmt "$base$path"
        if ($LASTEXITCODE -ne 0 -or $result -notmatch '^200 application/json\b') { throw "Falha em $path" }
        "$([DateTime]::UtcNow.ToString('o')) $path $result"
        if ($i + 1 -lt $samples) { Start-Sleep -Seconds 2 }
    }
}

Measure-OrbitaHttp '/api/v1/health/live'
Measure-OrbitaHttp '/api/v1/health/ready'
# Para uma série aquecida, depois da aprovação de volume:
# Measure-OrbitaHttp '/api/v1/health/ready' 200
```

### Alternativas de região

| Alternativa                                                   | Benefício e custo a validar                                                                                                                                                                                                                                                                                                      |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Manter São Paulo na Vercel e Ohio no Neon                     | Preserva presença da função perto dos usuários no Brasil. Cada viagem ao banco continua inter-regional. É a referência para medir redução de round trips, retomadas e egress.                                                                                                                                                    |
| Posicionar só a função administrativa em `cle1`               | Cleveland fica em AWS `us-east-2`, a região do banco atual. A tendência é reduzir as viagens da função ao Neon e aumentar o RTT do navegador brasileiro à função. Ensaio reversível em deployment separado, sem mover dados. Conferir suporte no plano, latência de ponta a ponta e custo de tráfego.                            |
| Criar projeto Neon em `aws-sa-east-1`, com a função em `gru1` | Aproxima ambos dos usuários. A região do projeto Neon é fixa, portanto a mudança requer novo projeto, migração, reconciliação, validação de TLS e troca aprovada de credenciais. Orçar duplicação durante o ensaio, egress, backup, capacidade e janela do corte. Confirmar disponibilidade no plano e requisitos de residência. |
| Manter a geografia e testar compute ativo em homologação      | Ajuda a separar retomada de rede e processamento. Pode elevar o custo de compute e não reduz RTT inter-regional. Depende do plano e de aprovação separada.                                                                                                                                                                       |

Fontes oficiais. [Regiões da Vercel](https://vercel.com/docs/regions) · [Regiões do Neon](https://neon.com/docs/introduction/regions) · [Migração regional do Neon](https://neon.com/docs/import/region-migration).

As medições complementares da integração estão no [relatório V9.8.9](integracao-v989.md). Elas distinguem loopback, RTT simulado e validação futura na Vercel e no Supabase.
