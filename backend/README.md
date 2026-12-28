# Mission Control V9.8.12

A revisão `0018_management_roles` inclui Gerente (`MANAGER`) e o perfil dos convites. Contas `OWNER` e `EMPLOYEE` existentes mantêm seus níveis de acesso. Gerentes administram apenas atendentes, podem emitir convites de atendente e têm acesso a catálogo, ofertas e moderação. Publicação do cardápio, auditoria completa, configurações críticas e relatórios financeiros exigem proprietário.

API administrativa da Órbita 088 em Python 3.13, FastAPI e PostgreSQL 17. O Mission Control gerencia pedidos, catálogo, equipe e avaliações. O Cardápio em homologação lê o catálogo e as avaliações públicas na mesma origem e usa a API para cotar o carrinho.

**Homologação técnica concluída** no commit `ec8be8d`, com o staging na revisão `0017_employee_deletion`. Consulte o [registro da auditoria e da apresentação](../docs/homologacao-final.md).

- **OWNER** gerencia catálogo, equipe, relatórios, auditoria, configurações do estabelecimento e moderação de avaliações.
- **EMPLOYEE** acompanha e registra pedidos, consulta avaliações e gerencia suas próprias preferências. A API reserva respostas e moderação ao proprietário.

[Autenticação e permissões](../docs/autenticacao.md) · [Catálogo e API](../docs/catalogo.md) · [Design System](../docs/design-system.md) · [Arquitetura](../docs/arquitetura.md)

## Desempenho

A V9.8.11 compartilha a consulta em andamento entre Visão geral e Relatórios e cancela a leitura substituída por outro período. [Refinamento e medições](../docs/refinamento-v9811.md)

A V9.8.9 usa uma consulta de sessão para leituras administrativas, carrega componentes dos combos em lote e agrega as dimensões de pedidos registrados em uma única consulta. Os relatórios continuam no mesmo snapshot. A revisão de banco exigida segue em `0012_test_orders`. [Método de medição, planos e pendências](../docs/desempenho-mission-control.md)

O limitador de login e avaliações consolida dois contadores por tentativa. Os relatórios usam uma única conexão para autorização e snapshot. Configure `MISSION_CONTROL_PERFORMANCE_SAMPLE_PERCENT` em homologação autorizada para medir fases internas. O padrão é 0. [Benchmark, campos e runbook de TTFB](../docs/desempenho-avancado-mission-control.md)

## Acessos extras por funcionário

Em **Equipe → Editar conta → Acessos extras**, o proprietário pode liberar alteração de preços base, gestão de promoções, disponibilidade de produtos e publicação/restauração do cardápio. A publicação aplica todas as alterações pendentes. A edição de preços e a gestão de promoções continuam sujeitas à etapa de publicação para chegar ao cardápio público.

A API aplica as permissões em cada operação. A concessão ou revogação é registrada na auditoria e encerra as sessões do funcionário. As contas existentes começam com a lista vazia. Gerência de contas, finanças e configurações continuam regidas pelas funções existentes. Gerentes só gerenciam funcionários que operam com as permissões padrão. Aplique a migração `0021_delegated_permissions` antes de iniciar a aplicação atualizada.

## Ambiente local

Use Python 3.13 e Docker com o plugin Compose. Entre em `backend/` a partir da raiz do repositório e mantenha essa pasta como diretório de trabalho nos passos seguintes.

**Windows · PowerShell**

```powershell
Set-Location backend
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
if (-not (Test-Path .venv\Scripts\python.exe)) { py -3.13 -m venv .venv }
```

**Linux**

```sh
cd backend
test -e .env || cp .env.example .env
test -x .venv/bin/python || python3.13 -m venv .venv
```

Edite o `.env` local e substitua `CHANGE_ME` por uma senha exclusiva de desenvolvimento, em hexadecimal. Preserve a configuração se já existir um volume ativo. O PostgreSQL aplica a senha inicial somente ao criar o volume. Mantenha o arquivo fora do Git e evite imprimir a URL resolvida ou a saída completa de `docker compose config`.

