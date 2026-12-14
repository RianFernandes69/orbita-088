param(
    [ValidateRange(1, 1000000000000)]
    [long] $LimiteBytes = 350000000
)

$ErrorActionPreference = 'Stop'
$backend = Split-Path $PSScriptRoot -Parent
$repo = Split-Path $backend -Parent
$python = Join-Path $backend '.venv\Scripts\python.exe'
$source = 'lebnkrxdcnuxotcpesvk'
$target = 'kreakvpjavtjrfgdnmhy'
$sourceHost = 'aws-0-sa-east-1.pooler.supabase.com'
$targetHost = 'aws-1-sa-east-1.pooler.supabase.com'
$targetId = "${targetHost}:5432/postgres@$target"
$variables = 'ORB_TRANSFER_SOURCE_URL', 'ORB_TRANSFER_TARGET_URL', 'ORB_TRANSFER_TARGET_MARKER'

if (!(Test-Path -LiteralPath $python -PathType Leaf)) { throw 'Prepare backend\.venv.' }
if ((git -C $repo branch --show-current) -ne 'feature/mission-control-v9.8.9-homologacao') {
    throw 'Use a branch de homologacao.'
}
git -C $repo merge-base --is-ancestor 4ac4b40 HEAD
if ($LASTEXITCODE -ne 0) { throw 'A Release Candidate precisa estar no historico.' }
foreach ($name in $variables) {
    if ([Environment]::GetEnvironmentVariable($name)) { throw 'Abra um terminal sem variaveis de transferencia herdadas.' }
}
if (Get-ChildItem Env: | Where-Object { $_.Name -like 'PG*' }) { throw 'Abra um terminal sem variaveis PG*.' }

function Read-PoolUrl([string] $Ref, [string] $Pool, [string] $Role, [string] $Ca) {
    $secret = Read-Host "Senha para $Role no projeto $Ref" -AsSecureString
    try {
        $plain = [Net.NetworkCredential]::new('', $secret).Password
        if ([string]::IsNullOrWhiteSpace($plain)) { throw 'Senha obrigatoria.' }
        'postgresql+psycopg://{0}:{1}@{2}:5432/postgres?sslmode=verify-full&sslrootcert={3}' -f
            [Uri]::EscapeDataString("$Role.$Ref"), [Uri]::EscapeDataString($plain), $Pool, [Uri]::EscapeDataString($Ca)
    } finally {
        Remove-Variable plain -ErrorAction SilentlyContinue
        $secret.Dispose()
    }
}

function Invoke-Transfer {
    & $python -m tools.transfer_database @args
    if ($LASTEXITCODE -ne 0) { throw 'Transferencia interrompida. Consulte o diagnostico sanitizado acima.' }
}

if ((Read-Host "Confirme no painel a referencia do staging e digite $source").Trim() -cne $source -or
    (Read-Host "Confirme no painel que o destino vazio e isolado e $target").Trim() -cne $target) {
    throw 'Origem ou destino nao confirmado.'
}
if ((Read-Host 'Confirme que todos os dados exportados sao ficticios digitando TODOS FICTICIOS').Trim() -cne 'TODOS FICTICIOS') {
    throw 'Backup bloqueado por falta de aceite.'
}

