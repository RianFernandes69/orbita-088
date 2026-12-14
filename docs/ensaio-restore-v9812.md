# V9.8.12 · Ensaio de restauração e Preview na estação Windows

Runtime aprovado `4ac4b40cb8bbeb392845cb4a9a91bc7a5b1ea9bc`. Runbook de partida `8d733cb755e11e530b0dd78151aafed4d4f87ac3`. Branch `feature/mission-control-v9.8.9-homologacao`. Use `C:\Users\rianf\Desktop\orbita-088-v91` com checkout limpo. O commit de documentação pode avançar sem alterar o runtime.

| Evidência                      | Estado                                                                                                                                                               |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Staging `lebnkrxdcnuxotcpesvk` | Operador informou TLS verify-full aprovado em ambas as roles, revisão `0012_test_orders`, P50 **57,36 ms**, P95 **58,07 ms**, conexão **524,82 ms**.                 |
| Restore-test                   | Operador informou São Paulo, Free, Healthy, SSL obrigatório, Data API desligada e zero tabelas no Realtime. Referência e host ainda devem ser conferidos em Connect. |
| Backup, restore e sessões      | Aguardam confirmação de base exclusivamente fictícia e execução na estação autorizada.                                                                               |
| Staging Unhealthy              | Diagnóstico anterior aprovado não confirma saúde atual. Aguardam os resultados do painel e de um novo diagnóstico pontual.                                           |
| Vercel                         | Preview protegido ainda sem URL/SHA comprovados nesta rodada.                                                                                                        |

## 1. Fixar identidades e codificar URLs

No Supabase, abra **orbita-088-restore-test → Connect → Session pooler** e confira a referência também em **Project Settings → General**. Em **orbita-088-staging → Connect** confira separadamente o host do staging. O host do pooler pode ser compartilhado. A referência no sufixo do usuário distingue os projetos.

Use Windows PowerShell 5.1 ou PowerShell 7, terminal local dedicado sem transcrição e sem URLs legadas carregadas. O bloco abaixo lê somente identificadores públicos em texto visível. A função escreve a URL apenas no pipeline local para atribuição a variável ou entrada de ferramenta. Não a execute solta, nem imprima o resultado.

```powershell
Set-Location 'C:\Users\rianf\Desktop\orbita-088-v91'
if ((git branch --show-current) -ne 'feature/mission-control-v9.8.9-homologacao' -or (git status --porcelain)) {
    throw 'Confira a branch e o checkout limpo.'
}
git merge-base --is-ancestor 4ac4b40 HEAD
if ($LASTEXITCODE -ne 0) { throw 'Artefato ausente do histórico.' }
git rev-parse HEAD

$staging = 'lebnkrxdcnuxotcpesvk'
$restore = (Read-Host 'Referência do restore-test conferida no painel').Trim()
if ($restore -notmatch '^[a-z]{20}$' -or $restore -eq $staging) { throw 'Destino de restauração inválido.' }
$restorePool = (Read-Host 'Hostname Session pooler do restore-test (sem porta)').Trim()
$stagingPool = (Read-Host 'Hostname Session pooler do staging (sem porta)').Trim()
$caRestore = (Resolve-Path -LiteralPath (Join-Path $env:USERPROFILE 'Downloads\prod-ca-2021 (3).crt')).Path
$caStaging = (Resolve-Path -LiteralPath (Join-Path $env:USERPROFILE 'Downloads\prod-ca-2021 (2).crt')).Path

function New-OrbitaPoolUrl([string] $Project, [string] $Pool, [string] $Role, [string] $Ca) {
    if ($Project -notmatch '^[a-z]{20}$' -or $Pool -notmatch '^aws-[0-9]+-sa-east-1\.pooler\.supabase\.com$' -or
        $Role -notmatch '^[a-z_][a-z0-9_]*$') { throw 'Confira projeto, host de São Paulo e role no painel.' }
    $secret = Read-Host "Senha local de $Role para a referência $Project" -AsSecureString
    try {
        $plain = [Net.NetworkCredential]::new('', $secret).Password
        if ([string]::IsNullOrWhiteSpace($plain)) { throw 'Senha obrigatória.' }
        $query = '?sslmode=verify-full'
        if ($Ca) { $query += '&sslrootcert=' + [uri]::EscapeDataString($Ca) }
        'postgresql+psycopg://{0}:{1}@{2}:5432/postgres{3}' -f
            [uri]::EscapeDataString("$Role.$Project"), [uri]::EscapeDataString($plain), $Pool, $query
    } finally {
        Remove-Variable plain -ErrorAction SilentlyContinue
        $secret.Dispose()
    }
}
```

