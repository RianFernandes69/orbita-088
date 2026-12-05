# Catálogo publicado · retomada da V9.6

A fundação da V9.6 inclui a migração `0006_public_menu`, prévia autenticada, publicação pelo proprietário, histórico e reversão. O PostgreSQL mantém snapshots com campos comerciais permitidos. A publicação compara o digest da prévia para detectar mudanças antes da confirmação. Alterações administrativas ainda não publicadas ficam fora da resposta pública.

A API de leitura está desativada por padrão. `MISSION_CONTROL_PUBLIC_CATALOG_ENABLED` destina-se inicialmente a um ambiente isolado. A leitura usa ETag, cache curto e aplica a vigência das promoções ao consultar cada versão. Imagens associadas a snapshots são mantidas para permitir reversão.

O painel oferece prévia, publicação, histórico e reversão. Em homologação, `/homologacao/` usa o frontend do cardápio e a API na mesma origem. O navegador guarda o último catálogo válido em uma chave própria, com aviso de indisponibilidade. Carrinho e cache de homologação têm chaves distintas do cardápio comercial.

## Cotação do carrinho

`POST /api/v1/catalog/quote` recebe a versão do catálogo, os itens, quantidades, seleções e o preço unitário esperado em centavos. Usa as regras de opções e combos dos pedidos e recalcula promoções vigentes a partir do catálogo publicado. Versões e preços desatualizados recebem 409. A resposta de mudança de preço inclui os novos valores. O endpoint exige a origem configurada da homologação e o cabeçalho `X-Mission-Control: 1`. Não usa sessão e não recebe dados do cliente. Todas as ações de preparar, copiar ou abrir o pedido no WhatsApp em homologação exigem nova cotação. Se preço, versão ou disponibilidade mudarem, atualize o cardápio e adicione novamente os itens afetados. Falha de rede bloqueia a mensagem, mesmo quando o catálogo em cache ainda está disponível.

A versão hospedada continua sendo a V9.5.1. O JavaScript obtido na Vercel ainda contém a paginação de 12 itens e o seletor antigo. A validação visual do código mais recente depende da promoção de staging, após a integração, CI e confirmação da migração.

## Migração e promoção do staging

Após aprovação do CI, na raiz do checkout da V9.6, confirme que o ambiente do Alembic e as variáveis libpq (`PGHOST`, `PGDATABASE`, `PGUSER` e `PGSSLMODE=require`) apontam para o **mesmo** banco Neon de staging. Use a conexão direta e um mecanismo local de credenciais que evite colar segredos em comandos, como o arquivo de senha protegido do PostgreSQL para `pg_dump`. Use ferramentas PostgreSQL de versão compatível com o servidor.

```powershell
Set-Location backend
$alembic = '.\.venv\Scripts\alembic.exe'
$current = & $alembic current
if ($LASTEXITCODE -ne 0 -or $current -notmatch '^0005_admin_orders(?:\s|$)') { throw 'Confirme a revisão atual antes de continuar.' }

$backup = Join-Path $env:LOCALAPPDATA ("orbita088-staging-{0}.dump" -f (Get-Date -Format yyyyMMdd-HHmmss))
pg_dump --format=custom --no-password --file="$backup"
if ($LASTEXITCODE -ne 0) { throw 'Backup falhou. Interrompa a migração.' }
pg_restore --list "$backup" | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Backup ilegível. Interrompa a migração.' }

& $alembic upgrade 0006_public_menu
if ($LASTEXITCODE -ne 0) { throw 'Migração interrompida. Verifique a revisão antes de tentar novamente.' }
& $alembic current
```

Confirme a revisão `0006_public_menu`. Após a confirmação, o staging pode receber a V9.6. Para empacotar a interface quando a Vercel limita a aplicação ao diretório `backend`, gere os arquivos com `node ../tools/preparar-homologacao.mjs` durante o build do staging, com acesso à raiz do checkout, e inclua `app/homologacao_assets/**` no bundle da função. Habilite `MISSION_CONTROL_PUBLIC_CATALOG_ENABLED=true` apenas no staging e valide `/homologacao/` e o cabeçalho `X-Robots-Tag`. A migração adiciona a tabela de versões e seu índice. Para reverter o código, preserve a tabela e o histórico de publicação.

## Etapas posteriores

V9.7 cobre relatórios e custos. V9.8 cobre [avaliações integradas](#avaliações-integradas-na-v98), equipe e configurações. V9.9 cobre segurança, LGPD e otimização. V10.0 consolida a versão candidata. Somente depois de validar a candidata, siga a sequência V10.1 caixa e pagamentos manuais, V10.2 estoque e fichas técnicas, V10.3 cozinha, V10.4 clientes, V10.5 marketing e fidelização e V10.6 fornecedores e compras.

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

## Avaliações integradas na V9.8

Esta etapa começa após a validação da V9.7. A seção fica entre Sobre e Contato, sem nova opção no menu. O cardápio apresenta média e quantidade reais, carrossel de avaliações aprovadas e formulário aberto por ação explícita. Com zero avaliações, exibe um convite para avaliar. A homologação inclui navegação por clique e rolagem entre Sobre e Contato, gestos no celular e teclado no modal.

O painel de avaliações reúne métricas, filtros e paginação. O proprietário modera com justificativa auditável, publica respostas e configura a disponibilidade da seção. Notas e comentários enviados pelo cliente são preservados. Avaliações negativas seguem os mesmos critérios de publicação aplicados às demais.

O formulário aceita contribuições sem conta e permite anonimato público. Links de compra verificada serão emitidos pelo proprietário para pedidos concluídos, com token aleatório, expiração e consumo atômico de uso único. A API pública retorna apenas avaliações aprovadas e campos autorizados. Os testes devem cobrir abuso, duplicidade, concorrência no uso do link, XSS, permissões e ausência de dados de contato ou pedido nas respostas públicas.

O recurso será habilitado primeiro em homologação após CI e migração verificada. A ativação comercial depende de aprovação.

## Expansão após a V10.3

| Versão              | Escopo planejado                                                                                                                                                               |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| V10.4 · Clientes    | CRM com deduplicação, pedidos e avaliações, segmentação, retenção, preferências, endereços necessários e exercício de direitos de privacidade.                                 |
| V10.5 · Fidelização | Cupons e pontos com limites e elegibilidade, recompensas, expiração e estornos auditados. Programas desativados até configuração pelo proprietário.                            |
| V10.6 · Compras     | Fornecedores e insumos, custos, pedidos de compra, recebimentos parciais, lotes e reposição sugerida. Estoque e despesas atualizados uma única vez por recebimento confirmado. |

Cada etapa depende da validação da anterior. Os módulos devem reutilizar permissões, auditoria e Design System, agrupar a navegação e preservar a integridade transacional. Contatos comerciais, disparos e compras automáticas ficam fora do escopo.
