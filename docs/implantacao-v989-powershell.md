# V9.8.9 · Homologação e implantação no Windows

O roteiro é para execução futura pelo proprietário, com aprovação separada para cada mudança remota. A branch de integração fica com deployments automáticos desabilitados. Use os endpoints exibidos pelo projeto e valores no gerenciador de segredos. Mantenha a proteção adicional da Vercel até aprovação expressa após testar autenticação, permissões e cookies.

## 1. Preparar homologação

1. Crie um projeto Supabase **Free** separado, na região **South America (São Paulo)**. Confira versão, cota, conexões e política de backups do plano.
2. Desative a Data API e a exposição automática de novas tabelas. Remova o schema privado das publicações Realtime e revise a exposição antes de importar dados. Crie as roles owner e runtime e o schema `mission_control`. Use a seção de grants e consultas de verificação do [guia Supabase](migracao-supabase.md#privilégios-no-schema-dedicado).
3. No painel Connect, copie a URL **Session pooler** na porta 5432 para runtime. Use a conexão direta para Alembic quando a estação alcançar IPv6, ou o pooler em sessão quando necessário. Ajuste os modelos ao prefixo `postgresql+psycopg://`. Use `sslmode=verify-full` e uma CA válida para o hostname. Configure `sslrootcert` se necessário. Verifique o TLS de uma sessão do mesmo cliente com `pg_stat_ssl` e a validação do hostname.
4. Em PowerShell sem transcrição ou diagnóstico de variáveis, entre em `backend`. Capture os DSNs em prompt oculto. Confira o resultado de cada comando antes de prosseguir.

```powershell
Set-Location backend
function Get-SecretText([string] $Prompt) {
    $secret = Read-Host $Prompt -AsSecureString
    [Net.NetworkCredential]::new('', $secret).Password
}
$py = '.\.venv\Scripts\python.exe'
$env:MISSION_CONTROL_DATABASE_SCHEMA = 'mission_control'
try {
    $env:MISSION_CONTROL_MIGRATION_DATABASE_URL = Get-SecretText 'URL do owner de homologação'
    & $py -m alembic upgrade 0012_test_orders
    if ($LASTEXITCODE -ne 0) { throw 'Upgrade interrompido' }
    & $py -m alembic check
    if ($LASTEXITCODE -ne 0) { throw 'O esquema diverge das migrations' }
    & $py -m alembic current
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao consultar a revisão' }
} finally {
    Remove-Item Env:MISSION_CONTROL_MIGRATION_DATABASE_URL -ErrorAction SilentlyContinue
    Remove-Item Env:MISSION_CONTROL_DATABASE_SCHEMA -ErrorAction SilentlyContinue
}
```

5. Aplique os grants do guia e repita as verificações de acesso, inclusive herança de `PUBLIC`, para `anon`, `authenticated` e `service_role`. Confirme role runtime sem posse de objetos e sem DDL. Mantenha credencial de owner fora da Vercel.
6. Configure um deployment remoto isolado e protegido, com dados fictícios, origem HTTPS exata, cookie Secure e região de execução São Paulo. Valide readiness, login/logout, revogação, CSRF, OWNER/EMPLOYEE, catálogo, imagens, ciclo de pedidos, auditoria, métricas e arquivamento de pedido de teste. Meça P50/P95 a partir da região real. Teste concorrência e confirme que o cardápio público continua separado.

## 2. Ensaio e corte autorizado

1. Fora do checkout, prepare uma pasta protegida por ACL e criptografia. Confira o ambiente, o freeze de gravações, a revisão `0012_test_orders` da origem e a capacidade do destino. Ensaie a restauração, inclusive falhas, numa base separada. Antes do corte real autorizado, gere um backup atualizado e mantenha a origem protegida.
2. No destino vazio, confirme hostname, porta e banco e coloque o marcador aleatório de uso único no comentário do schema. O [procedimento de backup e restore](migracao-supabase.md#3-backup-restauração-e-verificação) descreve o comando SQL, a revisão e os limites. O comando abaixo exige o artefato novo, a confirmação do destino e a autorização explícita de escrita em restore.

```powershell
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

## Critérios para aprovação

- Entregas de auditoria e layout integradas e verificadas. Workflows verdes e revisão final do proprietário.
- Resposta 200 no readiness, TLS `verify-full`, sessão segura e grants mínimos sem exposição pela Data API ou Realtime.
- Backup restaurável, contagens e hashes iguais, invariantes financeiras e próximo ORB conferidos, rollback ensaiado.
- Módulos avaliados em 320–1920 px nos dois temas, inclusive alternância de tema em categorias abertas e filtros com respostas atrasadas. Sem erros de API 5xx ou bloqueios de operação nos cenários de aceite.
- P95 aquecido dentro do orçamento acordado, com referência inicial de 1 s para leituras comuns e 2 s para login e relatórios em São Paulo. Registre a carga, conexões usadas e erros. Ajuste os limites antes do corte se houver saturação.
