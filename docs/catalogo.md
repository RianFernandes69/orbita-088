# Catálogo administrativo · Mission Control V9.4

## Operação

No painel, abra **Produtos** com uma conta OWNER. A listagem pesquisa nomes e descrições, filtra por categoria e disponibilidade e ordena por nome, preço ou categoria. Os indicadores contam todo o catálogo. A paginação mostra a contagem filtrada.

Produtos reúnem nome, descrição, categoria, preço base, imagem, ordem, disponibilidade e grupos de variações ou adicionais. Na aba **Categorias**, o proprietário consulta a quantidade de produtos associados, ajusta a ordem, altera a categoria e configura grupos compartilhados. A ordem de exibição e os limites dos grupos usam controles inteiros com botões de menos e mais. Os campos de ativação do editor usam switches. Desativar uma categoria torna seus produtos indisponíveis enquanto ela permanecer inativa. O estado individual é preservado.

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
| GET    | `/images/{caminho}`           | Entrega uma imagem do projeto ou da biblioteca privada.                                   |

`availability` aceita `all`, `available` e `unavailable`. `sort` aceita `name`, `price` e `category`. A API retorna 401 sem sessão, 403 sem permissão ou com origem inválida, 404 para registro ausente, 409 para conflitos de revisão ou unicidade, 413 para corpo acima de 16 KiB e 422 para dados inválidos. O erro inclui identificador de requisição. O OpenAPI local detalha os schemas quando habilitado.

## Banco e migração

A revisão `0003_catalog` cria `catalog_categories` e `catalog_products`, com chave estrangeira restrita, valores em centavos e controle otimista de revisão. As opções e os grupos são mantidos em JSONB como parte da categoria ou do produto, com validação Pydantic. A auditoria registra o identificador do recurso de catálogo, a ação, o responsável e o identificador da requisição. A importação por CLI registra o evento sem atribuir um usuário de navegador.

A API oferece desativação e preserva IDs. A reversão é bloqueada se houver dados de catálogo ou auditoria associada. Teste o downgrade apenas em banco descartável vazio. Antes de integrar pedidos, defina snapshots imutáveis de nome, opção, quantidade e preço em cada linha comercial. O catálogo atual pode variar com o tempo.

## Importar os produtos existentes

A migration cria tabelas vazias. O importador explícito usa `js/produtos.js` como fonte, preserva registros existentes e adiciona somente os itens ausentes. Reconhece produtos pelo ID de origem ou pelo nome na mesma categoria. Uma segunda execução sobre o mesmo catálogo não cria novos registros. Os adicionais compartilhados ficam associados à categoria. O site público continua lendo diretamente o catálogo existente.

No PowerShell, a partir da raiz, após configurar o ambiente Python e migrar um banco local de desenvolvimento:

```powershell
$snapshot = Join-Path ([System.IO.Path]::GetTempPath()) 'orbita088-catalogo.json'
node tools/exportar-catalogo.mjs | Set-Content -Encoding utf8 $snapshot
Set-Location backend
.\.venv\Scripts\python.exe -m app.import_catalog $snapshot
```

O exportador exige Node.js 24. No Linux, redirecione a saída do exportador para um arquivo temporário e execute `.venv/bin/python -m app.import_catalog` em `backend/`. As imagens devem vir de `images/categorias`, `images/produtos` ou `images/v811`. A API valida extensão, arquivo existente e confinamento de caminho. O Compose monta `images/` em modo somente leitura. Produtos ativos de categorias ativas ficam disponíveis em Pedidos após a importação. Seus adicionais e variações seguem os grupos ativos do produto e da categoria. Para liberar o snapshot público em homologação, entre como OWNER e use Produtos → Publicação. Para Neon, use o checkout da versão publicada e configure previamente `MISSION_CONTROL_DATABASE_URL` via ambiente seguro. A importação não executa migrations nem altera contas e sessões.

## Próximas subetapas

O módulo de pedidos manuais registra snapshots dos componentes, variações, preços e descontos no momento do cadastro. [Regras de pedidos](pedidos.md) A publicação de alterações no site público exige uma etapa separada, com homologação dos produtos, regras de horário, sincronização de ativos e validação no servidor.

