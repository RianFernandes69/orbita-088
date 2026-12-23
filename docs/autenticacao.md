# Mission Control · Autenticação e acesso

A API administrativa usa sessões opacas no PostgreSQL. O cookie carrega um identificador aleatório de 256 bits e o banco armazena somente seu resumo. O banco permite invalidar uma sessão imediatamente em todas as instâncias, inclusive após troca de senha, desativação ou mudança de e-mail ou função. O painel V9.3 usa o fluxo de sessão introduzido na V9.2. Veja a [execução local da interface](../backend/README.md#painel-administrativo).

## Configuração local

### Autenticação em duas etapas

A ativação em **Configurações** exige a senha atual e um código do autenticador. Guarde os oito códigos de recuperação fora do navegador. Cada código é exibido uma vez e pode ser utilizado uma vez.

Antes de habilitar a inscrição, homologue a revisão `0019_user_mfa` e os privilégios `SELECT`, `INSERT`, `UPDATE` e `DELETE` da role RUNTIME sobre `mission_control.admin_user_mfa`. Configure `MISSION_CONTROL_MFA_KEY` no gerenciador de segredos do ambiente. Verifique a recuperação conjunta do banco e da chave. A perda da chave impede o uso dos fatores inscritos.

Com contas inscritas, recupere o serviço usando uma versão que preserve a exigência do segundo fator. Uma versão anterior ao recurso aceitaria apenas a senha. A migration bloqueia o downgrade da tabela enquanto houver fatores inscritos.

Em `backend/.env`, preserve a conexão local existente e acrescente:

```dotenv
MISSION_CONTROL_AUTH_ORIGIN=http://127.0.0.1:8010
MISSION_CONTROL_AUTH_SECURE_COOKIE=false
```

A origem precisa coincidir exatamente com a do cliente. Use cookie Secure e HTTPS fora de loopback. Em um navegador, painel e API precisam estar no mesmo site para o cookie `SameSite=Strict`. CORS aceita apenas a origem administrativa quando a autenticação está habilitada. O cookie é HttpOnly, restrito ao host e ao caminho `/api/v1`.

No PowerShell, a partir da raiz do repositório:

```powershell
Set-Location backend
if (!(Test-Path .env)) { Copy-Item .env.example .env }
if (!(Test-Path .venv\Scripts\python.exe)) { py -3.13 -m venv .venv }
$python = '.\.venv\Scripts\python.exe'
& $python -m pip install --require-hashes -r requirements-dev.txt
docker compose up -d --wait db
& $python -m alembic upgrade head
& $python -m app.bootstrap
& $python -m uvicorn app.main:app --host 127.0.0.1 --port 8010 --no-access-log --no-proxy-headers
```

Preencha o `.env` antes de iniciar o banco se ele foi copiado do exemplo. Use o bootstrap em terminal interativo e informe uma senha própria. O comando cria apenas o primeiro proprietário e serializa tentativas concorrentes. Um OWNER autenticado pode criar outro proprietário deliberadamente. A última conta OWNER ativa fica protegida contra rebaixamento e desativação pela API.

## Fluxo e permissões

Todas as rotas ficam sob `/api/v1`. Mutações exigem `Origin` igual ao configurado e o cabeçalho `X-Mission-Control: 1`. O cliente deve incluir cookies. O navegador faz preflight em chamadas autenticadas de outra origem com cabeçalho personalizado.

| Rota                                                                                                                   | Acesso                                           |
| ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| `POST /auth/login`                                                                                                     | Credenciais válidas, CSRF e limite de tentativas |
| `GET /auth/me`, `POST /auth/logout`, `POST /auth/refresh`, `POST /auth/change-password`                                | Própria sessão de OWNER ou EMPLOYEE              |
| `GET /admin/users`, `GET /admin/users/{id}`                                                                            | OWNER                                            |
| `POST /admin/users`, `PATCH /admin/users/{id}`, `POST /admin/users/{id}/activate`, `POST /admin/users/{id}/deactivate` | OWNER                                            |
| `GET /admin/audit`                                                                                                     | OWNER, somente leitura                           |

As rotas em `/admin/catalog` exigem OWNER para leitura e gravação, incluindo imagens e disponibilidade. O funcionário recebe 403. [Contratos do catálogo](catalogo.md)

O login recebe e-mail e senha. Uma sessão vence após 20 minutos sem renovação e tem duração máxima de oito horas. A renovação gira o identificador e rejeita seu predecessor. Logout exclui a sessão atual. A troca de senha recebe `current_password` e `new_password` e revoga todas as sessões da conta. Campos extras são rejeitados. O proprietário já pode gerir os produtos e seus preços. As permissões operacionais de pedidos, finanças e configuração serão definidas com esses módulos.

Em outro terminal PowerShell, teste sem colocar a senha no histórico:

```powershell
$base = 'http://127.0.0.1:8010'
$headers = @{ Origin = $base; 'X-Mission-Control' = '1' }
$email = Read-Host 'E-mail'
$secret = Read-Host 'Senha' -AsSecureString
try {
    $plain = [System.Net.NetworkCredential]::new('', $secret).Password
    $body = @{ email = $email; password = $plain } | ConvertTo-Json
    Invoke-RestMethod "$base/api/v1/auth/login" -Method Post -Headers $headers -ContentType 'application/json' -Body $body -SessionVariable mc
    Invoke-RestMethod "$base/api/v1/auth/me" -WebSession $mc
    Invoke-RestMethod "$base/api/v1/auth/logout" -Method Post -Headers $headers -WebSession $mc
} finally {
    Remove-Variable plain, body, secret, mc -ErrorAction SilentlyContinue
}
```

## Controles e limites

- Argon2id com salt gerenciado pela biblioteca, senha nova de 12 a 256 caracteres e limite de 16 KiB para corpos de autenticação e administração. Credenciais inválidas de contas inexistentes, inativas ou com senha errada recebem a mesma resposta.
- Contadores de login transacionais no PostgreSQL, por endereço da conexão e global. O limite usa janelas de um minuto e não bloqueia contas permanentemente. O processo padrão ignora cabeçalhos de proxy. Se todas as conexões chegarem pelo mesmo proxy, elas compartilharão o limite por endereço. Defina o limite complementar na borda e configure proxies confiáveis explicitamente antes da produção.
- Auditoria sem senhas, hashes, cookies ou e-mails. A API oferece apenas consulta ao proprietário. A imutabilidade contra operadores do banco depende de papéis separados e de retenção controlada fora da API. Defina retenção de auditoria, limpeza de sessões expiradas, acesso a backups e critérios de anonimização antes da operação comercial. Essas decisões organizacionais e jurídicas seguem pendentes.
- A migração reversível `0002_access` cria contas, sessões, auditoria e contadores. Downgrade remove essas tabelas. Teste a reversão somente em banco descartável. A validação de integração usa um banco migrado informado por `MISSION_CONTROL_TEST_DATABASE_URL` e esquemas temporários isolados.

O cardápio V8.12 segue separado da API. Não foram definidos cadastro público, recuperação de senha, MFA ou permissões para módulos ainda inexistentes.

A V9.4 mantém o acesso de promoções, combos e imagens restrito ao proprietário com `catalog:write`. Upload e exclusão validam a origem da requisição. A auditoria guarda o identificador do recurso e a operação, sem imagens, seus metadados ou credenciais.

A V9.5 concede `orders:operate` a proprietários e funcionários para pesquisar, cadastrar e acompanhar pedidos. A permissão `reviews:read` permite consultar avaliações aos dois perfis. A resposta e a moderação exigem `reviews:manage`, exclusiva do proprietário. Somente o proprietário tem `orders:discount` para descontos manuais e `orders:finance` para faturamento e ticket médio agregados. A API operacional de catálogo permite selecionar itens sem conceder permissão para editar produtos, ofertas ou categorias.

Na V9.5.1, o login redireciona ao painel após receber a resposta do servidor. O painel valida a sessão antes de liberar a interface, com uma única consulta de perfil no PostgreSQL. Limites de tentativa, parâmetros Argon2, validade do cookie, revogação e travas nas operações de escrita permanecem aplicados. A persistência de contas depende de reutilizar o mesmo banco PostgreSQL ao atualizar a aplicação, sem executar seed de usuários em ambiente hospedado.

## MFA e recuperação

Para proprietários, a próxima etapa é autenticação WebAuthn com credenciais vinculadas à origem administrativa. Exigir verificação do usuário e autenticação recente para cadastrar ou remover uma credencial. Cada proprietário deve poder cadastrar dois autenticadores. Oferecer códigos de recuperação de uso único, armazenados como hash, entregues uma vez e protegidos por limite próprio. Em recuperação, exigir verificação humana no canal aprovado, revogar sessões e credenciais antigas, auditar a operação e exigir novo cadastro. Ativar primeiro em homologação e preservar um acesso de contingência testado antes de tornar MFA obrigatório. Esta versão não altera o login.

## Consulta de auditoria

`GET /api/v1/admin/audit` mantém a lista paginada por `limit` e `offset`. Aceita `q` para ação, nome, código ORB ou referência, `actor` para o nome do responsável, `action` para a ação exata, `success` para o resultado e `start` e `end` para datas inclusivas em America/Fortaleza. A resposta inclui `actor_name` e `resource_name` quando os recursos podem ser identificados. Os nomes são resolvidos no momento da consulta. Quando ausentes, as referências disponíveis continuam acessíveis nos detalhes da timeline.

As rotas de classificação e arquivamento de testes verificam a idade do login original. O 403 com `code: recent_auth_required` é auditado. O painel limpa o formulário e exige nova confirmação após outro login.
