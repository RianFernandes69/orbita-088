# Catálogo publicado e homologação

A fundação da V9.6 inclui a migração `0006_public_menu`, prévia autenticada, publicação pelo proprietário, histórico e reversão. O PostgreSQL mantém snapshots com campos comerciais permitidos. A publicação compara o digest da prévia para detectar mudanças antes da confirmação. Alterações administrativas ainda não publicadas ficam fora da resposta pública.

A API de leitura está desativada por padrão. `MISSION_CONTROL_PUBLIC_CATALOG_ENABLED` destina-se inicialmente a um ambiente isolado. A leitura usa ETag, cache curto e aplica a vigência das promoções ao consultar cada versão. Imagens associadas a snapshots são mantidas para permitir reversão.

O painel oferece prévia, publicação, histórico e reversão. Em homologação, `/homologacao/` usa o frontend do cardápio e a API na mesma origem. O navegador guarda o último catálogo válido em uma chave própria, com aviso de indisponibilidade. Carrinho e cache de homologação têm chaves distintas do cardápio comercial.

## Cotação do carrinho

`POST /api/v1/catalog/quote` recebe a versão do catálogo, os itens, quantidades, seleções e o preço unitário esperado em centavos. Usa as regras de opções e combos dos pedidos e recalcula promoções vigentes a partir do catálogo publicado. Versões e preços desatualizados recebem 409. A resposta de mudança de preço inclui os novos valores. O endpoint exige a origem configurada da homologação e o cabeçalho `X-Mission-Control: 1`. Não usa sessão e não recebe dados do cliente. Todas as ações de preparar, copiar ou abrir o pedido no WhatsApp em homologação exigem nova cotação. Se preço, versão ou disponibilidade mudarem, atualize o cardápio e adicione novamente os itens afetados. Falha de rede bloqueia a mensagem, mesmo quando o catálogo em cache ainda está disponível.

## Migração e promoção do staging

Após aprovação do CI, na raiz do checkout da V9.8.2, confirme que o ambiente do Alembic e as variáveis libpq (`PGHOST`, `PGDATABASE`, `PGUSER` e `PGSSLMODE=require`) apontam para o **mesmo** banco Neon de staging. Use a conexão direta e um mecanismo local de credenciais que evite colar segredos em comandos, como o arquivo de senha protegido do PostgreSQL para `pg_dump`. Use ferramentas PostgreSQL de versão compatível com o servidor.

```powershell
Set-Location backend
$alembic = '.\.venv\Scripts\alembic.exe'
$current = & $alembic current
if ($LASTEXITCODE -ne 0 -or $current -notmatch '^000[5678]_(admin_orders|public_menu|order_number|reviews)(?:\s|$)') { throw 'Confirme a revisão atual antes de continuar.' }

$backup = Join-Path $env:LOCALAPPDATA ("orbita088-staging-{0}.dump" -f (Get-Date -Format yyyyMMdd-HHmmss))
pg_dump --format=custom --no-password --file="$backup"
if ($LASTEXITCODE -ne 0) { throw 'Backup falhou. Interrompa a migração.' }
pg_restore --list "$backup" | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Backup ilegível. Interrompa a migração.' }

& $alembic upgrade head
if ($LASTEXITCODE -ne 0) { throw 'Migração interrompida. Verifique a revisão antes de tentar novamente.' }
& $alembic current
```