## 2. Provisionar somente o restore-test

Execute em `backend`, com o Python de `.venv`. A sequência chama a mesma implementação do wrapper de homologação. A provisão pede senhas ocultas exclusivamente para roles novas. Se a role já existir e a senha não estiver disponível, pare. A ação `diagnose` lê owner e runtime e não aplica alterações. Guarde somente a saída redigida de diagnóstico.

```powershell
Push-Location backend
try {
    $py = '.\.venv\Scripts\python.exe'
    function Invoke-OrbitaStage([string] $Action) {
        & $py -m tools.supabase_staging $Action --project-ref $restore
        if ($LASTEXITCODE -ne 0) { throw "Etapa interrompida: $Action." }
    }
    $env:ORB_STAGING_ADMIN_URL = New-OrbitaPoolUrl $restore $restorePool 'postgres' $caRestore
    Invoke-OrbitaStage provision
    Remove-Item Env:ORB_STAGING_ADMIN_URL
    $env:MISSION_CONTROL_MIGRATION_DATABASE_URL = New-OrbitaPoolUrl $restore $restorePool 'mission_control_owner' $caRestore
    Invoke-OrbitaStage migrate
    Invoke-OrbitaStage grants
    $env:MISSION_CONTROL_DATABASE_URL = New-OrbitaPoolUrl $restore $restorePool 'mission_control_runtime' $caRestore
    Invoke-OrbitaStage diagnose
} finally {
    Remove-Item Env:ORB_STAGING_ADMIN_URL,Env:MISSION_CONTROL_MIGRATION_DATABASE_URL,Env:MISSION_CONTROL_DATABASE_URL -ErrorAction SilentlyContinue
    Pop-Location
}
```

**Aceite:** TLS `verify-full` nas roles, revisão `0012_test_orders`, privilégios mínimos e isolamento aprovados. Confira novamente Data API e Realtime no painel do destino.

## 3. Backup, restauração e revogação

