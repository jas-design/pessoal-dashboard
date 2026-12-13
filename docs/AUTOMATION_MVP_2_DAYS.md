# FABIO Dashboard — Plano de recuperação e entrega local em 48 horas

**Versão:** 2.0 — 05/12/2026

**Substitui como plano de trabalho:** FABIO-Dashboard-MVP-Automacao-2-Dias.md (versão 1.0 de 29/11/2026). Preservar o histórico anterior.

**Status:** P0 implementado localmente, com aceite autenticado pendente. O 13C segue sem arquivo elegível para piloto.

**Objetivo:** completar o caminho OneDrive → n8n → Supabase → Dashboard local, com gráficos e textos adequados às sete unidades e atualização incremental comprovada. O prazo de 48 horas é um timebox de entrega, não garantia de cobertura integral ou de aprovação de terceiros.

## 1. Fonte de verdade e escopo

- OneDrive: pasta `Deskboard KPIs`, fonte original; não alterar, mover ou excluir documentos.
- n8n e workers: Hostinger, execução contínua; reutilizar infraestrutura atual.
- Supabase: catálogo, conteúdo, indicadores, permissões e revisão.
- Astro local: `http://localhost:4321/dashboard/`, `/financeiro/`, `/documentos/`.
- Repositório: `jas-design/pessoal-dashboard`. Reutilizar componentes Astro, SCSS, JS/TS e biblioteca de gráficos instalada; não adicionar stack.
- Fora de escopo: domínio, DNS, HTTPS, publicação do frontend, redesign completo, novos MCPs, IA externa, reprocessamento indiscriminado.
- Nenhuma autorização de produção nova é concedida por este documento. Usar as existentes e agrupar somente as permissões adicionais imprescindíveis. Não confundir extração com aprovação financeira.

## 2. Baseline de 05/12/2026

| Item | Último estado reportado |
|---|---|
| Catálogo | 4.728 documentos; 4.285 com texto (90,6%); sete unidades. Contagem histórica, não reconsultada nesta atualização. |
| Indicadores em revisão | 96: 32 iniciais + 45 persistidos + 19 pela Rota A, sendo cinco de IRPF - FSC e 14 de Tributário. |
| Publicação oficial | Setembro/2026 da Kawana; preservar. |
| 03 | OneDrive Delta Sync ativo. |
| 13B | PDF ativo. |
| 14 Rota A | Avaliador incremental ativo, até 3 documentos por ciclo de 5 minutos conforme último limite informado. |
| 14 Rota B | Financeiro histórico e admissão automática ativos, 1 documento por ciclo de 5 minutos; lease compartilhado e concorrência limitada. |
| 13C Spreadsheet e OCR | Inativos; nenhum piloto elegível informado. |
| Recuperação 13C | Auditada por documento/ETag; três XLSX criptografados, dois PDFs sem conteúdo e um PDF acima do limite de saída na amostra. Não repetir sem correção. |
| Frontend | Build, tipos e 10 testes aprovados; três páginas HTTP 200. Aceite autenticado reprovado/incompleto pelas capturas. |
| Reconciliação 2026 | Janeiro–agosto aguarda concessão legítima de Fabio. Não bloquear outros trabalhos. |

Distribuição confirmada dos 96 candidatos: Kawana 14, FSC PF 22, FSC Consolidado 20, FSC Offshore 8, IRPF - FSC 13, Tributário 19 e Lábia 0. Quantidade de candidatos não equivale a quantidade de períodos ou métricas distintas, nem comprova qualidade financeira.

## 3. Evidências das capturas de 05/12/2026

- Dashboard/Kawana (WEBP 15:10:53): três KPIs oficiais visíveis, fluxo de caixa sem série discernível, vários cartões sem dados; histórico e candidatos aparecem vazios mesmo com filtros Todos. Não inferir fluxo de caixa a partir da DRE.
- Dashboard/Lábia (PDF 15:11:06, página 1): mensagem de falha de métricas, cartões financeiros vazios, textos de balanço e DRE disponíveis na seção inferior. Moeda não comprovada pela extração anterior.
- Financeiro/Kawana (PDF 15:10:06, página 1): receitas e despesas oficiais de setembro visíveis em barras; fluxo de caixa sem série discernível; histórico em revisão ausente na sessão.
- Financeiro/FSC Consolidado (PDF 15:10:18, página 1) e FSC Offshore (PDF 15:10:29, página 1): mensagem de falha no carregamento, seletor sem períodos e estrutura de contas/fluxo de caixa inadequada ao perfil; candidatos não aparecem.
- Diagnóstico: há uma divergência entre o relato de persistência e a interface autenticada. A causa técnica ainda não foi comprovada. Não assumir que RLS é a causa, nem alterar políticas para mascarar o problema. HTTP 200 e build não comprovam que dados/gráficos renderizam.

