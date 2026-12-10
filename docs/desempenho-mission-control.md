# Mission Control V9.8.9 · Desempenho

Comparação com `3dcfe9c817a5093c110f8e6bd69ab4b30b770831`. O diagnóstico começou antes das alterações. Foi usado o mesmo PostgreSQL 17 em loopback, Python 3.13, 24 mil pedidos fictícios (cerca de 3,6 mil nos últimos 30 dias) e uma página com 20 combos. As chamadas HTTP passaram pela API ASGI real com sessão OWNER. Medições de instância aquecida após uma chamada de aquecimento, com 24 amostras por GET e cenário, oito logins e sete logouts. Os números de SQL contam execuções instrumentadas no SQLAlchemy e excluem pre-ping e mensagens de controle de transação do driver.

| Fluxo                                                    | p50 antes → depois (ms) | p95 antes → depois (ms) | SQL antes → depois |
| -------------------------------------------------------- | ----------------------: | ----------------------: | -----------------: |
| Login                                                    |          82,31 → 104,43 |          90,22 → 107,53 |             10 → 9 |
| Logout                                                   |             6,12 → 5,95 |             6,22 → 6,18 |              5 → 4 |
| Perfil da sessão                                         |             3,19 → 3,46 |             3,48 → 4,03 |              1 → 1 |
| Readiness                                                |             2,79 → 3,33 |             3,04 → 3,76 |              2 → 2 |
| Métricas de 30 dias                                      |           24,66 → 20,99 |           25,76 → 32,55 |             13 → 7 |
| Categorias                                               |             4,82 → 4,64 |             5,10 → 5,06 |              4 → 2 |
| Produtos agrupados                                       |             6,69 → 6,24 |             7,49 → 6,85 |              6 → 3 |
| Combos                                                   |            19,37 → 7,43 |            23,72 → 8,20 |             25 → 4 |
| Equipe                                                   |             4,16 → 5,11 |             4,83 → 5,81 |              4 → 2 |
| Auditoria                                                |             9,64 → 9,42 |           10,52 → 10,30 |              4 → 2 |
| Inicial: perfil, depois readiness e métricas em paralelo |           32,49 → 27,33 |           36,91 → 30,39 |            16 → 10 |
| Catálogo: três GETs concorrentes com a mesma sessão      |           31,81 → 15,43 |           32,87 → 16,76 |             35 → 9 |

Sem ganho demonstrado no tempo de login aquecido. A mediana varia com o custo de Argon2 e a amostra é pequena. O p95 de métricas piorou nessa rodada e exige nova medição na homologação. A redução de comandos e as melhorias do cenário de catálogo foram observadas também na primeira rodada.

O [ensaio avançado](desempenho-avancado-mission-control.md) usa blocos alternados e amostras maiores para reavaliar as regressões aparentes e medir o patch complementar.

## Inicialização, conexões e consultas

- **Processo novo.** Nove processos por versão, alternados, mediram import da aplicação até primeira resposta de readiness. Mediana de 839,93 → 676,76 ms. O import do módulo de acesso caiu de 165,56 → 24,80 ms com um hash fictício Argon2 pré-calculado. Usuários desconhecidos ainda executam a mesma verificação em tempo de requisição, com os parâmetros verificados por teste. O engine é criado no lifespan, e a primeira operação abre a conexão. O teste local não inclui provisionamento Vercel, rede remota nem eventual retomada de compute Neon.
- **Sessões e pool.** GETs administrativos verificam a sessão com um JOIN, liberando leituras concorrentes do mesmo usuário. Cada nova leitura consulta a sessão no banco. Mutações continuam travando o usuário e relendo a sessão depois da trava. Login serializa o perfil usando os campos devolvidos pelo PostgreSQL na atualização. O pool mantém pre-ping, timeouts e TLS. Métricas liberam a conexão de autenticação antes de abrir a transação `REPEATABLE READ`.
- **Métricas.** `GROUPING SETS` lê de uma vez as dimensões de pedidos criados. A conclusão, valores, rankings e comparação preservam filtros e snapshot. `EXPLAIN (ANALYZE, BUFFERS)` em 30 dias mostrou bitmap scan via `ix_admin_orders_created` para pagamentos e agregação agrupada, com 178 buffers nos dois planos. Recentes usaram o mesmo índice em sentido inverso (3 buffers para 5 linhas). Conclusões usaram `ix_admin_orders_status_completed` (172 buffers). O volume ensaiado não justificou índice ou migration adicional.
- **Catálogo.** Componentes da página de combos são lidos em lote. O catálogo reutiliza os totais para calcular `matched` sem busca ou filtro de categoria. As leituras continuam usando os registros atuais. Nenhum cache de sessão, pedidos, métricas ou catálogo administrativo foi introduzido. O cache HTTP existente do snapshot público publicado preserva ETag e escopo público.

## Coordenação de JavaScript e homologação

- `dashboard.js` aguarda o perfil e já dispara readiness e métricas em paralelo. `dashboard-catalog.js` paraleliza produtos e categorias, mas recarrega categorias ao reentrar e em algumas ações. `dashboard-overview.js` consulta o mesmo período ao alternar Visão geral e Relatórios. IDs de requisição impedem que respostas antigas sobrescrevam a UI. O `AbortController` de `api.js` corta por timeout, sem sinal externo para cancelar um GET substituído.
- Mudanças compartilhadas propostas para coordenação com Codex 3. Aceitar sinal de cancelamento no cliente HTTP e cancelar somente GETs substituídos. Compartilhar requisições simultâneas de métricas por período dentro da mesma sessão, sem manter resultados privados em cache. Reusar categorias em memória com invalidação após alterações e ao trocar sessão. Os arquivos JavaScript da interface permanecem intactos.
- Em homologação isolada, comparar a primeira e as próximas chamadas por deployment e região. Correlacionar TTFB e `X-Request-ID` com a duração do backend, tempos de abertura e checkout do pool, RTT Vercel–Neon, horários de retomada do Neon e p95 por rota. A região efetiva, a incidência de cold start e a latência remota seguem sem medição. Não há ajuste de pool recomendado sem essas séries.
