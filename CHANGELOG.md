# Histórico de versões

## Órbita · Carrinho salvo e horário da loja

- Ao abrir um cardápio atualizado, o carrinho aplica o preço vigente às linhas sem personalização que continuam disponíveis. Combos e escolhas que precisam ser conferidos devem ser adicionados novamente.
- Se o horário encerrar antes de registrar o pedido, o checkout informa o fechamento e a reabertura às 18h no horário de Tianguá.

## Órbita e Mission Control · Atendimento simultâneo

- Amplia o limite por IP para pedidos diretos e consultas de endereço, preservando os limites globais.
- Mantém um único botão de fechar nos detalhes do pedido.

## Órbita · Endereços de entrega

- O pedido direto confere rua e bairro em Tianguá pela base postal, sem exigir CEP.

## Mission Control · Acessos extras por funcionário

- A edição de contas organiza os acessos do cardápio e mantém as ações visíveis durante a rolagem.

- O proprietário pode liberar preços base, promoções, disponibilidade e publicação/restauração individualmente. Alterações revogam as sessões da conta e ficam no histórico. Migração `0021_delegated_permissions`.

## Homologação pública · Pedidos do Órbita

- Integra o cardápio e a fila do painel com a revisão 0020. [Guia de homologação](docs/pedidos-diretos-homologacao.md)

## Segurança da conta

- Autenticação opcional em duas etapas com TOTP, QR Code e oito códigos de recuperação de uso único.
- Nome exibido em Minha conta e ação para encerrar as outras sessões.
- A revisão `0019_user_mfa` preserva as contas existentes e armazena os fatores em uma tabela dedicada.

## Gerenciamento de equipe

- Perfil Gerente para catálogo, promoções, moderação e contas operacionais, com publicação, finanças e configurações críticas reservadas ao proprietário.
- Convites com nome e nível de acesso, preservação dos convites existentes, filtros por perfil e opção de compartilhar o link.

## Homologação técnica · Cardápio V8.12.14 e Mission Control V9.8.12

- Registra a validação do commit `ec8be8d` em homologação, com a revisão `0017_employee_deletion` no staging.
- Consolida o [roteiro de apresentação e as evidências](docs/homologacao-final.md). O aceite comercial e a entrada em produção aguardam o proprietário.

- Libera a consulta de Avaliações para funcionários e mantém respostas e moderação exclusivas dos proprietários.

- Exibe a ação de limpar em Avaliações apenas quando há busca, filtros ou uma data para remover.

- Adiciona um calendário integrado aos filtros de data de Avaliações, com navegação por teclado e atalhos de data.

- Permite excluir proprietários inativos, com confirmação e preservação dos vínculos históricos.

- Redesenha Avaliações com um estado vazio compacto, distribuição por estrelas e composição da satisfação.

- Compacta o histórico de convites e recolhe os filtros avançados do registro de atividades.

- Adiciona busca por nome ou e-mail e filtro de situação nas contas administrativas. A tela abre com as contas ativas.

## QA · Avaliações e Equipe

- Compacta a distribuição de notas e mostra a proporção de avaliações por resultado.
- Destaca a confirmação do convite e o botão de entrada no Mission Control.
- Adiciona exclusão de funcionários por proprietários, com encerramento das sessões e preservação dos vínculos históricos.

## QA · Mission Control · Avaliações

- Simplifica a busca com barra compacta, filtros de data, nota e situação expansíveis e contador de critérios selecionados.

- Reorganiza filtros, indicadores, distribuição de notas e histórico em painéis responsivos. Mantém métricas sem dados explícitas e preserva moderação, respostas e filtros existentes.

## QA · Recuperação 0013 → 0016

- Adiciona procedimento local Windows de backup, restore isolado e upgrade do destino, com pausa condicionada, restauração das roles e resultado protegido. Nenhuma migration remota é aplicada pelo procedimento.
- Verifica a credencial da leitora antes da pausa, permite recuperação específica mediante confirmação e apresenta diagnósticos sanitizados por etapa.

- Adiciona migração transacional exclusiva do staging: confere o manifesto aprovado sob bloqueio, aplica Alembic até `0016`, valida grants da runtime sucessora e preserva NOLOGIN da leitora.

- Corrige o `SET ROLE` do staging Supabase mediante alteração exclusivamente transacional da membership, restaurada antes do commit e conferida novamente ao concluir.

- Adiciona publicação manual do Preview protegido da branch final, com verificação TLS da runtime sucessora e sem alterar aliases, credenciais ou variáveis persistentes.

- Recupera a credencial do runtime sucessor pelo cofre Windows e permite, somente com confirmação, redefinir a senha exclusiva do staging antes de validar e publicar o Preview.

