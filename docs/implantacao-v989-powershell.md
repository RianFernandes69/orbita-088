# V9.8.9 · Homologação e implantação no Windows

[Operação final V9.8.12](operacao-final-v9812.md) · Conferência offline com `-InspectPrevious`, bloqueio de terceira RUNTIME e aceite WhatsApp vinculado ao SHA integral da RC.

> [RC vigente b3229e2](release-candidate-v9812.md) · As instruções de retomada do checkpoint de 4ac4b40 são históricas. Reconcilie o estado anterior antes de iniciar a nova RC em diretório separado. Não transfira o aceite do WhatsApp.

V9.8.12 · [Relatório da retomada](retomada-v9812.md) · NO-GO até conferir a rotação RUNTIME e os aceites no checkpoint original.

O roteiro é para execução futura pelo proprietário, com aprovação separada para cada mudança remota. A branch de integração fica com deployments automáticos desabilitados. Use os endpoints exibidos pelo projeto e valores no gerenciador de segredos. Mantenha a proteção adicional da Vercel até aprovação expressa após testar autenticação, permissões e cookies.

## 1. Preparar homologação

1. Abra o projeto **orbita-088-staging** no Supabase. Confira plano Free, região São Paulo, referência do projeto, Data API desligada e o schema fora de Realtime. Copie os endpoints do painel Connect. Use **Session pooler**, porta 5432, ou conexão direta com IPv6 para o owner. A confirmação é pela referência do projeto, pois o nome exibido no painel não aparece no protocolo PostgreSQL.
2. No PowerShell, na raiz do checkout, com o ambiente Python de `backend/.venv` preparado, execute uma vez para criar roles e schema, aplicar a revisão, configurar os grants e diagnosticar:

```powershell
$ref = Read-Host 'Referência de orbita-088-staging, conferida no painel'
.\backend\tools\homologar-supabase.ps1 -ProjectRef $ref -Preparar -Provisionar
```

O script pede a URL do admin e, para as roles novas, senhas exclusivas aleatórias de pelo menos 24 caracteres. Guarde as senhas no gerenciador. Em seguida, informe as URLs do owner e do runtime com `postgresql+psycopg://` e `sslmode=verify-full`. No Session Pooler os usuários têm sufixo `.<ref>`. Acrescente `sslrootcert` para indicar o PEM indicado pelo provedor quando necessário. Nenhuma URL é exibida. Execute em terminal interativo com transcrição desativada. As operações de escrita pedem que a referência seja digitada novamente.

3. Para retomar após provisionamento, use `-Preparar` sem `-Provisionar`. Para repetir somente o diagnóstico em um destino preparado, execute:

```powershell
.\backend\tools\homologar-supabase.ps1 -ProjectRef $ref
```

O diagnóstico confirma TLS do cliente, cadeia e hostname por `verify-full`, revisão e grants. A saída mostra tempo de conexão e P50/P95 de 20 leituras simples. Esses números medem a estação, o pooler e o banco. A latência real da aplicação exige uma homologação isolada, da Vercel em São Paulo até o Supabase.

4. Quando houver autorização para homologação remota, teste readiness, login/logout, revogação, CSRF, OWNER/EMPLOYEE, pedidos, catálogo, auditoria, métricas, arquivamento e o cardápio separado. Mantenha a credencial de owner fora da Vercel.

### Pré-requisitos no Windows

Use um terminal interativo com Windows PowerShell 5.1 ou PowerShell 7. Prepare `backend/.venv` com as dependências do backend antes de iniciar. Se o ambiente estiver em outro caminho, use `-Python` com o executável, entre aspas quando houver espaços. O wrapper resolve o executável antes de mudar de diretório, recusa entradas vazias e limpa as URLs no encerramento. Abra um terminal novo se houver URLs herdadas. Se a execução do script for bloqueada pela política corporativa, use o procedimento aprovado pela organização.

## 2. Ensaio e corte autorizado

### Atualizar o checkout e retomar o backup

