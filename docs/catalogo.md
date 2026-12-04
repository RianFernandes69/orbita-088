# Catálogo administrativo · Mission Control V9.3

## Operação

No painel, abra **Produtos** com uma conta OWNER. A listagem pesquisa nomes e descrições, filtra por categoria e disponibilidade e ordena por nome, preço ou categoria. Os indicadores contam todo o catálogo. A paginação mostra a contagem filtrada.

Produtos reúnem nome, descrição, categoria, preço base, imagem, ordem, disponibilidade e grupos de variações ou adicionais. Em **Gerenciar categorias**, o proprietário consulta a quantidade de produtos associados, ajusta a ordem, altera a categoria e configura grupos compartilhados. A ordem de exibição e os limites dos grupos usam controles inteiros com botões de menos e mais. Os campos de ativação do editor usam switches. Desativar uma categoria torna seus produtos indisponíveis enquanto ela permanecer inativa. O estado individual é preservado.

O editor formata preço base e acréscimos como BRL. Ao digitar, os dígitos entram da direita para a esquerda na escala monetária, começando pelos centavos. Colar um valor completo como `R$ 1.234,56`, `1234,56` ou `1234.56` substitui o conteúdo do campo. A máscara rejeita sinais negativos, texto, notação científica e entradas acima de `R$ 99.999,99`. A API valida separadamente os inteiros em centavos de `0` a `9.999.999` nos dois campos. Os contratos e as migrations permanecem iguais.

Preços e acréscimos são inteiros em centavos. A importação usa o menor preço real das opções como base e guarda a diferença de cada variante como acréscimo. Por exemplo, um preço base de 1.000 centavos com acréscimo de 250 resulta em 1.250 centavos. Grupos definem tipo, disponibilidade e limites mínimo e máximo. Um mínimo maior que zero torna a seleção obrigatória. O painel valida o cadastro dessas regras. A aplicação delas na compra pertence à integração comercial futura.

## API

Rotas relativas a `/api/v1/admin/catalog`. Todas exigem sessão OWNER. Mutações exigem o cabeçalho `X-Mission-Control: 1` e uma origem autorizada.

| Método | Caminho                       | Resultado                                                                                 |
| ------ | ----------------------------- | ----------------------------------------------------------------------------------------- |
| GET    | `/products`                   | Lista e contagens. Aceita `q`, `category_id`, `availability`, `sort`, `limit` e `offset`. |
| GET    | `/products/{id}`              | Detalha produto, categoria, grupos e revisão.                                             |
| POST   | `/products`                   | Cria um produto.                                                                          |
| PATCH  | `/products/{id}`              | Atualiza os campos editáveis com a revisão esperada.                                      |
| PATCH  | `/products/{id}/availability` | Recebe `active` e `revision`.                                                             |
| GET    | `/categories`                 | Lista categorias, ordem, status, grupos e quantidade de produtos.                         |
| POST   | `/categories`                 | Cria uma categoria.                                                                       |
| PATCH  | `/categories/{id}`            | Edita categoria, ordem, estado e grupos com a revisão esperada.                           |
| GET    | `/images/{caminho}`           | Entrega uma imagem permitida já existente no checkout.                                    |

`availability` aceita `all`, `available` e `unavailable`. `sort` aceita `name`, `price` e `category`. A API retorna 401 sem sessão, 403 sem permissão ou com origem inválida, 404 para registro ausente, 409 para conflitos de revisão ou unicidade, 413 para corpo acima de 16 KiB e 422 para dados inválidos. O erro inclui identificador de requisição. O OpenAPI local detalha os schemas quando habilitado.

## Banco e migração

A revisão `0003_catalog` cria `catalog_categories` e `catalog_products`, com chave estrangeira restrita, valores em centavos e controle otimista de revisão. As opções e os grupos são mantidos em JSONB como parte da categoria ou do produto, com validação Pydantic. A auditoria registra o identificador do recurso de catálogo, a ação, o responsável e o identificador da requisição. A importação por CLI registra o evento sem atribuir um usuário de navegador.

A API oferece desativação e preserva IDs. A reversão é bloqueada se houver dados de catálogo ou auditoria associada. Teste o downgrade apenas em banco descartável vazio. Antes de integrar pedidos, defina snapshots imutáveis de nome, opção, quantidade e preço em cada linha comercial. O catálogo atual pode variar com o tempo.

## Importar os produtos existentes

A migration cria tabelas vazias. O importador explícito usa `js/produtos.js` como fonte, mantém IDs de origem e recusa catálogos já preenchidos. Os adicionais compartilhados ficam associados à categoria. O site público continua lendo diretamente o catálogo existente.

No PowerShell, a partir da raiz, após configurar o ambiente Python e migrar um banco local de desenvolvimento:

```powershell
$snapshot = Join-Path ([System.IO.Path]::GetTempPath()) 'orbita088-catalogo.json'
node tools/exportar-catalogo.mjs | Set-Content -Encoding utf8 $snapshot
Set-Location backend
.\.venv\Scripts\python.exe -m app.import_catalog $snapshot
```

O exportador exige Node.js 24. No Linux, redirecione a saída do exportador para um arquivo temporário e execute `.venv/bin/python -m app.import_catalog` em `backend/`. As imagens devem vir de `images/categorias`, `images/produtos` ou `images/v811`. A API valida extensão, arquivo existente e confinamento de caminho. O Compose monta `images/` em modo somente leitura. Upload, conversão e armazenamento de fotos aguardam uma etapa própria.

## Próximas subetapas

Promoções e combos seguem pendentes. A implementação deve vincular seus componentes a IDs existentes, validar vigência e preços em centavos, manter disponibilidade independente e capturar os valores efetivamente cobrados em pedidos. A publicação de alterações no site público exige uma etapa separada, com homologação dos produtos, regras de horário, sincronização de ativos e validação no servidor.

## Validação desta etapa

No ambiente Cloud, passaram 29 testes Python com PostgreSQL real, 7 testes de navegador do painel e os 40 testes do site público. Os cenários cobrem permissões, gravação, preços, variações, revisões concorrentes, recuperação após falha da API, responsividade e máscara BRL com digitação, colagem, edição, exclusão e limites. O downgrade passou em banco vazio e foi recusado após importar 45 produtos de seis categorias. O esquema final passou em `alembic check`. O procedimento PowerShell foi documentado para reprodução local.
