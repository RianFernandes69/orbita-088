# Mission Control V9.8.9 · Neon para Supabase São Paulo

A aplicação continua usando PostgreSQL, FastAPI, SQLAlchemy, Psycopg e Alembic. O Supabase fornece o banco na região São Paulo (`sa-east-1`). Argon2, cookies, permissões, auditoria, códigos ORB, imagens `bytea`, regras financeiras, índices e observabilidade continuam no Mission Control. A única revisão necessária é `0012_test_orders`. Nenhum projeto Supabase, banco remoto ou deployment é criado por este procedimento até autorização.

## 1. Provisionar o destino

1. No Supabase, crie um projeto de homologação na região **South America (São Paulo)**. Selecione o plano gratuito, confirme a cota exibida e registre a versão do PostgreSQL. Revise os limites de armazenamento, conexões, egress e retenção do plano antes de avançar.
2. Desative a **Data API** nas configurações do projeto e remova `mission_control` da lista de schemas expostos e do search path da Data API, se aplicável. Desabilite a exposição automática de novas tabelas no projeto. A interface do Supabase pode agrupar esses controles em **Integrations → Data API**.
3. Garanta que `mission_control` fique fora da publicação `supabase_realtime` e de qualquer publicação para todas as tabelas. Não adicione o schema em Realtime. Verifique `pg_publication_tables` após o Alembic. Preserve os schemas gerenciados `auth`, `storage`, `realtime` e extensões do projeto.
4. Crie duas roles SQL exclusivas, `mission_control_owner` para migrations e transferência e `mission_control_runtime` para a API. Use `LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS`, senhas fortes por canal protegido (`\\password` no psql) e nenhuma relação de membership entre runtime e owner. Com a role administrativa do projeto devidamente autorizada, crie `CREATE SCHEMA mission_control AUTHORIZATION mission_control_owner`. Reserve o owner e a URL de migração para uma estação aprovada.
5. Confirme que o banco escolhido está vazio para a aplicação. Conecte como owner com configuração da seção seguinte, execute `python -m alembic upgrade 0012_test_orders` em `backend/` e `python -m alembic check`. Esse processo cria índices, constraints e o trigger de imutabilidade, além da linha inicial de estabelecimento.

### Privilégios no schema dedicado

Execute como owner no destino confirmado, após o Alembic. Conceda apenas `CONNECT` no banco à role runtime quando necessário. Mantenha as roles da API sem privilégios herdados no schema. O exemplo abaixo cobre os fluxos regulares do Mission Control. A manutenção LGPD manual e a execução do Alembic usam a role administrativa aprovada, conforme o runbook existente.

```sql
BEGIN;
REVOKE ALL ON SCHEMA mission_control FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL TABLES IN SCHEMA mission_control FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA mission_control FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA mission_control FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE mission_control_owner
    REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE mission_control_owner IN SCHEMA mission_control
    REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE mission_control_owner IN SCHEMA mission_control
    REVOKE ALL ON SEQUENCES FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE ON SCHEMA mission_control TO mission_control_runtime;
GRANT SELECT ON
    mission_control.admin_users, mission_control.admin_sessions,
    mission_control.admin_audit, mission_control.admin_login_limits,
    mission_control.catalog_categories, mission_control.catalog_products,
    mission_control.catalog_images, mission_control.catalog_offers,
    mission_control.catalog_offer_targets, mission_control.catalog_menu_releases,
    mission_control.admin_orders, mission_control.admin_order_events,
    mission_control.order_review_invitations, mission_control.order_reviews,
    mission_control.establishment_settings
TO mission_control_runtime;
GRANT INSERT ON
    mission_control.admin_users, mission_control.admin_sessions,
    mission_control.admin_audit, mission_control.admin_login_limits,
    mission_control.catalog_categories, mission_control.catalog_products,
    mission_control.catalog_images, mission_control.catalog_offers,
    mission_control.catalog_offer_targets, mission_control.catalog_menu_releases,
    mission_control.admin_orders, mission_control.admin_order_events,
    mission_control.order_review_invitations, mission_control.order_reviews
TO mission_control_runtime;
GRANT UPDATE ON
    mission_control.admin_users, mission_control.admin_login_limits,
    mission_control.catalog_categories, mission_control.catalog_products,
    mission_control.catalog_offers, mission_control.catalog_menu_releases,
    mission_control.admin_orders, mission_control.order_review_invitations,
    mission_control.order_reviews, mission_control.establishment_settings
TO mission_control_runtime;
GRANT DELETE ON
    mission_control.admin_sessions, mission_control.admin_login_limits,
    mission_control.catalog_images, mission_control.catalog_offer_targets,
    mission_control.order_review_invitations
TO mission_control_runtime;
GRANT USAGE ON SEQUENCE mission_control.admin_orders_number_seq TO mission_control_runtime;
COMMIT;
```

