# Mission Control · fluxo de trabalho

- Inspecione arquivos afetados e reaproveite componentes, testes e diagnósticos. Amplie a inspeção apenas para dependências ou riscos identificados.
- Antes do push, rode testes locais direcionados, revise o diff e confira todos os commits de saída quanto a segredos, credenciais, dados pessoais e artefatos. Use dados descartáveis. Acompanhe a validação completa no GitHub Actions.
- Revise todos os READMEs. Atualize apenas instruções, arquitetura, API, migrations, permissões e limitações afetadas. Registre mudanças no CHANGELOG e no roadmap quando aplicável.
- Para cada alteração validada no Cardápio ou no Mission Control, crie um commit descritivo e faça push imediatamente para a branch autorizada. Respeite pedidos de revisão prévia. Use avanço direto, confira o SHA remoto e mantenha o painel fora de produção e da main salvo autorização explícita.
- Gere capturas, vídeos, patches, ZIPs e prévias somente quando solicitados. Evite planos e análises repetidos. Relate resultados, SHA, workflows e pendências em até 150 palavras, salvo problemas relevantes.
