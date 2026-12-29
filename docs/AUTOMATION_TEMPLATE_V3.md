# FABIO — Templates financeiros V3

## Contrato mínimo e segundo piloto — 28/12/2026

Um template por família de layout extrai as métricas que a tela usa.
Cada valor leva unidade, moeda, competência ou data de posição, natureza
(mensal, acumulado ou posição) e referência ao documento, ETag e célula,
linha ou página. Categorias entram quando conciliadas com o total.

- **Kawana, relatório gerencial:** receita, despesa e resultado do mês.
  A coluna mensal deve ser identificada pelo cabeçalho. Conferir em
  centavos o resultado e os totais nas abas de detalhe. O leitor usa
  a extração 13C vigente em 2026 enquanto a fila contém os acumulados legados.
- **FSC Offshore, extrato Morgan Stanley:** saldo total da posição em USD,
  disponibilidades, renda fixa e preferenciais e fundos. O avaliador
  existente confere o fechamento do mês e compara o total da capa com o
  da seção de alocação. O gráfico usa posições individuais por data e o
  KPI usa a última posição do período filtrado. Outros extratos podem
  aparecer no detalhamento em revisão.

O workflow 14 reutiliza o avaliador existente por documento e ETag. A
validação do segundo piloto reproduziu os 12 fatos de abr, set e out/2026
com o texto e a ETag que deram origem aos candidatos existentes.

No ciclo de 29/12/2026, a automação verificou as sete unidades sem alterar
publicações. As filas reais são FSC Consolidado, FSC Offshore, FSC PF,
IRPF - FSC, Kawana e Tributário. Lábia permanece sem fato financeiro
comprovado. O lote não força um parser quando o avaliador retorna layout
incompatível ou ausência de evidência. O próximo documento deve ser escolhido
pela combinação unidade, família, competência, ETag vigente e parser que já
passou pelo avaliador da família.

## Variante compacta Kawana 2024 — 27/12/2026

A migration `20261227164113` amplia o reconciliador XLSX existente do workflow
14 para jan, fev e abr–ago/2024, com extração 13C e ETag coincidentes. São
21 fatos e 57 categorias novas. Nos relatórios compactos, o detalhe usa
as linhas 9–18 e omite células vazias. A gravação de categorias depende
da conciliação exata em centavos e exclui o detalhamento de abril, que
contém um crédito. Junho usa apenas as fórmulas observadas, com
conferência das despesas nas duas abas.

O histórico compartilhado passou a 32 competências. Mar/2026 segue como
lacuna por falta de binário confirmado na ETag atual e receita ambígua
no teste local do parser 12A.3.

## Histórico comprovado Kawana — 26–27/12/2026

O reconciliador XLSX chamado pelo workflow 14 passou a admitir os quatro
originais de set–dez/2024 pela variante comprovada `Itaú Apl Kawana`. A regra
exige extração 13C vigente e conferência de datas, células e totais nas três
abas. Cada arquivo gera receita, despesa e resultado em revisão. O
detalhamento só entra quando soma exatamente à despesa. A variante de 2025
mantém sua exigência de categorias reconciliadas.

O serviço de leitura compartilha os componentes do piloto e descobre períodos
a partir dos candidatos autorizados e da fila de revisão financeira de 2026.
A fonte principal é o XLSX conciliado. No par histórico, o PDF complementa a
receita apenas com âncora vigente no XLSX. Os gráficos e a tabela cobrem 25
competências em BRL, com uma linha por mês e lacunas sem preenchimento.

## Piloto Kawana com agosto — 26/12/2026

O serviço compartilhado chama `dashboard_kawana_pilot_data(2025, 6, 8)`.
A RPC retorna três competências em BRL. Agosto reusa a receita já comprovada
no PDF original e a despesa e o resultado do XLSX original, com as ETags
vigentes e o estado de revisão. A conciliação de agosto é
R$ 3.902,16 − R$ 48.391,04 = −R$ 44.488,88. As nove categorias de junho são
o único detalhamento por categoria disponível. As séries e linhas são
montadas a partir das competências retornadas com dados.

## Piloto de apresentação Kawana — 24/12/2026

