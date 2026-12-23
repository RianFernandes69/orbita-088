# Órbita 088 — Homologação final

**Base auditada** · Cardápio V8.12.14 e Mission Control V9.8.12 no [commit `ec8be8d`](https://github.com/RianFernandes69/orbita-088/commit/ec8be8ddadedffb8fdfc248dce07881db1cd286c).

**Ambiente** · Branch `qa/orbita-088-candidata-final`, estágio PostgreSQL na revisão `0017_employee_deletion`.

**Estado** · Homologação técnica concluída em 22 de dezembro de 2026. Aceite comercial e autorização de produção pendentes.

- [Cardápio em homologação](https://orbita088-homologacao.vercel.app/homologacao/)
- [Mission Control em homologação](https://orbita088-homologacao.vercel.app/mission-control/login)

## Evidências

| Área               | Resultado                                                                                                                                                              |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cardápio publicado | Catálogo ativo, carrinho, alteração de quantidade, retirada e Pix conferidos. Cotação de duas unidades retornou HTTP 200 e subtotal consistente.                       |
| Mission Control    | Sessão OWNER e acesso a pedidos, produtos, relatórios, equipe, avaliações e configurações conferidos. O administrador confirmou login também pelo celular.             |
| Funcionário        | Convite emitido e aceito. Em sessão independente, perfil, Pedidos e consulta em Avaliações retornaram HTTP 200. Moderação e áreas administrativas retornaram HTTP 403. |
| Exclusão           | Conta fictícia removida. A sessão original passou a receber HTTP 401. Aceite do convite e exclusão constam do registro de atividades.                                  |
| Regressão local    | 28 testes Playwright do Cardápio, 7 do Mission Control e 16 testes unitários passaram na auditoria final.                                                              |

Durante a auditoria publicada, o Cardápio estava fora do horário de atendimento e bloqueou a finalização. O checkout e o preparo do WhatsApp passaram em teste local com destino simulado. O teste de recebimento pelo WhatsApp depende de uma janela de atendimento e autorização do proprietário.

## Apresentação ao proprietário

1. **Cardápio no celular.** Navegue pelas categorias, adicione um item, altere a quantidade e selecione retirada e Pix.
2. **Operação de pedidos.** Abra Visão geral, Pedidos e Produtos como proprietário. Mostre onde a equipe registra os pedidos recebidos pelo WhatsApp.
3. **Avaliações.** Mostre busca, filtros e calendário. Com dados, mostre distribuição por estrelas, satisfação e histórico. Funcionários podem consultar e ler respostas existentes. Ações de moderação e resposta exigem OWNER.
4. **Equipe e auditoria.** Mostre convites individuais de 48 horas, filtros de contas e Registro de atividades.
5. **Aceite.** Confirme catálogo, preços, horário, regras de entrega, número de atendimento e contas administrativas.

## Após o aceite

- Registrar o endereço oficial, o responsável pela conta OWNER, a janela de publicação e os dados autorizados para transferência.
- Identificar e fazer backup do banco oficial, verificar a restauração e aplicar as migrações necessárias no destino. Conferir catálogo e contas com o proprietário.
- Validar um build com as configurações e o banco de produção antes de liberar o domínio. Conferir as duas interfaces, login, cotação e permissões.
- Publicar na janela autorizada e conferir o domínio oficial. Guardar a referência do deployment anterior compatível com o banco para retorno, com reconciliação das gravações posteriores quando necessário.

Os [checkpoints de fechamento anteriores](fechamento-v9812.md) e os [procedimentos de restauração e implantação](implantacao-v989-powershell.md) mantêm o histórico técnico.
