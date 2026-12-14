param(
    [ValidateRange(1, 1000000000000)]
    [long] $LimiteBytes = 350000000,
    [string] $RetomarEnsaio,
    [switch] $SomenteVerificar,
    [switch] $EncerrarAcessoBackup,
    [switch] $EncerrarAcessoJaVerificado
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
$role = 'mission_control_backup_reader'
if ($SomenteVerificar -and !$RetomarEnsaio) { throw 'Informe -RetomarEnsaio com -SomenteVerificar.' }
if ($EncerrarAcessoJaVerificado -and (!$RetomarEnsaio -or !$EncerrarAcessoBackup -or $SomenteVerificar)) {
    throw 'O encerramento de ensaio anterior exige -RetomarEnsaio e -EncerrarAcessoBackup, sem -SomenteVerificar.'
}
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
    (Read-Host "Confirme no painel que o destino isolado e $target").Trim() -cne $target) {
    throw 'Origem ou destino nao confirmado.'
}
if ((Read-Host 'Confirme que todos os dados exportados sao ficticios digitando TODOS FICTICIOS').Trim() -cne 'TODOS FICTICIOS') {
    throw 'Backup bloqueado por falta de aceite.'
}

$caSource = (Resolve-Path -LiteralPath (Join-Path $env:USERPROFILE 'Downloads\prod-ca-2021 (2).crt')).Path
$caTarget = (Resolve-Path -LiteralPath (Join-Path $env:USERPROFILE 'Downloads\prod-ca-2021 (3).crt')).Path
$parent = if ($RetomarEnsaio) {
    Get-Item -LiteralPath $RetomarEnsaio
} else {
    Get-Item -LiteralPath (Read-Host 'Diretorio privado existente em volume BitLocker')
}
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
$identity = [Security.Principal.WindowsIdentity]::GetCurrent().User
if ($RetomarEnsaio) {
    $runDirectory = $parent.FullName
} else {
    $runDirectory = Join-Path $parent.FullName ('orbita-restore-' + [guid]::NewGuid().ToString('N'))
    New-Item -Path $runDirectory -ItemType Directory | Out-Null
    $acl = New-Object Security.AccessControl.DirectorySecurity
    $acl.SetAccessRuleProtection($true, $false)
    $rule = [Security.AccessControl.FileSystemAccessRule]::new($identity, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow')
    $acl.AddAccessRule($rule)
    Set-Acl -LiteralPath $runDirectory -AclObject $acl
}
$effective = Get-Acl -LiteralPath $runDirectory
$entries = @($effective.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier]))
if (!$effective.AreAccessRulesProtected -or $entries.Count -ne 1 -or
    $entries[0].IdentityReference.Value -ne $identity.Value -or $entries[0].AccessControlType -ne 'Allow') {
    throw 'A ACL privada nao foi confirmada.'
}

$backup = Join-Path $runDirectory 'backup'
$checkpoint = Join-Path $runDirectory 'resultado-verificacao.json'
Write-Output ("Diretorio do ensaio: {0}" -f $runDirectory)
if ($RetomarEnsaio) {
    $backupDirectory = Get-Item -LiteralPath $backup
    if (!$backupDirectory.PSIsContainer -or ($backupDirectory.Attributes -band [IO.FileAttributes]::ReparsePoint) -or
        (Get-ChildItem -LiteralPath $backup -Force | Where-Object { $_.Attributes -band [IO.FileAttributes]::ReparsePoint })) {
        throw 'Backup retomado invalido: caminhos redirecionados nao sao permitidos.'
    }
}