## 4. P0 — Recuperar o caminho de leitura real (primeiras 4 horas de trabalho)

1. Confirmar código em execução e build local atualizado, ambiente Supabase correto, sessão autenticada e IDs reais das unidades permitidas. Não registrar tokens ou segredos.
2. Comparar para a mesma conta e unidade: consulta autorizada ao banco → resposta da RPC/API no navegador → transformação do frontend → dados entregues ao gráfico → gráfico renderizado. Inspecionar erros de rede, JS, status HTTP, paginação, shape, nomes de campos, tipos, estado de revisão, filtros e permissões.
3. Conferir se candidatos são lidos pela consulta correta (não somente pela fonte oficial); conferir se seletor de período deriva dos candidatos quando modo revisão está ativo. Testar Todos e períodos existentes; não exigir mês em indicador anual ou posição sem mês.
4. Identificar se inicialização, mudança de unidade, resposta assíncrona fora de ordem ou série com apenas um ponto impede renderização. Corrigir em componente/serviço compartilhado por Dashboard e Financeiro, sem duplicar lógica. Separar erro técnico, ausência real, acesso negado e carregamento.
5. Preservar RLS, escopo de conta/unidade e revisão. Nunca inserir service_role no navegador, não ampliar permissões sem autorização, não alterar políticas para fazer números aparecer. Se mudança de schema/permissão for imprescindível, verificar documentação da versão e propor migration mínima com backup, teste e rollback.
6. Aceite P0: conta autorizada vê candidatos da unidade e período corretos; conta não autorizada não vê dados; mudança de unidade não vaza resultados anteriores. Reproduzir as capturas que falharam. Se a automação de browser estiver indisponível, solicitar uma única conferência manual guiada; não declarar teste visual aprovado.

## 5. P1 — Painéis adaptativos por unidade

Usar configuração central por perfil e disponibilidade de métricas (não sete páginas ou sete workflows). Manter navegação e componentes existentes. Os perfis abaixo são propostas de apresentação, não classificação jurídica e não garantia de existência de cada indicador.

| Unidade | KPIs prioritários se comprovados | Gráficos prioritários | Conteúdo complementar |
|---|---|---|---|
| Kawana | Receita, despesa, resultado, saldo | Barras mensais comparáveis; resultado por mês; saldo em datas de posição. Fluxo de caixa somente se entradas/saídas reais forem documentadas. | DRE, relatório gerencial, conciliação. |
| Lábia | Receita, despesas, resultado e patrimônio quando moeda/competência comprovadas | DRE por período; composição do balanço por categorias não sobrepostas, se comprovadas. Até lá, gráfico documental por tipo/ano. | DREs, balanço e trechos com fonte; moeda pendente explicitamente. |
| FSC PF | Posições patrimoniais e investimentos por moeda/data | Barras por data ou classe; composição apenas com componentes exclusivos e mesma data/moeda. | Informes e extratos. |
| FSC Consolidado | Posições consolidadas por moeda/data | Gráficos independentes BRL e USD; evolução de métricas comparáveis; composição sem dupla contagem. | Relatórios consolidados e origem. |
| FSC Offshore | Posições de investimentos em USD quando comprovadas | Posições por data/ativo; composição somente se cobertura e categorias permitem. | Extratos e relatórios de investimentos. |
| IRPF - FSC | Rendimentos, imposto, bens/direitos comprovados por exercício | Barras por exercício e métrica, sem preencher exercícios ausentes. | Declarações e informes. |
| Tributário | Impostos/obrigações comprovados, exercício/competência | Barras por tributo/exercício quando categorias comparáveis. | Declarações e obrigações. |

### Organização das duas páginas

