# Mission Control V9.8.11 | Diagnóstico remoto autorizado

Referência [dc5463a5f90290a1c94262a0fa8dde3801c52f54](https://github.com/RianFernandes69/orbita-088/tree/dc5463a5f90290a1c94262a0fa8dde3801c52f54). São Paulo, 13/12/2026. Plano de medição sem resultados remotos. Nenhuma alteração de ambiente, schema ou produto é necessária para a análise offline.

## 1. Windows e PowerShell

Abra o PowerShell. Os comandos abaixo baixam apenas os três arquivos do kit para uma pasta local fora do repositório. Use PowerShell normal com Python 3.11 ou superior e o launcher py. Sem dependências externas. Não cole URLs de conexão, cookies, senhas, chaves, tokens de proteção ou credenciais nos comandos. Não use transcrição de terminal. Execute primeiro o bloco de download. Inspecione os dois scripts antes de seguir para os testes.

~~~powershell
$ErrorActionPreference = 'Stop'
$dir = Join-Path $env:LOCALAPPDATA ('MC9811-' + (Get-Date -Format yyyyMMdd-HHmmss))
New-Item -ItemType Directory -Path $dir -ErrorAction Stop | Out-Null
$base = 'https://raw.githubusercontent.com/RianFernandes69/orbita-088/qa/diagnostico-remoto-v9811/tools/diagnostico-remoto'
foreach ($nome in @('mc.py','verificar.py','GUIA.md')) {
    Invoke-WebRequest -UseBasicParsing -Uri "$base/$nome" -OutFile (Join-Path $dir $nome)
}
Set-Location -LiteralPath $dir
Get-FileHash -Algorithm SHA256 .\mc.py,.\verificar.py
~~~

Após a revisão, na mesma janela

~~~powershell
py -3 -V
py -3 -B .\verificar.py
if ($LASTEXITCODE -ne 0) { throw 'Interrompa e confira o kit.' }
New-Item -ItemType Directory -Path .\entrada | Out-Null
Write-Host (Resolve-Path .\entrada)
~~~

O teste usa nove cenários sintéticos, com rede simulada. Data e hora diferentes criam pastas separadas. Mantenha a mesma janela para os comandos seguintes. Para repetir uma análise, escolha outro nome de saída. Não há sobrescrita.

## 2. Autorização e captura

1. Confirme com o responsável o projeto, SHA efetivamente implantado, host, região do projeto Supabase, plano, janela UTC, volume de dados e perfil. A versão na interface sozinha não identifica o commit. Prefira homologação com dados fictícios e mesma topologia. Não altere proteção, variáveis, escala ou amostragem. Sem autorização de rede use apenas arquivos existentes.
2. Para produção, prefira logs já existentes. Login, renovação e até leituras autenticadas podem escrever sessões ou auditoria. O kit não efetua login, chamadas HTTP, refresh, SQL ou replay. Não gere tráfego artificial para obter percentis.
3. No Edge ou Chrome em sessão autorizada já aberta, DevTools → Rede. Limpe a lista após o login. Mantenha cache normal. Observe uma navegação habitual por Visão geral, Pedidos, Produtos e Relatórios, sem salvar alterações. Registre ordem, período selecionado, perfil, navegador, cidade, VPN e horário separadamente. Não capture entrada de senha. Descarte a captura se surgir formulário sensível. Preserve entradas canceladas. Exporte HAR sanitizado para entrada\painel.har em disco local protegido. Não habilite exportação com dados sensíveis. Um HAR sanitizado ainda pode incluir clientes, QR, corpos, consultas e respostas. Não envie a ninguém. Para autenticação use logs existentes ou leia manualmente Timing → Waiting for server response do login sem exportar a requisição.
4. No painel autorizado da Vercel, filtre Runtime Logs pelo deployment e intervalo UTC. Salve apenas eventos JSON da aplicação em entrada\app.jsonl, um objeto por linha, UTF-8. Também aceita uma lista JSON ou um campo message contendo o JSON. Se a interface não disponibilizar exportação, copie só eventos permitidos. Não inclua linhas de texto, SQL ou segredos. Filtre por jornada quando possível. Cada arquivo até 128 MiB. Eventos aceitos em request_completed usam request_id de 32 hexadecimais minúsculos, method, route, status, duration_ms, instance_id, first_api_request e timings. Também lê application_imported, application_configured e application_started. Sem logs utilize só o HAR.
5. Para confirmar região, consulte os dados de execução da Function na invocação correspondente. Relacione o registro de aplicação pelo X-Request-ID e o de plataforma pelo identificador da invocação e contexto dos logs. O ID da plataforma é diferente do UUID da aplicação. Nunca associe apenas por proximidade de horário. Em entrada\funcoes.jsonl inclua uma linha por invocação verificada, no formato fictício abaixo. Use exclusivamente a região de execução observada. Omita cold ou init_ms se a plataforma não os fornecer. Não classifique como quente pela ausência de indicação de cold start.

~~~json
{"request_id":"0123456789abcdef0123456789abcdef","region":"gru1","cold":true,"init_ms":310}
~~~

A região desejada está em backend/vercel.json:15. X-Vercel-Id informa regiões percorridas, inclusive execução quando aplicável. O kit preserva apenas códigos de região como indício. Cache, borda e roteamento podem confundir a leitura. A coluna regiao fica incerta sem confirmação. Confira [cabeçalhos da Vercel](https://vercel.com/docs/headers/response-headers).

## 3. Análise local sem rede

Execute uma ou ambas as opções conforme as evidências disponíveis. O host deve ser apenas o nome DNS do admin, sem https, barra, caminho ou porta. Ele é usado como filtro local. Não é consultado.

~~~powershell
$extras = @()
if (Test-Path .\entrada\funcoes.jsonl) { $extras += @('--funcoes','.\entrada\funcoes.jsonl') }
if (Test-Path .\entrada\app.jsonl) {
    py -3 -B .\mc.py logs --logs .\entrada\app.jsonl @extras --saida .\servidor.json
    if ($LASTEXITCODE -ne 0) { throw 'Verifique o JSONL de eventos.' }
    $extras += @('--logs','.\entrada\app.jsonl')
}
if (Test-Path .\entrada\painel.har) {
    $origem = (Read-Host 'Hostname do painel').Trim().ToLowerInvariant()
    py -3 -B .\mc.py offline --host $origem --har .\entrada\painel.har @extras --saida .\rede.json
    if ($LASTEXITCODE -ne 0) { throw 'Verifique origem, HAR e correlacao.' }
}
Get-ChildItem -File .\servidor.json,.\rede.json -ErrorAction SilentlyContinue | ForEach-Object {
    $r = Get-Content -Raw -Encoding UTF8 $_.FullName | ConvertFrom-Json
    $r.contagens
    $linhas = foreach ($g in $r.resumo) {
        foreach ($m in $g.metricas.PSObject.Properties) {
            [pscustomobject]@{Rota=$g.rota; Fase=$g.fase; Regiao=$g.regiao; Metrica=$m.Name; N=$m.Value.n; P50=$m.Value.p50; P95=$m.Value.p95; Exploratorio=$m.Value.p95_exploratorio}
        }
    }
    $linhas | Export-Csv -NoTypeInformation -Encoding UTF8 -UseCulture -Path ($_.BaseName + '.csv') -NoClobber
    $linhas | Where-Object { $_.Metrica -in @('ttfb_ms','servidor_ms','db_connect_ms','auth_ms') } | Format-Table -AutoSize
}
~~~

Se a captura e os logs cobrem o mesmo tráfego, não some os relatórios. Os IDs, nomes reais de host, corpos, URLs e parâmetros não são exportados. Revise os agregados antes de compartilhar. Descarte insumos de acordo com a política aprovada. Não armazene originais no Git, OneDrive ou tickets.

## 4. TLS PostgreSQL opcional e separado

Somente após autorização explícita de uma conexão de diagnóstico ao endpoint indicado. Sem autorização, pule esta seção. Uma negociação pode aparecer nos logs do provedor como conexão encerrada antes do login. Não use loops. Omitir a CA só é apropriado se a cadeia estiver no repositório de confiança do sistema.

~~~powershell
$ca = @()
if (Test-Path .\entrada\ca-oficial.pem) { $ca = @('--ca','.\entrada\ca-oficial.pem') }
py -3 -B .\mc.py tls --autorizado @ca --saida .\tls.json
if ($LASTEXITCODE -ne 0) { throw 'Confira o endpoint, IPv6, DNS e a CA oficial. Mantenha a validacao TLS.' }
Get-Content -Raw .\tls.json
~~~

Digite apenas o hostname de Connect no Supabase. Aceita Session Pooler aws-N-sa-east-1.pooler.supabase.com ou db.<referência de 20 caracteres>.supabase.co na porta 5432. Para conexão direta, confira a região no painel e disponibilidade de IPv6. Primeiro endereço DNS apenas, sem fallback. Use somente a CA pública oficial verificada para o endpoint. O programa envia SSLRequest, valida cadeia e hostname, mede DNS, TCP, espera de SSLRequest e handshake TLS e fecha antes do StartupMessage. Não autentica, não abre sessão SQL e não mede o trecho Vercel → banco. A CA privada ou senha nunca é necessária aqui.

Abertura autenticada da aplicação é medida por db_connect_ms nos logs da V9.8.11. Inclui conexão do driver e negociação, possivelmente com o pooler. Não comprova criação de um backend novo dentro do Postgres. Sem telemetria do provedor não há isolamento de TLS no trecho Function → Supabase. Não subtraia o tempo do Windows desse valor.

## 5. Leitura técnica e decisão

- Em backend/app/core/config.py:36 a amostragem padrão é zero. backend/app/core/http.py:55–99 emite duração geral e X-Request-ID. Com amostragem ativa, a primeira chamada de API é sempre incluída. Para as demais a fração é probabilística. Sem dados internos não estime conexão ou SQL. Não altere a configuração durante a coleta.
- fria e quente dependem de confirmação de plataforma. primeira_api e api_subsequente são sinais do processo. Uma página pode ter iniciado a Function antes da primeira API. Importação, configuração e lifespan podem se sobrepor ou ocorrer em momentos distintos (backend/app/main.py:46–48,118–132). Nunca some essas durações. Compare a mesma rota e região sob cada fase ao longo do uso natural.
- P50/P95 usam posto superior ceil(p × N) por rota, região, fase e métrica, só respostas 2xx sem cache detectado. A linha todas contém as demais fases. Não some grupos. Menos de 20 observações é exploratório, com P95 geralmente igual ao máximo. Prefira 100 ou mais observações naturais por grupo e relate N. Ausência não significa zero. Erros e cancelamentos ficam nas contagens. Não tire a média de percentis.
- HAR em ms. wait_ms é a espera depois do envio. ttfb_ms soma bloqueio, DNS, conexão, envio e espera disponíveis. SSL já está em connect e não entra duas vezes. Tempos negativos são indisponíveis ou reutilizados. tcp_estimado_ms desconta SSL. total_ms inclui download. fora_app_estimado_ms é a diferença não negativa entre total e duração ASGI, incluindo intermediários e transferência. Não representa RTT puro. Confira bytes_transferidos, receive_ms, blocked_ms e a cascata do navegador. Requisições paralelas não têm duração aditiva.
- origem_total conta entradas da origem, inclusive estáticos. fora_origem é separado. O modo logs conta apenas as rotas selecionadas. correlacionadas mede pareamentos no HAR. Não use logs sem par para medir a jornada de um único operador. Analise sequências em amostras. Em dc5463a Visão geral e Relatórios podem compartilhar /admin/orders/metrics. Mudanças de período podem cancelar requisições. Verifique parâmetros localmente antes de concluir duplicidade.
- Compare auth_ms e password_verify_ms com servidor_ms para login e sessão. Preserve Argon2 e controles de acesso. Para produtos, pedidos e relatórios compare sql_count, db_query_ms, response_build_ms e bytes. db_checkout_ms inclui espera pelo pool e pode incluir db_connect_ms e pre-ping. Os tempos são acumulados por requisição, não independentes (backend/app/db/performance.py:10–48). Avalie db_connection_opens frente a db_checkouts. Confira o limite efetivo por processo multiplicado pelas instâncias, sem presumir os padrões de tamanho 5 e overflow 10.
- Se somente fria piorar, compare frequência e custo de instância mínima. Se quente também for lenta com alto db_query_ms, priorize consultas e volume. Se checkout dominar, investigue saturação e reutilização. Se o servidor estiver rápido e TTFB alto, compare rede do operador, borda, região e novas conexões. Registre erros, amostragem, cache e tamanho do conjunto de dados em toda decisão.

## 6. Onde manter o FastAPI

Preços públicos em USD consultados em 13/12/2026. Simulações para decisão, sem fatura do estabelecimento. Excluem impostos, câmbio, tráfego, observabilidade, redundância, suporte e plano Supabase. Confira valores e direitos comerciais vigentes antes da contratação.

| Opção | Custo indicativo | Latência e disponibilidade | Manutenção |
|---|---|---|---|
| Vercel Pro em gru1 | US$ 20/mês de base com US$ 20 em crédito de uso elegível. Em gru1, CPU ativa US$ 0,221/h e memória provisionada US$ 0,0183/GB-h. Exemplo de 10 h + 100 GB-h equivale a US$ 4,04 de computação antes de créditos e outras rubricas. | Function pode iniciar sob demanda. Reuso de instância e pool não é garantido. Escala gerenciada. Verificar região efetiva e limites. | Menor mudança operacional. Manter proteção, logs e rollback. |
| Fly.io Machines em gru | Referência de 1 CPU compartilhada e 1 GB em iad custa US$ 6,70/mês. Com multiplicador gru aproximado de 1,615, estimativa US$ 10,82 por máquina contínua ou US$ 21,65 por duas. Confirmar capacidade e cotação. | Processo residente com parada automática desabilitada. Uma máquina é ponto único de falha. Duas reduzem risco de reinício, sujeitas à capacidade local. | Equipe mantém imagem, patches, réplicas, health checks, política de reinício, alertas e rotação. |
| Google Cloud Run em southamerica-east1 | Para faturamento por instância, 1 vCPU + 1 GiB continuamente por 730 h custa 2.628.000 × (tarifa regional por vCPU-s + tarifa regional por GiB-s). Exemplo de sensibilidade a US$ 0,000018 e 0,000002 dá US$ 52,56 antes de franquias. É exemplo de cálculo, não cotação de São Paulo. | Uma instância mínima reduz ociosidade fria. Reciclagem, deploy e escala ainda podem iniciar processos novos. Plataforma regional gerenciada. | Manter imagem, limites de concorrência e escala, IAM e registros. Conferir cobrança por requisição versus instância. |

São Paulo no mesmo município não comprova proximidade de rede entre provedores. Nenhum SLA foi presumido. Manter a Vercel no frontend pode manter também o custo Pro. Migrar apenas a API requer planejar mesma origem ou proxy, cookies, CSRF, TLS e proteção dos previews. Não transferir credenciais de produção para ensaios.

**Decisão sugerida.** Manter a topologia atual até obter P95 por fase e região. Se a abertura e inicialização dominarem, cotar um piloto separado com processo residente e comparar jornadas equivalentes, conexões simultâneas ao pooler, erros, recuperação e custo total. Se dominar a consulta de relatório, uma mudança de provedor por si só tem benefício incerto. Documentar o limite de latência acordado antes de escolher. Não há vencedor medido neste kit.

Fontes oficiais: [Vercel Pro](https://vercel.com/pricing), [Functions por região](https://vercel.com/docs/functions/usage-and-pricing), [Fly preços](https://fly.io/docs/about/pricing/), [Fly regiões](https://fly.io/docs/reference/regions/), [Cloud Run preços](https://cloud.google.com/run/pricing), [instâncias mínimas](https://cloud.google.com/run/docs/configuring/min-instances), [Supabase conexão](https://supabase.com/docs/guides/database/connecting-to-postgres).
