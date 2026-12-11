param(
    [Parameter(Mandatory)]
    [ValidatePattern('^[a-z]{20}$')]
    [string] $ProjectRef,
    [switch] $Preparar,
    [switch] $Provisionar,
    [string] $Python
)

$ErrorActionPreference = 'Stop'
$backend = Split-Path $PSScriptRoot -Parent
if (!$Python) { $Python = Join-Path $backend '.venv/Scripts/python.exe' }
$interpreter = Get-Command -Name $Python -CommandType Application -ErrorAction SilentlyContinue |
    Select-Object -First 1
if (!$interpreter) { throw 'Python ausente. Prepare backend/.venv ou informe -Python com o caminho do executavel.' }
$Python = $interpreter.Source

function Read-Secret([string] $Prompt) {
    $secret = Read-Host $Prompt -AsSecureString
    try {
        $value = [Net.NetworkCredential]::new('', $secret).Password
        if ([string]::IsNullOrWhiteSpace($value)) { throw 'A URL e obrigatoria.' }
        return $value
    }
    finally { $secret.Dispose() }
}

function Invoke-Stage([string] $Action) {
    $PSNativeCommandUseErrorActionPreference = $false
    & $Python -m tools.supabase_staging $Action --project-ref $ProjectRef
    if ($LASTEXITCODE -ne 0) { throw "Etapa interrompida ($Action)." }
}

if ($Provisionar -and !$Preparar) { throw 'Use -Provisionar junto com -Preparar.' }
$variables = 'ORB_STAGING_ADMIN_URL', 'MISSION_CONTROL_MIGRATION_DATABASE_URL', 'MISSION_CONTROL_DATABASE_URL'
foreach ($name in $variables) {
    if ([Environment]::GetEnvironmentVariable($name)) {
        throw "Use um novo terminal sem a variável $name."
    }
}

Push-Location $backend
try {
    if ($Provisionar) {
        $env:ORB_STAGING_ADMIN_URL = Read-Secret 'URL do admin deste projeto'
        Invoke-Stage 'provision'
        Remove-Item Env:ORB_STAGING_ADMIN_URL
    }
    $env:MISSION_CONTROL_MIGRATION_DATABASE_URL = Read-Secret 'URL do owner deste projeto'
    if ($Preparar) {
        Invoke-Stage 'migrate'
        Invoke-Stage 'grants'
    }
    $env:MISSION_CONTROL_DATABASE_URL = Read-Secret 'URL runtime deste projeto'
    Invoke-Stage 'diagnose'
}
finally {
    foreach ($name in $variables) { Remove-Item "Env:$name" -ErrorAction SilentlyContinue }
    Pop-Location
}
