[CmdletBinding()]
param(
    [string] $PreviewUrl,
    [string] $RollbackUrl,
    [string] $EvidenceDirectory = (Join-Path $env:LOCALAPPDATA 'Orbita088/Homologacao-v9812')
)
$ErrorActionPreference = 'Stop'
$backend = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$python = Join-Path $backend '.venv/Scripts/python.exe'
if (-not (Test-Path -LiteralPath $python)) {
    throw 'Instale as dependencias bloqueadas do backend em backend/.venv antes da homologacao.'
}
$arguments = @('--evidence', $EvidenceDirectory)
if ($PreviewUrl) { $arguments += @('--preview', $PreviewUrl) }
if ($RollbackUrl) { $arguments += @('--rollback', $RollbackUrl) }
Push-Location -LiteralPath $backend
try {
    & $python -m tools.homologacao_v9812 @arguments
    if ($LASTEXITCODE -ne 0) { throw "Homologacao nao aprovada. Consulte $EvidenceDirectory." }
} finally {
    Pop-Location
}
