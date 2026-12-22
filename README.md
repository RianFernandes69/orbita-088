# Órbita 088 · Mission Control

[Operação final V9.8.12](docs/operacao-final-v9812.md) · Conferência offline com `-InspectPrevious`, bloqueio de terceira RUNTIME e aceite WhatsApp vinculado ao SHA integral da RC.

V9.8.12 · [Relatório da retomada](docs/retomada-v9812.md) · NO-GO até conferir a rotação RUNTIME e os aceites no checkpoint original.

[![Validação do site](https://github.com/RianFernandes69/orbita-088/actions/workflows/ci.yml/badge.svg)](https://github.com/RianFernandes69/orbita-088/actions/workflows/ci.yml)
[![Mission Control](https://github.com/RianFernandes69/orbita-088/actions/workflows/mission-control.yml/badge.svg)](https://github.com/RianFernandes69/orbita-088/actions/workflows/mission-control.yml)

Cardápio digital e preparação de pedidos para a Órbita 088, hamburgueria de Tianguá, Ceará. O site ajuda o cliente a montar o pedido e encaminhá-lo ao atendimento pelo WhatsApp. O Mission Control gerencia equipe, catálogo e pedidos registrados manualmente. A V9.8.8 do Mission Control apresenta relatórios operacionais com dados do PostgreSQL, avaliações, auditoria e gestão de pedidos de teste. Consulte o [backend](backend/README.md) e os [contratos de pedidos e relatórios](docs/pedidos.md).

A V9.8.9 reduz consultas no domínio administrativo e o custo de inicialização da API. Veja as medições locais e as pendências de homologação no [diagnóstico de desempenho](docs/desempenho-mission-control.md). O [ensaio avançado](docs/desempenho-avancado-mission-control.md) compara latência simulada, concorrência e observabilidade para a próxima homologação.

O **Mission Control V9.8.7** inclui relatórios por período e cadastro administrativo do estabelecimento. Também protege os códigos ORB já emitidos e permite busca exata pelo código completo. Os valores continuam calculados pelo servidor. A homologação usa a base do cardápio público **V8.12.12**. A homologação comercial segue pendente. A hamburgueria ainda precisa validar catálogo, imagens, preços, taxas, horários, canal de atendimento e recebimento de pedidos. [Site da Órbita 088](https://orbita088.vercel.app/)

A **V9.2** adiciona autenticação administrativa, sessões persistentes e controle de acesso. Consulte o [guia de autenticação](docs/autenticacao.md) para preparar a origem local, criar o primeiro proprietário e testar os endpoints.

**Status da V8.12.12** · A operação comercial permanece em homologação. Antes da operação comercial, a hamburgueria precisa validar catálogo, imagens, preços, taxas, horários e número de atendimento, além de homologar o recebimento de pedidos pelo WhatsApp. [Site público](https://orbita088.vercel.app/)

## O que está implementado

- **Site público.** Cardápio responsivo com busca e categorias, carrinho sincronizado entre abas, adicionais e observações por unidade, entrega em Tianguá ou retirada, horário de funcionamento, totais e troco em centavos. O checkout prepara a mensagem para envio ou cópia. A hamburgueria confirma o pedido na conversa.
- **Mission Control.** API FastAPI com configuração centralizada, SQLAlchemy, PostgreSQL 17 e histórico de migrações iniciado pelo Alembic. A API oferece sondas de saúde, erros estruturados e logs com identificador de requisição. A migração inicial estabelece a revisão do esquema sem criar tabelas de negócio.
- **Painel administrativo.** Login, sessão, equipe, auditoria e configurações da conta e catálogo conectados à API. O editor de produtos aplica uma máscara BRL ao preço base e aos acréscimos, mantendo centavos inteiros na API. A Visão geral exibe indicadores de pedidos e restringe os agregados financeiros ao proprietário. O cardápio público opera de forma independente. [Executar o painel](backend/README.md#painel-administrativo)

O catálogo administrativo possui cinco abas. Promoções com vigência de Fortaleza, combos com componentes fixos e grupos de escolha, e imagens otimizadas em WebP são persistidos no PostgreSQL. O cardápio público continua independente.

No celular, o menu abre abaixo da busca e permite rolar até Contato quando a altura da janela é reduzida.

A faixa de benefícios começa imediatamente abaixo da Hero e ocupa toda a largura da página. Em telas ultralargas, a sequência se repete mais vezes para manter os itens próximos. A faixa combina um feixe dourado na superfície e linhas de luz nas bordas. No mobile, o intervalo após os botões da Hero fica em torno de 22 px. No celular, a rolagem é mais lenta. Clique ou toque na própria faixa para pausar e retomar. Pelo teclado, use Tab para focar a faixa e Espaço para alternar. A preferência por movimento reduzido mantém a lista estática e desativa os feixes animados.

Na seção Sobre, o Orbi flutua com sombra sincronizada, órbita a 1,3× e pulsos na antena. O mascote reage ao cursor e ao toque, e seus efeitos pausam fora da tela. [Implementação e validação](docs/arquitetura.md#mascote-orbi)

O checkout prepara o pedido e abre o WhatsApp com um resumo comercial preenchido após ação explícita. Pedidos extensos e falhas de abertura têm opção de cópia integral. A mensagem inclui um código `WEB-…` para o atendimento. Em homologação, preparar, copiar e abrir a conversa exigem cotação atual. [Validação e privacidade do WhatsApp](docs/checkout-whatsapp.md)

O [fechamento da V9.8.12](docs/fechamento-v9812.md) reúne as evidências e os critérios para homologação protegida.

O cardápio V8.12.14 continua independente na raiz. Em `/homologacao/`, a recomendação usa o catálogo publicado, incluindo preços, opções e combos disponíveis. As avaliações públicas também usam a API da mesma origem. O atendimento registra o pedido manualmente no Mission Control. [Contrato da integração](docs/catalogo-publicado.md)

## Arquitetura e tecnologias

O site usa HTML, CSS, SVG e módulos JavaScript nativos. IndexedDB mantém a revisão do carrinho, e o espelho em `localStorage` sincroniza as abas. A interface usa imagens WebP responsivas e a fonte Montserrat local. [Arquitetura do site](docs/arquitetura.md) · [Licença da fonte](fonts/v811/OFL.txt)

O Mission Control usa Python 3.13, FastAPI, Pydantic Settings, SQLAlchemy, Psycopg, PostgreSQL 17, Alembic e Docker Compose. O GitHub Actions valida o site com Node.js 24, Playwright e axe-core, e o back-end com Pytest e HTTPX.

```mermaid
flowchart LR
    cliente["Cliente"] --> site["Cardápio V8.12.12"]
    site --> navegador["Carrinho no navegador"]
    site --> whatsapp["WhatsApp · confirmação pelo atendimento"]
    admin["Painel administrativo V9.8.7"] --> api["API Mission Control V9.8.7"]
    site -.->|Catálogo e avaliações em homologação| api
    api -->|Readiness via SQLAlchemy| db[("PostgreSQL 17")]
    alembic["Alembic"] -->|Migrações| db
```

```text
index.html, privacidade.html  Site público e aviso de privacidade
css/, js/                    Interface, regras e persistência no navegador
images/, fonts/              Recursos visuais e tipografia
tests/, tools/               Testes do site e ferramentas de desenvolvimento
backend/app/                 API, configuração, modelos, serviços e painel em web/
backend/alembic/             Histórico de migrações
backend/tests/               Testes da API, PostgreSQL e navegador
docs/, .github/workflows/    Documentação técnica e integração contínua
```

## Executar localmente

Clone o repositório ou abra sua cópia existente. Para o site, instale Node.js 24 e execute na raiz, no PowerShell ou em um terminal Linux:

```sh
npm ci
npm run dev
```

Acesse [127.0.0.1:4173](http://127.0.0.1:4173/). O servidor local serve os módulos ES por HTTP e aplica os cabeçalhos de `vercel.json`. O site pode ser servido de forma estática, sem etapa de build.

Para a API, use Python 3.13 e Docker com Compose. Crie `backend/.env` apenas se ele ainda estiver ausente, a partir de `backend/.env.example`. Substitua `CHANGE_ME` por uma senha hexadecimal exclusiva de desenvolvimento antes de iniciar o banco. As configurações do processo têm precedência sobre o arquivo local. A URL do banco é tratada como segredo, e a documentação da API fica desligada por padrão quando não habilitada por configuração. O exemplo local habilita o Swagger. [Variáveis e diagnóstico](backend/README.md)

### Windows · PowerShell

```powershell
Set-Location backend
if (!(Test-Path .env)) { Copy-Item .env.example .env }
notepad .env
```

Com o arquivo salvo, execute:

```powershell
docker compose up -d --wait db
if (!(Test-Path .venv\Scripts\python.exe)) { py -3.13 -m venv .venv }
.\.venv\Scripts\python.exe -m pip install --require-hashes -r requirements-dev.txt
.\.venv\Scripts\python.exe -m pip check
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8010 --no-access-log
```

### Linux

```sh
cd backend
test -e .env || cp .env.example .env
```

Edite `.env` e execute:

```sh
docker compose up -d --wait db
test -x .venv/bin/python || python3.13 -m venv .venv
.venv/bin/python -m pip install --require-hashes -r requirements-dev.txt
.venv/bin/python -m pip check
.venv/bin/python -m alembic upgrade head
.venv/bin/python -m uvicorn app.main:app --host 127.0.0.1 --port 8010 --no-access-log
```

A API e o banco local usam as portas 8010 e 5432 em loopback. Com `MISSION_CONTROL_DOCS_ENABLED=true`, abra [Swagger](http://127.0.0.1:8010/docs) ou [OpenAPI](http://127.0.0.1:8010/openapi.json).

### Rotas de saúde

- `GET /api/v1/health/live`. Retorna HTTP 200 enquanto a API responde, independentemente do banco.
- `GET /api/v1/health/ready`. Retorna HTTP 200 quando o PostgreSQL responde à consulta de verificação e HTTP 503 se estiver indisponível ou sem configuração.
- `GET /status`. Rota de compatibilidade para a verificação do processo, com o comportamento de liveness.

## Testes e validação

Na consolidação da V9.3, a suíte local cobre o painel com Playwright, a API com PostgreSQL real e as regressões do cardápio público. Consulte os [resultados do catálogo](docs/catalogo.md#validação-desta-etapa) e o [roteiro da API no Windows](backend/README.md#painel-administrativo).

Na raiz, instale o Chromium do Playwright e execute os testes e verificações do site:

```sh
npx playwright install chromium
npm run syntax
npm run lint
npm run format:check
npm test
```

`npm test` inclui testes unitários, integração, E2E, acessibilidade e regressão visual. A regressão usa a referência `b2f20ce` do histórico Git. Preserve o histórico do clone para executá-la. Os testes interceptam o WhatsApp.

Em `backend/`, use o Python da venv para executar `-m pytest -m "not postgres"`. Com um banco de teste migrado e `MISSION_CONTROL_TEST_DATABASE_URL` configurada, execute `-m pytest` para incluir a integração. Use `-m alembic current` e `-m alembic check` para conferir o esquema. [Procedimento de teste](backend/README.md)

A validação no **Windows do desenvolvedor** ocorreu no VS Code com Python 3.13.17 em venv, WSL 3.0.5.0 com WSL 2, Docker Desktop 4.101.0, Engine 29.10.1, Compose 5.8.1 e PostgreSQL 17 em contêiner. No commit `52d5102`, a instalação usou hashes, o `pip check` passou, a migração `0001_baseline` foi aplicada e **14 de 14 testes passaram em 1,22 s**. O Swagger abriu no navegador.

- Com o banco em execução, liveness, readiness e `/status` retornaram HTTP 200.
- Com o PostgreSQL interrompido, liveness e `/status` continuaram em HTTP 200. Readiness retornou HTTP 503 com erro estruturado e identificador de requisição, sem expor credenciais.
- Após restaurar o PostgreSQL, readiness voltou a HTTP 200.
- Na primeira simulação, o Uvicorn encerrou sem traceback. A causa ficou indeterminada. O desenvolvedor reiniciou o servidor sem `--reload` e concluiu as verificações posteriores com sucesso.

Os relatórios Pytest e os diagnósticos do Alembic preservam tipos de exceção, causas e locais sem publicar valores internos. Consulte o [guia de diagnóstico](backend/README.md#diagnóstico-protegido) para detalhes.

## Segurança, observabilidade e LGPD

O Mission Control armazena pedidos com dados pessoais. O [guia de segurança e privacidade](docs/seguranca-privacidade.md) descreve acesso, retenção, atendimento e backups.

- **API.** CORS usa origens HTTP(S) explícitas. Com autenticação habilitada, apenas a origem administrativa pode enviar cookies. Mutações exigem origem autorizada e o cabeçalho de proteção CSRF. Cada requisição recebe `X-Request-ID`. Os logs JSON registram método, rota declarada, status, duração e referência da falha, sem incluir corpos ou mensagens internas de exceção. Erros retornam código, mensagem genérica e ID de correlação.
- **Site.** O checkout valida entradas no navegador. Nome, endereço e pagamento do formulário permanecem em memória. O carrinho e as observações podem persistir localmente e ser limpos pela interface. Enviar pedido pelo WhatsApp preenche o resumo comercial. Copiar pedido mantém os dados completos sem redirecionar. A configuração de hospedagem inclui CSP, controle de enquadramento, HSTS e diretiva `noindex` para homologação. [Aviso de privacidade](privacidade.html) · [Cabeçalhos](vercel.json)
- **Antes da operação comercial.** A hamburgueria precisa homologar o atendimento e definir finalidade, base legal, acesso, retenção e atendimento a titulares antes de armazenar dados pessoais. A futura integração deve validar preços e pedidos no servidor. As medidas atuais são a base técnica da homologação.

## Hotfix do site público

No cardápio, o menu acompanha a seção que cruza o centro da área útil da tela e destaca Contato ao chegar ao fim da rolagem manual. O clique preserva a seção selecionada, mesmo quando Sobre e Contato alcançam a mesma posição. O Fluxo V13 é a animação padrão da Hero. Os três feixes principais e as quatro correntes secundárias percorrem a órbita em 5 s e passam por trás do hambúrguer. A barra fixa usa seis ícones gastronômicos em SVG. A publicação do site é independente do Mission Control. [Detalhes técnicos](docs/arquitetura.md#navegação-e-órbita-do-site-público)

O preview abre a Hero definitiva sem parâmetros. Com movimento reduzido, a animação dá lugar à base orbital estática. As versões experimentais permanecem no histórico do Git. [Preview do cardápio](https://orbita-088-git-feature-mission-control-v96-rianfernandes69.vercel.app) · [Histórico do PR #3](https://github.com/RianFernandes69/orbita-088/pull/3)

A seção Sobre preserva a arte do Orbi e acrescenta flutuação, pulsos na antena e uma órbita de 6 s a 1,3×. [Implementação e validação](docs/arquitetura.md#mascote-orbi)

## Roadmap

- **V8.12** — Site público concluído.
- **V9.0** — Planejamento e protótipos concluídos.
- **V9.1** — Fundação do back-end implementada e validada localmente.
- **V9.2** — API de autenticação, sessões e controle de acesso.
- **V9.2.1** — Interface de login e estrutura do painel com equipe, auditoria e configurações da conta.
- **V9.3** — Catálogo administrativo, categorias, variações, adicionais e importação local. A publicação no cardápio público segue pendente. [Operação e API do catálogo](docs/catalogo.md)
- **V9.3.1** — Controles de formulário padronizados, com incremento inteiro e switches acessíveis. [Design System](docs/design-system.md)
- **V9.4** — Promoções, combos e biblioteca de imagens no catálogo administrativo. [Operação e API](docs/catalogo.md)
- **V9.5** — Pedidos manuais, snapshots comerciais, histórico e indicadores operacionais. [Guia de pedidos](docs/pedidos.md)
- **V9.5.1** — Modais protegidos contra descarte, favicon administrativo, login com uma requisição a menos e importação idempotente do cardápio oficial.
- **V9.6** — Publicação versionada e integração do catálogo com o site de homologação. [Estado e reparo do catálogo](docs/catalogo-publicado.md)
- **V9.7** — Relatórios, indicadores financeiros e custos operacionais.
- **V9.8** — [Avaliações integradas](docs/avaliacoes.md) implementadas. Equipe e configurações comerciais continuam no roadmap.
- **V9.9** — Revisão de segurança, privacidade, desempenho e homologação.
- **V10.0** — Versão comercial.

O [histórico de versões](CHANGELOG.md) registra as entregas e suas referências Git. A [documentação do back-end](backend/README.md) reúne a configuração, os testes de integração e os procedimentos de diagnóstico.

## Diretriz de desenvolvimento

O [guia de encerramento de versões](AGENTS.md) define testes, revisão de segredos e auditoria de todos os READMEs e documentos antes dos commits. A publicação rotineira segue a branch autorizada e os testes; o merge na main exige aprovação explícita.

## Autoria

Desenvolvido por **Rian Fernandes — RF.dev**. [GitHub](https://github.com/RianFernandes69)

A [integração do Mission Control V9.8.8](docs/integracao-v988.md) reúne os contratos finais, a validação em banco isolado e o procedimento de homologação.

O [refinamento final da V9.8.8](docs/qa-v988-final-polish.md) documenta o ranking, o histórico de pedidos, o editor e as telas administrativas. O [fechamento técnico](docs/integracao-v988.md#desempenho-do-login) registra as medições do login em um celular emulado.

A preparação PostgreSQL da V9.8.9 segue o [guia de migração para Supabase São Paulo](docs/migracao-supabase.md).

A [integração da V9.8.9](docs/integracao-v989.md) e o [roteiro Windows](docs/implantacao-v989-powershell.md) registram a preparação para homologação, incluindo a verificação de contraste e sincronização do catálogo.

A homologação no Supabase São Paulo usa o [roteiro PowerShell](docs/implantacao-v989-powershell.md) e o diagnóstico de TLS, revisão e privilégios. O cardápio é revisado em uma branch independente.

Para a homologação da V9.8.9, consulte [o roteiro de retomada da transferência](docs/implantacao-v989-powershell.md#atualizar-o-checkout-e-retomar-o-backup).

O Preview administrativo da homologação pode usar a CA oficial do pooler em Base64, com TLS `verify-full`. [Configuração isolada e deployment manual](docs/implantacao-v989-powershell.md#preview-exclusivo-com-ca-do-supabase)

A [consolidação da V9.8.11 e V8.12.14](docs/manifesto-entrega-v9811.md) reúne os contratos, bloqueios e verificações dos três PRs.

O [refinamento V9.8.11](docs/refinamento-v9811.md) reúne comparações do login e dos relatórios, além das medições locais.

O [refinamento visual administrativo V9.8.10](docs/visual-polish-v9810.md) registra as comparações de Visão geral e Relatórios.

A [Release Candidate V9.8.12 e V8.12.14](docs/release-candidate-v9812.md) reúne os bloqueios remotos, o procedimento do Preview protegido e os aceites exigidos.

[Ensaio Windows de restauração, retomada e Preview](docs/ensaio-restore-v9812.md)

[Evidências do ensaio aprovado e pendências remotas](docs/aceite-remoto-v9812.md)

A RC V9.8.12 / V8.12.14 tem restauração aprovada. O [relatório consolidado e a retomada do Preview](docs/aceite-remoto-v9812.md#fechamento-técnico-e-retomada) registram a CI, a rotação, os testes remotos e os aceites operacionais pendentes.

O [orquestrador da homologação](docs/aceite-remoto-v9812.md#orquestrador-de-homologação) reúne inventário, validação TLS, Preview protegido, testes remotos e retomada com evidências sanitizadas.

[Retomada da rotação no Windows](docs/aceite-remoto-v9812.md#retomada-da-validação-pós-rotação-no-windows) usa entrada protegida e mantém o checkpoint após falhas de conexão.

A [validação de variáveis protegidas](docs/aceite-remoto-v9812.md#variáveis-protegidas-na-vercel) mantém os valores fora dos relatórios e limita a configuração ao deployment Preview.

A [verificação de retomada no Cloud](docs/aceite-remoto-v9812.md#verificação-de-retomada-no-cloud) registra o pacote conferido e os bloqueios da execução remota.

A [retomada do Preview no Windows](docs/aceite-remoto-v9812.md#retomada-do-preview-no-windows) exige a RC `b3229e2` e um diretório de evidências separado da RC anterior.

A [verificação de proteção do Preview](docs/aceite-remoto-v9812.md#proteção-efetiva-do-preview-no-readiness) identifica o SSO da Vercel e registra o status do readiness sem expor o callback.

O [ciclo das contas QA](docs/aceite-remoto-v9812.md#contas-qa-temporárias-e-rotação-de-credenciais-do-banco) controla criação, senhas em memória e revogação no staging.

A [finalização da homologação](docs/aceite-remoto-v9812.md#finalização-do-ensaio-aprovado) reconcilia a suíte aprovada antes de solicitar evidências dos aceites.

A [drenagem do Supavisor](docs/aceite-remoto-v9812.md#sessões-residuais-do-supavisor) trata conexões ociosas da role em manutenção mediante autorização explícita.

O [roteiro de retomada da rotação](docs/aceite-remoto-v9812.md#credenciais-e-retomada-da-rotação-de-banco) lista as entradas do cofre e os checkpoints usados.

A [rotação automatizada da RUNTIME](docs/aceite-remoto-v9812.md#rotação-automatizada-da-runtime-de-staging) prepara e valida o Preview sucessor antes da transferência do alias.

A [retomada com Supavisor](docs/aceite-remoto-v9812.md#retomada-quando-o-supavisor-usa-o-nome-padrão-da-sessão) comprova a role do Preview pela requisição observada no PostgreSQL.

### Convites da equipe

O proprietário pode gerar, copiar e revogar um convite individual para funcionário na área Equipe. O convidado cria a própria conta pelo link válido por 48 horas. Esta funcionalidade requer a revisão `0016_employee_invitations` no ambiente de homologação, sem mudança no Cardápio. Veja [o backend](backend/README.md#convites-de-funcionários).

### Recuperação em homologação

O roteiro Windows [ensaio local 0013 → 0016](backend/README.md#ensaio-local-de-recuperação-0013--0016-windows) prepara um backup validado e restaura apenas em um PostgreSQL descartável, sem atualizar o staging nem a produção.

Após ensaio aprovado, o [roteiro de migração do staging](backend/README.md#migração-do-staging-após-o-ensaio-aprovado) verifica a atualidade do backup e aplica `0016` em transação, mantendo produção intacta.
