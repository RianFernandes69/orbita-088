# Mission Control · Encerramento de versões

Em toda versão ou etapa relevante:

1. Execute as suítes aplicáveis, revise o diff e os commits de saída, inclusive arquivos removidos no histórico, e procure credenciais, tokens, arquivos de ambiente e dados sensíveis. Registre resultados reais e lacunas de validação.
2. Faça uma varredura em todos os READMEs e na documentação. Atualize as informações afetadas em instalação, execução, arquitetura, diretórios, tecnologias, API, banco, migrations, testes, segurança, permissões e limitações.
3. Atualize CHANGELOG, histórico e roadmap. Diferencie funcionalidade operacional, planejada e pendente de validação comercial.
4. Crie commits locais descritivos e organizados por escopo. Informe a branch, o SHA, a documentação revisada e as pendências.
5. Publique correções rotineiras na branch autorizada após a validação, sem pedir nova autorização para commit ou push. Quando a etapa exigir revisão privada antes da publicação, mantenha seus commits locais até a aprovação. Confirme que o remoto aceita avanço direto. Interrompa diante de segredos ou divergência inesperada. Depois do push, confira o SHA remoto e o local e relate a sincronização. Faça merge na `main` somente com autorização explícita.

Use bancos e contas descartáveis para validação. Preserve o site público quando a etapa tratar somente do painel.