Na raiz do checkout, salve alterações locais antes de executar. O avanço direto preserva o histórico. A atualização local não interfere na sessão do navegador nem nas roles já criadas.

```powershell
if (git status --porcelain) { throw 'Checkout com alterações locais. Preserve-as antes de continuar.' }
$branch = 'feature/mission-control-v9.8.9-homologacao'
git fetch origin "refs/heads/${branch}:refs/remotes/origin/${branch}"
if ($LASTEXITCODE -ne 0) { throw 'Fetch falhou' }
git show-ref --verify --quiet "refs/heads/$branch"
if ($LASTEXITCODE -eq 0) { git switch $branch } else { git switch --track "origin/$branch" }
if ($LASTEXITCODE -ne 0) { throw 'Troca de branch falhou' }
git merge --ff-only "origin/$branch"
if ($LASTEXITCODE -ne 0) { throw 'Atualização exige revisão do histórico' }
git rev-parse HEAD
Set-Location backend
$py = '.\.venv\Scripts\python.exe'
& $py -m pip install --require-hashes -r requirements.txt
if ($LASTEXITCODE -ne 0) { throw 'Falha ao preparar dependências' }
& $py -m pip check
if ($LASTEXITCODE -ne 0) { throw 'Dependências incompatíveis' }
```

Execute em terminal interativo dedicado, com transcrição desativada e sem variáveis `PG*` herdadas. Confira a ACL e a criptografia do diretório privado existente sob `LOCALAPPDATA`. Escolha um nome novo a cada tentativa. Use o endpoint direto do Neon validado na estação, com usuário e senha percent-encoded na URL. Defina `sslmode=verify-full&channel_binding=require&gssencmode=disable&connect_timeout=15` na query. Sem `sslrootcert`, a transferência usa Certifi. Com PEM específico, use caminho percent-encoded e confira a cadeia e o nome DNS.

```powershell
function Read-TransferSecret([string] $Prompt) {
    $secret = Read-Host $Prompt -AsSecureString
    try {
        $value = [Net.NetworkCredential]::new('', $secret).Password
        if ([string]::IsNullOrWhiteSpace($value)) { throw 'Valor obrigatório' }
        return $value
    } finally { $secret.Dispose() }
}
function Invoke-Transfer {
    & $py -m tools.transfer_database @args
    if ($LASTEXITCODE -ne 0) { throw 'Transferência interrompida. Consulte a categoria acima.' }
}
$privado = Read-Host 'Diretório privado existente sob LOCALAPPDATA'
if (!(Test-Path -LiteralPath $privado -PathType Container)) { throw 'Diretório privado ausente' }
$backup = Join-Path $privado ('orbita-' + [guid]::NewGuid().ToString('N'))
try {
    $env:ORB_TRANSFER_SOURCE_URL = Read-TransferSecret 'URL de leitura do Neon'
    Invoke-Transfer backup $backup --schema public
} finally { Remove-Item Env:ORB_TRANSFER_SOURCE_URL -ErrorAction SilentlyContinue }
Invoke-Transfer inspect $backup
```

O diagnóstico distingue timeout, DNS, autenticação, TLS/channel binding, conectividade e SQL. Revise o DNS e o caminho da CA pelo painel do provedor e pela estação sem registrar a URL. Se uma falha interromper a cópia após a criação do diretório, preserve o diretório parcial para análise controlada e retome com outro caminho. `inspect` confere formato, revisão, tamanho e SHA-256 sem abrir conexão. Contagens, vínculos, totais e próximo ORB são confirmados na restauração.

### Preparar e restaurar somente após autorização

Confirme o projeto no painel, a revisão `0012_test_orders`, o schema vazio, o limite e a suspensão de gravações para o corte. Para uso pelo pooler, a identidade é `HOST:5432/postgres@REF`, com a mesma referência do sufixo do usuário na URL. Use 350.000.000 bytes para o ensaio autorizado no projeto informado, sujeito à cota atual.

