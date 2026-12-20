# Segurança e privacidade do Mission Control

## Inventário e acesso

| Dados                                                                 | Origem e uso                                          | Persistência                                       |
| --------------------------------------------------------------------- | ----------------------------------------------------- | -------------------------------------------------- |
| Nome de cliente, telefone, endereço, observações e referência externa | Registro e atendimento do pedido recebido manualmente | Pedido, notas dos itens e histórico de status      |
| Código ORB, itens, valores e eventos                                  | Operação, conciliação e registros financeiros         | Snapshot e histórico do pedido                     |
| Nome apresentado, nota, comentário e resposta                         | Avaliações verificadas e moderadas                    | Avaliação e convite temporário com hash            |
| Nome, e-mail, senha em hash, sessão em hash e eventos                 | Conta administrativa e auditoria                      | Contas, sessões, limites de tentativas e auditoria |

No preparo, funcionários veem o primeiro nome e observações operacionais dos pedidos em aberto. Em entregas prontas ou em despacho, veem endereço e telefone. Nos encerrados, o código identifica o pedido e os campos pessoais ficam mascarados. A busca do funcionário usa código e primeiro nome de pedidos abertos. O proprietário tem acesso à identificação completa quando necessário.

## Registro administrativo pendente

Os prazos de retenção permanecem provisórios. A liberação comercial depende de validação documentada pelo controlador e pelos responsáveis pelas obrigações fiscais, contábeis, jurídicas e operacionais.

| Campo                                                            | Situação a completar                                      |
| ---------------------------------------------------------------- | --------------------------------------------------------- |
| Identificação legal do controlador e CNPJ, se aplicável          | Pendente                                                  |
| Responsável pelo atendimento aos titulares                       | Pendente                                                  |
| Número comercial oficial e monitoramento do canal                | Pendente de confirmação                                   |
| Bases, prazos, preservações e procedimento de descarte           | Pendente de aprovação administrativa, contábil e jurídica |
| Evidência, responsável e validade de cada autorização específica | A registrar por lote                                      |

A rotina permanece manual e em simulação por padrão. A aprovação técnica de ensaios com dados fictícios permite seguir a homologacão e auditoria. O aceite administrativo de LGPD continua pendente.

## Retenção e atendimento

A revisão `0011_privacy_redaction` cria marcadores sem executar minimização. Não há agendamento ou prazo padrão. Aplique somente após aprovar política, base legal, escopo, data de corte e registros sujeitos a preservação. Em ambiente autorizado, com o PostgreSQL já configurado e a partir de `backend/`:

```sh
python -m app.privacy_maintenance --orders-before AAAA-MM-DD --hold-order UUID
python -m app.privacy_maintenance --reviews-before AAAA-MM-DD --hold-review UUID --purge-expired
python -m app.privacy_maintenance --published-before AAAA-MM-DD --audit-before AAAA-MM-DD
```

Por padrão os comandos mostram só contagens. Nesta versão de ensaio, a aplicação exige PostgreSQL local isolado e confirmação explícita com `--apply --confirm-database NOME --confirm-manifest SHA256 --authorization-reference REFERENCIA --batch 500`. A referência deve identificar a autorização administrativa específica registrada fora do sistema, com responsável, finalidade e validade. A referência e o hash não concedem permissão nem substituem controle de acesso ao banco, preservações e bloqueios de linha. O hash da simulação identifica a seleção limitada, revisões e escopo. Use o mesmo corte, preservações e limite. Divergência desfaz a transação. As contagens de simulação incluem todos os registros elegíveis, e o campo `selected` informa a quantidade efetivamente incluída no manifesto. O limite é por categoria. Reaplique a análise entre lotes. Pedidos concluídos ou cancelados antes da data de corte têm identificação, notas e motivos livres minimizados, preservando código, valores, itens, status e trilha de operações. Avaliações rejeitadas ou ocultadas com data de transição conhecida anterior ao corte são minimizadas. Legados sem data confiável e avaliações pendentes exigem análise manual. Publicadas são apenas contadas para revisão anual, inclusive em modo de aplicação. O UUID em `--hold-review` protege uma avaliação específica. A auditoria antiga é apenas contabilizada para avaliação de retenção. A revisão 0014 adiciona a data de mudança de status sem preencher datas antigas. A opção de expiração remove sessões e convites vencidos. O UUID informado em `--hold-order` protege o pedido e sua avaliação em todos os lotes. Códigos e vínculos remanescentes podem permitir associação por dados externos.

Para atender titulares, confirme identidade pelo canal aprovado, localize registros com acesso de proprietário e confira WhatsApp, pedidos, avaliações e backups. Registre escopo, decisão, preservações necessárias e evidência de conclusão com acesso restrito. O comando por data não substitui tratamento individual. Proteja backups com criptografia e controle de acesso, valide restauração isolada e reaplique as minimizações antes de devolver um backup restaurado ao uso. Backups da revisão 0013 exigem restauração na versão compatível, seguida de migrations locais até a revisão 0015, nova simulação e autorização específica no destino. Rotação, retenção e descarte dos backups dependem da política aprovada.