- `POSTGRES_PASSWORD` alimenta o banco local do Compose e a interpolação do exemplo de URL.
- `MISSION_CONTROL_DATABASE_URL` define o endereço do banco para a API e o Alembic. Use o esquema `postgresql+psycopg` e informe o nome do banco. O exemplo conecta pelo host em `127.0.0.1`. A API em contêiner usa o loopback compartilhado com o PostgreSQL local. Para URL externa, codifique os caracteres reservados da senha.
- `MISSION_CONTROL_CORS_ORIGINS` aceita uma lista JSON de origens HTTP(S) exatas, como `["http://localhost:5173"]`, sem caminho ou barra final. O padrão é `[]`.
- `MISSION_CONTROL_DOCS_ENABLED` habilita Swagger e OpenAPI. A aplicação desabilita ambos por padrão, e o exemplo local habilita ambos.
- `MISSION_CONTROL_TEST_DATABASE_URL` é lida somente pelo teste de integração. Informe uma URL resolvida de um banco de teste já migrado.

O Pydantic Settings carrega o arquivo `backend/.env` e prioriza as variáveis não vazias do processo. As chaves da aplicação usam o prefixo `MISSION_CONTROL_`. A URL é representada por `SecretStr`, e as mensagens de validação ocultam o valor de entrada.

### PostgreSQL no Compose e API no host

```sh
docker compose stop api
docker compose up -d --wait db
```

No Windows, use o executável do ambiente virtual diretamente, inclusive no terminal do VS Code. Selecione `.venv\Scripts\python.exe` em **Python: Select Interpreter** para depurar.

```powershell
.\.venv\Scripts\python.exe -m pip install --require-hashes -r requirements-dev.txt
.\.venv\Scripts\python.exe -m pip check
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8011 --no-access-log
```

No Linux, execute os mesmos módulos com `.venv/bin/python`.

```sh
.venv/bin/python -m pip install --require-hashes -r requirements-dev.txt
.venv/bin/python -m pip check
.venv/bin/python -m alembic upgrade head
.venv/bin/python -m uvicorn app.main:app --host 127.0.0.1 --port 8011 --no-access-log
```

### API e PostgreSQL no Compose

Pare a API no host e execute:

```sh
docker compose up -d --build --wait
docker compose exec api python -m alembic upgrade head
```

A API compartilha a rede do contêiner do banco para conectar por loopback. O Compose publica as portas 5432 e 8010 apenas no loopback do host. No modo com Uvicorn no host, use a porta 8011. `docker compose down` encerra os serviços e preserva o volume. Aplique migrations como uma etapa independente da inicialização da API.

## Painel administrativo

