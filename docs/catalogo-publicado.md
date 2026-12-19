# Catálogo publicado e homologação

A fundação da V9.6 inclui a migração `0006_public_menu`, prévia autenticada, publicação pelo proprietário, histórico e reversão. O PostgreSQL mantém snapshots com campos comerciais permitidos. A publicação compara o digest da prévia para detectar mudanças antes da confirmação. Alterações administrativas ainda não publicadas ficam fora da resposta pública.

A API de leitura está desativada por padrão. `MISSION_CONTROL_PUBLIC_CATALOG_ENABLED` destina-se inicialmente a um ambiente isolado. A leitura usa ETag, cache curto e aplica a vigência das promoções ao consultar cada versão. Imagens associadas a snapshots são mantidas para permitir reversão.

O painel oferece prévia, publicação, histórico e reversão. Em homologação, `/homologacao/` usa o frontend do cardápio e a API na mesma origem. O navegador guarda o último catálogo válido em uma chave própria, com aviso de indisponibilidade. Carrinho e cache de homologação têm chaves distintas do cardápio comercial.

A recomendação do V8.12.14 procura Eclipse, Decola Bacon e Missão Crocante na versão publicada. Um combo só aparece como opção quando contém o produto recomendado como componente fixo. O configurador usa as opções publicadas e mostra a cotação das seleções válidas. Sem catálogo válido, a recomendação fica indisponível. Com cache, ainda é possível consultar os itens, mas a cotação atual é necessária para encaminhar o pedido.

O WhatsApp abre com o resumo comercial e o código WEB do carrinho. Dados de atendimento e observações ficam fora da URL. Pedidos extensos mantêm o texto completo por cópia. O atendimento registra o pedido manualmente no Mission Control. A vitrine exibe avaliações públicas e o envio de avaliação continua vinculado ao convite de pedido. A raiz mantém o catálogo independente.

## Cotação do carrinho

`POST /api/v1/catalog/quote` recebe a versão do catálogo, os itens, quantidades, seleções e o preço unitário esperado em centavos. Usa as regras de opções e combos dos pedidos e recalcula promoções vigentes a partir do catálogo publicado. Versões e preços desatualizados recebem 409. A resposta de mudança de preço inclui os novos valores. O endpoint exige a origem configurada da homologação e o cabeçalho `X-Mission-Control: 1`. Não usa sessão e não recebe dados do cliente. Todas as ações de preparar, copiar ou abrir o pedido no WhatsApp em homologação exigem nova cotação. Se preço, versão ou disponibilidade mudarem, atualize o cardápio e adicione novamente os itens afetados. Falha de rede bloqueia a mensagem, mesmo quando o catálogo em cache ainda está disponível.

## Diagnóstico no Preview protegido

Confirme que o build executou `tools/preparar-homologacao.mjs` e incluiu `app/homologacao_assets/**` na função em `gru1`. O módulo do cardápio carregado em `/homologacao/` deve emitir `GET /api/v1/catalog`. A leitura e a cotação levam cookies somente à mesma origem para passar pela proteção externa do Preview. A API de catálogo continua independente da sessão administrativa e mantém o controle de origem na cotação.

- Sem requisição na aba Network, confira o JS carregado, a URL da página e erros antes de `fetch`. Versões anteriores chamavam `AbortSignal.timeout` antes do envio, o que falha em navegadores sem esse método.
- Se o GET retornar 401, 403 ou redirecionamento de autenticação, verifique o acesso autorizado ao mesmo Preview. O cliente não segue redirecionamentos da API.
- Um 404 na API da aplicação pede a confirmação de `MISSION_CONTROL_PUBLIC_CATALOG_ENABLED=true`. Com 503, confira `/api/v1/health/ready` e a existência de uma publicação ativa pelo OWNER.
- Com 200 e catálogo ausente, confira se o corpo é JSON com `release_id` e os itens publicados. Os diagnósticos registram o status ou a falha de resposta sem registrar conteúdo nem credenciais. Só o último snapshot publicado válido pode ser usado durante indisponibilidade, com aviso explícito.

A CSP permite a API na mesma origem. Mensagens de bloqueio de `vercel.live` e `vercel.com` são independentes da leitura local do catálogo e podem ser mantidas sob a política existente.

## Migração e promoção do staging