Confirme a revisão `0008_reviews`. Após a confirmação, promova o código pela branch `deploy/mission-control-staging`. Para empacotar a interface quando a Vercel limita a aplicação ao diretório `backend`, gere os arquivos com `node ../tools/preparar-homologacao.mjs` durante o build do staging, com acesso à raiz do checkout, e inclua `app/homologacao_assets/**` no bundle da função. Habilite `MISSION_CONTROL_PUBLIC_CATALOG_ENABLED=true` apenas no staging e valide `/homologacao/` e o cabeçalho `X-Robots-Tag`. Para reverter o código, preserve códigos de pedidos, avaliações e histórico de publicação. Confira o deploy em [Mission Control · homologação](https://orbita088-mission-control.vercel.app/homologacao/) e publique o catálogo com o perfil OWNER quando necessário.

### Distinguir conexão e publicação

Na homologação, consulte `/api/v1/health/ready` antes de diagnosticar `/api/v1/catalog`. Readiness 200 confirma que a consulta de saúde ao PostgreSQL respondeu. Com a configuração pública ativa e a tabela de releases consultável, o catálogo ainda responde 503 quando não há um snapshot ativo. O OWNER deve conferir **Produtos → Publicação**, revisar a prévia e publicar a versão verificada. Só execute o importador oficial se faltar catálogo, após identificar o banco e verificar o backup. Readiness 200 não confirma a revisão Alembic, a identidade do banco ou a existência de um snapshot.

O acesso operacional deve usar `MISSION_CONTROL_DATABASE_URL` do ambiente Neon de staging e credenciais libpq protegidas para backup. Confira o endpoint e o branch Neon também no projeto Vercel ligado a `deploy/mission-control-staging`. Para testar restauração, use uma instância descartável e isolada, sem selecionar o destino de produção.

### Estado verificado em 6 de dezembro de 2026

O [PR #3](https://github.com/RianFernandes69/orbita-088/pull/3) contém a V9.8.1 do Mission Control e a V8.12.3 do cardápio. Para conferir a Hero com o Fluxo V13 padrão, use o [preview de desenvolvimento do cardápio](https://orbita-088-git-feature-mission-control-v96-rianfernandes69.vercel.app). O HTML e o módulo orbital servidos em homologação ainda correspondem a `350d9af24a9db0453f6896d10adaa71263a5894f`. O readiness responde 200 e as avaliações respondem 404. O catálogo retorna `http_503`, que nessa revisão indica que a consulta terminou sem encontrar um snapshot ativo. Uma falha de conexão retorna `database_unavailable`. As contagens de produtos e categorias hospedadas e a revisão do banco dependem de acesso operacional.

Para liberar a operação, um administrador precisa confirmar no projeto Vercel `orbita088-mission-control` que a branch `deploy/mission-control-staging` usa um branch Neon dedicado à homologação. No ambiente de execução autorizado, configure `MISSION_CONTROL_DATABASE_URL` com a conexão direta a esse banco e a configuração libpq com `PGHOST`, `PGDATABASE`, `PGUSER`, `PGSSLMODE=require` e um arquivo de senha protegido. A conta de operação precisa de leitura para o backup e de permissão para aplicar as migrações. Após a promoção, a publicação do catálogo requer acesso OWNER no Mission Control de homologação.

## Etapas posteriores

V9.7 cobre relatórios e custos. V9.8 cobre [avaliações integradas](avaliacoes.md), equipe e configurações. V9.9 cobre segurança, LGPD e otimização. V10.0 consolida a versão candidata. Somente depois de validar a candidata, siga a sequência V10.1 caixa e pagamentos manuais, V10.2 estoque e fichas técnicas, V10.3 cozinha, V10.4 clientes, V10.5 marketing e fidelização e V10.6 fornecedores e compras.

## Configuração dos projetos na Vercel

O projeto administrativo usa `backend` como diretório raiz, com acesso aos arquivos da raiz do repositório habilitado. O arquivo `backend/.python-version` fixa Python 3.13. O comando de build em `backend/vercel.json` prepara o cardápio e inclui os arquivos gerados no pacote da função FastAPI. Habilite o catálogo e configure banco e origem da autenticação especificamente no ambiente de homologação.

No painel da Vercel, replique o `ignoreCommand` como **Ignored Build Step** do projeto administrativo. A configuração por projeto também cobre branches públicas em que `backend/vercel.json` está ausente. Se a integração rejeitar o diretório raiz antes de executar o comando, filtre essas referências na configuração da integração. O projeto do cardápio mantém sua configuração própria na raiz do repositório.

Em 9 de dezembro de 2026, o staging hospedado ainda respondeu `200` no readiness, `503` no catálogo e `404` em avaliações. Na revisão `350d9af`, o primeiro endpoint consulta o banco, o segundo fica sem snapshot público ativo e o terceiro ainda não foi implementado. Confirme a revisão aplicada e a identidade do branch Neon com acesso operacional. A leitura dos endpoints públicos não informa a revisão real.

No PostgreSQL 17 isolado, as revisões `0007_order_number` e `0008_reviews` foram aplicadas a partir de `0006_public_menu`. O Alembic não encontrou divergências de esquema. O catálogo respondeu `503` antes da publicação e `200` depois de publicar um snapshot de teste. As avaliações responderam `200`. Em homologação permanecem a verificação de pedidos e códigos ORB já existentes, a conferência de adicionais importados e a validação dos modais pelos operadores.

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