1. O responsável pela base deve atestar que **todos os dados exportados do staging são fictícios**, inclusive usuários, sessões, pedidos, avaliações, auditoria e anexos. Verifique procedência e ausência de cargas reais. Amostragem ou nomes de tabela não bastam. Sem esse aceite, interrompa antes de `backup`.
2. No roteiro de transferência, use a credencial aprovada de leitura do staging, o certificado `$caStaging`, um caminho **novo, privado e cifrado** e `backup $backup --schema mission_control`; depois rode `inspect`. Para preencher a variável secreta no terminal, use `$env:ORB_TRANSFER_SOURCE_URL = New-OrbitaPoolUrl $staging $stagingPool $roleLeitura $caStaging` e remova-a em `finally`.
3. No bloco existente `prepare-target → restore → verify`, use `$targetId = "${restorePool}:5432/postgres@$restore"` e preencha `ORB_TRANSFER_TARGET_URL` pela função com `$restore`, `$restorePool`, `mission_control_owner` e `$caRestore`. Confirme destino vazio, marcador e limite aprovado. Cronometre da preparação do destino até a verificação bem-sucedida. Registre duração, revisão, hashes, contagens, totais e próximo ORB. [Blocos de transferência](implantacao-v989-powershell.md#2-ensaio-e-corte-autorizado)
4. Confirme **restore-test** novamente no painel pelo identificador. Após `verify` e antes de permitir qualquer acesso da aplicação ao destino, execute no **SQL Editor desse projeto**, em uma transação:

```sql
BEGIN;
WITH removidas AS (DELETE FROM mission_control.admin_sessions RETURNING 1)
SELECT count(*) AS sessoes_revogadas FROM removidas;
SELECT count(*) AS sessoes_restantes FROM mission_control.admin_sessions;
COMMIT;
```

Registre apenas as contagens. O total restante deve ser zero. Preserve o manifesto de verificação anterior à revogação. Nunca repita esse comando no staging.

## 4. Staging Unhealthy e Preview protegido

No painel **orbita-088-staging → Project Overview → Database**, registre o componente exato com falha, mensagem, data e região. Em **Logs → Postgres** e nos logs do pooler, confira no mesmo intervalo erros de conexão, limite de sessões, reinícios, consumo ou indisponibilidade. Rode apenas o diagnóstico pontual do staging com o PEM `$caStaging` se o endpoint estiver disponível e autorizado. Compare o horário e a role da falha com o diagnóstico anterior. Não reinicie, altere configuração ou rode migrations para investigar. Se a causa permanecer desconhecida ou readiness falhar, mantenha o Preview bloqueado.

Na Vercel, confirme projeto administrativo, proteção de Preview, escopo da branch, `gru1` e origem HTTPS exata. Use **exclusivamente staging** para a URL runtime e Base64 de `$caStaging`. O valor runtime é construído com `New-OrbitaPoolUrl $staging $stagingPool 'mission_control_runtime' ''`, sem `sslrootcert` quando a CA for passada por variável própria. Use o roteiro de entrada protegida, build e deploy manual apenas no ambiente Preview. Registre URL protegida, SHA `4ac4b40`, readiness, catálogo e avaliação. Não envie mensagens WhatsApp. [Configuração e deploy Vercel](implantacao-v989-powershell.md#preview-exclusivo-com-ca-do-supabase)

**NO-GO para produção** até comprovar restauração e revogação no destino, saúde do staging e aceite do Preview. Nenhuma dessas operações remotas foi executada a partir do Cloud Linux sem acesso à estação Windows, seus certificados ou sessões autorizadas dos provedores.

## Execução automatizada do ensaio final

Na branch de homologação atualizada, execute `.\backend\tools\ensaiar-restore-v9812.ps1` a partir da raiz. Use Windows com acesso à consulta BitLocker, certificados oficiais em Downloads, role de leitura no staging e owner do restore-test. `-LimiteBytes` ajusta o limite padrão de 350.000.000 bytes conforme a cota autorizada.

O script fixa os dois destinos, exige aceite explícito de dados fictícios e cria um diretório com ACL exclusiva do operador em volume BitLocker totalmente cifrado e protegido. A origem é usada em transação somente leitura. No restore-test vazio e isolado, o verificador existente confere hashes, contagens, contrato, totais e sequência ORB. A verificação final e a revogação de sessões ocorrem na mesma transação.

Em caso de interrupção, preserve o backup privado e mantenha o restore-test isolado. O wrapper não apaga registros para liberar uma nova tentativa nem reutiliza o diretório de backup. Siga o procedimento de retomada conforme o estado do destino e do marcador.

### Retomada sem repetir o backup

Se o terminal ainda aguarda a role, digite `mission_control_backup_reader` e conclua o ensaio aberto antes de sincronizar o checkout. A senha continua sendo solicitada por entrada oculta.

Informe `-RetomarEnsaio` com o diretório privado `orbita-restore-…` já criado. O script confere a ACL e inspeciona os arquivos existentes. Use `-SomenteVerificar` apenas se o restore foi concluído, mas a verificação e a revogação ainda estão pendentes. Se o ensaio já gerou `resultado-verificacao.json`, use `-EncerrarAcessoBackup` para retomar somente a desativação do login temporário, após fechar as conexões. O script pede a credencial administrativa do staging por entrada oculta e aplica somente `NOLOGIN` à role de backup. Um marcador residual, destino divergente ou falha de integridade interrompe a retomada. A ferramenta não repete um restore sobre destino preenchido.

Se o wrapper anterior já verificou e revogou as sessões, preserve a saída original como evidência e use `-RetomarEnsaio`, `-EncerrarAcessoBackup` e `-EncerrarAcessoJaVerificado` para desativar somente o login de backup, após atestar a verificação e a ausência de sessões no destino. A verificação do manifesto original deixa de coincidir para a tabela de sessões após a revogação intencional; não reimporte sessões para fabricar um checkpoint.

## Estado dos aceites

- Confirmados pelo operador: projetos provisionados, TLS, grants, revisão e role de backup sem escrita, além do aceite de dados fictícios e BitLocker.
- Banco: execução em andamento na estação Windows. Aceite exige saída do restore e verify, contagens, hashes, valores financeiros, próximo ORB e zero sessões copiadas. A desativação da role exige credencial administrativa local e confirmação separada.
- Staging Unhealthy: causa não confirmada. Compare a hora do incidente com **Supabase → Logs → Postgres/Pooler** e o componente em **Project Overview**. Registre limites de conexão/armazenamento e a identidade da role que falha. O diagnóstico de TLS anterior não confirma a saúde atual. Nenhuma correção por tentativa é autorizada.
- Vercel, testes remotos e WhatsApp real: pendentes na infraestrutura autorizada. Preserve a RC, o Preview protegido em `gru1` e o staging como único alvo. Os testes de dispositivos físicos validam apenas o rascunho, sem envio.
- Neon e LGPD: mantenha o NO-GO para produção enquanto faltarem a evidência redigida da revogação, o aceite do Preview e o encerramento documentado dos acessos temporários.