Consulte o [procedimento da release candidate](integracao-v988.md#homologação-autorizada) para validar a restauração antes da migração.

Após aprovação do CI e autorização da operação, na raiz do checkout da V9.8.8, confirme que o ambiente do Alembic e as variáveis libpq (`PGHOST`, `PGDATABASE`, `PGUSER` e `PGSSLMODE=verify-full`) apontam para o **mesmo** banco Neon de staging. Use a conexão direta e um mecanismo local de credenciais que evite colar segredos em comandos, como o arquivo de senha protegido do PostgreSQL para `pg_dump`. Use ferramentas PostgreSQL de versão compatível com o servidor.

```powershell
Set-Location backend
$alembic = '.\.venv\Scripts\alembic.exe'
$current = & $alembic current
if ($LASTEXITCODE -ne 0 -or $current -notmatch '^(0005_admin_orders|0006_public_menu|0007_order_number|0008_reviews|0009_order_number_immutable|0010_establishment_settings|0011_privacy_redaction)(?:\s|$)') { throw 'Confirme a revisão atual antes de continuar.' }

$backup = Join-Path $env:LOCALAPPDATA ("orbita088-staging-{0}.dump" -f (Get-Date -Format yyyyMMdd-HHmmss))
pg_dump --format=custom --no-password --file="$backup"
if ($LASTEXITCODE -ne 0) { throw 'Backup falhou. Interrompa a migração.' }
pg_restore --list "$backup" | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Backup ilegível. Interrompa a migração.' }

& $alembic upgrade head
if ($LASTEXITCODE -ne 0) { throw 'Migração interrompida. Verifique a revisão antes de tentar novamente.' }
& $alembic current
```

Confirme a revisão `0012_test_orders`. Depois de validar a homologação e obter autorização, promova o código pela branch `deploy/mission-control-staging`. Para empacotar a interface quando a Vercel limita a aplicação ao diretório `backend`, gere os arquivos com `node ../tools/preparar-homologacao.mjs` durante o build do staging, com acesso à raiz do checkout, e inclua `app/homologacao_assets/**` no bundle da função. Habilite `MISSION_CONTROL_PUBLIC_CATALOG_ENABLED=true` apenas no staging e valide `/homologacao/` e o cabeçalho `X-Robots-Tag`. Para reverter o código, preserve códigos de pedidos, avaliações e histórico de publicação. Confira o deploy em [Mission Control · homologação](https://orbita088-mission-control.vercel.app/homologacao/) e publique o catálogo com o perfil OWNER quando necessário.

### Distinguir conexão e publicação

Na homologação, consulte `/api/v1/health/ready` antes de diagnosticar `/api/v1/catalog`. Readiness 200 confirma acesso ao PostgreSQL e disponibilidade das colunas exigidas pelo painel. Com a configuração pública ativa e a tabela de releases consultável, o catálogo ainda responde 503 quando não há um snapshot ativo. O OWNER deve conferir **Produtos → Publicação**, revisar a prévia e publicar a versão verificada. Só execute o importador oficial se faltar catálogo, após identificar o banco e verificar o backup. Readiness 200 não confirma a revisão Alembic, a identidade do banco ou a existência de um snapshot.

O acesso operacional deve usar `MISSION_CONTROL_DATABASE_URL` do ambiente Neon de staging e credenciais libpq protegidas para backup. Confira o endpoint e o branch Neon também no projeto Vercel ligado a `deploy/mission-control-staging`. Para testar restauração, use uma instância descartável e isolada, sem selecionar o destino de produção.

### Recuperação e critérios de aceite

1. Registre o SHA, a revisão, o snapshot ativo e as contagens e somas em centavos de `admin_orders` por status. Suspenda as gravações antes do backup e mantenha o acesso ao banco anterior durante a janela.
2. Restaure o dump em um banco descartável vazio com `pg_restore --exit-on-error --no-owner --no-privileges --dbname=orbita_restore <arquivo.dump>`, usando um perfil libpq do destino descartável. Compare a revisão e as contagens e somas. Depois do upgrade, execute `alembic check` e compare também códigos ORB e histórico de pedidos.
3. Se o deploy falhar e o esquema permanecer compatível, redirecione a homologação ao deployment anterior e repita os testes de leitura. Se houver falha de integridade, mantenha as gravações suspensas, restaure em outro banco dedicado, valide e só então aponte a homologação para ele. Reconcilie eventuais gravações feitas após o backup antes da reabertura.
4. Com o novo deploy, valide login OWNER, relatório de pedidos e `/api/v1/health/ready`. Em **Produtos → Publicação**, confira produtos ativos, preços, fotos e opções e confirme a publicação da prévia. Se o cadastro estiver vazio, exporte com `node tools/exportar-catalogo.mjs --output <arquivo.json>` e, a partir de `backend`, importe com `python -m app.import_catalog <arquivo.json>`. Confira a contagem antes de publicar.
5. Exija HTTP 200 em `/homologacao/`, `/api/v1/catalog` e `/api/v1/reviews`. Em **Avaliações**, valide acesso OWNER. Lista pública vazia é válida. Para reverter apenas o catálogo, restaure a versão anterior em **Produtos → Publicação**. Mantenha a exclusão automática desativada.

## Configuração dos projetos na Vercel

Mantenha o projeto público vinculado à main, com diretório raiz na raiz do repositório e sem variáveis do banco. No administrativo, configure Root Directory `backend`, acesso a arquivos externos ao diretório raiz, Python 3.13 e o comando de build versionado em `backend/vercel.json`.

Configure o **Ignored Build Step** administrativo também no painel:

```sh
case "$VERCEL_GIT_COMMIT_REF" in fix/mission-control-*|feature/mission-control-*|deploy/mission-control-staging) exit 1;; *) exit 0;; esac
```

No projeto público, mantenha previews de mudanças do cardápio e ignore refs administrativas no painel:

```sh
case "$VERCEL_GIT_COMMIT_REF" in fix/mission-control-*|feature/mission-control-*|deploy/mission-control-staging) exit 0;; *) exit 1;; esac
```

Teste com uma ref pública e uma administrativa. Se a Vercel resolver `backend` antes do filtro e ainda criar builds públicos, desconecte a integração Git do projeto administrativo e dispare deployments somente a partir do checkout administrativo aprovado, via CLI vinculada ao ID desse projeto. Mantenha a integração Git do cardápio na main. Confira o ID do projeto antes de cada deploy manual.

No ambiente de homologação, configure `MISSION_CONTROL_DATABASE_URL` com host do banco dedicado e `sslmode=verify-full` (e `sslrootcert` quando a CA não estiver no trust store), `MISSION_CONTROL_AUTH_ORIGIN` com a origem HTTPS exata, `MISSION_CONTROL_AUTH_SECURE_COOKIE=true` e `MISSION_CONTROL_PUBLIC_CATALOG_ENABLED=true`. Separe credenciais de aplicação e migração. Valide no painel do provedor o endpoint, branch e role de cada ambiente sem copiar segredos para logs. Reserve as credenciais de homologação para a ref de homologação. Use outro banco e outras credenciais para previews de PR.

## Reparo do catálogo existente

A exportação pode gravar o UTF-8 diretamente em arquivo, sem passar pelo redirecionamento de texto do PowerShell. Com a conexão já configurada no ambiente, execute a partir da raiz do repositório:

```powershell
$snapshot = Join-Path $env:TEMP 'orbita088-catalogo.json'
node tools/exportar-catalogo.mjs --output $snapshot
Set-Location backend
.\.venv\Scripts\python.exe -m app.repair_catalog $snapshot
```

Confira 45 produtos e seis categorias, investigue eventuais conflitos e confirme o backup antes de repetir o último comando com `--apply`. O reparo corrige somente textos que correspondem a codificações conhecidas do original. Preços, IDs, vínculos e edições manuais são preservados. A saída contém apenas contagens.

Se a Vercel empacotar exclusivamente o backend, fotografias oficiais da lista permitida são servidas pelo endereço público original. Fotografias carregadas no painel continuam no PostgreSQL.

## Expansão após a V10.3

| Versão              | Escopo planejado                                                                                                                                                               |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| V10.4 · Clientes    | CRM com deduplicação, pedidos e avaliações, segmentação, retenção, preferências, endereços necessários e exercício de direitos de privacidade.                                 |
| V10.5 · Fidelização | Cupons e pontos com limites e elegibilidade, recompensas, expiração e estornos auditados. Programas desativados até configuração pelo proprietário.                            |
| V10.6 · Compras     | Fornecedores e insumos, custos, pedidos de compra, recebimentos parciais, lotes e reposição sugerida. Estoque e despesas atualizados uma única vez por recebimento confirmado. |

Cada etapa depende da validação da anterior. Os módulos devem reutilizar permissões, auditoria e Design System, agrupar a navegação e preservar a integridade transacional. Contatos comerciais, disparos e compras automáticas ficam fora do escopo.

Durante a integração da V9.8.8, os dois arquivos `vercel.json` desabilitam deployments Git especificamente para `feature/mission-control-v9.8.8`. Antes de uma homologação autorizada, valide `0012_test_orders` em um banco dedicado. A branch `deploy/mission-control-staging` segue o fluxo de promoção existente.

A mudança de banco para a V9.8.9 segue um procedimento separado. Confira região das Functions, conexão runtime, TLS, filtros de deployment e rollback no [guia Supabase](migracao-supabase.md).

O [roteiro Windows da V9.8.9](implantacao-v989-powershell.md) documenta o aceite da homologação e a promoção autorizada do painel com separação do cardápio.

## Contrato comercial da homologação

A referência revisada está em `backend/tests/commercial_catalog_reference.json`. Os testes de backend e navegador dos dois workflows conferem os 45 produtos, seis categorias, IDs, ordem, preços, descrições, imagens e opções. Uma fixture de QA não satisfaz esse contrato. Para uma alteração comercial autorizada, exporte a nova publicação exclusivamente comercial, revise as diferenças com o proprietário, atualize a referência e seu SHA-256 no mesmo commit e repita a validação.

A validação remota usa `ORB_CATALOG_PREVIEW_ORIGIN` e `ORB_EXISTING_AUTOMATION` no ambiente do processo ao executar `npx playwright test tests/e2e/catalogo-comercial.spec.js`. O cenário remoto deve passar antes do aceite. A publicação protegida só é permitida após verificar que o alias aprovado permanece vinculado ao deployment original e que o novo deployment usa projeto isolado, sem associação Git ou alias histórico.