$caSource = (Resolve-Path -LiteralPath (Join-Path $env:USERPROFILE 'Downloads\prod-ca-2021 (2).crt')).Path
$caTarget = (Resolve-Path -LiteralPath (Join-Path $env:USERPROFILE 'Downloads\prod-ca-2021 (3).crt')).Path
$parent = Get-Item -LiteralPath (Read-Host 'Diretorio privado existente em volume BitLocker')
if (!$parent.PSIsContainer -or $parent.FullName -notmatch '^[A-Za-z]:\\') { throw 'Use um diretorio local.' }
for ($entry = $parent; $null -ne $entry; $entry = $entry.Parent) {
    if ($entry.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Caminhos redirecionados nao sao permitidos.' }
}
$repoPrefix = $repo.TrimEnd('\') + '\'
if ($parent.FullName.TrimEnd('\') -ieq $repo.TrimEnd('\') -or
    $parent.FullName.StartsWith($repoPrefix, [StringComparison]::OrdinalIgnoreCase)) {
    throw 'Escolha um diretorio fora do checkout.'
}
$mount = [IO.Path]::GetPathRoot($parent.FullName).TrimEnd('\')
$volume = Get-BitLockerVolume -MountPoint $mount
if ($volume.ProtectionStatus -ne 'On' -or $volume.VolumeStatus -ne 'FullyEncrypted') {
    throw 'O volume precisa estar totalmente cifrado e com a protecao ativa.'
}
$role = (Read-Host 'Nome da role de leitura aprovada do staging, sem sufixo de projeto').Trim()
if ($role -notmatch '^[a-z_][a-z0-9_]*$' -or $role -in 'postgres', 'mission_control_owner') {
    throw 'Use uma role de leitura aprovada, distinta de postgres e owner.'
}

$runDirectory = Join-Path $parent.FullName ('orbita-restore-' + [guid]::NewGuid().ToString('N'))
New-Item -Path $runDirectory -ItemType Directory | Out-Null
$identity = [Security.Principal.WindowsIdentity]::GetCurrent().User
$acl = New-Object Security.AccessControl.DirectorySecurity
$acl.SetAccessRuleProtection($true, $false)
$rule = [Security.AccessControl.FileSystemAccessRule]::new($identity, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow')
$acl.AddAccessRule($rule)
Set-Acl -LiteralPath $runDirectory -AclObject $acl
$effective = Get-Acl -LiteralPath $runDirectory
$entries = @($effective.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier]))
if (!$effective.AreAccessRulesProtected -or $entries.Count -ne 1 -or
    $entries[0].IdentityReference.Value -ne $identity.Value -or $entries[0].AccessControlType -ne 'Allow') {
    throw 'A ACL privada nao foi confirmada.'
}

$backup = Join-Path $runDirectory 'backup'
$bytes = New-Object byte[] 24
$rng = [Security.Cryptography.RandomNumberGenerator]::Create()
Push-Location $backend
try {
    $env:ORB_TRANSFER_SOURCE_URL = Read-PoolUrl $source $sourceHost $role $caSource
    try {
        Invoke-Transfer backup $backup --schema mission_control
    } finally {
        Remove-Item Env:ORB_TRANSFER_SOURCE_URL -ErrorAction SilentlyContinue
    }
    Invoke-Transfer inspect $backup

    $env:ORB_TRANSFER_TARGET_URL = Read-PoolUrl $target $targetHost 'mission_control_owner' $caTarget
    $rng.GetBytes($bytes)
    $env:ORB_TRANSFER_TARGET_MARKER = [BitConverter]::ToString($bytes).Replace('-', '').ToLowerInvariant()
    $timer = [Diagnostics.Stopwatch]::StartNew()
    Invoke-Transfer prepare-target --target-id $targetId --apply
    Invoke-Transfer restore $backup --target-id $targetId --max-bytes $LimiteBytes --apply

    # Usa o mesmo verificador da CLI. Verifica e revoga sob o mesmo bloqueio e transacao.
    & $python -c @'
from pathlib import Path
import json
import re
import sys
from tools import transfer_database as t

try:
    directory = Path(sys.argv[1])
    limit = int(sys.argv[2])
    target = 'aws-1-sa-east-1.pooler.supabase.com:5432/postgres@kreakvpjavtjrfgdnmhy'
    t.inspect_backup(directory)
    manifest = t.manifest_from(directory)
    with t.connection('ORB_TRANSFER_TARGET_URL', t.TARGET_SCHEMA, target_id=target) as db:
        if db.execute('SELECT current_user').fetchone() != ('mission_control_owner',):
            raise t.TransferError('Role de destino inesperada.')
        t.lock_target(db)
        t.configure(db)
        t.assert_revision(db, t.TARGET_SCHEMA)
        if t.schema_contract(db, t.TARGET_SCHEMA) != manifest['schema_sha256']:
            raise t.TransferError('Contrato do esquema divergente.')
        _, database_bytes = t.verify(db, manifest, limit)
        removed = db.execute('DELETE FROM mission_control.admin_sessions').rowcount
        if db.execute('SELECT count(*) FROM mission_control.admin_sessions').fetchone() != (0,):
            raise t.TransferError('Restaram sessoes no destino.')
    print(json.dumps(dict(revisao=t.REVISION, tabelas=len(t.TABLES), hashes_ok=True,
                          contagens_ok=True, totais_ok=True, proximo_orb=manifest['next_orb'],
                          banco_bytes=database_bytes, sessoes_revogadas=removed, sessoes_restantes=0)))
except Exception as error:
    state = getattr(error, 'sqlstate', None)
    state = state if isinstance(state, str) and re.fullmatch('[A-Z0-9]{5}', state) else 'indisponivel'
    print(f'Verificacao ou revogacao interrompida: {type(error).__name__}; SQLSTATE {state}.', file=sys.stderr)
    raise SystemExit(1) from None
'@ $backup $LimiteBytes
    if ($LASTEXITCODE -ne 0) { throw 'Destino permanece bloqueado para uso. Confira a verificacao e a revogacao.' }
    $timer.Stop()
    Write-Output ("Recuperacao: {0:N2} s, da preparacao ate a verificacao e revogacao." -f $timer.Elapsed.TotalSeconds)
} finally {
    $rng.Dispose()
    foreach ($name in $variables) { Remove-Item "Env:$name" -ErrorAction SilentlyContinue }
    Pop-Location
}