$bytes = New-Object byte[] 24
$rng = [Security.Cryptography.RandomNumberGenerator]::Create()
Push-Location $backend
try {
    if (!$RetomarEnsaio) {
        $env:ORB_TRANSFER_SOURCE_URL = Read-PoolUrl $source $sourceHost $role $caSource
        try {
            $backupTimer = [Diagnostics.Stopwatch]::StartNew()
            Invoke-Transfer backup $backup --schema mission_control
            $backupTimer.Stop()
            Write-Output ("Backup: {0:N2} s." -f $backupTimer.Elapsed.TotalSeconds)
        } finally {
            Remove-Item Env:ORB_TRANSFER_SOURCE_URL -ErrorAction SilentlyContinue
        }
    }
    Invoke-Transfer inspect $backup

    if ($EncerrarAcessoJaVerificado) {
        if ((Read-Host 'Confirme pela saida original que verify passou e sessoes restantes = 0 digitando ENSAIO VERIFICADO').Trim() -cne 'ENSAIO VERIFICADO') {
            throw 'Encerramento bloqueado. Preserve as evidencias do ensaio.'
        }
        Write-Output 'Aceite do ensaio anterior informado pelo operador. Nenhum restore ou verificacao remota sera repetido.'
    } elseif (Test-Path -LiteralPath $checkpoint) {
        if (!$RetomarEnsaio -or !$EncerrarAcessoBackup) {
            throw 'Este ensaio ja registrou verificacao e revogacao. Consulte resultado-verificacao.json.'
        }
        Write-Output 'Checkpoint existente. Retomando apenas o encerramento da role de backup.'
    } else {
        $env:ORB_TRANSFER_TARGET_URL = Read-PoolUrl $target $targetHost 'mission_control_owner' $caTarget
        $timer = [Diagnostics.Stopwatch]::StartNew()
        if (!$SomenteVerificar) {
            $rng.GetBytes($bytes)
            $env:ORB_TRANSFER_TARGET_MARKER = [BitConverter]::ToString($bytes).Replace('-', '').ToLowerInvariant()
            Invoke-Transfer prepare-target --target-id $targetId --apply
            Invoke-Transfer restore $backup --target-id $targetId --max-bytes $LimiteBytes --apply
        }

        # Usa o mesmo verificador da CLI. Verifica e revoga sob o mesmo bloqueio e transacao.
        $resultado = & $python -c @'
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
        $resultado | Set-Content -LiteralPath $checkpoint -Encoding UTF8
        $resultado | Write-Output
        $timer.Stop()
        if ($SomenteVerificar) {
            Write-Output ("Retomada: verificacao e revogacao em {0:N2} s. Tempo original de restore desconhecido." -f $timer.Elapsed.TotalSeconds)
        } else {
            Write-Output ("Recuperacao: {0:N2} s, da preparacao ate a verificacao e revogacao." -f $timer.Elapsed.TotalSeconds)
        }
    }

    if ($EncerrarAcessoBackup) {
        Remove-Item Env:ORB_TRANSFER_TARGET_URL -ErrorAction SilentlyContinue
        if ((Read-Host 'Encerre todas as conexoes da role de backup e confirme com DESATIVAR BACKUP').Trim() -cne 'DESATIVAR BACKUP') {
            throw 'Verificacao salva. Login temporario ainda pendente de desativacao.'
        }
        $env:ORB_TRANSFER_SOURCE_URL = Read-PoolUrl $source $sourceHost 'postgres' $caSource
        & $python -c @'
import re
from tools import transfer_database as t

try:
    source = 'aws-0-sa-east-1.pooler.supabase.com:5432/postgres@lebnkrxdcnuxotcpesvk'
    with t.connection('ORB_TRANSFER_SOURCE_URL', 'mission_control', target_id=source) as db:
        if db.execute('SELECT current_user').fetchone() != ('postgres',):
            raise t.TransferError('Role administrativa inesperada.')
        active = db.execute(
            'SELECT count(*) FROM pg_stat_activity WHERE usename = %s',
            ('mission_control_backup_reader',),
        ).fetchone()[0]
        if active:
            raise t.TransferError('A role de backup ainda tem conexoes.')
        db.execute('ALTER ROLE mission_control_backup_reader NOLOGIN')
        if db.execute(
            'SELECT rolcanlogin FROM pg_roles WHERE rolname = %s',
            ('mission_control_backup_reader',),
        ).fetchone() != (False,):
            raise t.TransferError('NOLOGIN nao confirmado.')
    print('Staging: login da role temporaria desativado; dados preservados.')
except Exception as exc:
    state = getattr(exc, 'sqlstate', None)
    state = state if isinstance(state, str) and re.fullmatch('[A-Z0-9]{5}', state) else 'indisponivel'
    print(f'Encerramento bloqueado: {type(exc).__name__}; SQLSTATE {state}.')
    raise SystemExit(1) from None
'@
        if ($LASTEXITCODE -ne 0) { throw 'Verificacao salva. Confira conexoes e desativacao da role de backup.' }
    } else {
        Write-Output 'Login temporario de backup pendente de desativacao. Use -EncerrarAcessoBackup na retomada.'
    }

} finally {
    $rng.Dispose()
    foreach ($name in $variables) { Remove-Item "Env:$name" -ErrorAction SilentlyContinue }
    Pop-Location
}