- Dashboard: seletor de unidade e período; estado dos dados (oficial / em revisão); 2–4 KPIs realmente disponíveis; 1–3 gráficos pertinentes; informações relevantes P1/P2; cobertura e pendências compactas. Para unidades sem publicação, abrir modo revisão quando autorizado, deixando a ausência de oficial explícita. Sem valores preliminares misturados aos oficiais.
- Financeiro: detalhamento do mesmo perfil; séries por período, tabela rastreável de indicadores, fontes e status; manter contas a pagar/receber, fluxo de caixa e movimentações somente onde houver dados compatíveis ou seção opcional claramente sinalizada.
- Período: opções baseadas na unidade e natureza da métrica; selecionar período mais recente disponível quando fizer sentido; permitir Todos, ano, mês, exercício ou data de posição. Diferenciar data de documento, competência e atualização.
- Gráfico de ponto único: barra ou marcador visível; não inventar série, interpolar meses ou tratar ausências como zero. Mostrar unidade, moeda, período, natureza e estado. Separar acumulado, mensal, anual e posição; não somar saldos entre datas. Não converter BRL/USD sem taxa e data documentadas. Não misturar consolidados e suas partes.
- KPIs ausentes: ocultar os que não são aplicáveis; oferecer uma mensagem compacta de cobertura para os pertinentes sem evidência. Não ocultar erros de consulta. Não inventar margens ou liquidez.
- Textos: promover Informações relevantes acima da seção técnica; usar trechos existentes com título, categoria, período e origem, prioridade para DRE, balanço, posição e declaração. Filtrar ruído como marca de scanner repetida da seleção de destaque (sem apagar texto original). Paginação, prévia existente de 4.000 caracteres e RLS. Não usar IA externa.
- Cobertura documental: gráficos claramente identificados de documentos por categoria/ano; nunca apresentar contagem de arquivos como indicador financeiro.

## 6. P1 em paralelo — Provar entrada automática de novos arquivos

Fluxo atual a completar: OneDrive → 03 → catálogo Supabase → 13B PDF / 13C Spreadsheet ou OCR → conteúdo Supabase → 14 A/B → candidatos → consulta autenticada → gráficos/textos locais.

- Manter 03, 13B, 14 A/B e limites existentes; medir backlog, tempo de execução, erros, leases e última execução. Não aumentar throughput sem necessidade demonstrada.
- Selecionar fontes primárias P1/P2 ainda não avaliadas, aproveitar os textos existentes; executar lote incremental autorizado. Registrar candidatos somente com semântica, unidade, moeda/unidade de medida, período e proveniência comprovados. Evitar duplicatas, cópias, dados acumulados tratados como mensais e versões obsoletas.
- 13C: separar recuperação histórica de admissão de documentos novos. Não usar os seis arquivos problemáticos como único critério de ativação. Procurar arquivo real válido ainda não processado ou versão nova legítima de cada formato. Se não houver, solicitar amostra válida autorizada (XLSX não criptografado e PDF digitalizado legível) em pasta de teste isolada, sem impacto sobre documentos financeiros oficiais. Uma fixture sintética valida o contrato técnico, mas não substitui o piloto real nem deve aparecer como dado financeiro real.
- Em piloto: confirmar identidade/ETag, extração completa ou limite explícito, persistência, idempotência, RLS, claim/lease, limpeza temporária e isolamento. Ativar cada 13C somente após seu próprio piloto aprovado e autorização aplicável. Se não houver original real elegível, registrar o bloqueio e manter a rota desativada; não declarar automação integral.
- End-to-end: acompanhar documento válido novo ou versão genuinamente alterada, do 03 até gráfico/texto em sessão autenticada. Evidenciar IDs de execução, documento/ETag (apenas em log privado), processamento, resultado e tempo observado. Repetir para provar ausência de duplicatas. Testar PDF textual, XLSX e OCR conforme elegibilidade. Para amostras de teste, usar dados não sensíveis, segregados e não publicados. Não criar ETags artificiais ou adulterar fontes.
- Confirmar atualização do Dashboard via consulta ao mudar unidade/período, recarregar a página ou atualização periódica existente. Não adicionar Realtime apenas por conveniência. Mostrar timestamp da última sincronização do catálogo e do último processamento separadamente, quando disponíveis.
- Lábia: verificar moeda e competência nos originais autorizados; se houver evidência, persistir métricas em revisão com origem. Se não, mostrar documentos e explicação, sem inventar moeda.
- Reconciliação janeiro–agosto/2026: manter independente da entrega visual, não contornar aprovação de Fabio. Setembro oficial permanece preservado.

## 7. Timebox de 48 horas corridas (dois dias)

