# Catálogo publicado · retomada da V9.6

A fundação local da V9.6 inclui a migração `0006_public_menu`, prévia autenticada, publicação pelo proprietário, histórico e reversão. O PostgreSQL mantém snapshots com campos comerciais permitidos. A publicação compara o digest da prévia para detectar mudanças antes da confirmação. Alterações administrativas ainda não publicadas ficam fora da resposta pública.

A API de leitura está desativada por padrão. `MISSION_CONTROL_PUBLIC_CATALOG_ENABLED` destina-se inicialmente a um ambiente isolado. A leitura usa ETag, cache curto e aplica a vigência das promoções ao consultar cada versão. Imagens associadas a snapshots são mantidas para permitir reversão.

A migração e a publicação, leitura anônima, cache, controle de acesso e reversão passaram em PostgreSQL descartável. A próxima tarefa é conectar o cardápio de homologação à leitura publicada, incluindo adaptação das escolhas do carrinho, último snapshot válido no navegador e revalidação server-side antes de preparar a mensagem do WhatsApp. Também falta adicionar os controles de publicação ao painel e validar o fluxo ponta a ponta. A etapa ainda não está pronta para promover ao staging nem aplicar a migration no Neon.

## Etapas posteriores

V9.7 cobre relatórios e custos. V9.8 cobre avaliações, equipe e configurações. V9.9 cobre segurança, LGPD e otimização. V10.0 consolida a versão candidata. Somente depois de validar a candidata, siga a sequência V10.1 caixa e pagamentos manuais, V10.2 estoque e fichas técnicas, V10.3 cozinha, V10.4 clientes, V10.5 marketing e fidelização e V10.6 fornecedores e compras.

## Reparo do catálogo existente

A exportação pode gravar o UTF-8 diretamente em arquivo, sem passar pelo redirecionamento de texto do PowerShell. Com a conexão já configurada no ambiente, execute a partir da raiz do repositório:

```powershell
$snapshot = Join-Path $env:TEMP 'orbita088-catalogo.json'
node tools/exportar-catalogo.mjs --output $snapshot
Set-Location backend
.\.venv\Scripts\python.exe -m app.repair_catalog $snapshot
```

Confira 45 produtos e seis categorias, investigue eventuais conflitos e confirme o backup antes de repetir o último comando com `--apply`. O reparo corrige somente textos que correspondem a codificações conhecidas do original. Preços, IDs, vínculos e edições manuais são preservados. A saída contém apenas contagens.

Se a Vercel empacotar exclusivamente o backend, fotografias oficiais da lista permitida são servidas pelo endereço público original. Fotografias carregadas no painel continuam no PostgreSQL.
