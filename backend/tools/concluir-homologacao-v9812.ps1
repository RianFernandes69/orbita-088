[CmdletBinding()]
param(
    [string] $PreviewUrl,
    [switch] $ResumeDeploy,
    [string] $RollbackUrl,
    [switch] $RotationAlreadyDone,
    [switch] $RotateOwner,
    [switch] $RotateDatabaseOwner,
    [string] $RetireRuntime,
    [switch] $RotateRuntime,
    [switch] $InspectPrevious,
    [string] $EvidenceDirectory = (Join-Path $env:LOCALAPPDATA 'Orbita088/Homologacao-v9812')
)
$ErrorActionPreference = 'Stop'
$backend = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$python = Join-Path $backend '.venv/Scripts/python.exe'
if (-not (Test-Path -LiteralPath $python)) {
    throw 'Instale as dependencias bloqueadas do backend em backend/.venv antes da homologacao.'
}
$EvidenceDirectory = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($EvidenceDirectory)
$arguments = @('--evidence', $EvidenceDirectory)
if ($InspectPrevious) { $arguments += '--inspect-previous' }
if ($PreviewUrl) { $arguments += @('--preview', $PreviewUrl) }
if ($ResumeDeploy) { $arguments += '--resume-deploy' }
if ($RollbackUrl) { $arguments += @('--rollback', $RollbackUrl) }
if ($RotationAlreadyDone) { $arguments += '--rotation-already-done' }
if ($RotateOwner) { $arguments += '--rotate-owner' }
if ($RotateDatabaseOwner) { $arguments += '--rotate-database-owner' }
if ($RetireRuntime) { $arguments += @('--retire-runtime', $RetireRuntime) }
if ($RotateRuntime) { $arguments += '--rotate-runtime' }

$utf8 = [Text.UTF8Encoding]::new($false)
$start = [Diagnostics.ProcessStartInfo]::new($python, '-u -m tools.homologacao_v9812 --powershell-stdio')
$start.WorkingDirectory = $backend
$start.UseShellExecute = $false
$start.RedirectStandardInput = $true
$start.RedirectStandardOutput = $true
$start.StandardOutputEncoding = $utf8
$start.EnvironmentVariables['PYTHONIOENCODING'] = 'utf-8'
$process = [Diagnostics.Process]::Start($start)
try {
    $writer = [IO.StreamWriter]::new($process.StandardInput.BaseStream, $utf8)
    $writer.AutoFlush = $true
    $writer.WriteLine((ConvertTo-Json -InputObject $arguments -Compress))
    while ($null -ne ($line = $process.StandardOutput.ReadLine())) {
        if (-not $line.StartsWith('ORB_INPUT ', [StringComparison]::Ordinal)) {
            Write-Host $line
            continue
        }
        $prompt = ConvertFrom-Json -InputObject $line.Substring(10)
        if ($prompt.secret -eq $true) {
            $secret = Read-Host -Prompt $prompt.text -AsSecureString
            $buffer = [IntPtr]::Zero
            try {
                $buffer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
                $writer.WriteLine((ConvertTo-Json -InputObject ([Runtime.InteropServices.Marshal]::PtrToStringBSTR($buffer)) -Compress))
            } finally {
                if ($buffer -ne [IntPtr]::Zero) {
                    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($buffer)
                }
                $secret.Dispose()
            }
        } else {
            $value = [string](Read-Host -Prompt $prompt.text)
            $writer.WriteLine((ConvertTo-Json -InputObject $value -Compress))
        }
    }
    $process.WaitForExit()
    if ($process.ExitCode -ne 0) { throw "Homologacao nao aprovada. Consulte o diretorio de evidencias." }
} finally {
    try {
        if (-not $process.HasExited) {
            $process.Kill()
            $process.WaitForExit()
        }
    } finally {
        try {
            if ($null -ne $writer) { $writer.Dispose() }
        } finally {
            $process.Dispose()
        }
    }
}