O Dashboard e o Financeiro compartilham a leitura de
`public.dashboard_kawana_pilot_data(2025, 6, 7)` na visão “Piloto Kawana”.
Junho tem nove categorias e uma fonte. Julho tem duas fontes e nenhuma
categoria. A apresentação mantém os valores em BRL e o rótulo “Em revisão”.
O recorte é fixo em junho e julho/2025 e as seções oficiais ficam na visão
regular. A etapa foi feita no frontend, com a RPC, a RLS, os templates e
o workflow 14 existentes.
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
1. **Concluído em 16/12 local:** migration remota `20261217004842_mvp_extraction_templates_v3` aplicada; arquivo staging mvp-template-v3.sql e backup de função mvp-template-v3-rollback.sql. Gates de ACL, sete perfis e chamada sem documentos passaram. Nenhuma mudança em tabelas ou RLS. Não reaplicar.
2. **Concluído para a RPC:** duas chamadas reais com proprietário identificado pelo cadastro e lotes de três retornaram zero processados/indicadores, status ok. 271 candidatos e uma publicação oficial preservados. Prévia dirigida FSC PF: oito examinados, quatro P2 elegíveis, zero novos fatos. Falta confirmar o cron do workflow 14 e ampliar somente perfis com layout comprovado; nunca fabricar fatos.
3. Priorizar 2026/2025 e demais anos em ordem decrescente. Recuperar XLSX/OCR pelo 13C somente após piloto válido, sem redefinir tentativas esgotadas.
4. Aproveitar componentes e filtros existentes; KPIs simples, até dois gráficos por unidade na Home, detalhe no Financeiro. Apenas períodos e métricas comprovadas, BRL/USD separados. Confirmar renderização autenticada. A RLS exige sessão proprietária ou concessão existente; não expor service_role.
5. Manter setembro/2026 Kawana oficial, reconciliação dos outros oito meses independente. Não declarar conclusão se o aceite visual ou o novo documento ponta a ponta faltarem.

## Comando para Codex
Leia este plano, STATUS e NEXT_TASKS, confira branch e drift antes de reaplicar qualquer SQL. A infraestrutura e os validadores existentes são a base. Verifique a migration V3, execute npm run check/build e testes de documentos, inclusive mvp-day2-text-route. Não reedite o 03. Priorize o histórico ainda elegível, não reprocessamento indiscriminado. Para cada extensão de template, selecione amostra real, valide moeda/período/linha/célula e grave apenas candidatos com fonte. Execute os pilotos 13C independentes quando houver ETag válida. Verifique os sete perfis em localhost com sessão autorizada e reporte números antes/depois, IDs de execução e bloqueios precisos. Não publique frontend ou dados oficiais.

### Complemento Kawana — 17/12/2026
- Migration Supabase `20261217155129_mvp_kawana_pdf_reconciled_v1` aplicada. SQL e rollback em `scripts/supabase/staging/mvp-kawana-pdf-reconciled-v1*.sql`; não reaplicar.
- A função `document_mvp_process_kawana_pdf_revenue` seleciona relatórios gerenciais PDF P1 da mesma competência e unidade que o XLSX histórico já validado pelo 12A.3. Exige ETag vigente, meses explicitamente alinhados (não usa projeção/total anual), receita igual às duas linhas de detalhe, despesa e resultado iguais à âncora em BRL e receita menos despesa igual ao resultado. Preserva referência de linha e do documento âncora, hash do texto e versão; só grava em revisão.
- Primeira chamada real: sete receitas, mar/2024 e jul–dez/2025, total 278 candidatos vigentes; Kawana passou de 14 para 21. Repetição pela própria RPC de famílias: zero novos. A chamada sob `service_role` também retornou zero; anon/authenticated não executam o complemento. RLS simulada em transação: proprietário vê sete novos registros, identidade sem vínculo vê zero. Setembro/2026 segue única competência oficial.
- O workflow 14 continua chamando a RPC de famílias existente: complemento entra quando o lote principal agendado não tem trabalho, limitado pelo mesmo p_limit e lease. Chamadas com alvos explícitos não expandem o escopo. Sem alteração direta no workflow; execução do cron e aceite visual autenticado permanecem por verificar no VS Code.
- Próximo: validar originais de jan–jun/2025 com variante 12A.3, focar categorias cuja soma concilie ao total e continuar os demais templates recentes primeiro. Não reprocessar indiscriminadamente nem inferir moeda da Lábia. Não alterar RLS, publicação ou tentativas esgotadas.

### Complemento XLSX Kawana — 20/12/2026

- Migration `20261220160246_mvp_kawana_xlsx_reconciled_v1` aplicada; SQL,
  rollback e teste em `scripts/supabase/staging/mvp-kawana-xlsx-reconciled-v1*`
  e `tests/document-content/mvp-kawana-xlsx-reconciled.test.mjs`. Não reaplicar.
- O executor usa os seis documentos P1 vigentes de jan–jun/2025 e a extração
  celular `13c-v1` vinculada ao ETag e SHA-256 do original. Só aceita valores
  numéricos diretos e cabeçalhos da competência nas abas de receitas, despesas e
  consolidado. Receita, despesa e resultado precisam conciliar; as nove
  categorias precisam somar exatamente a despesa. Categorias ficam em evidence,
  sem virar fatos aditivos. A aba `Itaú Apl Kawana` confirma a variante, mas é
  somente revisão e não fornece saldo persistido.
- A chamada real persistiu seis candidatos, 18 indicadores e 54 categorias. A
  repetição gravou zero; cada competência tem exatamente um fato de receita,
  despesa e resultado. Revisão total: 278 → 296. RLS atual: seis registros para
  o proprietário, zero para identidade sem vínculo. Publicação oficial de
  set/2026 e fingerprint permaneceram inalterados.
- Competências recuperadas: jan–jun/2025. O original de junho foi validado como
  binário local; para jan–mai, a sessão Microsoft não permitiu baixar novas
  cópias e foram usadas as extrações celulares vigentes, já amarradas a
  documento, ETag e SHA-256. Recuperar os cinco binários é uma verificação
  pendente e não autoriza duplicar os fatos.