```powershell
$targetId = Read-Host 'Identidade HOST:5432/postgres@REF do projeto confirmado'
$limit = 350000000
$bytes = New-Object byte[] 24
$rng = [Security.Cryptography.RandomNumberGenerator]::Create()
try {
    $rng.GetBytes($bytes)
    if (!$marker) { $marker = [BitConverter]::ToString($bytes).Replace('-', '').ToLowerInvariant() }
    $env:ORB_TRANSFER_TARGET_MARKER = $marker
    $env:ORB_TRANSFER_TARGET_URL = Read-TransferSecret 'URL verify-full do owner do Supabase confirmado'
    Invoke-Transfer prepare-target --target-id $targetId --apply
    Invoke-Transfer restore $backup --target-id $targetId --max-bytes $limit --apply
    Invoke-Transfer verify $backup --target-id $targetId --max-bytes $limit
    Clear-Variable marker
} finally {
    $rng.Dispose()
    Remove-Item Env:ORB_TRANSFER_TARGET_URL,Env:ORB_TRANSFER_TARGET_MARKER -ErrorAction SilentlyContinue
}
```

Se a restauração falhar e o marcador permanecer, mantenha a variável local `$marker` no terminal protegido para repetir o procedimento ou peça ao administrador a remoção do comentário no destino conferido e vazio durante a janela aprovada. A ferramenta preserva comentários existentes de terceiros e consome a autorização somente após sucesso. Preserve a origem até a aprovação do corte.

3. Compare o inventário, a revisão, os totais, hashes, vínculos e próximo ORB. Confira a cota também no painel do Supabase. Somente após aceite, atualize na Vercel do alvo aprovado a URL runtime, schema, limites do pool, origens e opções já exigidas. Revise os filtros dos dois projetos antes da promoção manual do SHA autorizado.
4. Valide readiness 200, sessão, operações administrativas, auditoria, financeiro e separação do cardápio antes de reabrir gravações. Registre o artefato anterior, a revisão, o instante de corte e o resultado das verificações.
5. Em rollback com destino sem gravações novas, volte ao artefato e conexão anteriores conforme autorização. Havendo novas gravações no Supabase, congele os dois lados, exporte com `backup $retorno --schema mission_control` usando um caminho novo e restaure em um destino Neon novo aprovado, preparado com o schema privado `mission_control` na revisão `0012_test_orders`. Mantenha esse mesmo schema nas variáveis do artefato compatível validado para o retorno. Compare totais, vínculos, sequência e gravações posteriores ao corte. Redirecione só após reconciliação e validação. Preserve os bancos originais.
6. Após aceite, sincronize clones com `git fetch --prune origin`, confira `git status` e o SHA aprovado, e use `git pull --ff-only` na branch correspondente.

## 3. Rotação da credencial Neon

Trate a credencial anteriormente exposta como comprometida. Identifique consumidores e escopos sem recuperar ou colar a senha antiga. Em janela aprovada, crie uma role substituta de menor privilégio e gere seu segredo pelo provedor. Atualize primeiro os consumidores isolados e valide os fluxos e o rollback autorizados. Após trocar os consumidores autorizados, revogue a credencial antiga e encerre de modo controlado as sessões antigas, verificando dependências. Revise logs de acesso, publicação de segredos e alertas. Use a credencial substituta também como referência de rollback ao Neon. A rotação em produção requer aprovação.

Antes da janela, registre as aplicações e jobs por role e confirme os DSNs runtime, Alembic e backup no gerenciador. Durante a troca, teste a nova credencial com TLS e privilégios mínimos, atualize cada consumidor aprovado e valide readiness e a função esperada. Preserve o login anterior somente pelo intervalo de confirmação da troca. Ao encerrar a janela, retire `LOGIN` da role exposta ou substitua sua credencial se a role for indispensável ao provedor. Encerre somente as sessões identificadas da credencial antiga e confira as conexões restantes. Preserve a nova credencial como caminho para o rollback. Revise registros de acesso pela janela da exposição, sem reproduzir a senha em comandos, tickets ou logs.

## Critérios para aprovação