Verifique `has_schema_privilege` e `has_table_privilege` para `anon`, `authenticated` e `service_role` e inspecione os ACLs para `PUBLIC`. Todas as tabelas administrativas devem estar inacessíveis por essas roles. Verifique também que a role de runtime carece de `CREATE`, `TRUNCATE`, acesso de escrita à auditoria existente e acesso à role do owner. Uma concessão herdada deve ser corrigida na origem antes da promoção.

```sql
SELECT rolname, has_schema_privilege(rolname, 'mission_control', 'USAGE')
FROM pg_roles WHERE rolname IN ('anon', 'authenticated', 'service_role', 'mission_control_runtime');

SELECT r.rolname, t.tablename
FROM pg_roles r CROSS JOIN pg_tables t
WHERE r.rolname IN ('anon', 'authenticated', 'service_role')
  AND t.schemaname = 'mission_control'
  AND has_table_privilege(r.oid, format('%I.%I', t.schemaname, t.tablename),
                         'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER');

SELECT pubname, schemaname, tablename FROM pg_publication_tables WHERE schemaname = 'mission_control';
```

A primeira consulta deve retornar falso para as três roles externas e verdadeiro para runtime. As duas seguintes devem retornar zero linhas. Confira `PUBLIC` com `\dn+ mission_control`, `\dp mission_control.*` e `\ddp`. Refaça os testes para novas tabelas após qualquer migration. A proteção combina grants e schema privado. A interface web fala exclusivamente com a API própria.

## 2. Conexões e Vercel

| Variável                                                                      | Uso                                                                                                                                               |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `MISSION_CONTROL_DATABASE_URL`                                                | URL SQLAlchemy `postgresql+psycopg://` da role runtime.                                                                                           |
| `MISSION_CONTROL_MIGRATION_DATABASE_URL`                                      | URL separada do owner. Somente Alembic usa este valor. O fallback é a URL padrão. Configure na estação de migração.                               |
| `MISSION_CONTROL_DATABASE_SCHEMA`                                             | `mission_control` no Supabase. Omitir em Neon e PostgreSQL legado conserva o search path anterior.                                                |
| `MISSION_CONTROL_DATABASE_POOL_SIZE`, `MISSION_CONTROL_DATABASE_MAX_OVERFLOW` | Limites locais por instância. Padrões 5/10 preservam o runtime antigo. Comece com 1/1 na Vercel e ajuste observando conexões, p95 e concorrência. |
| `MISSION_CONTROL_DATABASE_PREPARE_STATEMENTS`                                 | `true` conserva o comportamento do Psycopg. Use `false` caso um caminho homologado exija desabilitar prepare automático.                          |
| `MISSION_CONTROL_PERFORMANCE_SAMPLE_PERCENT`                                  | Amostragem existente, a configurar temporariamente durante medições.                                                                              |

Use as strings reais fornecidas pelo **Connect** do projeto, mantendo credenciais apenas no gerenciador de segredos. Modelos de URL sem senhas:

- Direta, para estação de migração e runtime com rede verificada: `postgresql+psycopg://ROLE@db.REF.supabase.co:5432/postgres?sslmode=verify-full`. O endpoint direto padrão pode resolver apenas IPv6. Teste resolução AAAA e conectividade na estação. Sem IPv6, use o Supavisor em sessão, conforme disponibilidade do projeto.
- Supavisor **Session pooler**, recomendado como primeira opção para runtime Vercel em São Paulo com saída IPv4: `postgresql+psycopg://ROLE.REF@HOST_DO_POOLER:5432/postgres?sslmode=verify-full`. Use host e formato exatos do painel. Prepare statements e `SET search_path` exigem afinidade de sessão. O modo transaction na porta 6543 fica fora desta implantação.
- Omitir `sslrootcert` usa Certifi. Configure `sslrootcert` para o caminho de um PEM confiável se a cadeia daquele endpoint precisar de CA específica. Use o certificado de CA indicado pelo provedor para o endpoint escolhido. Uma CA válida para conexão direta pode diferir da cadeia pública do pooler. `verify-full` exige host DNS exato. Preserve a validação de certificado e hostname.

Quando autorizado, confirme a região de execução das Functions em São Paulo (`gru1`) em um deployment isolado, a origem HTTPS, cookie Secure, as variáveis do projeto administrativo e a separação do cardápio público. Deixe a URL de migração fora da Vercel. O pool em sessão compartilha conexões, mas cada sessão ativa pode ocupar um backend. Considere a multiplicação por instâncias e o limite gratuito. O Alembic usa `NullPool`. A branch Supabase tem deployment Git desabilitado nos arquivos versionados.

## 3. Backup, restauração e verificação

