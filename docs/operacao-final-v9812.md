# Operação de 17/12/2026 · Mission Control V9.8.12

**NO-GO** para produção. Branch `feature/mission-control-v9.8.9-homologacao`, base limpa `b7f91d1`. A RC de aplicação permanece `b3229e293d77187c309153bebb19ef8259b28b77`. O pacote local passou na verificação de 388 arquivos, região configurada gru1 e bloqueio de deploy Git da branch. Não há URL homologada confirmada. Produção e main intactas.

## Onze critérios do orquestrador

| Critério        | Situação da RC e evidência                                                                                                                                                                                                                       |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| inventario      | Parcial. Três arquivos com referências administrativas. Amostra PostgreSQL com zero conexões administrativas ativas além da consulta, uma ociosa e zero de OWNER e RUNTIME. Falta atribuir consumidores e confirmar o inventário com o operador. |
| rotacao         | Sem atestado recuperado de troca de postgres e autenticação nova com verify-full. Não repetir a troca.                                                                                                                                           |
| vercel          | Sem sessão autorizada para confirmar projeto, variáveis e alias.                                                                                                                                                                                 |
| preview         | Sem deployment comprovado para o SHA. Faltam região efetiva, proteção anônima, readiness autenticado e vínculo da sessão.                                                                                                                        |
| suite           | Pendente na nova RC. Revalidar catálogo, acesso, painel e checkout em Preview.                                                                                                                                                                   |
| limpeza         | Duas contas QA anteriores inativas, zero sessões QA. Revalidar após a nova suíte.                                                                                                                                                                |
| rotacao_owner   | Role de migração com LOGIN e sem sessões observadas. Falta prova da troca e TLS.                                                                                                                                                                 |
| rotacao_runtime | Original e sucessora com LOGIN. Falta provar o consumidor, confirmar alias, obter autorização e comprovar revogação e recusa do login antigo.                                                                                                    |
| neon            | Sem evidência do provedor sobre revogação e migração dos consumidores.                                                                                                                                                                           |
| lgpd            | Falta atestado de finalidade e base legal, retenção, descarte, titulares e encerramento dos acessos temporários.                                                                                                                                 |
| whatsapp_real   | Android, iOS, Desktop e Web pendentes na [matriz](checkout-whatsapp.md). Nenhuma mensagem enviada.                                                                                                                                               |

## Evidências independentes

Consultas somente de leitura ao Supabase staging em sa-east-1, ACTIVE_HEALTHY, PostgreSQL 17.12. Staging e restore-test em 0012_test_orders, ambos com 15 tabelas de aplicação e sem ACLs específicas de coluna. Restore-test sem sessões administrativas. Role de backup do staging sem LOGIN. O [restore registrado](aceite-remoto-v9812.md) permanece válido como histórico. Arquivos cifrados e hashes locais não foram reprocessados.

As duas RUNTIME não têm privilégios elevados, memberships ou CREATE no schema. O comentário da sucessora corresponde ao sufixo 1c21002ca25e. Zero divergências contra GRANTS em tabelas e sequências, zero funções executáveis para ambas e para anon, authenticated e service_role. As três roles externas não têm USAGE no schema. Zero tabelas em publicações. Isso não prova a configuração do gateway nem o TLS do Preview.

O assessor apontou search_path mutável em protect_admin_order_number, cinco FKs sem índice e seis índices sem uso observado. A função da migration 0009 apenas lança uma exceção, sem consulta a objetos externos. Avaliar fixação do caminho na próxima migration e medir planos com carga representativa antes de alterar índices. Nenhuma mudança remota de esquema, acesso ou dados.

## Continuidade na estação Windows

Com o orquestrador anterior parado e a pasta original preservada, execute a partir da raiz:

```powershell
.\backend\tools\concluir-homologacao-v9812.ps1 -InspectPrevious
```

Se a pasta original for personalizada, informe -EvidenceDirectory. O modo lê estado.json e suite.json sem criar Journal, escrever arquivos, entrar na rede ou importar aprovações. Saída zero indica apenas conferência offline. Compare o sufixo acima, o identificador do ensaio, o deployment único e o alias no painel autorizado. Verifique se o projeto tem Root Directory backend, proteção ativa e variáveis exclusivas de Preview. Se houver divergência ou rollback, interrompa. Não execute -RotateRuntime às cegas. A criação de outra sucessora com uma já habilitada agora é bloqueada na transação.

Somente depois de reconciliar a sessão anterior, siga o [guia da RC](release-candidate-v9812.md) em pasta separada. Procure primeiro o deployment pelo SHA e valide a URL única existente. Não repita rotações comprovadas. O JSON de WhatsApp exige o campo rc com o SHA integral desta RC além de referencia e verificacoes, com confirmação humana. Não transportar evidências de aplicativos anteriores.

## Desenvolvimento

[Mission Control em c12caea](https://github.com/RianFernandes69/orbita-088/actions/runs/50103399040) e [Validação em b7f91d1](https://github.com/RianFernandes69/orbita-088/actions/runs/50104094166) passaram em descendentes da RC sem alterações no checkout. Nesta rodada, 88 testes direcionados passaram e um dependente de PostgreSQL foi ignorado localmente. A execução Windows real ainda exige a estação original.

Em simulação isolada com 16 unidades e instruções idênticas repetidas dentro de cada observação, deduplicar “sem açúcar” reduziu o link parcial de 12.941 para 1.717 caracteres. A técnica não cobre pedidos extensos com itens distintos e pode mudar a intenção. Mantido o limite de 8.192 e a cópia integral sem truncamento. Não foi criado serviço externo de armazenamento de pedidos.
