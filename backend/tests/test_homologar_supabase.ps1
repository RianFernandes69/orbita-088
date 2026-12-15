$ErrorActionPreference = 'Stop'
$python = (Get-Command python -CommandType Application | Select-Object -First 1).Source
$checkout = Split-Path $PSScriptRoot -Parent
$syntaxErrors = $null
$tokens = $null
[System.Management.Automation.Language.Parser]::ParseFile(
    (Join-Path $checkout 'tools/concluir-homologacao-v9812.ps1'), [ref] $tokens, [ref] $syntaxErrors
) | Out-Null
if ($syntaxErrors.Count -gt 0) { throw 'Erro de sintaxe no orquestrador de homologacao.' }
$temp = Join-Path ([IO.Path]::GetTempPath()) ('Orbita QA ' + [guid]::NewGuid())
$tools = Join-Path $temp 'tools'
$log = Join-Path $temp 'etapas.txt'
New-Item -ItemType Directory -Path $tools | Out-Null
$wrapper = Join-Path $tools 'homologar-supabase.ps1'
Copy-Item (Join-Path $checkout 'tools/homologar-supabase.ps1') $wrapper
$env:ORB_TEST_LOG = $log
@'
import os
from pathlib import Path
import sys

action, flag, reference = sys.argv[1:]
assert flag == '--project-ref' and reference == 'abcdefghijklmnopqrst'
expected = {
    'provision': {'ORB_STAGING_ADMIN_URL'},
    'migrate': {'MISSION_CONTROL_MIGRATION_DATABASE_URL'},
    'grants': {'MISSION_CONTROL_MIGRATION_DATABASE_URL'},
    'diagnose': {'MISSION_CONTROL_MIGRATION_DATABASE_URL', 'MISSION_CONTROL_DATABASE_URL'},
}
variables = set.union(*expected.values())
assert {key for key in variables if key in os.environ} == expected[action]
assert all(os.environ[key] == 'fixture' for key in expected[action])
with Path(os.environ['ORB_TEST_LOG']).open('a', encoding='utf-8') as log:
    log.write(action + '\n')
sys.exit(7 if action == os.environ.get('ORB_TEST_FAIL') else 0)
'@ | Set-Content -Path (Join-Path $tools 'supabase_staging.py') -Encoding UTF8

function Read-Host {
    param([string] $Prompt, [switch] $AsSecureString)
    if (!$AsSecureString) { throw 'Prompt sem entrada protegida.' }
    if ($env:ORB_TEST_BLANK) { return [Security.SecureString]::new() }
    ConvertTo-SecureString 'fixture' -AsPlainText -Force
}

function Assert-Cleanup {
    foreach ($name in 'ORB_STAGING_ADMIN_URL', 'MISSION_CONTROL_MIGRATION_DATABASE_URL', 'MISSION_CONTROL_DATABASE_URL') {
        if ([Environment]::GetEnvironmentVariable($name)) { throw "Variavel residual $name." }
    }
    if ((Get-Location).Path -ne $checkout) { throw 'Diretorio de trabalho residual.' }
}

Push-Location $checkout
try {
    & $wrapper -ProjectRef 'abcdefghijklmnopqrst' -Preparar -Provisionar -Python $python
    if (((Get-Content $log) -join ',') -ne 'provision,migrate,grants,diagnose') { throw 'Ordem incorreta.' }
    Assert-Cleanup
    Clear-Content $log
    $env:ORB_TEST_FAIL = 'migrate'
    try {
        & $wrapper -ProjectRef 'abcdefghijklmnopqrst' -Preparar -Python $python
        throw 'Falha nativa ignorada.'
    }
    catch {
        if ($_.Exception.Message -notlike 'Etapa interrompida*') { throw }
    }
    if (((Get-Content $log) -join ',') -ne 'migrate') { throw 'Fluxo prosseguiu depois da falha.' }
    Assert-Cleanup
    Clear-Content $log
    $env:ORB_TEST_BLANK = '1'
    try {
        & $wrapper -ProjectRef 'abcdefghijklmnopqrst' -Python $python
        throw 'Entrada vazia aceita.'
    }
    catch {
        if ($_.Exception.Message -ne 'A URL e obrigatoria.') { throw }
    }
    if ((Get-Item $log).Length -ne 0) { throw 'Entrada vazia iniciou Python.' }
    Assert-Cleanup
}
finally {
    Pop-Location
    Remove-Item Env:ORB_TEST_LOG, Env:ORB_TEST_FAIL, Env:ORB_TEST_BLANK -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $temp -Recurse -Force
}

$bridge = Join-Path ([IO.Path]::GetTempPath()) ('Orbita Bridge ' + [guid]::NewGuid())
try {
    $bridgeTools = Join-Path $bridge 'tools'
    New-Item -ItemType Directory -Path $bridgeTools | Out-Null
    & $python -m venv --without-pip (Join-Path $bridge '.venv')
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao preparar Python de teste.' }
    Copy-Item (Join-Path $checkout 'tools/concluir-homologacao-v9812.ps1') $bridgeTools
@'
import json
import sys

assert sys.argv[1:] == ["--powershell-stdio"]
args = json.loads(sys.stdin.readline().lstrip("\ufeff"))
assert args[0] == "--evidence" and args[1].endswith("estado QA")
assert args[2:] == ["--rotation-already-done"]
print('ORB_INPUT {"text":"confirmacao","secret":false}', flush=True)
assert json.loads(sys.stdin.readline()) == "confirmado"
print('ORB_INPUT {"text":"opcional","secret":false}', flush=True)
assert json.loads(sys.stdin.readline()) == ""
print('ORB_INPUT {"text":"credencial","secret":true}', flush=True)
assert json.loads(sys.stdin.readline()) == "  " + chr(231) + "+%#'\\@  "
assert len(sys.argv) == 2
'@ | Set-Content -Path (Join-Path $bridgeTools 'homologacao_v9812.py') -Encoding UTF8

    function Read-Host {
        param([string] $Prompt, [switch] $AsSecureString)
        if ($Prompt -eq 'confirmacao' -and !$AsSecureString) { return 'confirmado' }
        if ($Prompt -eq 'opcional' -and !$AsSecureString) { return $null }
        if ($Prompt -ne 'credencial' -or !$AsSecureString) { throw 'Canal de entrada incorreto.' }
        return ConvertTo-SecureString ("  " + [char]231 + "+%#'\@  ") -AsPlainText -Force
    }
    & (Join-Path $bridgeTools 'concluir-homologacao-v9812.ps1') -RotationAlreadyDone -EvidenceDirectory (Join-Path $bridge 'estado QA')
} finally {
    Remove-Item -LiteralPath $bridge -Recurse -Force -ErrorAction SilentlyContinue
}

exit 0