O Orb Energy System do login mantém a velocidade de 1,3×. A cena pausa em aba oculta ou fora da viewport e reduz a frequência de repintura enquanto um campo do login está em foco. Com movimento reduzido, a esfera e as estrelas ficam estáticas. A órbita do hambúrguer no site público é independente. [Medições e validação](../docs/integracao-v988.md#desempenho-do-login)

Com o banco local pronto, configure `MISSION_CONTROL_AUTH_ORIGIN=http://127.0.0.1:8000` e `MISSION_CONTROL_AUTH_SECURE_COOKIE=false` no `backend/.env`. A origem precisa corresponder ao endereço usado no navegador. Use HTTPS e cookie Secure fora do loopback.

No PowerShell, a partir de `backend/`:

```powershell
docker compose up -d --wait db
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe -m app.bootstrap
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --no-access-log --no-proxy-headers
```

Execute o bootstrap uma vez por banco. Acesse [Mission Control](http://127.0.0.1:8011/mission-control/login). O painel valida a sessão antes de mostrar o conteúdo. A autorização continua na API. Equipe, auditoria e Produtos estão disponíveis ao proprietário. Relatórios e dados do estabelecimento usam o PostgreSQL. A alteração de senha pede nova autenticação.

A Visão geral usa a prontidão do PostgreSQL. Em **Relatórios**, o OWNER vê pedidos por data de registro e faturamento operacional por data de conclusão, com comparação e CSV. O período segue `America/Fortaleza`. Consulte [critérios e contratos](../docs/pedidos.md) e [filtros da auditoria](../docs/autenticacao.md#consulta-de-auditoria).

A V9.8.8 requer a revisão `0012_test_orders` antes de iniciar o backend. Aplique `python -m alembic upgrade head` em banco descartável e valide com `python -m alembic check`. Registros anteriores continuam comerciais até classificação explícita. A branch `feature/mission-control-v9.8.8` desabilita deployments Git nos dois projetos da Vercel.

### Catálogo administrativo

A V9.8.7 usa a base V8.12.12 do cardápio somente na homologação. O build inclui os recursos do cardápio para servir `/homologacao/` e disponibilizar imagens oficiais no painel. Veja o filtro de branches, as verificações em banco isolado e a sequência de promoção no [guia de homologação](../docs/catalogo-publicado.md#configuração-dos-projetos-na-vercel).

O endpoint `GET /api/v1/admin/users` aceita os filtros opcionais `q` (nome ou e-mail) e `active` (situação). O painel inicia com contas ativas.

A revisão `0017_employee_deletion` habilita `DELETE /api/v1/admin/users/{id}` para o OWNER excluir contas EMPLOYEE e outros proprietários inativos. A operação invalida as sessões, libera o e-mail para novo cadastro e mantém uma referência sem nome, e-mail ou senha originais para pedidos e auditoria. Aplique a revisão antes de publicar a versão que consulta a nova coluna.

A revisão `0011_privacy_redaction` adiciona marcadores de minimização e não altera pedidos existentes. Na V9.8.7, execute `python -m alembic upgrade head` antes de iniciar o backend. As revisões `0007_order_number` e `0008_reviews` atribuem códigos ORB aos pedidos existentes e adicionam avaliações, convites e associação com a auditoria. A revisão `0009_order_number_immutable` protege os números já atribuídos contra renumeração. Para testar, use um PostgreSQL descartável, configure `MISSION_CONTROL_TEST_DATABASE_URL` e rode `python -m pytest` em `backend/`.

O [guia de avaliações](../docs/avaliacoes.md) documenta os endpoints, permissões, credenciais de uso único e testes de navegador.

Produtos são agrupados pela ordem das categorias. A criação do pedido destaca adicionais selecionados e separa os valores do item, subtotal, taxa, desconto e total. Os detalhes separam código ORB, status, itens, valores e histórico em painéis. Em **Pedidos**, os itens disponíveis carregam automaticamente, com pesquisa instantânea, fotos e filtros. O servidor mantém a cotação e a validação de disponibilidade. A aba **Publicação** usa a migração `0006_public_menu` para prévia, publicação, histórico e reversão. [Homologação, migração e staging](../docs/catalogo-publicado.md)

A revisão `0004_merchandising` adiciona ofertas, seus vínculos e imagens. No Windows, instale as dependências bloqueadas antes de executar `alembic upgrade head`. Os arquivos WebP ficam no PostgreSQL. Use o banco local ou de teste para homologação e faça backup do banco para preservar as fotografias. [API, regras e armazenamento](../docs/catalogo.md#promoções-combos-e-imagens)

Aplique `alembic upgrade head` para criar o esquema da V9.3. Abra **Produtos** com uma conta OWNER para cadastrar categorias, produtos, variações e adicionais. Siga o [guia de importação](../docs/catalogo.md#importar-os-produtos-existentes) para adicionar os itens oficiais ausentes ao PostgreSQL e disponibilizá-los no módulo Pedidos. Os campos de preço base e acréscimos exibem BRL com duas casas decimais. A API recebe inteiros em centavos de 0 a 9.999.999, e as edições exigem a revisão vigente. O cardápio público continua independente.

### Testes de navegador

Execute a suíte em banco descartável. Crie um proprietário por bootstrap e um funcionário pela área Equipe, ambos com uma senha fictícia exclusiva para a suíte. Abra um segundo PowerShell na raiz do repositório, com o servidor de teste já em execução:

```powershell
npm ci
npx playwright install chromium
$env:MC_TEST_ORIGIN = 'http://127.0.0.1:8000'
$env:MC_TEST_OWNER = Read-Host 'E-mail do proprietário de teste'
$env:MC_TEST_EMPLOYEE = Read-Host 'E-mail do funcionário de teste'
$secret = Read-Host 'Senha fictícia das contas de teste' -AsSecureString
try {
    $env:MC_TEST_PASSWORD = [System.Net.NetworkCredential]::new('', $secret).Password
    npx playwright test -c mission-control.playwright.config.js
} finally {
    Remove-Item Env:MC_TEST_PASSWORD, Env:MC_TEST_OWNER, Env:MC_TEST_EMPLOYEE, Env:MC_TEST_ORIGIN
    Remove-Variable secret
}
```

A suíte cria contas com e-mails exclusivos e as desativa após os cenários. Os registros de auditoria, as contas desativadas e os produtos criados durante os testes ficam no banco descartável. A suíte testa a máscara com teclado e colagem, os controles de incremento, os limites inteiros e os switches antes de salvar o produto pela API.

### Pedidos

A revisão `0005_admin_orders` cria pedidos e eventos de status. Execute `python -m alembic upgrade head` em um banco local descartável antes de validar o painel. A versão registra manualmente pedidos recebidos no WhatsApp, sem integração automática ou cobrança. [Operação e API](../docs/pedidos.md)

## Rotas e diagnóstico

As URLs abaixo usam a porta do Compose. Para a API no host, troque 8010 por 8011. Com a documentação habilitada, abra o [Swagger](http://127.0.0.1:8010/docs) ou consulte o [OpenAPI](http://127.0.0.1:8010/openapi.json).

| Rota `GET`             | Comportamento                                                                                           |
| ---------------------- | ------------------------------------------------------------------------------------------------------- |
| `/api/v1/health/live`  | HTTP 200 com `{"status":"ok"}` enquanto a API responde.                                                 |
| `/api/v1/health/ready` | HTTP 200 após consultar o PostgreSQL ou HTTP 503 se a conexão estiver indisponível ou sem configuração. |
| `/status`              | Sonda de compatibilidade, equivalente a liveness.                                                       |

No PowerShell, use `curl.exe -i http://127.0.0.1:8010/api/v1/health/ready` para ver o status e o cabeçalho `X-Request-ID`. Em Linux, use `curl -i`. Correlacione o ID do cabeçalho com `request_id` do corpo de erro e dos logs. Uma falha de prontidão retorna `database_unavailable` e deixa as duas sondas de processo respondendo.

Para reproduzir a interrupção com a API no host e o banco descartável no Compose, mantenha a API ativa, pare somente o banco com `docker compose stop db` e consulte as três rotas. Depois execute `docker compose start db` e consulte a prontidão até retornar HTTP 200. O `pool_pre_ping` do SQLAlchemy verifica conexões reaproveitadas. A sonda usa `SELECT 1`, com limite de tempo na consulta, e a revisão do esquema é validada separadamente pelo Alembic.

## Testes e migrations

No PowerShell, execute:

```powershell
.\.venv\Scripts\python.exe -m pytest -m "not postgres"
.\.venv\Scripts\python.exe -m alembic current
.\.venv\Scripts\python.exe -m alembic check
```

No Linux, substitua `.\.venv\Scripts\python.exe` por `.venv/bin/python`. Os testes HTTP usam HTTPX com transporte ASGI e iniciam explicitamente o lifespan da aplicação. A integração usa uma conexão real para conferir a tabela de versões do Alembic e a resposta de readiness.

Depois de confirmar que o `.env` aponta para um **banco de teste local** iniciado e migrado, execute no PowerShell:

```powershell
$env:MISSION_CONTROL_TEST_DATABASE_URL = .\.venv\Scripts\python.exe -c "from app.core.config import Settings; print(Settings().database_url.get_secret_value())"
if ($LASTEXITCODE -ne 0 -or -not $env:MISSION_CONTROL_TEST_DATABASE_URL) { throw "Configure o banco de teste." }
try {
    .\.venv\Scripts\python.exe -m pytest
} finally {
    Remove-Item Env:MISSION_CONTROL_TEST_DATABASE_URL
}
```

No Linux:

```sh
test_db_url="$(.venv/bin/python -c 'from app.core.config import Settings; print(Settings().database_url.get_secret_value())')" &&
    MISSION_CONTROL_TEST_DATABASE_URL="$test_db_url" .venv/bin/python -m pytest
unset test_db_url
```

O teste marcado com `postgres` é ignorado sem a variável. A revisão `0001_baseline` estabelece a trilha do Alembic e a tabela de versão, sem tabelas de negócio. Ao introduzir modelos, registre-os em `alembic/env.py`, revise o SQL e teste upgrade e downgrade em um banco descartável.

Os arquivos `requirements.txt` e `requirements-dev.txt` fixam versões e hashes. Para uma alteração intencional, ajuste primeiro os arquivos `.in` e regenere os locks de produção e desenvolvimento, nessa ordem, com `uv pip compile --python-version 3.13 --universal --generate-hashes ARQUIVO.in -o ARQUIVO.txt`. O [workflow Mission Control](../.github/workflows/mission-control.yml) instala com verificação de hashes, testa a API em Linux e Windows e valida PostgreSQL e migrations em Linux.

### Diagnóstico protegido

Execute o Pytest com a captura padrão. A saída de falhas e o JUnit preservam arquivo, linha, função e cadeia de tipos. Mensagens livres, código-fonte, variáveis locais e saídas capturadas ficam fora dos relatórios. Falhas recorrentes do driver recebem categorias fixas, como tempo limite ou conexão recusada. O Alembic aplica o mesmo formato em caso de falha, e os logs SQL e do pool ficam desativados por padrão.

O formato reduz detalhes para evitar vazamentos. Ele cobre o runner e o ambiente Alembic desta aplicação. Ferramentas externas, plugins que gravam seus próprios arquivos e comandos de depuração independentes exigem cuidado separado. O CI usa um banco descartável e não precisa de credenciais de produção.

## Arquitetura, segurança e observabilidade

- `app/main.py` compõe a aplicação FastAPI e gerencia o engine SQLAlchemy no ciclo de vida. `app/api/router.py` agrupa as rotas, e `app/api/v1/health.py` expõe as sondas versionadas.
- `app/core/config.py` valida configurações e CORS. `app/core/http.py` gera IDs por requisição, registra exceções e padroniza respostas. `app/core/observability.py` emite logs estruturados em JSON.
- `app/db/base.py` define a base declarativa. `app/db/session.py` cria o engine e encerra as sessões ao final das requisições. `app/services/health.py` realiza a consulta de prontidão.
- `app/schemas/` contém os contratos de saúde e erro. `app/models/` reserva os modelos que acompanharão as migrações de negócio.
- `alembic/` gerencia versões do esquema. `compose.yaml` define os serviços locais, e `Dockerfile` instala as dependências verificadas por hash e executa a API como usuário não privilegiado. `tests/` separa cenários HTTP da integração PostgreSQL.

O CORS é ativado com origens explícitas, permite `GET` sem credenciais no modo de sondas e expõe `X-Request-ID`. Ao habilitar a autenticação, somente a origem administrativa pode usar credenciais. Os logs de requisição incluem método, rota declarada, status, duração e ID. Os diagnósticos de falha registram classe e localização da exceção. URLs completas, corpos, senhas e mensagens internas ficam fora do log estruturado. Mantenha o access log padrão desabilitado como nos comandos acima.

Custodie segredos em variáveis do ambiente ou em um gestor de segredos. Antes de persistir dados pessoais, defina finalidade, controle de acesso e retenção conforme a LGPD. O banco persiste contas, pedidos e avaliações, incluindo dados pessoais descritos no [inventário e procedimento de privacidade](../docs/seguranca-privacidade.md).

## Solução de problemas no Windows

- **PowerShell bloqueia `Activate.ps1`.** Execute `.\.venv\Scripts\python.exe` diretamente. No VS Code, selecione o mesmo interpretador e dispense a ativação automática do terminal, se necessário.
- **Docker fora do PATH.** Inicie o Docker Desktop, aguarde o Engine e reabra o terminal. Use `Get-Command docker`, `docker version` e `docker compose version` para identificar se falta o executável, o Engine ou o plugin. Se operar dentro do WSL 2, confirme a integração da distribuição no Docker Desktop.
- **Compose não encontra a configuração.** Execute `Set-Location .\backend` a partir da raiz. Confirme `Get-Item .\compose.yaml` e `docker compose ps`.
- **PostgreSQL não conecta.** Verifique `docker compose ps db`, `docker compose exec db pg_isready -h 127.0.0.1 -U mission_control -d mission_control` e `Test-NetConnection 127.0.0.1 -Port 5432`. Compare a origem da URL com o modo de execução e confira se uma variável do processo sobrescreve o `.env`. Para volumes existentes, confira a senha estabelecida no banco.
- **Porta 8010 ocupada.** Identifique o processo via `Get-NetTCPConnection -LocalPort 8010 -State Listen`. Se estiver executando o banco no Compose e a API no host, use `--port 8011` e ajuste as URLs de diagnóstico.
- **Uvicorn encerra.** Confira `$LASTEXITCODE`, o terminal e a disponibilidade da porta. Rode novamente em primeiro plano com o comando sem `--reload` deste guia. Na primeira simulação manual registrada na V9.1, o processo encerrou sem traceback e a causa ficou indeterminada. As verificações posteriores passaram após reiniciar sem `--reload`.
- **Uso de `SecretStr` nos testes.** Construa `Settings(_env_file=None, database_url=url)` com a URL em texto. Evite atribuição direta e `model_copy(update=...)` com texto, pois ambos contornam a validação do tipo. O acesso ao valor por `get_secret_value()` deve ocorrer apenas no ponto que precisa abrir a conexão.

Para corrigir textos corrompidos em registros já importados, consulte o [reparo com simulação](../docs/catalogo-publicado.md#reparo-do-catálogo-existente).

### Relatórios e estabelecimento

Relatórios reutiliza os filtros da Visão geral no fuso America/Fortaleza. Pedidos e cancelamentos seguem a data do registro. Faturamento e ticket usam pedidos concluídos pela data de conclusão e seus totais históricos. O ranking soma unidades dos itens vendidos, incluindo combos como itens, pelos snapshots dos pedidos.

A revisão `0010_establishment_settings` inicializa o cadastro com nome, cidade, WhatsApp e horários publicados na V8.12.10. Somente OWNER pode consultar e editar. As gravações validam os campos, exigem a revisão vigente e geram auditoria. O cardápio público tem configuração própria.

Consulte o [procedimento de integração e homologação](../docs/integracao-v988.md) para validar a revisão `0012_test_orders`, o readiness, a autenticação recente e as rotas administrativas em banco isolado.

O workflow **Mission Control** executa `polish.spec.js` após recriar o esquema em PostgreSQL descartável. A API escuta apenas no loopback do runner e a conta OWNER é criada com senha temporária mascarada. Para repetir localmente, use uma base nova e execute `npx playwright test -c mission-control.playwright.config.js polish.spec.js` com as variáveis de teste acima.

A V9.8.9 aceita um schema dedicado, limites de pool e uma URL exclusiva do Alembic. A configuração legada continua disponível. Veja [variáveis, permissões e backup/restore](../docs/migracao-supabase.md).

Veja os [ensaios da integração](../docs/integracao-v989.md) e o [roteiro Windows](../docs/implantacao-v989-powershell.md) para migrações, grants, backup e rollback.

O [registro da integração V9.8.9](../docs/integracao-v989.md#validação-de-tema-e-sincronização) descreve a sincronização do catálogo e a verificação dos temas. A API e a revisão `0012_test_orders` seguem como base de homologação.

Para preparar o Supabase isolado, use o [script PowerShell](../docs/implantacao-v989-powershell.md). O modo padrão executa diagnóstico de leitura. `-Preparar` e `-Provisionar` exigem confirmação da referência do projeto antes de escrita. A revisão continua em `0012_test_orders`.

A [lista de homologação e Vercel](../docs/implantacao-v989-powershell.md#checklist-da-vercel-e-homologação) reúne as verificações que antecedem a promoção e os pré-requisitos do wrapper no Windows.

A transferência usa Psycopg direto com TLS verificado e timeout separado do runtime. Veja [retomada do backup, verificação offline e identificação do destino](../docs/implantacao-v989-powershell.md#atualizar-o-checkout-e-retomar-o-backup).

Para uma CA específica do pooler Linux, configure `MISSION_CONTROL_DATABASE_CA_PEM_BASE64` com o PEM oficial em Base64. A URL runtime deve usar `sslmode=verify-full` e deixar `sslrootcert` ausente. A aplicação valida os certificados e materializa o PEM em diretório temporário privado. Sem essa variável, o padrão para conexões remotas é Certifi, com suporte a `sslrootcert` explícito. Uma URL de migração separada mantém sua própria CA. [Preview exclusivo e comandos PowerShell](../docs/implantacao-v989-powershell.md#preview-exclusivo-com-ca-do-supabase)

A V9.8.10 refina a disposição dos módulos administrativos e o estado vazio de Relatórios. [Comparações visuais](../docs/visual-polish-v9810.md)

A integração com o cardápio V8.12.14 opera em `/homologacao/`, na mesma origem da API. A recomendação usa a versão publicada, a cotação revalida o carrinho e o atendimento registra manualmente os pedidos recebidos pelo WhatsApp. [Catálogo, cotação e avaliações](../docs/catalogo-publicado.md)

O checkout preenche o resumo comercial no WhatsApp após a cotação. Nome, endereço e observações ficam disponíveis somente na cópia integral. Use o código `WEB-…` recebido na conversa como referência comercial no registro manual. O pedido criado no Mission Control recebe seu próprio código ORB. [Checklist do WhatsApp](../docs/checkout-whatsapp.md)

O [fechamento inicial V9.8.12](../docs/fechamento-v9812.md) registra a cobertura de CI e as verificações da candidata anterior.

A [Release Candidate V9.8.12 e V8.12.14](../docs/release-candidate-v9812.md) fixa o SHA do runtime e o roteiro de TLS, grants, restauração e desativação das contas temporárias.

[Ensaio Windows de restauração, retomada e Preview](../docs/ensaio-restore-v9812.md)

[Evidências do ensaio aprovado e pendências remotas](../docs/aceite-remoto-v9812.md)

A RC V9.8.12 / V8.12.14 tem restauração aprovada. O [relatório consolidado e a retomada do Preview](../docs/aceite-remoto-v9812.md#fechamento-técnico-e-retomada) registram a CI, a rotação, os testes remotos e os aceites operacionais pendentes.

O [orquestrador da homologação](../docs/aceite-remoto-v9812.md#orquestrador-de-homologação) reúne inventário, validação TLS, Preview protegido, testes remotos e retomada com evidências sanitizadas.

[Retomada da rotação no Windows](../docs/aceite-remoto-v9812.md#retomada-da-validação-pós-rotação-no-windows) usa entrada protegida e mantém o checkpoint após falhas de conexão.

A [validação de variáveis protegidas](../docs/aceite-remoto-v9812.md#variáveis-protegidas-na-vercel) mantém os valores fora dos relatórios e limita a configuração ao deployment Preview.

A [verificação de retomada no Cloud](../docs/aceite-remoto-v9812.md#verificação-de-retomada-no-cloud) registra o pacote conferido e os bloqueios da execução remota.

A [retomada do Preview no Windows](../docs/aceite-remoto-v9812.md#retomada-do-preview-no-windows) exige a RC `b3229e2` e um diretório de evidências separado da RC anterior.

A [verificação de proteção do Preview](../docs/aceite-remoto-v9812.md#proteção-efetiva-do-preview-no-readiness) identifica o SSO da Vercel e registra o status do readiness sem expor o callback.

O [ciclo das contas QA](../docs/aceite-remoto-v9812.md#contas-qa-temporárias-e-rotação-de-credenciais-do-banco) controla criação, senhas em memória e revogação no staging.

A [finalização da homologação](../docs/aceite-remoto-v9812.md#finalização-do-ensaio-aprovado) reconcilia a suíte aprovada antes de solicitar evidências dos aceites.

A [drenagem do Supavisor](../docs/aceite-remoto-v9812.md#sessões-residuais-do-supavisor) trata conexões ociosas da role em manutenção mediante autorização explícita.

O [roteiro de retomada da rotação](../docs/aceite-remoto-v9812.md#credenciais-e-retomada-da-rotação-de-banco) lista as entradas do cofre e os checkpoints usados.

A [rotação automatizada da RUNTIME](../docs/aceite-remoto-v9812.md#rotação-automatizada-da-runtime-de-staging) prepara e valida o Preview sucessor antes da transferência do alias.

A [retomada com Supavisor](../docs/aceite-remoto-v9812.md#retomada-quando-o-supavisor-usa-o-nome-padrão-da-sessão) comprova a role do Preview pela requisição observada no PostgreSQL.

### Convites de funcionários

A área Equipe permite ao OWNER emitir links individuais de função EMPLOYEE, válidos por 48 horas, de uso único e revogáveis. O convidado informa o e-mail vinculado, nome e senha, e entra pela página de login após aceitar. O link contém o token apenas no fragmento da URL, apagado da barra após abrir; o banco guarda somente o digest. A emissão é a única resposta que contém o token. A migration `0016_employee_invitations` adiciona a tabela; atualize grants e valide a restauração antes de publicar, sem aplicar em produção antecipadamente. Ao aceitar, o funcionário recebe as permissões do perfil EMPLOYEE, incluindo consulta de avaliações e operação de pedidos. Backups antigos devem ser restaurados com a revisão e o utilitário correspondentes antes de avançar as migrations.

### Ensaio local de recuperação 0013 → 0016 (Windows)

Na branch QA autorizada, com o ambiente virtual existente, Docker Desktop local ativo
e a imagem `postgres:17-alpine` já instalada, execute como administrador
`backend/tools/ensaiar-0013-local.ps1` (a partir da raiz do repositório).
O procedimento verifica BitLocker, cria uma pasta restrita fora do Git, usa somente
o staging `lebnkrxdcnuxotcpesvk` e um contêiner descartável em loopback com dados em tmpfs.
A senha administrativa é solicitada em prompt protegido. Para a leitora, consulta apenas
a entrada específica do cofre Windows; se ela não existir, aceita a senha por prompt
protegido ou gera uma nova mediante confirmação explícita, preservando NOLOGIN.
A autenticação da leitora é verificada antes de pausar os escritores; em caso de recusa de autenticação, uma redefinição da entrada específica exige nova confirmação. As falhas são reportadas por etapa, sem parâmetros sensíveis.
A pausa dos escritores exige confirmação local, verifica sessões e restaura as roles
em `finally`. Não encerre o processo à força. Caso a recuperação de roles falhe,
interrompa a publicação e verifique o estado imediatamente.

Executa backup, inspeção, restore, verify e upgrade do destino local para `0016`
com `alembic check`. O arquivo privado `resultado.json` registra somente os estados
de verificação e o instante UTC. **Não migra o staging, não usa o restore-test existente
e não altera produção.** Se houver mudança nos dados depois do ensaio, será necessário
revalidar a atualidade do backup antes da migration remota. O arquivo de backup nunca
deve ser enviado ao GitHub ou ao chat.

### Migração do staging após o ensaio aprovado

Execute `backend/tools/migrar-staging-0016.ps1` como administrador Windows na branch QA limpa.
O wrapper reutiliza o ensaio aprovado mais recente no diretório privado, verifica BitLocker e ACL
e solicita somente a senha postgres em prompt oculto. Após confirmar a suspensão dos consumidores
externos com `MIGRAR STAGING`, pausa as roles operacionais, mantém a leitora em NOLOGIN e compara
estrutura, hashes, contagens, totais e sequência ORB com o manifesto sob bloqueio das tabelas.
A comparação, upgrade Alembic, `alembic check` e grants mínimos da tabela de convites ocorrem
na mesma transação. No Supabase, se a membership de postgres possuir ADMIN/INHERIT mas não SET,
a opção SET da concessão específica é habilitada apenas nesta transação, restaurada e conferida
antes do commit e novamente após o commit. Divergências causam rollback. O procedimento registra o resultado privado
`migracao-0016.json` e restaura as roles; não publica Preview nem altera produção.
Se houver falha, confira a revisão e as roles antes de repetir.

### Preview protegido da candidata final

Com a CLI Vercel autenticada, checkout QA limpo e staging em `0016`, execute na pasta `backend`
`./.venv/Scripts/python.exe -m tools.publicar_preview_final` pelo PowerShell.
O utilitário consulta exclusivamente a entrada do cofre Windows da runtime sucessora e verifica TLS e grants.
Se a entrada estiver ausente ou a autenticação for recusada, exige `REDEFINIR RUNTIME` e a senha
postgres em entrada oculta; verifica ausência de sessões, guarda uma senha aleatória no cofre e
altera exclusivamente a senha da role sucessora. Falhas de rede não autorizam rotação.
Os Previews antigos vinculados à senha anterior podem perder acesso.
Confere o projeto, a proteção do Preview e a identidade do SHA, prepara um pacote Git verificado
e envia as variáveis somente ao deployment novo, sem gravar senhas no checkout ou nas opções CLI.
O URL único é registrado na saída antes da confirmação do build. A origem de login é o alias
de homologação existente, que não é transferido pelo comando. Após `PREVIEW_PROTEGIDO=APROVADO`,
confirme readiness autenticado, identidade da sessão e fluxo de login antes de transferir o alias.
Não repita um upload iniciado; confira o identificador de ensaio no painel da Vercel.