## Ambientes e acesso administrativo

PostgreSQL remoto exige `sslmode=verify-full` e uma CA confiável pelo cliente. Configure `sslrootcert` conforme o certificado do provedor e confirme a identidade pelo nome DNS. Loopback explícito continua disponível para bancos isolados. Separe banco, role e credenciais de desenvolvimento, homologação e produção. Use um papel de escrita da aplicação separado do papel de migração, sem acesso recíproco entre ambientes. Confirme variáveis por projeto, branch e alvo na Vercel. O filtro do projeto administrativo precisa estar configurado também no painel para branches públicas sem diretório `backend`.

Para homologação, siga a sequência de [backup, restauração e validação](catalogo-publicado.md#recuperação-e-critérios-de-aceite). Mantenha a manutenção de privacidade manual até aprovação da política de retenção.

No arquivamento lógico de testes, códigos ORB e vínculos de auditoria permanecem disponíveis para retenção e minimização. Evite informações pessoais em justificativas. A classificação e o arquivamento validam no servidor o login recente e são auditados.

O release candidate preserva os contratos de autorização, TLS e auditoria. O procedimento de [homologação](integracao-v988.md#homologação-autorizada) exige verificar destino, restauração, TLS e compatibilidade do esquema antes de qualquer promoção.

No Supabase, use um schema dedicado fora da Data API e do Realtime, revogue grants às roles públicas e preserve o acesso exclusivo da API própria. O backup lógico inclui dados pessoais, hashes e digests de sessão. Aplique criptografia, controle de acesso, descarte e retenção definidos para o ambiente. [Privilégios e transferência](migracao-supabase.md)

O [roteiro Windows](implantacao-v989-powershell.md#3-rotação-da-credencial-neon) documenta a troca segura da credencial do Neon e os critérios para rever a proteção adicional de acesso.

Na homologação Supabase, a [política executável](../backend/tools/supabase_staging.py) verifica grants efetivos, isolamento de roles, objetos publicados e transporte TLS. A [rotação da credencial Neon](implantacao-v989-powershell.md#3-rotação-da-credencial-neon) requer uma janela aprovada. Registre somente o resultado das verificações e o identificador da janela.

### Pendências para o corte

- **Alta — credencial Neon previamente exposta.** A rotação coordenada aguarda a janela autorizada e a validação dos consumidores. Preserve a nova credencial como caminho de recuperação. [Procedimento](implantacao-v989-powershell.md#3-rotação-da-credencial-neon)
- **Média — MFA administrativo.** WebAuthn e recuperação continuam definidos na arquitetura, com implementação pendente. Mantenha a proteção de acesso adicional e os limites de login durante a homologação. [MFA e recuperação](autenticacao.md#mfa-e-recuperação)
- **Média — retenção de cópias e sessões.** Registre o prazo de retenção dos backups criptografados e revogue as sessões copiadas após a verificação e antes da liberação. Separe os dados da homologação do ambiente comercial. [Lista de homologação](implantacao-v989-powershell.md#checklist-da-vercel-e-homologação)

## Pendências para operação comercial

Registre responsável, data e evidência de cada aceite em local restrito. Nenhum aceite é presumido.

- **LGPD.** Confirmar controlador e canal de atendimento, inventariar finalidades, bases legais, operadores, compartilhamento pelo WhatsApp e transferências internacionais. Validar aviso, contratos, atendimento ao titular e resposta a incidentes. Usar dados fictícios na homologação.
- **Retenção.** Aprovar prazos por finalidade para pedidos, referências, avaliações, sessões, logs e cópias. Respeitar obrigações legais e preservações. Conferir a simulação da minimização e registrar execução e descarte. A remoção da referência libera o código na base. Evitar reprocessamento de lotes históricos.
- **Recuperação.** Definir perda e indisponibilidade toleráveis (RPO e RTO), periodicidade e responsável. Manter cópia externa criptografada dos dados e arquivos necessários. Testar restauração isolada, reconciliar totais e sequência ORB, invalidar sessões e reaplicar minimizações. Registrar tempos e divergências.
- **Credenciais.** Separar ambientes, contas de execução e migração. Inventariar responsáveis e privilégios, definir rotação periódica e emergencial, substituir em cofre, validar a nova credencial e revogar a anterior. Auditar acessos sem copiar valores para logs, tickets ou Git.
- **Hospedagem.** Conferir [termos da Vercel](https://vercel.com/legal/terms) antes do uso comercial. Hobby tem restrição de uso comercial. Validar plano, região, orçamento, alertas, limites, pausa, SLA e [backups do Supabase](https://supabase.com/docs/guides/platform/backups). Verificar isolamento, grants, TLS e plano de retorno em homologação antes de promover.