- Entregas de auditoria e layout integradas e verificadas. Workflows verdes e revisão final do proprietário.
- Resposta 200 no readiness, TLS `verify-full`, sessão segura e grants mínimos sem exposição pela Data API ou Realtime.
- Backup restaurável, contagens e hashes iguais, invariantes financeiras e próximo ORB conferidos, rollback ensaiado.
- Módulos avaliados em 320–1920 px nos dois temas, inclusive alternância de tema em categorias abertas e filtros com respostas atrasadas. Sem erros de API 5xx ou bloqueios de operação nos cenários de aceite.
- P95 aquecido dentro do orçamento acordado, com referência inicial de 1 s para leituras comuns e 2 s para login e relatórios em São Paulo. Registre a carga, conexões usadas e erros. Ajuste os limites antes do corte se houver saturação.

## Checklist da Vercel e homologação

- [ ] Registre as referências do projeto de banco, do projeto administrativo Vercel e do SHA autorizado. Confirme que o projeto do cardápio permanece separado e que o PR do cardápio tem base `main`.
- [ ] Confira o diretório raiz e o comando de build do projeto administrativo. O empacotamento inclui `backend/app/homologacao_assets`. Confirme os filtros de branch nos dois projetos antes de promover manualmente.
- [ ] Confirme Functions em São Paulo e o domínio HTTPS isolado. Defina `MISSION_CONTROL_AUTH_ORIGIN` com a origem exata, incluindo protocolo e porta se houver. Mantenha `MISSION_CONTROL_AUTH_SECURE_COOKIE=true`, os limites existentes e a proteção adicional da Vercel.
- [ ] Configure somente a URL **runtime** no ambiente administrativo isolado. Confira host, porta 5432, modo sessão, CA, `sslmode=verify-full`, `MISSION_CONTROL_DATABASE_SCHEMA=mission_control` e o orçamento de conexões do plano. Reserve a URL de migração para a estação aprovada.
- [ ] Registre o resultado do diagnóstico, a revisão `0012_test_orders`, a identidade da role runtime e os grants esperados. No painel do Supabase, confira a Data API desligada e o schema privado fora de Realtime.
- [ ] Use o checklist de aceite com dados fictícios. Verifique readiness, login e logout, OWNER e EMPLOYEE, pedidos, catálogo, auditoria, relatórios, avaliações e fechamento do cardápio. Compare também os temas e o foco por teclado.
- [ ] Em `gru1`, teste a cadeia do pooler com a CA disponível no Linux, usando Certifi se a cadeia for aceita. Se o PEM específico for obrigatório, use a [variável de CA do Preview](#preview-exclusivo-com-ca-do-supabase). Um caminho local do Windows não se aplica.
- [ ] Use inicialmente `MISSION_CONTROL_DATABASE_POOL_SIZE=1` e `MISSION_CONTROL_DATABASE_MAX_OVERFLOW=1`. Mantenha CORS vazio para a aplicação de mesma origem ou restrinja as origens explicitamente aprovadas. Confira limites por instância e instâncias concorrentes.
- [ ] No destino aprovado, execute `curl.exe -fsS "$origin/api/v1/health/live"` e `curl.exe -fsS "$origin/api/v1/health/ready"` depois de definir `$origin` com o domínio HTTPS. Durante o aceite, confira cookies Secure, origem de login, status HTTP, erros 5xx e IDs de correlação em logs sanitizados.
- [ ] Registre P50/P95 e o número de conexões sob carga representativa, com a versão da aplicação, a região e o número de amostras. Se o cenário falhar, mantenha a promoção suspensa e preserve os artefatos para recuperação.

### Sessões e retorno

A cópia preserva usuários e sessões para comparação de integridade no ambiente restrito. Depois de verificar o backup restaurado e antes de liberar o destino, use a janela autorizada para revogar todas as sessões administrativas copiadas no destino e exigir login novo. Registre o aceite após essa alteração intencional. Não compare novamente o digest das sessões com o manifesto anterior à revogação. Restringir o ambiente enquanto as sessões copiadas existem evita reutilização durante a homologação. Em rollback com novas gravações, repita backup e verificação em um destino novo antes de revogar as sessões e reabrir o fluxo.

Com novas gravações no Supabase e autorização de retorno, suspenda gravações nos dois lados. Prepare um destino Neon novo com o mesmo schema privado, a mesma revisão e os grants aprovados. Preserve as duas bases originais. No mesmo terminal protegido, com `Invoke-Transfer`, `Read-TransferSecret` e `$privado` já definidos:

```powershell
$retorno = Join-Path $privado ('retorno-orbita-' + [guid]::NewGuid().ToString('N'))
try {
    $env:ORB_TRANSFER_SOURCE_URL = Read-TransferSecret 'URL de leitura do Supabase confirmado'
    Invoke-Transfer backup $retorno --schema mission_control
} finally { Remove-Item Env:ORB_TRANSFER_SOURCE_URL -ErrorAction SilentlyContinue }
Invoke-Transfer inspect $retorno
$backup = $retorno
```

Repita o bloco **Preparar e restaurar somente após autorização** com a URL de owner do novo Neon, identidade direta `HOST:5432/BANCO`, limite aprovado para esse destino e marcador novo. Depois de conciliar os valores, revogar sessões e testar readiness e login com a credencial nova, redirecione apenas o ambiente autorizado e reabra gravações.

## Preview exclusivo com CA do Supabase

Use o checkout limpo da branch `feature/mission-control-v9.8.9-homologacao` no SHA aprovado. No painel, confira o projeto **administrativo** e o escopo da equipe, Root Directory `backend`, inclusão dos arquivos externos ao Root Directory e Deployment Protection ativa. A configuração versionada seleciona Functions em São Paulo (`gru1`) e inclui `app/homologacao_assets/**`. O build `node ../tools/preparar-homologacao.mjs` copia o cardápio existente para esse diretório. O Git automático permanece bloqueado.

Associe ao Preview da branch um domínio HTTPS estável aprovado e use sua origem exata, sem barra final. Configure exclusivamente as seguintes variáveis em **Preview → branch de homologação**.

| Variável                                 | Valor                                                                                    |
| ---------------------------------------- | ---------------------------------------------------------------------------------------- |
| `MISSION_CONTROL_DATABASE_URL`           | URL SQLAlchemy da role runtime do Session Pooler, porta 5432, com `sslmode=verify-full`. |
| `MISSION_CONTROL_DATABASE_CA_PEM_BASE64` | Base64 dos bytes do PEM oficial para o endpoint, sem aspas.                              |
| `MISSION_CONTROL_DATABASE_SCHEMA`        | `mission_control`                                                                        |
| `MISSION_CONTROL_DATABASE_POOL_SIZE`     | `1`                                                                                      |
| `MISSION_CONTROL_DATABASE_MAX_OVERFLOW`  | `1`                                                                                      |
| `MISSION_CONTROL_AUTH_ORIGIN`            | Origem HTTPS estável associada à branch.                                                 |
| `MISSION_CONTROL_AUTH_SECURE_COOKIE`     | `true`                                                                                   |
| `MISSION_CONTROL_CORS_ORIGINS`           | `[]` para mesma origem.                                                                  |
| `MISSION_CONTROL_PUBLIC_CATALOG_ENABLED` | `true` para testar o cardápio empacotado em `/homologacao/`.                             |

A URL exige usuário `mission_control_runtime.<REF>`, senha percent-encoded e hostname DNS exato fornecido no painel. Com a variável Base64, deixe `sslrootcert` fora da URL. A aplicação valida os certificados de CA e grava o PEM no diretório temporário privado do processo. Na Vercel esse diretório fica em `/tmp`. Sem a variável, a aplicação preserva Certifi e o suporte anterior a `sslrootcert` explícito. A URL do owner permanece na estação de migração.

### Configurar e implantar manualmente após aprovação

Os comandos exigem Vercel CLI 64.6.0 ou posterior, autenticação e autorização para o projeto administrativo. Execute na **raiz** do checkout, em terminal dedicado com transcrição desativada. Confira o projeto vinculado antes de criar variáveis. Se já existir um valor para a mesma branch, atualize-o no painel de Preview ou use `vercel env update` com os mesmos filtros.

```powershell
$branch = 'feature/mission-control-v9.8.9-homologacao'
if ((git branch --show-current) -ne $branch -or (git status --porcelain)) {
    throw 'Confira a branch e o estado limpo do checkout.'
}
git rev-parse HEAD
$scope = Read-Host 'Escopo Vercel autorizado'
$project = Read-Host 'Nome do projeto administrativo confirmado'
$origin = Read-Host 'Origem HTTPS estavel associada a branch'
$caPath = Read-Host 'Caminho do PEM oficial do Supabase'
vercel link --scope $scope --project $project
if ($LASTEXITCODE -ne 0) { throw 'Vinculo nao concluido.' }

function Add-PreviewVariable([string] $Name, [string] $Value, [string] $Type = 'config') {
    $Value | vercel env add $Name --environment preview --git-branch $branch --type $Type --yes --scope $scope
    if ($LASTEXITCODE -ne 0) { throw "Confira a variavel $Name no Preview." }
}

$secret = Read-Host 'URL runtime com sslmode=verify-full e sem sslrootcert' -AsSecureString
try {
    Add-PreviewVariable 'MISSION_CONTROL_DATABASE_URL' ([Net.NetworkCredential]::new('', $secret).Password) 'secret'
} finally { $secret.Dispose() }
Add-PreviewVariable 'MISSION_CONTROL_DATABASE_CA_PEM_BASE64' ([Convert]::ToBase64String([IO.File]::ReadAllBytes((Resolve-Path -LiteralPath $caPath).Path)))
Add-PreviewVariable 'MISSION_CONTROL_DATABASE_SCHEMA' 'mission_control'
Add-PreviewVariable 'MISSION_CONTROL_DATABASE_POOL_SIZE' '1'
Add-PreviewVariable 'MISSION_CONTROL_DATABASE_MAX_OVERFLOW' '1'
Add-PreviewVariable 'MISSION_CONTROL_AUTH_ORIGIN' $origin
Add-PreviewVariable 'MISSION_CONTROL_AUTH_SECURE_COOKIE' 'true'
Add-PreviewVariable 'MISSION_CONTROL_CORS_ORIGINS' '[]'
Add-PreviewVariable 'MISSION_CONTROL_PUBLIC_CATALOG_ENABLED' 'true'
vercel env list --environment preview --git-branch $branch --scope $scope
```

Confira no painel o ambiente, a branch, a origem e o SHA. Carregue os fontes para o build remoto em Linux, preservando os metadados da branch. A associação por metadados seleciona as variáveis e o domínio do Preview. [Referência da CLI Vercel](https://vercel.com/docs/cli/deploy#associate-a-cli-deployment-with-a-git-branch)

```powershell
vercel deploy --environment=preview --scope $scope --meta githubDeployment=1 --meta "githubCommitRef=$branch"
if ($LASTEXITCODE -ne 0) { throw 'Deployment de Preview falhou.' }
```

Se a Vercel cancelar a execução por causa do **Ignored Build Step**, abra o deployment **Preview** cancelado no painel. Valide projeto, branch e SHA do próprio deployment, selecione **Redeploy** e desmarque **Use project's Ignore Build Step** apenas nessa reexecução. Os filtros Git do projeto continuam ativos. [Referência do redeploy](https://vercel.com/docs/project-configuration/project-settings#ignore-build-step-on-redeploy)

Abra o domínio aprovado em uma sessão autorizada pela proteção da Vercel. Confira ambiente **Preview**, SHA, região `gru1`, liveness e readiness HTTP 200. Use `/mission-control/login` para confirmar cookie Secure, origem correta e sessão nova. Valide a resposta de `/homologacao/` e registre P50/P95 de conexão fria e aquecida. A promoção para Production é uma decisão separada. O operador informou 15 tabelas restauradas, integridade conferida, oito sessões revogadas e 12.154.547 bytes no banco. O aceite do Preview permanece pendente.