| Janela | Trabalho prioritário | Resultado verificável |
|---|---|---|
| Dia 1, primeiras 4h de trabalho | P0: corrigir leitura/renderização em sessão real | Candidatos visíveis nas unidades que os possuem, erros diagnosticados, RLS intacta. |
| Dia 1, restante | Configuração por perfil, filtros compartilhados, KPIs e gráficos; em paralelo, seleção de amostras novas 13C | Kawana, FSC PF, FSC Consolidado e FSC Offshore com dados compatíveis renderizados; IRPF e Tributário encaminhados; testes de entrada preparados. |
| Dia 2, primeira metade | Completar perfis, informações relevantes e Lábia; pilotos 13C autorizados e expansão incremental P1/P2 | Sete unidades com visualização útil; rotas aprovadas ativas; resultados e exceções registrados. |
| Dia 2, segunda metade | Teste integrado OneDrive → Supabase → UI, troca de filtros, revisão visual, regressão e documentação | Evidências de ponta a ponta por formato elegível, capturas autenticadas e estado real das pendências. |

Não reiniciar o prazo. Não gastar o sprint em recuperação de arquivos criptografados ou alterações de infraestrutura. Caso P0 falhe repetidamente, isolar a causa e pedir somente a ação específica necessária; não substituir dados reais por mocks. Trabalhar nas frentes independentes sem alterações concorrentes nos mesmos arquivos/workflows.

## 8. Critérios de aceite (não confundir com checklist de atividades)

- [ ] Dashboard e Financeiro exibem os candidatos autorizados de cada unidade/período que possui dados; contagens conciliadas com consulta da mesma sessão. Os 96 são baseline, não valor fixo codificado.
- [ ] Todos os sete perfis foram verificados visualmente; nenhuma tela fica dominada por componentes inaplicáveis. Lábia possui informação documental útil mesmo sem moeda confirmada.
- [ ] Gráficos com único período aparecem; moedas, períodos, natureza e revisão são identificados; sem dupla contagem ou zeros fictícios.
- [ ] Setembro/2026 oficial preservado; dados em revisão separados; filtros e troca de unidade funcionam sem vazamento.
- [ ] Informações relevantes e prévia abrem na mesma sessão autorizada; conta sem acesso recebe zero dados permitidos.
- [ ] Fluxo real de PDF textual e dos formatos adicionais elegíveis comprovado de ponta a ponta; 13C aprovado/ativo ou explicitamente bloqueado por formato. Não declarar automação de todos os arquivos concluída se ambos os 13C continuarem inativos.
- [ ] Build, tipos e testes passaram; capturas manuais ou automatizadas registram a interface real autenticada. HTTP 200 isoladamente não é aceite.
- [ ] Exceções e autorização de Fabio documentadas; nenhuma publicação, DNS ou acesso adicional não autorizado.

## 9. Continuidade com baixo consumo de contexto

Este arquivo é a referência principal do repositório. A versão anterior permanece no histórico. `STATUS.md` registra fatos e bloqueios, `NEXT_TASKS.md` registra o próximo aceite, `INTEGRATIONS.md` registra alterações operacionais e `PROJECT_MAP.md` registra arquitetura. Atualizar o Graphify após mudanças relevantes. Manter os originais privados, valores detalhados, credenciais e manifestos fora do GitHub.

Cada sessão do Codex deve começar pela leitura deste plano, STATUS.md e NEXT_TASKS.md e terminar com relatório curto: alterações feitas, causa comprovada, IDs de execução, contagens antes/depois, perfis visualmente aceitos, bloqueio e próxima ação. Não repetir auditorias já realizadas.

Em 07/12, quatro extratos da FSC PF com texto armazenado geraram quatro posições em revisão. O total consultável chegou a 100 indicadores. A busca no catálogo completo não encontrou versões novas elegíveis ao 13C e identificou dois originais para diagnóstico isolado, descritos em [NEXT_TASKS.md](NEXT_TASKS.md). Fabio pode conceder leitura por unidade no Dashboard local. O timebox original permanece vigente.

Em 08/12, 03, 13B e 14 estavam ativos e ambos os 13C inativos. O catálogo
continuava sem amostra inédita e o Supabase retornou zero concessões de leitura.
Dashboard e Financeiro responderam HTTP 200 localmente. Pilotos, validação ponta
a ponta e aceite visual autenticado continuam pendentes.