## Candidata QA · Convites de funcionários

- Adiciona emissão, aceitação de uso único, expiração, revogação e listagem dos convites EMPLOYEE na Equipe. Migration `0016_employee_invitations`, sem alterações ao Cardápio ou à produção.

## V9.8.12 · Segurança da retomada

- [Operação final V9.8.12](docs/operacao-final-v9812.md) · Conferência offline com `-InspectPrevious`, bloqueio de terceira RUNTIME e aceite WhatsApp vinculado ao SHA integral da RC.

## V9.8.12 · Checkout WhatsApp

- Prioriza o rascunho comercial, preserva instruções reconhecidas e impede links vazios ou extensos. A RC b3229e2 exige novo aceite do Preview e dos quatro clientes WhatsApp.

## V9.8.12 · Retomada da homologação

- Documenta a reconciliação do checkpoint e os critérios de liberação no [relatório técnico](docs/retomada-v9812.md).

## V9.8.12 + V8.12.14 · Prova da sessão RUNTIME

- Correlaciona um login de prova com a role sucessora no PostgreSQL e reutiliza o deployment registrado. No Windows, o pacote da RC sai do arquivo Git verificado.

## V9.8.12 + V8.12.14 · Sucessora da RUNTIME

- Automatiza a criação da role de privilégios mínimos, o Preview protegido em São Paulo, os testes da sucessora, a transferência do alias e a revogação autorizada da runtime anterior.

## V9.8.12 + V8.12.14 · Estabilização do pooler na rotação

- Aguarda a drenagem do Supavisor por tempo limitado, reaproveita a comprovação do Preview e elimina o login com a senha antiga do OWNER antes da troca.

## V9.8.12 + V8.12.14 · Sessões residuais na rotação

- Identifica e drena conexões ociosas do Supavisor mediante autorização. Mantém a verificação de zero sessões na rotação OWNER e na revogação runtime.

## V9.8.12 + V8.12.14 · Finalização da homologação

- Reconcilia a suíte, o checkpoint e o relatório, aceita respostas opcionais vazias no Windows e valida a rotação de credenciais no Preview protegido.

## V9.8.12 + V8.12.14 · Contas temporárias de QA

- Provisiona OWNER e EMPLOYEE no staging, usa Argon2id e encerra as contas e sessões após a suíte. O checkpoint recupera tentativas interrompidas.

## V9.8.12 + V8.12.14 · Proteção efetiva do Preview

- Distingue desafios de Vercel Authentication de erros e redirecionamentos genéricos, preserva o deployment reconciliado e exige readiness autenticado nos dois domínios antes da suíte.

## V9.8.12 + V8.12.14 · Recuperação do Preview no Windows

- Antecipa as verificações locais, identifica falhas Git sem registrar argumentos e confere o conteúdo da RC por arquivo, inclusive na alternativa com `git archive`.
- Preserva tentativas interrompidas, reconcilia a Vercel antes da publicação e reaproveita aprovações registradas no mesmo ensaio.
- Adiciona regressões de interrupção, bloqueio de arquivo, falta de espaço e divergência de deployments.

## V9.8.12 + V8.12.14 · Evidências de retomada

- Registra a saúde do staging, a conferência do pacote da RC e as verificações remotas que aguardam a retomada na estação autorizada.

## V9.8.12 + V8.12.14 · Variáveis protegidas do Preview

- Identifica variáveis protegidas pelo nome e oferece validação do runtime do staging com configuração exclusiva do deployment Preview e retomada pelo checkpoint.

## V9.8.12 + V8.12.14 · Retomada pós-rotação

- Corrige a entrada protegida no Windows, valida a credencial administrativa via Psycopg direto e diferencia falhas de autenticação, DNS, TLS e timeout. Preserva o aceite da troca no checkpoint.

## V9.8.12 + V8.12.14 · Orquestração de homologação