Execute em estação confiável a partir de `backend/`. Reserve espaço para backup e uma segunda cópia criptografada. O backup contém dados pessoais, hashes de senha, digests de sessão e imagens. Trate o diretório e o manifesto como confidenciais, aplique retenção e exclua cópias temporárias pelo procedimento LGPD. A ferramenta exige um diretório novo fora do checkout e cria um diretório privado e arquivos restritos em POSIX. Em outros sistemas aplique ACLs equivalentes. Use armazenamento criptografado e autentique o manifesto por um canal confiável. Os hashes internos detectam corrupção do conteúdo.

1. Ensaie em banco isolado. Mantenha a escrita suspensa durante o backup de corte até aceitar o destino. Confira `alembic current`, `alembic check` e o inventário da origem. Configure `ORB_TRANSFER_SOURCE_URL` com credencial de leitura. A ferramenta abre snapshot `REPEATABLE READ READ ONLY` e lê 15 tabelas de dados, a revisão das 16 tabelas e o estado da sequência ORB. Ela exporta apenas tabelas conhecidas, em CSV PostgreSQL por COPY. Revise mudanças manuais no schema da origem antes da execução.
2. Prepare o destino vazio com Alembic. Use a URL do owner em `ORB_TRANSFER_TARGET_URL`. Em uma sessão SQL no destino já conferido, gere um token aleatório de 32 caracteres hexadecimais ou mais e aplique `COMMENT ON SCHEMA mission_control IS 'orbita-transfer:TOKEN'`. Exporte o mesmo valor em `ORB_TRANSFER_TARGET_MARKER`. Esse marcador, a identidade `host:porta/banco`, e `--apply` são exigidos para escrita. A ferramenta aceita somente o schema de destino dedicado e recusa tabelas preenchidas. O marcador é consumido quando a transação conclui.
3. Defina `--max-bytes` abaixo da cota efetiva que constar no painel, com margem para crescimento. A ferramenta compara uma estimativa conservadora antes da escrita, confere `pg_database_size` após carregar os dados e informa também o tamanho das relações da aplicação. Valide a métrica de disco do painel, incluindo espaço para WAL, crescimento, backups e outros schemas.

```sh
python -m tools.transfer_database backup /caminho-privado/backup-orbita
python -m tools.transfer_database restore /caminho-privado/backup-orbita \
  --target-id 'HOST_EXATO:5432/postgres' --max-bytes LIMITE_EM_BYTES --apply
python -m tools.transfer_database verify /caminho-privado/backup-orbita \
  --target-id 'HOST_EXATO:5432/postgres' --max-bytes LIMITE_EM_BYTES
```

O restore usa uma única transação e bloqueios nas tabelas da aplicação. A substituição da linha padrão de estabelecimento faz parte da transação. São verificados metadados de colunas, chaves, constraints, índices, trigger ORB, SHA-256 canônico e contagem por tabela, valores financeiros por status e teste e geração do próximo ORB. A sequência é reiniciada transacionalmente no próximo número que a origem emitiria. O número já emitido permanece intacto. Alembic mantém a tabela `alembic_version` em `0012_test_orders`. A ferramenta não executa DDL vindo do backup e não tenta trazer objetos gerenciados ou extensões. Mantenha a versão exata do código e seu histórico Alembic junto do backup. A comparação de estrutura é estrita. Divergências param a restauração para revisão.

## 4. Aceite e rollback

1. No Supabase São Paulo, valide TLS antes de usar as credenciais runtime. Confirme `verify-full`, hostname e protocolo em `pg_stat_ssl` para a sessão corrente. Registre somente informações sem segredo.
2. Confirme o resultado da transferência ainda sem gravações e `/api/v1/health/ready` com a role runtime. Teste login/logout, controles OWNER/EMPLOYEE, criação e transição de pedidos, concorrência em cotação e códigos ORB, catálogo com imagens, publicação isolada, relatórios e auditoria. Valide arquivamento de pedido fictício com login recente e políticas LGPD. Faça smoke de backup e restore em segundo banco descartável.
3. Meça readiness, login, pedidos, catálogo, métricas e auditoria a partir da Vercel em São Paulo com o volume realista de homologação. Registre p50/p95, falhas, conexões e tempo frio versus quente. Use como ponto de partida p95 aquecido de até 1 s para leituras comuns e até 2 s para relatório e login, sem timeouts ou 5xx na carga de aceite. Ajuste o orçamento com o proprietário antes do corte se o dataset ou o volume esperado exigirem outro alvo.
4. Se houver falha **antes** de liberar escrita no Supabase, mantenha o Neon como origem ativa e volte a URL anterior e seu search path. Após qualquer escrita no Supabase, congele gravações nos dois lados. Gere backup com `backup --schema mission_control`, restaure em um novo destino vazio aprovado e confira as mesmas invariantes antes de redirecionar a API. Preserve os dois bancos até reconciliação de possíveis gravações externas. Evite replay simultâneo ou troca cega para o Neon antigo.

Para execução futura em Windows, siga o [roteiro PowerShell](implantacao-v989-powershell.md), incluindo verificação de ACLs, restore, aceite, rollback e rotação de credencial.
