# Mission Control V9.8.11

Base `daa71e0`. A alteração cobre a interface administrativa. O card de login recebe hierarquia, ícones, iluminação de foco e feedback de autenticação com dimensões estáveis. A órbita ao redor do card, o reflexo do botão e a entrada suave respeitam movimento reduzido. A versão da API e do rodapé vem de `backend/app/version.py`.

Em Relatórios, as séries principais formam uma dupla e o gráfico de status, pagamentos e atendimento compartilham uma linha nas telas largas. Horários e comparação usam a linha seguinte, com os rankings abaixo. O tamanho do anel e a densidade dos cartões acompanham o espaço disponível. A comparação de períodos, o CSV e o estado vazio unificado continuam disponíveis. A barra do documento e as barras dos painéis usam as cores do tema, com suporte ao esquema de alto contraste.

## Comparações

Cada imagem mostra a V9.8.10 à esquerda e a V9.8.11 à direita. [Login](v9811-capturas/login.jpg) · [Relatórios no desktop escuro](v9811-capturas/relatorios-1366.jpg) · [Relatórios no mobile claro](v9811-capturas/relatorios-390.jpg)

## Medição local

Use dois checkouts ou instâncias locais da interface, uma em `daa71e0` e outra nesta branch, com FastAPI e o mesmo PostgreSQL descartável. Configure uma conta fictícia via bootstrap e as variáveis locais `MC_TEST_OWNER` e `MC_TEST_PASSWORD`. Em cada instância, ajuste a origem de autenticação para a própria porta. Execute da raiz desta branch com Chromium e as dependências de teste instaladas.

```bash
node tools/qa-v9811-refinement.mjs http://127.0.0.1:8031 /tmp/mc-v9811 antes
node tools/qa-v9811-refinement.mjs http://127.0.0.1:8032 /tmp/mc-v9811 depois
```

O ensaio mede o tempo do clique no login até o painel, o tempo até os cabeçalhos de uma leitura real e o tempo até os indicadores renderizados na transição Visão geral → Relatórios. Na transição, ambas as versões recebem a mesma espera controlada de 160 ms sobre a resposta real para garantir a sobreposição. A geometria usa os sete módulos, seis larguras e os dois temas. A visualização de Relatórios usa dados fictícios com semana preenchida, um dia de dados e período vazio.

Para medir as fases de SQL, rode `backend/tests/benchmark_performance.py` nos dois checkouts com `--seed 5000` em bancos novos e comparáveis e depois `--samples 40 --telemetry --auth --routes metrics orders products profile`. O script exige PostgreSQL em loopback e nomes iniciados por `orbita_perf_`. Essa coleta usa ASGI local para isolar as fases da API. A primeira sondagem mede a abertura inicial da conexão sem o provisionamento de uma função serverless.

### Resultados

Chromium e FastAPI em loopback, com o mesmo PostgreSQL descartável. Foram 12 logins e 20 transições por versão. Tempos em ms.

| Medida                                        | Antes P50 / P95 | Depois P50 / P95 |
| --------------------------------------------- | --------------- | ---------------- |
| Clique até painel autenticado                 | 326 / 978       | 284 / 385        |
| TTFB da consulta real de indicadores          | 10,8 / 38,1     | 10,4 / 11,3      |
| Troca de título ao navegar                    | 6,6 / 35,9      | 6,3 / 14,7       |
| DOM de Relatórios após a resposta             | 7,9 / 16,9      | 8,7 / 14,1       |
| Relatórios após a troca, com espera de 160 ms | 200 / 271       | 184 / 202        |

A transição rápida em um mesmo período caiu de **2 para 1 requisição** em todas as amostras. A deduplicação só vale enquanto a consulta está em andamento. Trocas de período cancelam a leitura obsoleta no navegador. O cancelamento não garante que o servidor interrompa uma consulta SQL que já iniciou. Os tempos de login e TTFB servem de referência local e variam com a carga. O processamento de login e a consulta de métricas na API seguem a mesma implementação da base.

Em ASGI com 5.000 pedidos fictícios, a sondagem inicial levou 89 ms, com 19 ms na abertura de conexão. As fases quentes tiveram os resultados abaixo. Nenhuma alteração de SQL foi necessária.

| Rota       | P50 / P95 total com ASGI (ms) | SQL por requisição | P50 em SQL (ms) |
| ---------- | ----------------------------- | ------------------ | --------------- |
| Autenticar | 162 / 317                     | 6                  | 8,4             |
| Sessão     | 2,9 / 4,1                     | 1                  | 0,5             |
| Relatórios | 16 / 36                       | 6                  | 9,8             |
| Pedidos    | 6,8 / 17,8                    | 3                  | 2,4             |
| Produtos   | 3,3 / 7,3                     | 3                  | 0,9             |

Argon2 respondeu por 141 ms na mediana do login em ASGI. A navegação, o login e os relatórios ficaram dentro das metas iniciais no navegador local. Produtos e pedidos ficaram abaixo de 500 ms na API local. O tempo de atualização de status, o cenário completo de produtos e pedidos no navegador e os cold starts da Vercel ficam sem certificação de latência.

## Infraestrutura

| Opção                                 | Trade-off                                                                                                                                                                                                                                      |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vercel atual com Supabase São Paulo   | Mantém a operação existente e a escala por demanda. O navegador depende do tempo de início da função e da abertura da conexão quando a instância e o pool locais ainda estão frios. Medir separadamente antes de atribuir a causa ao provedor. |
| Vercel em plano comercial             | Permite avaliar capacidade e controles operacionais adequados à carga. Validar preços, condições e comportamento de instâncias e conexões com a configuração escolhida. A troca de plano por si só não comprova redução de latência.           |
| FastAPI persistente perto do Supabase | Um processo aquecido tende a amortizar inicialização, TLS e conexões. Exige capacidade provisionada, redundância, atualizações, monitoramento, gestão do pool e plano para picos.                                                              |

Mantenha a Vercel até haver medições autorizadas da TTFB, latência da rota, fase de conexão e SQL para amostras frias e quentes na mesma região. Use os percentis e o custo operacional medidos para decidir se vale um ensaio com FastAPI persistente. Nenhuma condição remota foi medida nesta entrega.

## Integração futura

Ao combinar branches, revise os manifestos `vercel.json` e `backend/vercel.json`, o versionamento em `backend/app/main.py`, os READMEs e o CHANGELOG. Preserve todos os bloqueios de implantação. A API, o esquema PostgreSQL, os cálculos e o cardápio público mantêm seus contratos.
