# V9.8.9 · Homologação e implantação no Windows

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

1. Fora do checkout, prepare uma pasta protegida por ACL e criptografia. Confira o ambiente, o freeze de gravações, a revisão `0012_test_orders` da origem e a capacidade do destino. Ensaie a restauração, inclusive falhas, numa base separada. Antes do corte real autorizado, gere um backup atualizado e mantenha a origem protegida.
2. No destino vazio, confirme hostname, porta e banco e coloque o marcador aleatório de uso único no comentário do schema. O [procedimento de backup e restore](migracao-supabase.md#3-backup-restauração-e-verificação) descreve o comando SQL, a revisão e os limites. O comando abaixo exige o artefato novo, a confirmação do destino e a autorização explícita de escrita em restore.

```powershell
Set-Location backend
$py = '.\.venv\Scripts\python.exe'
function Get-SecretText([string] $Prompt) {
    $secret = Read-Host $Prompt -AsSecureString
    try { [Net.NetworkCredential]::new('', $secret).Password }
    finally { $secret.Dispose() }
}
$backup = Read-Host 'Caminho privado novo, fora do checkout'
$targetId = Read-Host 'Identidade do destino confirmada no painel (host:porta/banco)'
$limit = [long](Read-Host 'Limite em bytes com margem abaixo da cota do projeto')
try {
    $env:ORB_TRANSFER_SOURCE_URL = Get-SecretText 'URL de leitura da origem aprovada'
    & $py -m tools.transfer_database backup $backup
    if ($LASTEXITCODE -ne 0) { throw 'Backup interrompido' }
    Remove-Item Env:ORB_TRANSFER_SOURCE_URL
    $env:ORB_TRANSFER_TARGET_URL = Get-SecretText 'URL do owner do destino confirmado'
    $env:ORB_TRANSFER_TARGET_MARKER = Get-SecretText 'Marcador do schema de destino'
    & $py -m tools.transfer_database restore $backup --target-id $targetId --max-bytes $limit --apply
    if ($LASTEXITCODE -ne 0) { throw 'Restore interrompido' }
    & $py -m tools.transfer_database verify $backup --target-id $targetId --max-bytes $limit
    if ($LASTEXITCODE -ne 0) { throw 'Verificação interrompida' }
} finally {
    Remove-Item Env:ORB_TRANSFER_SOURCE_URL,Env:ORB_TRANSFER_TARGET_URL,Env:ORB_TRANSFER_TARGET_MARKER -ErrorAction SilentlyContinue
}
```

3. Compare o inventário, a revisão, os totais, hashes, vínculos e próximo ORB. Confira a cota também no painel do Supabase. Somente após aceite, atualize na Vercel do alvo aprovado a URL runtime, schema, limites do pool, origens e opções já exigidas. Revise os filtros dos dois projetos antes da promoção manual do SHA autorizado.
4. Valide readiness 200, sessão, operações administrativas, auditoria, financeiro e separação do cardápio antes de reabrir gravações. Registre o artefato anterior, a revisão, o instante de corte e o resultado das verificações.
5. Em rollback com destino sem gravações novas, volte ao artefato e conexão anteriores conforme autorização. Havendo novas gravações no Supabase, congele os dois lados, exporte com `backup $backup --schema mission_control` e restaure em um destino Neon novo aprovado, preparado com o schema privado `mission_control` na revisão `0012_test_orders`. Mantenha esse mesmo schema nas variáveis do artefato compatível validado para o retorno. Compare totais, vínculos, sequência e gravações posteriores ao corte. Redirecione só após reconciliação e validação. Preserve os bancos originais.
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
- [ ] Registre P50/P95 e o número de conexões sob carga representativa, com a versão da aplicação, a região e o número de amostras. Se o cenário falhar, mantenha a promoção suspensa e preserve os artefatos para recuperação.