- O workflow 14 ativo iniciou o ciclo agendado `60984`, mas não retém execuções
  de sucesso, erro ou manuais (`saveData*=none`). Portanto, a versão ativa e a
  chamada do complemento V3 foram verificadas, mas o ramo terminal desse ciclo
  não pode ser auditado depois da execução. A retenção mínima sanitizada é o
  próximo ajuste operacional.
- Dashboard e Financeiro locais responderam HTTP 200 e carregaram os contêineres
  e script de revisão. A regressão cobre as seis competências e as séries
  `expense`, `net_result` e `revenue`. O aceite visual autenticado permanece
  pendente porque o helper de navegador local não iniciou.

### Operação incremental e gráficos V3.2 — 21/12/2026

- O workflow 14 ativo foi atualizado para a versão
  `851aa6b1-dd19-4f00-ac47-5b89d92ae8cc`, com 35 nós e agenda de cinco minutos.
  O lote da RPC de famílias passou para 10 e o reconciliador XLSX Kawana
  existente foi encadeado antes do ramo fiscal com limite 6, retentativas e
  continuidade por saída regular. Não foram criados workflow, worker, rota,
  credencial ou migration paralelos.
- As execuções `68193` (manual) e `68205` (produção) iniciaram, porém a política
  vigente `saveData*=none` não conserva a trilha terminal. A verificação direta
  das três RPCs retornou zero processados e zero novos fatos: o baseline segue em
  147 candidatos, 296 indicadores e 54 categorias. Nenhuma competência nova foi
  recuperada nesta rodada.
- As categorias conciliadas alimentam um segundo gráfico da Kawana, independente
  do total mensal: cinco maiores séries e `Outras categorias`. A soma por período
  é preservada, mas `expense` nunca é incluída como categoria. O Dashboard mantém
  KPIs e gráficos antes das fontes técnicas, que ficam recolhidas; filtros são
  derivados dos períodos presentes e moedas não são combinadas.
- A sessão local autenticada confirmou seleção Kawana, filtro de período, KPIs e
  gráfico oficial. Ela não possui a concessão existente de leitura da revisão;
  a interface informou o bloqueio e o aceite real do gráfico de categorias fica
  pendente para uma sessão proprietária, sem qualquer mudança de RLS.
- Cobertura vigente: FSC Consolidado 20 BRL + 20 USD; FSC Offshore 68 USD; FSC PF
  95 BRL; IRPF-FSC 29 BRL; Kawana 39 BRL; Tributário 25 BRL. Lábia permanece sem
  fato por moeda e escala não comprovadas. Revisão e publicação oficial continuam
  separadas e set/2026 permanece a única competência publicada.

### Recuperação histórica V3.2 — 22–23/12/2026

A migration `20261222132600_mvp_template_v32_history` acrescenta a RPC
`document_mvp_process_history_v32` à Rota A do workflow 14. O processamento
usa os textos vigentes 13B/13C do OneDrive, verifica owner, empresa, prioridade,
ETag, competências e evidência, com lock/lease e limite de 10 documentos.

| Família | Competências da série recuperada | Fatos | Categorias |
| --- | --- | ---: | ---: |
| FSC PF / Julius Baer | 02, 04–07 e 09/2025; 01–03, 05, 07–08/2026 | 12 | 0 |
| FSC Consolidado / OCR | 03 e 06/2025 | 8 | 0 |
| Kawana / XLSX por células | 01/2023 | 3 | 9 |

Das 15 competências das séries recuperadas, sete são inéditas para suas
unidades: FSC PF 01, 02, 07 e 08/2026; FSC Consolidado 03 e 06/2025;
Kawana 01/2023.

Julius Baer exige cabeçalho BRL e soma do saldo bruto com demais ativos igual
ao total geral. FSC Consolidado reconstrói linhas do OCR com rótulos BRL/USD
e escala explícita em milhões. Kawana exige datas coerentes em três abas,
receita mais despesa igual ao resultado e nove categorias cuja soma coincide
com a despesa. O saldo bancário não entra nessa regra.

Os lotes resultaram em 10 e 5 candidatos, com 13 e 10 fatos. A repetição
retornou zero. O total passa a 319 fatos e 63 categorias em revisão; três
conflitos fiscais anteriores seguem pendentes. Foram registradas 50 exceções
Kawana por ETag após o timeout inicial. A fila 13C tem 70 XLSX e 8 OCR
P1/P2 esgotados, reservados a diagnóstico seletivo. Os totais publicados
continuam restritos a set/2026.

O workflow 14 está ativo na versão `7df843f4-ebb6-404e-b587-fc31e86a92dc`
(36 nós). A nova RPC é chamada entre a extração de famílias e o reconciliador
Kawana, com as credenciais e o agendamento existentes. O perfil FSC PF prioriza
a série de conta de investimentos. Os gráficos patrimoniais BRL/USD e o gráfico
de categorias Kawana recebem os novos fatos pelo contrato existente de revisão.
O aceite visual com uma sessão autorizada ainda precisa ser concluído.
