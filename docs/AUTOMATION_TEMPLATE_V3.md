# FABIO — Templates financeiros V3
Aprovado por Andres em 16/12/2026. Complementa AUTOMATION_MVP_2_DAYS.md. Prazo é timebox, não garantia de cobertura total.

## Arquitetura e implementação inicial
OneDrive (originais imutáveis) → 03 → catálogo → 13B/13C e workers → 14 A/B + ramo fiscal → resultados existentes → Dashboard e Financeiro locais.
Não duplicar workflows. O 14 já usa document_mvp_process_families; centralizar os sete perfis em document_mvp_extraction_templates_v3() e manter o contrato e versões dos parsers. A Rota A de famílias lê o registro, ordena por ano e mês classificados mais recentes, prioriza P1 e nomes de relatórios dentro da mesma competência e grava a versão do template e prioridade no evidence. O nome apenas prioriza a fila, não prova a métrica. Os demais ramos preservam o contrato e não são reescritos nesta fase. Nenhum acesso delegado novo. Nenhuma aprovação oficial automática.

## Templates e métricas-alvo
| Unidade | Fonte primária | Alvos de expansão (somente com prova) |
| --- | --- | --- |
| Kawana | relatório gerencial, DRE | receita, despesas, resultado, saldo, categorias |
| Lábia | DRE, balanço | receita, custos, despesas, resultado, ativo, passivo, patrimônio |
| FSC PF | extrato de posição/consolidado | investimentos, ações, renda fixa, fundos, disponibilidade |
| FSC Consolidado | relatório consolidado | patrimônio, patrimônio líquido por moeda |
| FSC Offshore | extrato consolidado/posição | total em USD, disponibilidade, renda fixa, fundos |
| IRPF - FSC | declaração anual | rendimentos, bens/direitos, imposto, retenção, restituição |
| Tributário | declaração fiscal | imposto devido, pago, retido, restituição |

A allowlist inicial é exatamente a já validada no avaliador de famílias. Alvos acima não são todos habilitados: adicionar uma regra somente após evidência e teste. 12A.3 e ramo fiscal posicional são preservados. Desconhecidos continuam apenas documentais. Não inferir moeda ou escala. Não incorporar IA externa nesta etapa.

## Dados e totalização
Persistência existente em document_mvp_text_results.evidence.facts (metric, amount/amountMinor conforme parser, currency, year/month/as_of, period_kind, line/page/cell, documento e ETag pela linha de resultado). Sem tabela financeira paralela.
Uma métrica, mesma unidade, natureza, moeda e período comprovado não é aditiva entre relatórios. Em novos lotes de famílias, evidência conflitante da mesma chave é exceção, valores iguais priorizam relatório principal; fato anterior vigente não é substituído automaticamente. Categorias comprovadas não somam novamente o total. Nunca somar posições em datas diferentes ou moedas distintas; mensal e acumulado são separados. Mês ausente é lacuna, não zero. Escala original preservada. Revisão e publicação oficial separadas.
A prioridade dos relatórios é aplicada dentro dos candidatos elegíveis; seleção recente usa competência classificada, não simula confirmação interna. Documentos já processados não são reabertos apenas pela versão de configuração. Para histórico restante, seleção por documento e ETag e regra comprovada; se nova família, versionar somente o parser afetado e repetir idempotência. Sem reset em massa de tentativas.

## Execução e aceite
1. Instalar a migration versionada (staging mvp-template-v3.sql) após verificar baseline; backup de função em mvp-template-v3-rollback.sql. Gates de ACL, sete perfis e chamada sem documentos no SQL. Nenhuma mudança em tabelas ou RLS.
2. Validar em Supabase a chamada real da RPC com o proprietário identificado por cadastro, lotes de até três, respeitando lease compartilhado. Se zero elegíveis, ampliar somente perfil com layout comprovado; nunca fabricar fatos. Registrar contagens, status e erros sem dados financeiros privados.
3. Priorizar 2026/2025 e demais anos em ordem decrescente. Recuperar XLSX/OCR pelo 13C somente após piloto válido, sem redefinir tentativas esgotadas.
4. Aproveitar componentes e filtros existentes; KPIs simples, até dois gráficos por unidade na Home, detalhe no Financeiro. Apenas períodos e métricas comprovadas, BRL/USD separados. Confirmar renderização autenticada. A RLS exige sessão proprietária ou concessão existente; não expor service_role.
5. Manter setembro/2026 Kawana oficial, reconciliação dos outros oito meses independente. Não declarar conclusão se o aceite visual ou o novo documento ponta a ponta faltarem.

## Comando para Codex
Leia este plano, STATUS e NEXT_TASKS, confira branch e drift antes de reaplicar qualquer SQL. A infraestrutura e os validadores existentes são a base. Verifique a migration V3, execute npm run check/build e testes de documentos, inclusive mvp-day2-text-route. Não reedite o 03. Priorize o histórico ainda elegível, não reprocessamento indiscriminado. Para cada extensão de template, selecione amostra real, valide moeda/período/linha/célula e grave apenas candidatos com fonte. Execute os pilotos 13C independentes quando houver ETag válida. Verifique os sete perfis em localhost com sessão autorizada e reporte números antes/depois, IDs de execução e bloqueios precisos. Não publique frontend ou dados oficiais.
