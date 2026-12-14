[CmdletBinding()]
param(
    [string] $PreviewUrl
)

$ErrorActionPreference = 'Stop'
$branch = 'feature/mission-control-v9.8.9-homologacao'
$artifact = '4ac4b40cb8bbeb392845cb4a9a91bc7a5b1ea9bc'
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../..')).Path
$report = Join-Path $root 'docs/aceite-remoto-v9812.md'

function Assert-PreviewUrl([string] $Value) {
    $uri = $null
    if (-not [Uri]::TryCreate($Value, [UriKind]::Absolute, [ref] $uri) -or
        $uri.Scheme -ne 'https' -or $uri.Port -ne 443 -or $uri.UserInfo -or
        $uri.Query -or $uri.Fragment -or $uri.AbsolutePath -ne '/' -or
        $uri.Host -notmatch '^[a-z0-9-]+\.vercel\.app$') {
        throw 'Informe a URL HTTPS unica do deployment Vercel, sem caminho, parametros ou credenciais.'
    }
    return $uri.GetLeftPart([UriPartial]::Authority)
}

Push-Location -LiteralPath $root
try {
    if ((git branch --show-current) -ne $branch -or (git status --porcelain)) {
        throw 'Use a branch de homologacao com checkout limpo.'
    }
    git merge-base --is-ancestor $artifact HEAD
    if ($LASTEXITCODE -ne 0) { throw 'Artefato aprovado ausente.' }

    Write-Host "Aceites, rotacao, configuracao e rollback: $report"
    if (-not $PreviewUrl) {
        Get-Command vercel -ErrorAction Stop | Out-Null
        vercel whoami
        if ($LASTEXITCODE -ne 0) { throw 'Autentique a CLI da Vercel na conta autorizada.' }

        $scope = Read-Host 'Equipe Vercel autorizada'
        $project = Read-Host 'Projeto administrativo confirmado no painel'
        if ($scope -notmatch '^[a-zA-Z0-9_-]+$' -or $project -notmatch '^[a-zA-Z0-9_-]+$') {
            throw 'Equipe ou projeto invalido.'
        }
        $confirmation = Read-Host 'Com rotacao validada, protecao ativa, gru1, variaveis Preview desta branch ligadas somente ao staging e bloqueios Git preservados, digite PUBLICAR PREVIEW'
        if ($confirmation -cne 'PUBLICAR PREVIEW') { throw 'Pre-condicoes do Preview pendentes.' }

        $checkout = Join-Path ([IO.Path]::GetTempPath()) ('orbita-rc-' + [Guid]::NewGuid())
        git worktree add --detach $checkout $artifact
        if ($LASTEXITCODE -ne 0) { throw 'Falha ao criar checkout isolado.' }
        try {
            Push-Location -LiteralPath $checkout
            try {
                if ((git rev-parse HEAD) -ne $artifact -or (git status --porcelain)) {
                    throw 'Checkout descartavel diferente da RC aprovada.'
                }
                vercel link --scope $scope --project $project --yes
                if ($LASTEXITCODE -ne 0) { throw 'Falha no vinculo com a Vercel.' }
                $deployment = vercel deploy --environment=preview --scope $scope --meta githubDeployment=1 --meta "githubCommitRef=$branch"
                if ($LASTEXITCODE -ne 0) { throw 'Falha no Preview. Consulte o fluxo de redeploy no relatorio.' }
                $PreviewUrl = Assert-PreviewUrl ([string] ($deployment | Select-Object -Last 1))
                Write-Host "Preview publicado: $PreviewUrl"
            } finally {
                Pop-Location
            }
        } finally {
            git worktree remove --force $checkout
            if ($LASTEXITCODE -ne 0) { Write-Warning "Remova o checkout descartavel apos conferir: $checkout" }
        }
    }

    $PreviewUrl = Assert-PreviewUrl $PreviewUrl
    $status = curl.exe --silent --show-error --output NUL --write-out '%{http_code}' --max-time 15 "$PreviewUrl/api/v1/health/ready"
    if ($LASTEXITCODE -ne 0 -or $status -ne '401') {
        throw "Protecao nao comprovada na requisicao anonima (HTTP $status). Confira no painel antes de usar o Preview."
    }
    Write-Host "Requisicao anonima recusada (HTTP 401): $PreviewUrl"
    Write-Host "Confira a origem aprovada, SHA $artifact, gru1 e readiness 200 em sessao autenticada. Complete a matriz no relatorio."
} finally {
    Pop-Location
}
