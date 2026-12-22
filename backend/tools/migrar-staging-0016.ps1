# Migra exclusivamente staging usando o ensaio local aprovado.
$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$backend = Join-Path $repo 'backend'
$python = Join-Path $backend '.venv\Scripts\python.exe'
if (!(Test-Path -LiteralPath $python -PathType Leaf)) { throw 'Ambiente backend/.venv indisponivel.' }
if ((git -C $repo branch --show-current) -ne 'qa/orbita-088-candidata-final' -or (git -C $repo status --porcelain)) {
    throw 'Use a branch QA autorizada e o checkout limpo.'
}
$base = Join-Path $env:LOCALAPPDATA 'Orbita088\Backups'
if (!(Test-Path -LiteralPath $base -PathType Container)) { throw 'Diretorio privado de backups ausente.' }
$base = (Resolve-Path -LiteralPath $base).Path
$mount = [IO.Path]::GetPathRoot($base).TrimEnd('\')
$volume = Get-BitLockerVolume -MountPoint $mount
if ($volume.ProtectionStatus -ne 'On' -or $volume.VolumeStatus -ne 'FullyEncrypted') { throw 'BitLocker nao confirmado.' }
for ($entry = Get-Item -LiteralPath $base; $null -ne $entry; $entry = $entry.Parent) {
    if ($entry.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Diretorio redirecionado.' }
}
if ($base.TrimEnd('\') -ieq $repo.TrimEnd('\') -or $base.StartsWith($repo.TrimEnd('\')+'\',[StringComparison]::OrdinalIgnoreCase)) { throw 'Backup dentro do checkout proibido.' }
$ca = Join-Path $env:USERPROFILE 'Downloads\prod-ca-2021 (2).crt'
if (!(Test-Path -LiteralPath $ca -PathType Leaf)) { throw 'Certificado CA do staging ausente.' }
$candidate = Get-ChildItem -LiteralPath $base -Directory -Filter 'ensaio-0013-0016-*' | Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName 'resultado.json') -PathType Leaf } | Sort-Object LastWriteTime -Descending | Select-Object -First 1
if (!$candidate) { throw 'Ensaio aprovado ausente.' }
$directory = $candidate.FullName
$sid = [Security.Principal.WindowsIdentity]::GetCurrent().User
if (Test-Path -LiteralPath (Join-Path $directory 'migracao-0016.json')) { throw 'Migracao ja registrada.' }
if (@(Get-ChildItem -LiteralPath $directory -Recurse -Force | Where-Object { $_.Attributes -band [IO.FileAttributes]::ReparsePoint }).Count -or ($candidate.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Backup redirecionado.' }
$effective = Get-Acl -LiteralPath $directory
$entries = @($effective.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier]))
if (!$effective.AreAccessRulesProtected -or $entries.Count -ne 1 -or $entries[0].IdentityReference.Value -ne $sid.Value -or $entries[0].AccessControlType -ne 'Allow') {
    throw 'ACL privada nao confirmada.'
}
Push-Location $backend
try {
    & $python -m tools.migrar_staging_0016 $directory $ca
    if ($LASTEXITCODE -ne 0) { throw 'Migracao nao aprovada; confira revisao e roles.' }
} finally {
    Pop-Location
}
Write-Output 'Resultado protegido em migracao-0016.json no diretorio do ensaio.'