## Validação desta etapa

No ambiente Cloud, passaram 29 testes Python com PostgreSQL real, 7 testes de navegador do painel e os 40 testes do site público. Os cenários cobrem permissões, gravação, preços, variações, revisões concorrentes, recuperação após falha da API, responsividade e máscara BRL com digitação, colagem, edição, exclusão e limites. O downgrade passou em banco vazio e foi recusado após importar 45 produtos de seis categorias. O esquema final passou em `alembic check`. O procedimento PowerShell foi documentado para reprodução local.

## Promoções, combos e imagens

As rotas a seguir são relativas a `/api/v1/admin/catalog` e exigem sessão de proprietário.

- `GET /offers/promotions` e `GET /offers/combos` listam registros com `q`, `status`, `sort`, `limit` e `offset`.
- `POST /offers/promotions` e `POST /offers/combos` cadastram. `PATCH /offers/{tipo}/{id}` edita com `revision`.
- `POST /offers/{tipo}/{id}/archive` arquiva com `revision`. Promoções só podem ser arquivadas após o fim da vigência.
- `POST /offers/promotions/preview` e `POST /offers/combos/preview` simulam o preço sem gravar. `GET /products/{id}/promotion` consulta a melhor oferta vigente.
- `GET /library` pesquisa imagens da biblioteca ou dos arquivos do projeto. `POST /library?name=...` aceita o binário bruto. `DELETE /library/{id}` remove um upload desassociado. `GET /library/usage/{asset}` consulta o uso. `GET /images/{asset}` serve o conteúdo ao proprietário autenticado.

Promoções aceitam início imediato ou agendado, alvos por produto ou categoria e três tipos de desconto. Datas do formulário são interpretadas em `America/Fortaleza` e gravadas em UTC. O preço percentual é arredondado ao centavo mais próximo. Desconto fixo tem piso zero, e um preço promocional acima do preço base preserva o valor mais baixo. Se duas ofertas coincidirem, prevalece o menor preço final, depois o início mais antigo e, no último empate, o UUID. Não há acúmulo de descontos.

Cada grupo do combo exige a escolha de uma alternativa. As alternativas podem indicar uma variação do produto ou o preço base. Componentes são produtos do catálogo, o que impede ciclos entre combos. Se um produto fixo ficar indisponível ou um grupo perder todas as alternativas disponíveis, o combo se torna indisponível nas consultas. A comparação com o preço separado usa o intervalo de preços das opções elegíveis. O preço do combo permanece fixo, e a economia pode ser negativa. As ofertas e os combos ainda não alimentam o cardápio público.

### Armazenamento e migração

O upload aceita JPEG, PNG e WebP estáticos de até 8 MiB, 24 megapixels e 8192 px no maior lado. O servidor inspeciona o formato real, decodifica o conteúdo, normaliza a orientação, reduz até 1920 px em cada lado e gera WebP preservando transparência. Metadados, incluindo EXIF, são descartados. O identificador do arquivo é um UUID e o hash do WebP evita duplicatas. Uploads em uso não podem ser removidos, inclusive quando vinculados a combos arquivados.

A revisão `0004_merchandising` cria `catalog_images`, `catalog_offers` e `catalog_offer_targets`. Os bytes vivem no PostgreSQL e integram seus backups. A interface `ImageStorage` é o ponto de extensão para armazenamento de objetos, ainda não configurado. A V9.4 não inclui quotas de uso, CDN pública ou política de retenção. O downgrade on-line recusa tabelas V9.4 com registros. Para desenvolvimento, use um banco descartável e execute `python -m alembic upgrade head` no diretório `backend`.

### Validação da V9.4

No ambiente local, passaram 32 testes Python com PostgreSQL, oito testes de navegador do Mission Control e as suítes do site público com 13 testes unitários e 45 de navegador. A migração foi aplicada e revertida em um banco descartável vazio, reaplicada e conferida com `alembic check`. A prévia usa outro banco descartável e contas próprias de proprietário e funcionário.

Os acordeões administrativos mostram a quantidade de itens do resultado filtrado e seu estado de disponibilidade. A lista continua usando as ações atuais de edição, ordenação e publicação.