- Adiciona inventário administrativo, checkpoints, verificação da Vercel, testes remotos, arquivamento de pedidos de QA e relatório GO/NO-GO para a RC existente. [Orquestrador](docs/aceite-remoto-v9812.md#orquestrador-de-homologação)

## V9.8.12 + V8.12.14 · Retomada da homologação

- Registra a evidência administrativa do staging, confirma a CI da RC e fixa o SHA no procedimento local de publicação e verificação anônima do Preview protegido. [Relatório](docs/aceite-remoto-v9812.md#fechamento-técnico-e-retomada)

## V9.8.12 + V8.12.14 · Release Candidate

- Registra o ensaio de restauração aprovado em 20,11 s e a desativação confirmada da role de backup. [Aceite remoto](docs/aceite-remoto-v9812.md)

- Permite retomar o ensaio Windows a partir de backup verificado e encerrar a role temporária após o aceite. A RC da aplicação permanece intacta.

- Documenta a codificação local das URLs, o ensaio de restauração isolado e o diagnóstico pendente de staging. [Roteiro Windows](docs/ensaio-restore-v9812.md)

- Consolida o roteiro de homologação protegida e rollback, revoga o acesso temporário do Cloud e registra as evidências pendentes dos provedores. [Release Candidate](docs/release-candidate-v9812.md)

## V9.8.12 + V8.12.14 · Fechamento de homologação

- Integra o WA-01 e preenche o resumo comercial. Mantém dados de atendimento e texto livre fora da URL.
- Corrige leitura e submissão de avaliações no Preview protegido, inclusive sem `AbortSignal.timeout`.
- Amplia os gatilhos do pacote de homologação e a cobertura Playwright com API e PostgreSQL.
- Registra as evidências locais e os critérios de aceite remoto.

## V8.12.13 · Preenchimento do pedido no WhatsApp

- O checkout preenche a mensagem com o pedido e um código WEB estável enquanto a preparação estiver vigente.
- Mantém a cópia integral como alternativa para pedidos extensos, falha de abertura ou cliente sem preenchimento.
- Atualiza o aviso de compartilhamento e mantém a cotação obrigatória em homologação.

## V9.8.11 · Refinamento visual e desempenho administrativo

- Refina o cartão de login e centraliza a versão exibida com a da API.
- Ajusta os gráficos, rankings e scrollbars do painel nos dois temas.
- Aplica trilho temático ao seletor dos gráficos e mantém o conteúdo dos cards dentro da largura disponível.
- Reutiliza consultas em andamento entre Visão geral e Relatórios e cancela consultas de períodos substituídos.

[Comparações e medições](docs/refinamento-v9811.md)

## V9.8.11 + V8.12.13 · Integração do cardápio

- Incorpora o refinamento do cardápio independente, incluindo recomendação responsiva e a correção de horário do Fluxo V13.
- Usa produtos e combos publicados na recomendação de homologação e cota as opções selecionadas antes do checkout.
- Mantém avaliações públicas, checkout pelo WhatsApp e registro manual no Mission Control.
- Exercita a cotação e os bloqueios de indisponibilidade com FastAPI e PostgreSQL na CI.

- Corrige leitura e cotação do catálogo em Preview protegido e em navegadores sem `AbortSignal.timeout`.

## V9.8.11 · Pedidos administrativos

- Exige referência compartilhada por venda e confirmação explícita de entrega gratuita. Mantém idempotência, valores históricos e perfis.
- Consulte [operação de pedidos](docs/pedidos.md) e [pendências comerciais](docs/seguranca-privacidade.md#pendências-para-operação-comercial).

## V9.8.10 · Refinamento visual administrativo

- Alinha indicadores, gráficos e filtros, com layouts adaptados à largura útil do painel.
- Consolida o estado vazio dos relatórios e preserva comparação entre períodos e exportação CSV.
- Registra comparações nos temas claro e escuro e cobertura de geometria de 320 a 2560 px.

## V9.8.9 · CA do Preview Supabase

- Aceita a CA do runtime em Base64, valida certificados PEM e usa um arquivo temporário privado. Preserva Certifi, TLS verify-full e a CA da URL de migração separada.
- Fixa a região administrativa em São Paulo e documenta o Preview manual restrito à branch.

## V9.8.9 · Retomada da transferência

- Separa a conexão da transferência do runtime, mantém TLS verify-full e aceita channel binding e timeout configurável.
- Identifica o projeto em hosts compartilhados, prepara o marcador com autorização explícita e valida os artefatos offline.
- Consolida a agregação de valores das duas janelas dos relatórios em uma consulta.

## V9.8.9 · Pré-validação de homologação

- Verifica o wrapper em Windows PowerShell 5.1 e PowerShell 7 com entradas de teste, ordem das etapas e limpeza após falha.
- Ensaios de transferência verificam também o rollback com uma escrita nova, totais e sequência ORB.
- Documenta as verificações de homologação e Vercel e mantém o deploy automático da branch bloqueado.

## V9.8.9 · Homologação Supabase

- Automatiza provisionamento, grants mínimos e diagnóstico de TLS, revisão, isolamento e latência para o destino conferido.
- Encurta o roteiro PowerShell e mantém a rotação do Neon como procedimento sujeito à autorização.

## V9.8.9 · Validação da integração

- Aplica a paleta ao elemento raiz do painel e verifica texto e superfície do catálogo após alternâncias consecutivas de tema.
- Compartilha a leitura de categorias entre carregamentos concorrentes do catálogo e renova a leitura após mudanças de disponibilidade.

## V9.8.9 · Desempenho do Mission Control

- A branch de integração bloqueia deployments automáticos e acrescenta ensaios de destino não vazio, falha tardia, atomicidade e recuperação, com roteiro PowerShell para homologação.

- Atualiza os contadores de limitação em lote e compartilha a conexão do snapshot com a autorização do relatório.
- Acrescenta amostragem interna de autenticação, PostgreSQL, serialização e inicialização. Documenta ensaios com volumes e RTT simulados e o procedimento de homologação remota.

- Enxuga a inicialização e reduz consultas de login, logout e leituras administrativas.
- Agrupa as distribuições de pedidos no PostgreSQL, carrega componentes de combos em lote e reutiliza contagens do catálogo. Mantém os contratos de API, o snapshot financeiro e a revisão `0012_test_orders`.
- Documenta medições locais e pontos de verificação em homologação. Os deployments Git da branch de performance ficam desativados nos dois projetos.

## V9.8.9 · Preparação para Supabase São Paulo

- Conexão PostgreSQL direta ou Supavisor em sessão, com schema dedicado opcional, TLS verificado e configurações separadas de runtime e Alembic.
- Transferência de dados por allowlist, com verificação de estrutura, hashes, finanças e sequência ORB. A revisão permanece `0012_test_orders`.

## V9.8.8 · Relatórios e operação do Mission Control

- Reduz o custo da animação do login com campo estelar rasterizado, cadências independentes e pausa de efeitos fora de vista. Os filtros de publicação excluem evidências e ferramentas de QA.

- O release candidate compacta gráficos de um dia, melhora a separação no editor e completa os estados de carregamento da Visão geral e Equipe.

- O workflow Mission Control valida o refinamento em Chromium, com API local e banco PostgreSQL descartável.

- A inspeção final refina o ranking da Visão geral, a lista e o editor de pedidos, os componentes expansíveis e os estados vazios dos módulos.

- A integração final acrescenta login recente para ações de teste, readiness compatível com o esquema e interfaces especializadas de pedidos, relatórios, avaliações, categorias e auditoria.

- A Visão geral reúne filtros próximos ao título, resumo de movimento e indicadores compactos. A sidebar ganha controle próprio no desktop e superfícies compartilhadas nos dois temas.

- Relatórios interativos, CSV e comparação em America/Fortaleza, com registro e conclusão apresentados separadamente.
- Pedidos de teste gerenciados pelo OWNER com justificativa, exclusão lógica e histórico preservado. A revisão `0012_test_orders` mantém registros anteriores comerciais.
- Navegação recolhível e móvel, análise de avaliações, timeline de auditoria e categorias com disponibilidade.
- Deployments Git desabilitados na branch de desenvolvimento nos dois projetos Vercel.

## V9.8.7 · Segurança e privacidade administrativas

- Sincroniza a homologação com o cardápio V8.12.12, preserva a recotação e consolida o ensaio de migração e recuperação até a revisão 0011.

- Corrige a contabilização de tentativas bloqueadas em login e avaliações e serializa mudanças de promoções com a etapa final de registro do pedido.
- Reduz a exposição de dados de clientes a funcionários e exige TLS verificado em PostgreSQL remoto.
- Inclui manutenção de privacidade sob demanda e marcadores de minimização sem remover registros financeiros.

## V9.8.6 · Relatórios e estabelecimento

- Relatórios por período usam os indicadores dos pedidos e os snapshots históricos dos itens vendidos. O proprietário pode editar os dados administrativos do estabelecimento com validação, revisão e auditoria.

## V9.8.5 · Integridade dos códigos ORB

- Busca com o código ORB completo identifica apenas o pedido numerado e distingue referências externas de WhatsApp.
- A revisão `0009_order_number_immutable` impede renumeração. A regressão cobre pedidos existentes, emissão concorrente, cancelamento e acesso de funcionários.

## V9.8.4 · Apresentação de pedidos no Mission Control

- Compacta a busca e a edição de itens, destaca adicionais selecionados e alinha preços, subtotais e total.
- Organiza detalhes, histórico e ações do pedido nos dois temas, em desktop e mobile.

## V9.8.3 · Preparação do Mission Control para homologação

- Sincroniza a base pública V8.12.8 e valida o pacote de homologação, incluindo o uso das imagens empacotadas no painel.
- Restringe o build administrativo a refs do Mission Control e verifica 0007 e 0008 sobre pedidos existentes em PostgreSQL descartável.

## V9.8.2 · Build do Mission Control

- O projeto administrativo fixa Python 3.13 e empacota o cardápio de homologação junto da função FastAPI. A configuração do ambiente controla a ativação do catálogo.

## V8.12.12 · Privacidade no WhatsApp

- O checkout prepara uma mensagem para copiar e abre somente a conversa, com alternativa de cópia manual.

## V8.12.11 · Ajustes em Descubra sua órbita

- Remove o contorno do título com foco programático, suaviza as órbitas e reorganiza a recomendação e suas ações para telas largas e estreitas.

## V8.12.10 · Descubra sua órbita

- Redesenha o guia com introdução orbital, progresso segmentado, escolhas destacadas e fotografia em primeiro plano. O total e a confirmação ficam agrupados ao final da recomendação.

## V8.12.9 · Descubra sua órbita

- Iniciar a missão abre um guia de escolha com fotos, preços e produtos do catálogo. A experiência completa mostra os itens, o refrigerante escolhido e o total antes de adicionar ao carrinho mediante confirmação.

## V8.12.8 · Luz no marquee

- Light Sweep e Energy Flow acrescentam uma varredura suave na superfície e luz em sentidos opostos nas bordas da faixa. Os efeitos acompanham a pausa e respeitam movimento reduzido.
- No mobile, o espaço entre os botões da Hero e a faixa caiu para cerca de 22 px.

## V8.12.7 · Acabamento do marquee

- A faixa ganhou cerca de 20% de altura no desktop e no celular, com texto ligeiramente maior e mais encorpado e ícones e separadores proporcionais. A cadência foi preservada.
- A navegação mantém Início ativo ao abrir no topo de uma tela alta.

## V8.12.6 · Faixa de ponta a ponta

- O marquee ocupa toda a largura da página logo abaixo da Hero, com bordas horizontais, pausa pela própria faixa e uma sequência mais densa em telas ultralargas.

## V8.12.5 · Faixa de benefícios

- A faixa contínua entre a Hero e o cardápio reúne os quatro benefícios, com pausa por teclado e lista estática em movimento reduzido. Em telas pequenas, a faixa ficou mais baixa, com rolagem mais lenta e fade lateral mais amplo.

## V8.12.4 · Navegação mobile

- O menu abre abaixo da busca e permite rolar até o último link em janelas com pouca altura.

## V8.12.3 · Fluxo V13 definitivo

- A Hero usa o Fluxo V13 por padrão, com a mesma aparência, oclusão e ciclo de 5 s da versão aprovada. Mantém a base estática em movimento reduzido e o mascote estático do carrinho vazio.
- Os modos experimentais e os recursos exclusivos deles foram removidos do cardápio. As entradas a seguir documentam o histórico das versões, disponível no Git.

## Experimento · Fluxo V13

- A variante `?orbita=fluxo-v13` reforça a luminosidade dos feixes do V12, o núcleo branco-dourado e o halo âmbar. O ganho diminui nos picos para evitar saturação. O traçado, a espessura e o ciclo de 5,0 s são preservados.

## Experimento · Fluxo V12

- A variante `?orbita=fluxo-v12` preenche os intervalos entre os feixes principais com quatro ondas âmbar afiladas, opacidade em torno de 55% e variação de fase, brilho e largura. Mantém a oclusão, o ciclo de 5,0 s e a base estática em movimento reduzido.

## Experimento · Fluxo V11

- A variante `?orbita=fluxo-v11` mantém os feixes do V10 e o ciclo de 5,0 s. A energia residual âmbar preenche o traçado visível com intensidade média de cerca de 35%, largura variável e micropulsações suaves. Com movimento reduzido, a base fica estática.

## Experimento · Fluxo V10

- A variante `?orbita=fluxo-v10` mantém o visual do V9 com um ciclo de 5,0 s e base estática em movimento reduzido.

## Experimento · Fluxo V9

- A variante `?orbita=fluxo-v9` usa o visual do V8 com um ciclo de 7,0 s e mantém a base estática em movimento reduzido.

## Experimento · Fluxo V8

- A variante `?orbita=fluxo-v8` dá mais corpo aos três filamentos afilados do V7, com halo e base discretos. O traçado, o recorte e o ciclo de 8,46 s seguem iguais.
- O mascote do carrinho vazio permanece estático e visível.

## Experimento · Fluxo V7 — Energy Ribbon

- A variante `?orbita=fluxo-v7` move três filamentos afilados sobre uma base luminosa discreta. Cada feixe varia em fase, espessura e intensidade e se dissipa em âmbar na cauda. Preserva o traçado, a oclusão e o ciclo de 8,46 s, com base estática em movimento reduzido.

## Experimento · Fluxo V6

- A variante `?orbita=fluxo-v6` dobra a espessura da faixa do V5 e reforça o núcleo branco-dourado, o halo âmbar e os feixes internos. Preserva o traçado, o recorte atrás do hambúrguer, o ciclo de 8,46 s e a versão estática em movimento reduzido.

## Experimento · Fluxo V5

- A variante `?orbita=fluxo-v5` integra os feixes dourados a uma faixa âmbar de largura variável. Mantém a oclusão, o ciclo de 8,46 s e uma versão estática em movimento reduzido. O trecho atrás do texto recebe menos brilho no desktop.

## Experimento · Fluxo V4 Cinematográfico

- A variante `?orbita=fluxo-v4` usa três filamentos dourados com feixes alongados e pulsação localizada. Mantém o ciclo de 8,46 s, a oclusão do anel redesenhado e os filamentos estáticos em movimento reduzido.

## Experimento · Fluxo V3

- A variante `?orbita=fluxo-v3` acrescenta núcleo dourado, halo em camadas e rastro mais luminoso ao anel do Fluxo V2. O feixe segue a curva calibrada com o recorte traseiro e o ciclo de 8,46 s.

## Experimento · Anel orbital redesenhado

- A variante `?orbita=fluxo-v2` usa uma cópia da foto com retoque localizado nas faixas luminosas antigas. O anel dourado, a esfera, o rastro e o feixe usam a mesma curva fechada, com recorte na volta traseira e ciclo de 8,46 s. Com movimento reduzido, o anel fica estático.

## Experimento · Fluxo de Energia

- O conceito 1 usa `?orbita=fluxo` para mostrar um feixe dourado na órbita calibrada, com o mesmo recorte e ciclo da esfera. O conceito 3 continua em `?orbita=plasma`. O endereço sem parâmetro abre a V8.12.2 original.

## Experimento · Plasma orbital

- A prévia do conceito 3 usa `?orbita=plasma`. Uma faixa de cobre e quatro correntes luminosas percorrem o caminho já calibrado e respeitam o recorte do hambúrguer. A esfera e seu período de 8,46 s seguem a V8.12.2.

## V8.12.2 · cardápio

- Calibra a órbita da Hero na faixa luminosa da foto original. O núcleo, o halo e o rastro usam um caminho fechado, com recorte pela silhueta do hambúrguer e o mesmo enquadramento da foto em desktop e mobile.
- Mantém o período de 8,46 s em quadros atrasados e preserva a fase após suspensão. Acrescenta verificações de alinhamento, oclusão e continuidade.

## V9.8.1 · Mission Control / V8.12.1 · cardápio

- O brilho orbital usa uma tabela de pontos no viewBox, recorte vetorial atrás do hambúrguer e gradiente radial. A Hero preserva trajetória, período, partículas e movimento reduzido, com menos trabalho de geometria e composição por frame.
- O planeta decorativo combina flutuação com o deslocamento da Hero em um único transform. O cardápio referencia a revisão atualizada dos recursos estáticos.
- O guia de homologação distingue indisponibilidade do PostgreSQL de ausência de catálogo publicado. A confirmação visual em iPhone físico permanece pendente.

## V9.8 · Mission Control em desenvolvimento

- Corrige a janela de novo pedido, reorganiza adicionais e inclui o ícone oficial no cabeçalho.
- Atribui códigos ORB no PostgreSQL e preserva os UUIDs internos.
- Ajusta a continuidade das animações da Hero e a transição de Sobre para Contato.
- Integra avaliações verificadas, convites de uso único, moderação OWNER, respostas e indicadores à homologação.
- Adiciona as migrations `0007_order_number` e `0008_reviews`.

## V9.6 · Homologação

- Cardápio de homologação com catálogo publicado, recuperação do último snapshot válido e validação antes de preparar o pedido no WhatsApp.

- API de cotação do catálogo publicado, com recálculo de preços e rejeição de versões ou preços desatualizados.

- Seletor interativo de pedidos com fotos, pesquisa, filtros por categoria e tipo e cotação automática. Orientações nos formulários de pedidos, catálogo e publicação.

- Produtos agrupados por categoria do cardápio, com miniaturas no painel e nos seletores de pedidos e combos. Aba Publicação com prévia, histórico e reversão.

- Exportação explícita em UTF-8, reparo incremental com simulação e acesso às fotografias oficiais quando o pacote da Vercel não contém os arquivos estáticos.

## V9.5.1 · Correções administrativas

- Cabeçalhos fixos com botão X, fechamento por Esc e confirmação de descarte de alterações.
- Favicon original do Mission Control no login e no painel.
- Menos requisições na entrada e consulta de sessão em uma única operação de leitura.
- Importação aditiva do cardápio oficial, com produtos disponíveis no módulo Pedidos.

## V9.5 · Gerenciamento de pedidos

- Registro manual de pedidos do WhatsApp, com produtos, combos, opções, promoções e totais em centavos.
- Histórico com pesquisa, filtros, paginação, transições de status auditadas e snapshots comerciais.
- Indicadores operacionais e financeiros na Visão geral, com permissões por função.
- Migração `0005_admin_orders`, idempotência no cadastro e controle de concorrência nas transições.

## Navegação do site

- O menu mantém Sobre selecionado após o clique, mesmo quando a âncora chega ao fim da página. A rolagem manual continua destacando Contato ao alcançar o rodapé.

## Animações do Orbi

- Reflexo dourado compartilhado pela seção Sobre, carrinho vazio, rodapé, notificações e favicons.
- Seção Sobre com o mascote original em camadas, flutuação, órbita de 6 s a 1,3×, pulsos e reações ao cursor e ao toque.
- Os efeitos pausam fora da tela ou em aba oculta e respeitam a preferência por movimento reduzido.

## V9.4 · Promoções, combos e imagens

- Catálogo em cinco abas com navegação por teclado e seleção mantida na sessão da aba.
- Promoções com período comercial em Fortaleza, prévia em centavos e escolha de uma única oferta pelo menor preço.
- Combos com componentes fixos, substituições em grupos e cálculo de disponibilidade e economia.
- Biblioteca privada com validação raster nos uploads, conversão em WebP, deduplicação e bloqueio de remoção de imagens em uso.
- Migração `0004_merchandising`, sem mudanças no cardápio público.

## Em desenvolvimento

- Orb Energy System do login com velocidade de 1,3×.
- Site público com scroll spy por área útil e órbita do hambúrguer a 1,3×, com profundidade, rastro, halo, ondas, reflexo e partículas.

- Seis SVGs gastronômicos na barra de categorias do cardápio público.

## V9.3.1 · Controles de formulário

- Campos inteiros com botões de menos e mais, edição por teclado, validação de faixa e teclado numérico.
- Switches acessíveis para disponibilidade e estilos compartilhados para campos, textareas, checkboxes e radios. [Design System](docs/design-system.md)

## V9.3 · Catálogo administrativo

- Produtos e categorias persistidos no PostgreSQL, com filtros, paginação, edição, disponibilidade e grupos de variações e adicionais.
- Preços em centavos, revisão otimista, auditoria, permissão OWNER e migration protegida contra reversão com dados.
- Importação opcional do catálogo existente para banco de teste ou desenvolvimento. Promoções, combos e publicação no site público estavam no roadmap desta versão. [Guia do catálogo](docs/catalogo.md)
- Iconografia linear centralizada no painel, com símbolos distintos para receita, ticket, estados de pedidos, disponibilidade de produtos, categorias e relatórios.
- Máscara BRL reutilizável no preço base e nos acréscimos, com edição por teclado, colagem validada e contrato em centavos inteiros.

## V9.2.1 · Interface administrativa

- Login com a identidade visual do Mission Control e painel responsivo com temas claro e escuro.
- Sessão, gestão da equipe, auditoria e troca de senha conectadas à API.
- Visão geral com estados de indisponibilidade para módulos sem dados, testes de navegador e instruções locais.

## V9.2.0 · Autenticação administrativa

- Contas OWNER e EMPLOYEE, Argon2id e sessões opacas com revogação no PostgreSQL.
- Bootstrap interativo, CSRF, limite transacional de login e auditoria administrativa.
- Migração reversível `0002_access` e testes de autorização e concorrência. [Guia técnico](docs/autenticacao.md)

## V9.1.0 · Fundação do back-end

- Relatórios Pytest e diagnósticos de migração preservam a origem e o tipo da falha sem expor os dados de conexão. Regressões cobrem PostgreSQL indisponível, captura de logs e saída JUnit.

- Estrutura modular em Python 3.13 e FastAPI, com configuração centralizada via Pydantic Settings.
- PostgreSQL 17 e API local no Docker Compose, conexão com SQLAlchemy e Psycopg e histórico de esquema no Alembic a partir de `0001_baseline`.
- Sondas de liveness e readiness, rota `/status`, CORS por origens explícitas, erros estruturados e logs com `X-Request-ID`.
- Dependências Python fixadas com hashes, testes de API com Pytest e HTTPX e integração contínua em Linux e Windows. O pipeline Linux também verifica o PostgreSQL e o ciclo de migrações.
- Documentação técnica consolidada e validação local no Windows com 14 de 14 testes aprovados. A verificação manual e o ocorrido com o Uvicorn estão registrados no README.

A integração comercial, o painel conectado, a autenticação e as operações de catálogo e pedidos ficam para etapas futuras. [Implementação validada](https://github.com/RianFernandes69/orbita-088/commit/52d5102d7c94813d6509629a000b92383878103d) · [Validação local](README.md#testes-e-validação) · [Guia técnico](backend/README.md)

## V9.0 · Planejamento e identidade visual

- Planejamento do Mission Control 3.0 e das etapas do painel administrativo.
- Tipografia Deep Space e protótipos administrativos como referências visuais. As interfaces são protótipos sem integração com o back-end.

Marco de planejamento informado pelo desenvolvedor. O histórico Git disponível registra a implementação da fundação na V9.1, sem commit de release identificado para a V9.0. [Roadmap](README.md#roadmap)

## V8.12.0 · Arquitetura e testes do site público

- Modularização do JavaScript nativo e separação do CSS em base, checkout e estilos da página.
- Testes unitários, integração, E2E, acessibilidade com axe-core e regressão visual com Playwright.
- Ferramentas de verificação e documentação de arquitetura para manutenção do site. Ajuste posterior da propriedade padrão `line-clamp`. [V8.12](https://github.com/RianFernandes69/orbita-088/commit/678191f) · [Ajuste CSS](https://github.com/RianFernandes69/orbita-088/commit/cf5e70f)

## V8.11 · Desempenho e acessibilidade

- **V8.11.5.** Ação secundária de cópia com visual de link e área de toque de 44 px. [Commit](https://github.com/RianFernandes69/orbita-088/commit/b2f20ce)
- **V8.11.4 e V8.11.3.** Miniaturas, ações finais e avisos do carrinho. Checkout mais compacto, retirada em linha e mensagens por meio de pagamento. [V8.11.4](https://github.com/RianFernandes69/orbita-088/commit/e1b3737) · [V8.11.3](https://github.com/RianFernandes69/orbita-088/commit/026074b)
- **V8.11.2 e V8.11.1.** Ajustes no botão de limpeza, com foco visível, contraste e área de toque de 44 px. [V8.11.2](https://github.com/RianFernandes69/orbita-088/commit/af99a48) · [V8.11.1](https://github.com/RianFernandes69/orbita-088/commit/2b7d822)
- **V8.11.** Imagens responsivas, Montserrat local, cache versionado, acessibilidade e SEO para homologação. [Commit](https://github.com/RianFernandes69/orbita-088/commit/805781b)

## V8.10 e V8.9 · Privacidade e checkout

- **V8.10.** Aviso de privacidade, redução de dados persistidos, abertura opcional do WhatsApp sem o pedido na URL e cabeçalhos de segurança. [Commit](https://github.com/RianFernandes69/orbita-088/commit/1844da1)
- **V8.9.3 a V8.9.1.** Digitação do troco em centavos, rejeição de colagens inválidas, máscara em tempo real e limite configurável de dinheiro. [V8.9.3](https://github.com/RianFernandes69/orbita-088/commit/b8b02fa) · [V8.9.2](https://github.com/RianFernandes69/orbita-088/commit/dacbba7) · [V8.9.1](https://github.com/RianFernandes69/orbita-088/commit/edbf591)
- **V8.9.** Sincronização entre abas, recuperação do carrinho e alternativas para preparar, copiar ou abrir o pedido pelo WhatsApp. [Commit](https://github.com/RianFernandes69/orbita-088/commit/73fc58d)

## V8.8 a V8.4 · Carrinho e atendimento

- **V8.8.2 a V8.8.** Agrupamento por produto e variação, personalização por unidade, adicionais e barra de finalização mobile. [V8.8.2](https://github.com/RianFernandes69/orbita-088/commit/8df0dd0) · [V8.8.1](https://github.com/RianFernandes69/orbita-088/commit/9daeb0c) · [V8.8](https://github.com/RianFernandes69/orbita-088/commit/86b0dca)
- **V8.7.2 e V8.6.1.** Refinamentos do checkout, validações, rodapé RF.dev, entrega e retirada. [V8.7.2](https://github.com/RianFernandes69/orbita-088/commit/32f2d50) · [V8.6.1](https://github.com/RianFernandes69/orbita-088/commit/ce77d01)
- **V8.5.1 e V8.4.1.** Horário de funcionamento, agrupamento, observações e responsividade do carrinho. [V8.5.1](https://github.com/RianFernandes69/orbita-088/commit/20c0044) · [V8.4.1](https://github.com/RianFernandes69/orbita-088/commit/1b5b1e9)
