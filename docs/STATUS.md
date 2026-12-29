# Estado verificado do projeto

Última revisão operacional: 2026-12-28.

Este arquivo separa evidência local, verificação remota em modo somente leitura
e informações ainda pendentes. Nenhuma constatação abaixo autoriza deploy,
ativação de workflow, aprovação ou publicação financeira.

## Ciclo de automação por unidade — 29/12/2026

- O workflow 14 F14inc12A3Pilot1 foi executado pelo gatilho agendado
  em produção, usando as rotas existentes, lote limitado, ETag e revisão
  idempotente. A instância não reteve o ID após o término porque
  saveDataSuccessExecution=none e saveDataErrorExecution=none.
- A consulta pós-ciclo encontrou candidatos reais vigentes para FSC
  Consolidado (12 documentos), FSC Offshore (23), FSC PF (79), IRPF - FSC
  (8), Kawana (32) e Tributário (6). Lábia não possui candidato financeiro
  comprovado e permanece sem valores no painel.
- A seleção do melhor extrator segue o perfil já instalado. mvp-text-families-v1
  atende relatórios e extratos textuais com cabeçalho compatível, o avaliador
  fiscal escolhe o parser anual para IRPF/Tributário, e os P2 do FSC PF
  exigem o avaliador posicional direcionado. A função rejeita ETag divergente,
  moeda ou período ausente, conflito e duplicata.
- O ciclo não aumentou a fila de candidatos. Os documentos sem resultado
  foram preservados como lacunas, exceções ou itens pendentes de binário,
  sem criação de valores inferidos.

## Navegação financeira por unidade

- Dashboard e Financeiro compartilham seleção de empresa, período e aba via
  URL. Em revisão abre por padrão ao selecionar uma empresa. Oficial
  consulta a publicação do recorte escolhido. Os links antigos do piloto
  convergem para a aba Em revisão da Kawana, com filtros visíveis.
- Para a Kawana, o seletor da aba Em revisão oferece os anos e meses
  conciliados pelo leitor existente. O Financeiro preserva esses filtros ao
  abrir o detalhamento. As outras unidades usam os gráficos de revisão existentes.

## Segundo piloto — FSC Offshore

- O avaliador atual reproduziu os 12 fatos em revisão dos extratos Morgan
  Stanley de abr, set e out/2026, com ETags vigentes e competência de
  fechamento. Há 15 posições desse layout no Supabase, todas em USD.
- Dashboard e Financeiro usam a mesma série Morgan Stanley na seção de
  revisão. Cada fechamento é exibido como posição e o KPI mostra o
  fechamento mais recente do filtro. Extratos de outras instituições
  permanecem acessíveis na tabela de evidências.

## Lacunas Kawana V3 — 27/12/2026

- No piloto Kawana, os gráficos e KPIs de 2026 usam as células mensais
  do texto 13C no Supabase para os documentos com fatos em revisão.
  A leitura exige ETag vigente, cabeçalho único nas três abas e
  conciliação em centavos. Jan, fev e abr–ago somam R$ 25.241,56 de
  receita, R$ 894.240,82 de despesa e −R$ 868.999,26 de resultado.

- O workflow 14 gravou sete candidatos para jan, fev e abr–ago/2024,
  com **21 fatos BRL e 57 categorias**. O reconciliador reutiliza o
  conteúdo 13C de ETag vigente e compara as três abas. O mês de junho
  exige as fórmulas exatas do original e duas somas independentes.
  Abril tem totais conciliados e categorias omitidas por crédito no
  detalhamento, incompatível com a série de despesas não negativas.
- Mar/2026 permanece ausente. O original catalogado aponta para ETag
  `"{36EEC8C7-046F-4DB6-8264-500ABC1BA840},2"`, enquanto o conteúdo extraído
  pertence a `,1`. A cópia de 518.085 bytes baixada pelo Excel Web difere
  do tamanho catalogado de 516.870 bytes, logo seu SHA-256 não foi
  associado à ETag vigente. No teste local, o 12A.3 retornou
  `ambiguous_revenue_source`. Nenhum candidato foi gravado para março.
- A migration `20261227164113` substituiu apenas o reconciliador chamado
  pelo workflow existente. As execuções 79234 e 79236 drenaram o lote.
  O retry retornou zero, a auditoria encontrou zero duplicatas, e o
  total passou de 331 para 352 fatos e de 166 para 173 candidatos.
  Set/2026 permanece a única publicação oficial.
- Chrome local em 1440 e 390 px, com reprodução das respostas reais,
  confirmou 32 competências nos gráficos e na tabela, com 120 categorias
  em 13 meses. Check, build de 11 páginas, testes de conteúdo e leitura,
  teste de idempotência e Graphify concluídos.

## Histórico Kawana ampliado — 26–27/12/2026

- O workflow 14 chamou o reconciliador XLSX existente após as migrations
  `20261226193652` e `20261226193954`. Quatro originais P1 com ETags vigentes,
  de set–dez/2024, acrescentaram 12 fatos BRL em revisão. A regra confere o
  job 13C, a competência em três abas, a linha de receita, o total de despesas
  e a diferença entre os totais. O detalhe de categorias divergiu da despesa
  em todos os quatro arquivos e ficou fora de cada candidato.
- O catálogo e a RPC confirmam 18 competências documentais, 54 fatos,
  25 documentos-fonte e 63 categorias conciliadas. Set–dez/2025 e jan–ago/2025
  já estavam completos e foram reaproveitados. O lote repetido retornou zero
  e a chave documento + ETag + competência + métrica + moeda não apresentou
  duplicatas. As execuções do workflow seguem sem retenção terminal.
- O leitor histórico usa os candidatos vigentes e o vínculo entre PDF e XLSX
  com documento, ETag, hash de origem e totais conciliados. Também reusa a fila
  financeira existente em 2026, com leitura da fonte OneDrive e sem nova
  persistência. A visão cobre jan/2023, mar e set–dez/2024, todo 2025 e jan,
  fev, abr–ago/2026, com 25 competências em revisão. As categorias aparecem
  somente em jan/2023 e jan–jun/2025.
- Lacunas preservadas: jan–fev e abr–ago/2024 e períodos anteriores sem
  trio vigente, devido aos layouts ou às evidências pendentes. Mar/2026
  tem ETag divergente na fila e falta extração da versão vigente.
  Set/2026 segue como a única publicação oficial da Kawana.
- Aceite em Chrome a 1440 px e 390 px com reprodução local das respostas reais:
  Dashboard e Financeiro exibiram 25 competências e sete competências com
  categorias (63 itens). O leitor da fila interpreta `can_decide: null` em
  registros legados como ausência de permissão. Check, build de 11 páginas,
  testes de piloto e idempotência e Graphify concluídos.

## Agosto no piloto Kawana — 26/12/2026

- A RPC `dashboard_kawana_pilot_data(2025, 6, 8)` já devolvia junho, julho e
  agosto em BRL. Agosto tem receita de R$ 3.902,16, despesa de R$ 48.391,04 e
  resultado de −R$ 44.488,88. A diferença confere ao centavo. São duas fontes
  e nenhuma categoria de despesa disponível no recorte de agosto.
- O catálogo Kawana localizou os dois originais OneDrive de agosto. O
  `08.2025 Relatório Gerencial Kawana.pdf`, ETag
  `"{915F2C16-EC1A-4F3F-B854-55B7F0B8F51C},1"`, comprova receita pelas linhas
  155 e 161 via `kawana-pdf-reconciled-v1`. O
  `08.2025 Relatório Gerencial Kawana.xlsx`, ETag
  `"{73BC63F9-3778-49C5-BC7C-8751B348540B},1"`, comprova despesa e resultado
  em `RECEITAS X DESPESAS KWN!J8` e `J6` via
  `kawana-12a3-historical-review-v1`. As ETags vigentes coincidem com as
  evidências em revisão. As segundas vias do catálogo ficaram fora do recorte.
- Agosto reusa três indicadores já persistidos em revisão. A validação
  usou as evidências dos templates existentes e a RPC, sem download novo
  ou reprocessamento. A etapa não gerou fatos nem categorias adicionais.
- As duas telas consultam a faixa de junho a agosto. Os gráficos mensais
  usam as competências efetivamente retornadas e as categorias continuam
  visíveis apenas em junho. As colunas dos gráficos no desktop passaram
  a ter largura estável durante a renderização, e os eixos em telas estreitas
  mantêm julho visível e abreviam a escala do gráfico de categorias.
- Aceite em Chrome local a 1440 px e 390 px. Dashboard e Financeiro foram
  verificados com reprodução isolada da resposta real da RPC, incluindo
  KPIs, gráficos, tabela mensal, fontes e estado “Em revisão”. O helper
  do navegador da sessão falhou, portanto a autenticação ao vivo foi
  verificada separadamente via SQL com o papel do proprietário.
- Checagens concluídas: suíte existente, quatro testes do piloto, RPC real,
  `npm run check`, build de 11 páginas e Graphify.

## Piloto financeiro Kawana — 24/12/2026

- Dashboard e Financeiro oferecem a visão “Piloto Kawana · Em revisão”.
  A leitura usa exclusivamente `dashboard_kawana_pilot_data(2025, 6, 7)`
  pelo cliente Supabase do navegador. O estado autenticado do proprietário
  retornou as duas competências. A conta externa de teste recebeu zero
  registros com dados e o papel anônimo recebeu acesso negado.
- Junho/2025 tem receita de R$ 4.030,50, despesa de R$ 91.053,42, resultado
  de −R$ 87.022,92, uma fonte e nove categorias. Julho/2025 tem receita
  de R$ 7.344,62, despesa de R$ 74.901,78, resultado de −R$ 67.557,16,
  duas fontes e nenhuma categoria. Todos os valores são BRL e estão em revisão.
- O Dashboard exibe KPIs do recorte, receita × despesa e resultado por mês,
  além da composição das despesas de junho. O Financeiro lista cada mês,
  moeda, status, fontes e categorias existentes. A publicação oficial de
  setembro/2026 permanece na visão regular.
- Validação local: `npm run check` sem erros, build de 11 páginas, respostas
  HTTP 200 nas duas rotas e 183 testes aprovados, incluindo três do piloto.
  Seis testes foram ignorados por dependerem de arquivos ou ferramentas
  externas. O helper de navegação local não iniciou, portanto a conferência
  visual autenticada segue pendente. Graphify atualizado.

## Recuperação histórica V3.2 — 22–23/12/2026

- O lote histórico acrescentou 15 candidatos, 23 indicadores e 9 categorias.
  O proprietário lê 162 candidatos vigentes, com 319 fatos e 63 categorias.
  A identidade externa de teste lê zero. A RLS segue habilitada e a publicação
  oficial continua exclusivamente em set/2026 da Kawana.
- Famílias admitidas: Julius Baer FSC PF (12 fatos BRL, fev/2025 a ago/2026,
  com 12 competências da nova série), relatório FSC Consolidado OCR (8 fatos
  BRL/USD, mar e jun/2025) e XLSX Kawana por células reconciliadas (3 fatos e
  9 categorias em jan/2023). As regras exigem ETag vigente, rótulos explícitos,
  conciliação ou escala comprovada e evidência por linha/célula.
  São sete competências inéditas por unidade: FSC PF jan, fev, jul e ago/2026;
  FSC Consolidado mar e jun/2025; Kawana jan/2023. Os outros oito períodos
  Julius Baer ampliam séries em competências previamente cobertas.
- Inventário dos maiores grupos P1/P2 sem contribuição: Kawana P2, 815 PDF,
  135 OCR e 45 XLSX; Kawana P1, 215 PDF, 29 XLSX, 20 layouts gerenciais e
  9 OCR; FSC PF P2, 274 PDF, 102 XLSX, 25 OCR e 8 XLS; FSC PF P1, 24 PDF,
  5 OCR e 2 XLSX; FSC Offshore P2, 115 PDF e 18 OCR; Tributário P2, 140 PDF
  e 42 OCR; IRPF P2, 79 PDF e 35 OCR; FSC Consolidado P1, 2 OCR; Lábia P1,
  4 PDF e 1 XLSX. O inventário é anterior aos lotes novos. Os principais
  motivos são template desconhecido, original necessário, evidência insuficiente,
  capa/layout divergente, resumo fiscal conflitante e moeda/escala não comprovadas.
- Os dois lotes reais persistiram 13 e 10 fatos, respectivamente. A repetição
  retornou zero. A primeira tentativa excedeu o tempo de consulta ao varrer
  planilhas incompatíveis; foram registradas 50 exceções de layout/competência
  Kawana por ETag, sem fatos. Restam 70 XLSX e 8 OCR P1/P2 com três tentativas
  esgotadas, além de 144 XLSX e 265 OCR extraídos. Uma nova tentativa exige
  diagnóstico por documento ou nova ETag.
- Migration remota `20261222132600_mvp_template_v32_history` aplicada uma vez.
  O nome do arquivo local acompanha a versão registrada pelo Supabase. Workflow
  14 `F14inc12A3Pilot1` ativo na versão `7df843f4-ebb6-404e-b587-fc31e86a92dc`,
  com 36 nós, agenda de cinco minutos, RPC V3.2 limitada a 10 e credencial
  existente. O nó tem duas tentativas e continuidade em exceção. A execução
  manual `69865` iniciou e deixou de ser consultável com a política de retenção
  vigente. A execução direta das RPCs comprova os lotes e a idempotência.
- Os 23 fatos não introduziram conflitos por unidade/competência/métrica/moeda.
  Há três conflitos anteriores do IRPF 2015, mantidos para revisão, com valores
  divergentes ocultados nos gráficos pela resolução de séries existente.
  Cobertura atual: FSC PF 107 BRL, FSC Consolidado 24 BRL + 24 USD, FSC Offshore
  68 USD, Kawana 42 BRL, Tributário 25 BRL, IRPF 29 BRL. Lábia segue sem fatos.
- A série Julius Baer foi priorizada no perfil visual FSC PF. FSC Consolidado
  utiliza seus gráficos patrimoniais por moeda e o gráfico Kawana incorpora as
  9 categorias novas. A leitura proprietária foi confirmada por SQL com RLS;
  o aceite visual autenticado da revisão permanece pendente. A RPC de leitura
  delegada atual não retorna categorias, e sua concessão não foi ampliada.
- Verificações locais: 11 testes de conteúdo, 101 testes financeiros (4
  dependentes de originais ignorados), 9 de leitura compartilhada, `astro check`
  sem erros e build estático de 11 páginas. Todos os 23 novos pontos atendem
  ao contrato de gráfico (valor numérico, moeda, período e referência de linha).
  Graphify atualizado para 2.177 nós e 3.771 relações.

## Template V3.2, categorias e workflow 14 — 21/12/2026

- O baseline remoto permanece em 147 candidatos vigentes e 296 indicadores em
  revisão. Não houve novo período elegível nesta rodada: as chamadas diretas dos
  processadores textual, de famílias e XLSX Kawana retornaram zero processados,
  zero candidatos e zero indicadores. A fila comprovada está drenada; não foram
  reabertas exceções nem inventados valores.
- A cobertura comprovada por unidade/moeda é: FSC Consolidado 20 fatos BRL e 20
  USD em 10 competências; FSC Offshore 68 USD em 18; FSC PF 95 BRL em 47;
  IRPF-FSC 29 BRL em 7; Kawana 39 BRL em 13; Tributário 25 BRL em 6. Lábia
  continua sem fatos porque moeda e escala não foram comprovadas. Jan–jun/2025
  da Kawana preservam exatamente um fato de receita, despesa e resultado por
  competência.
- As 54 categorias conciliadas da Kawana passaram a alimentar um gráfico
  empilhado separado, limitado às cinco maiores categorias e agrupamento
  `Outras categorias`. O total mensal de despesas não entra como série desse
  gráfico, evitando dupla contagem; os filtros usam somente competências
  disponíveis e BRL permanece separado de USD. Fontes e cobertura ficaram
  recolhidas por padrão para priorizar KPIs e gráficos.
- O workflow 14 `F14inc12A3Pilot1` foi publicado e ativado na versão
  `851aa6b1-dd19-4f00-ac47-5b89d92ae8cc`, com 35 nós e agenda de cinco minutos.
  O lote de famílias passou de 3 para 10 e o reconciliador XLSX Kawana existente
  foi inserido antes do seletor fiscal, com limite 6, repetição e saída regular
  em exceções. Workers, rotas e credencial administrativa existentes foram
  reutilizados; nenhuma permissão ou migration foi alterada.
- As execuções manual `68193` e de produção `68205` foram iniciadas, mas não são
  consultáveis após o término porque o workflow mantém
  `saveDataSuccessExecution=none`, `saveDataErrorExecution=none` e
  `saveManualExecutions=false`. As contagens zero acima foram comprovadas pelas
  RPCs, não inferidas dessas execuções sem retenção.
- No navegador local autenticado, Dashboard/Kawana exibiu empresa e período,
  três KPIs compactos e o gráfico oficial de receitas/despesas de set/2026. A
  sessão aberta não tem a concessão de leitura dos indicadores em revisão e a
  própria UI informou esse estado; por isso o gráfico das categorias não pôde
  ser aceito visualmente com dados reais nessa sessão. A RLS foi mantida: o
  proprietário simulado lê 147 candidatos e uma identidade externa lê zero.
  A única publicação oficial continua set/2026.

## Complemento XLSX Kawana V3 — 20/12/2026

- O ciclo agendado real do workflow 14 iniciou a execução `60984` em 17/12 às
  13:45, horário de São Paulo, usando a versão ativa com 34 nós e o complemento
  V3 pela RPC `document_mvp_process_families`. O n8n está configurado com
  `saveDataSuccessExecution=none`, `saveDataErrorExecution=none` e
  `saveManualExecutions=false`; por isso a execução deixou de ficar consultável
  depois do ciclo e não há trilha por nó retida. Esse é o bloqueio real de
  observabilidade, não evidência de falha ou sucesso do lote.
- A migration `20261220160246_mvp_kawana_xlsx_reconciled_v1` instalou somente o
  executor server-side para os seis XLSX P1 de jan–jun/2025. Ele exige documento
  OneDrive e ETag vigentes, extração `13c-v1` vinculada ao SHA-256 do original,
  células numéricas diretas, competência nas três abas, conciliação
  receita + despesa com sinal = resultado e soma exata das nove categorias.
  A aba `Itaú Apl Kawana` é validada como variante do layout, mas nenhum saldo
  bancário foi persistido. Nenhuma RLS, original ou publicação foi alterada.
- Primeira chamada como `service_role`: seis competências, seis candidatos,
  18 indicadores e 54 linhas de categorias; repetição: zero. O total vigente em
  revisão passou de 278 para 296. Cada combinação Kawana/competência/métrica tem
  exatamente um fato. A RLS existente expõe os seis registros ao proprietário e
  zero à identidade sem vínculo. A publicação oficial permaneceu somente em
  set/2026, com fingerprint `19017436e5d5dd036d7198a0be22a293` inalterado.
- Valores comprovados (receita, despesa, resultado): jan R$ 4.789,56,
  R$ 81.609,92, -R$ 76.820,36; fev R$ 4.775,58, R$ 43.641,88,
  -R$ 38.866,30; mar R$ 83.606,88, R$ 63.327,18, R$ 20.279,70;
  abr R$ 576,78, R$ 91.360,52, -R$ 90.783,74; mai R$ 4.701,82,
  R$ 106.387,18, -R$ 101.685,36; jun R$ 4.030,50, R$ 91.053,42,
  -R$ 87.022,92.
- O binário original de junho foi validado localmente pela variante estrita.
  Para janeiro–maio, a sessão Microsoft não ficou disponível para baixar novas
  cópias; a recuperação utilizou as extrações celulares já vinculadas aos
  originais vigentes por documento, ETag e SHA-256. Os cinco binários locais e
  o aceite visual autenticado continuam pendentes. As rotas locais Dashboard e
  Financeiro responderam HTTP 200 e a regressão comprovou as séries mensais de
  receita, despesa e resultado; o helper visual local não iniciou.

## Complemento dos templates V3 — 17/12/2026

- Migration `20261217155129_mvp_kawana_pdf_reconciled_v1` aplicada. Novo complemento de receita mensal a partir do PDF gerencial e âncora de despesa/resultado do XLSX histórico validado; competência, colunas, detalhe, ETag e conciliação obrigatórios. Reutiliza a RPC da Rota A quando o lote principal fica vazio; alvos explícitos continuam restritos.
- Execução real: sete receitas (mar/2024 e jul–dez/2025) em revisão; 278 fatos vigentes (Kawana 21), repetição zero. A chamada pela RPC existente como service_role passou. RLS: sete registros para proprietário e zero para identidade sem acesso; ACL sem execução por anon/authenticated. Única competência publicada continua set/2026.
- SQL, rollback e critérios em [AUTOMATION_TEMPLATE_V3.md](AUTOMATION_TEMPLATE_V3.md). Alterações versionadas no PR #5, ainda não incorporado a main. Nenhuma mudança direta no n8n, no frontend ou nas permissões. Cron e aceite visual autenticado não verificados neste ambiente; janeiro–junho/2025 e categorias seguem como próximos alvos.

## Templates V3 — 16/12/2026 (horário local)

- Plano aprovado: [AUTOMATION_TEMPLATE_V3.md](AUTOMATION_TEMPLATE_V3.md). A migration remota `20261217004842_mvp_extraction_templates_v3` (timestamp UTC) foi aplicada com sucesso. SQL e restauração anterior versionados em `scripts/supabase/staging/mvp-template-v3*.sql`.
- Sete templates registrados no Supabase, com allowlists preservadas. A RPC existente `document_mvp_process_families` usa o catálogo central, ordena competências classificadas recentes e prioriza relatórios primários no mesmo recorte; novos resultados carregam versão do template e prioridade. A regra de colisão exata evita somar novamente um fato e rejeita conflitos dentro do lote. Nenhum parser ou workflow substituído.
- Após instalação: 134 registros de candidatos vigentes do OneDrive, 271 fatos em revisão, fingerprint anterior idêntico. Uma publicação financeira oficial (set/2026 Kawana) com fingerprint idêntico. ACLs das duas RPCs exclusivamente postgres/service_role, SECURITY INVOKER. Os gates transacionais de sete perfis, permissões e chamada sem alvos passaram. Advisor de segurança retornou quatro avisos preexistentes ou não relacionados às funções V3; nenhum para as duas RPCs inspecionadas.
- Duas chamadas reais, lotes de três pela RPC usada pelo 14: status ok, processed/candidates/metrics zero em ambas. Busca dirigida FSC PF: oito documentos filtrados, quatro P2 elegíveis, zero fatos adicionais. Não reabrir exceções sem correção comprovada.
- Não houve acesso direto a n8n/VPS nesta sessão; último estado reportado 03/13B/14 A/B e fiscal ativos, 13C inativos. Nenhuma publicação ou mudança de permissão. PGlite, build Astro, Graphify e aceite visual não executados neste ambiente; teste de regressão V3 versionado para Codex. A integração automática utiliza a mesma RPC já chamada pelo 14, mas o ciclo agendado não foi confirmado aqui.

## Worker fiscal posicional — 13/12

- O worker de conteúdo foi atualizado na Hostinger com uma imagem
  versionada e backup da configuração e imagem anteriores. Saúde, CSV,
  rejeição controlada de XLS/PDF e o endpoint fiscal autenticado passaram.
  A sonda fiscal usou um PDF sintético isolado e validou página, BRL,
  exercício e uma métrica do resumo.
- O ramo fiscal foi salvo como rascunho do workflow 14, depois do
  extrator textual e com as credenciais existentes. A versão operacional
  anterior continua ativa. A migration das RPCs passou no teste local de
  seleção, lease, persistência em revisão e idempotência.
- O conector administrativo do Supabase ficou indisponível nesta sessão.
  A migration, a publicação do ramo e o novo lote real seguem pendentes.
  Nenhum candidato foi gravado nesta etapa.

## Piloto posicional na Hostinger — 13/12

- A execução CLI `53704` do n8n usou a credencial Microsoft existente
  para ler três PDFs da Lábia e cinco do Tributário. Todos retornaram
  HTTP 200, com ETag, tamanho e assinatura conferidos. O workflow
  temporário foi arquivado e os binários de trabalho foram removidos.
- Poppler, Tesseract com português e inglês, openpyxl e xlrd estavam
  disponíveis no worker existente. O diagnóstico posicional rodou como
  sobreposição temporária, sem substituir a imagem em produção. A
  correção para coordenadas fracionárias de margem foi retestada nos
  três originais da Lábia, que ainda não comprovaram moeda e escala.
- O lote fiscal persistiu seis candidatos do Tributário, três por
  ano-calendário em 2023 e 2024, com página, coordenadas, ETag e SHA-256.
  2020 ficou fora por duplicidade com IRPF. A repetição gravou zero.
  O total vigente é 268 e os 262 anteriores preservaram o mesmo hash.
- Os serviços compartilhados passaram no teste de leitura com página de
  origem. O aceite autenticado segue pendente. Setembro/2026 permanece
  oficial e os dois 13C permanecem inativos.

## Recuperação por posição em PDF — 13/12

- O modo local `pdf-layout` do worker documental registra página e
  coordenadas das linhas. Só propõe associação quando encontra um rótulo
  e um valor em caixas distintas, alinhadas e sem outra coluna concorrente.
  O diagnóstico não gera fatos e permanece fora da rota de produção.
- A seleção atual contém três PDFs da Lábia e cinco do Tributário, com
  anos-calendário de 2020, 2023 e 2024. Foi possível conferir referências
  e ETags no catálogo. Não havia cópias originais acessíveis para o piloto.
- A única planilha com causa estrutural identificada na consulta tinha
  `content_limit` e estava em P3, sem direito a claim dirigido. Nenhum
  piloto foi iniciado e as filas 13C permanecem inativas.
- A impressão digital dos 262 candidatos manteve-se igual. Setembro/2026
  permanece a publicação oficial da Kawana.

## Perfis da Rota A — 13/12

- A migration `mvp_route_a_document_extraction_profiles` instalou o
  catálogo de perfis no endpoint que o workflow 14 já chama. Os filtros
  combinam unidade vinculada, versão vigente, tipo, sinais do nome e
  cabeçalhos. A classificação por ID de pasta reforça o roteamento.
- A leitura paralela antes e depois da especialização retornou zero
  documentos elegíveis. O MCP iniciou a execução `53667` e a conferência
  direta da rotina retornou sucesso com zero gravações. Os 262 fatos
  preservaram a mesma impressão digital. Setembro/2026 segue publicado.
- O original Kawana de setembro/2025 já tem conteúdo e candidato na ETag
  vigente. A outra planilha é P3 e tem tentativas esgotadas. Os gates do
  piloto integrado e de ativação do 13C permanecem pendentes.

## Aceite operacional — 13/12

- A execução agendada `53639` do workflow 03 terminou com sucesso.
  Não houve novo documento catalogado desde a conferência de 11/12.
  03, 13B e 14 A/B seguem ativos e os dois 13C seguem inativos.
- Sob a origem OneDrive monitorada, havia 270 planilhas e 15 PDFs
  classificados para OCR com tentativas esgotadas. O único XLSX
  selecionável pela fila genérica é P3, fora do piloto dirigido, e
  tem falha anterior `content_limit`. A pasta de amostras está vazia.
- Em teste isolado, o worker leu o original Kawana de setembro/2025,
  com 2.312 células e 61.323 unidades UTF-16 de saída. O hash da fonte
  foi confirmado e o teste não gravou documentos ou indicadores.
- O Supabase retornou 262 candidatos vigentes e setembro/2026 como
  única publicação Kawana. Dashboard e Financeiro responderam HTTP 200
  e os sete testes de leitura passaram. A conferência visual autenticada
  e o aceite com documento novo seguem pendentes.

## Expansão fiscal e financeira — 11/12

- A conferência encontrou 262 candidatos vigentes. Os 201 anteriores
  permanecem vigentes, com 48 novos fatos da FSC Offshore em 12
  competências e 13 novos fatos da IRPF - FSC nos anos-calendário
  de 2008, 2009 e 2010.
- A migration `mvp_route_a_legacy_irpf_statement_headers` preservou
  as permissões. O n8n iniciou a execução `48992`, que registrou três
  exceções. O lote dirigido na mesma RPC persistiu os três documentos
  comprovados. A repetição gravou zero e a consulta não encontrou
  duplicatas nas novas métricas fiscais.
- As três DREs da Lábia continuam pesquisáveis. Os textos não declaram
  moeda e escala de apresentação. No Tributário, os rótulos e valores
  das competências pesquisadas aparecem separados sem associação
  inequívoca. Setembro/2026 permanece a única publicação da Kawana.
- Dashboard e Financeiro responderam HTTP 200. Os testes dos
  componentes e de isolamento passaram. O aceite na sessão delegada
  continua pendente, com zero concessões ativas.

## Posições de investimentos da FSC Offshore — 10/12

- A Rota A passou a aproveitar os extratos mensais já armazenados
  do OneDrive. A migration `mvp_route_a_fsc_offshore_usd_statements`
  manteve as permissões existentes. O MCP iniciou a execução `48123`.
- A primeira conferência confirmou 12 fatos Offshore em três extratos,
  com zero duplicatas e 201 candidatos vigentes. Os 189 fatos anteriores
  à implantação foram preservados. Setembro/2026 da Kawana segue oficial.
- Dashboard e Financeiro usam séries em USD para posição total,
  disponibilidades, renda fixa e preferenciais, e fundos. Os testes
  com fixtures, a renderização isolada do ApexCharts em Chrome, o build
  e a checagem de tipos passaram. O aceite autenticado segue pendente.

## Extratos mensais da FSC PF — 10/12

- O lote controlado persistiu nove candidatos em cinco extratos, com zero
  gravações na repetição. A Rota A persistiu outros oito candidatos de
  seis extratos. Na conferência, havia 137 candidatos vigentes, com os
  120 anteriores preservados e zero duplicatas nas novas métricas por
  unidade, competência e moeda.
- A migration `mvp_route_a_fsc_pf_statement_balances` preservou o escopo
  OneDrive e as permissões das RPCs. O MCP iniciou a execução `47936`.
  A persistência foi conferida no Supabase, pois o n8n não retém o histórico.
- Os gráficos locais da FSC PF reconhecem posição consolidada de
  investimentos e saldo de conta corrente com aplicações automáticas
  como séries distintas em BRL. Build, checagem de tipos e testes SQL
  passaram. O navegador falhou com `os error 3` e havia zero concessões.
- A fila elegível do 13C continua vazia. Há 58 planilhas e oito OCRs
  com três tentativas esgotadas. Setembro/2026 da Kawana segue oficial.

## Execução operacional da FSC Consolidado — 09/12

- O lote autorizado gravou 20 fatos em revisão em dez documentos do
  OneDrive. A repetição gravou zero e a impressão digital dos 100 fatos
  anteriores permaneceu igual. Total vigente: 120. Setembro/2026 da
  Kawana permanece a publicação oficial.
- A migration `mvp_route_a_onedrive_independent_facts` atualizou as
  três rotinas do Supabase usadas pela Rota A. As duas de seleção agora
  exigem OneDrive e as permissões do banco foram preservadas. O
  workflow 14 manteve o agendamento e a Rota B.
- O MCP iniciou a execução `46926`. O workflow está configurado sem
  histórico de execução. Um lote controlado direto nas duas RPCs
  retornou sucesso e zero documentos elegíveis.
- 03 e 13B ativos. 13C Spreadsheet e OCR inativos, com zero documentos
  elegíveis para piloto. As duas páginas locais responderam HTTP 200.
  O aceite visual autenticado segue pendente, com zero concessões
  delegadas e falha os error 3 no auxiliar do navegador.

## Lote complementar da FSC Consolidado — 09/12

- Preparado o lote privado com dez documentos, ETags e hashes de
  evidência. O teste local gravou dez registros complementares com vinte
  fatos, preservou patrimônio líquido e gravou zero na repetição.
  Uma ETag divergente bloqueou a transação. Nenhuma gravação remota.
- Workflow 14 ativo com rotas A e B. A seleção incremental P1/P2
  mantém as métricas independentes. A restrição explícita a OneDrive
  nas duas rotinas de texto está preparada localmente.
- O Supabase confirmou 100 candidatos de OneDrive vigentes. O aceite
  visual com conta delegada aguarda concessão por unidade.

## Gráficos e leitura financeira — 09/12

- Dashboard e Financeiro usam KPIs compactos e barras do ApexCharts,
  separados por moeda e natureza. A tabela por competência antecede
  as fontes documentais. A cobertura fica recolhida. A recusa de acesso
  ao estado da revisão não invalida a leitura das publicações.
- Na FSC Consolidado, a prévia sem gravação validou 20 fatos de patrimônio
  consolidado e 20 de patrimônio líquido nas mesmas dez competências.
  Os 20 de patrimônio líquido já estão persistidos. O lote complementar
  exige autorização e tratamento idempotente dos documentos processados.
- Setembro/2026 da Kawana é oficial, com origem OneDrive. A leitura
  delegada continua sem concessões ativas. O auxiliar do navegador
  falhou com os error 3. As duas páginas locais responderam HTTP 200.

## Variante histórica Kawana 12A.3 — 08/12

- O XLSX original de junho/2025 passou no modo local opcional
  `--kawana-itau-2025`. A aba Itaú Apl Kawana tem saldo de abertura e
  fechamento sem movimentação, com referência direta a J5. A verificação
  das fórmulas rejeita dependências em abas extras, nomes e vínculos
  externos usados.
- Receita, despesa e resultado foram conciliados na coluna mensal.
  O saldo segue pendente de conciliação bancária, com referências às
  células do resumo e da aba de aplicações. Nenhuma gravação remota.
- Os casos sintéticos de janeiro a agosto/2026 e a matriz privada de
  32 fatos passaram na regressão local. Setembro/2026 real também passou
  em leitura local. Os oito XLSX de janeiro a agosto não estavam
  disponíveis para uma nova execução direta dos originais.

## Leitura compartilhada do Dashboard e Financeiro — 08/12

- O filtro único oferece todos os períodos ou recortes por ano, mês e data
  de posição. Cada opção indica a disponibilidade de dados oficiais,
  revisão autorizada, catálogo e períodos confirmados de DRE. A troca de
  unidade limpa o período anterior. Os filtros mensais das abas operacionais
  continuam disponíveis em suas rotas.
- A leitura normaliza os cinco formatos de fatos no mesmo contrato. O
  catálogo fornece anos classificados para 57 documentos do IRPF e 55 do
  Tributário. Os 32 fatos fiscais em revisão são anuais. O Consolidado
  mantém a precisão mensal quando não há dia comprovado e separa BRL e USD.
  A visualização da Lábia mantém os períodos internos separados do catálogo.
- O baseline verificado permanece em 100 indicadores em revisão: Kawana 14,
  FSC PF 26, FSC Consolidado 20, FSC Offshore 8, IRPF 13 e Tributário 19.
  A Lábia mantém as DREs documentais. Candidatos da versão vigente são
  recarregados ao abrir a página ou trocar o recorte.
- Setembro/2026 permanece como publicação oficial única. A reconciliação
  12A.3 foi exercitada em banco local isolado. A operação real de
  janeiro a agosto aguarda a autorização de Fabio. O leitor delegado
  não recebe o ETag pela RPC atual, portanto esse campo fica ausente.
- Build, check e 14 testes locais passaram. As duas rotas locais
  responderam HTTP 200. O aceite autenticado segue pendente por falha
  no auxiliar do navegador (os error 3). Não houve mutação remota.

## Testes finais de entrega — 08/12

- O Supabase retornou zero concessões ativas de leitura e zero documentos
  na pasta de amostras 13C, incluindo zero XLSX e PDFs com ETag. Os dois
  originais selecionados seguem sem autorização registrada. Nenhum piloto
  nem teste com arquivo inédito executado.
- O n8n confirmou 03, 13B e 14 ativos e os dois 13C inativos.
- `/dashboard/` e `/financeiro/` responderam HTTP 200 em localhost:4321.
  O navegador automatizado falhou ao iniciar o auxiliar local
  (`os error 3`), deixando o aceite autenticado dos sete perfis pendente.

## Encerramento da extração inicial — 07/12

- Dashboard e Financeiro compartilham a seção Informações relevantes.
  A consulta usa a unidade da sessão, pagina textos P1/P2 e abre prévias
  autorizadas. Os cartões documentais ficam separados dos indicadores
  oficiais e dos candidatos em revisão.
- Para Lábia, a seção abre filtrada em DREs. As prévias atuais de três
  documentos confirmam um acumulado de 01/01 a 31/07/2026 e um exercício
  encerrado em 31/12/2025. A terceira tem julho/2026 apenas no catálogo.
  Os cartões registram a pendência de moeda de apresentação.
- Permanecem 100 indicadores em revisão, sem nova triagem nem gravação
  nesta etapa. As próximas extrações incrementais usam o contrato JSON e
  o avaliador existentes. 03, 13B e 14 A/B foram preservados.
- Build, check e dois testes de build estático passaram. O aceite visual
  da conta delegada segue pendente, com zero concessões ativas. Os
  originais de 13C aguardam a autorização de Fabio para pilotos isolados.

## Otimização da extração — 07/12

- Prévia somente leitura por documento e ETag em 12 fontes da Kawana,
  selecionadas nas famílias já triadas e com competências distintas dentro
  de cada família. Zero indicadores comprovados para gravação. O baseline
  permanece em 100 indicadores em revisão.
- Os seis documentos do recorte de balanços são balancetes de verificação
  com colunas de movimentação. Os seis têm contexto de data, mas nenhum
  demonstra a moeda de apresentação ou vincula uma linha de patrimônio
  líquido a um único valor. O saldo de uma conta ou coluna de movimento
  não comprova o total patrimonial.
- Os seis documentos do recorte de investimentos são extratos. Cinco
  mencionam moeda e têm rótulos de saldo, mas nenhum vincula um valor
  inequívoco ao total consolidado com data de posição. A data do catálogo
  e a presença da moeda em outro trecho não resolvem essa associação.
  Documento, vínculo com a unidade e ETag passam nos 12.
- O contrato JSON de proposta exige prova textual por linha para tipo,
  métrica, valor, moeda, período e natureza. O teste aceitou uma proposta
  sintética válida e rejeitou seis variantes. Não houve interpretação por IA.
- Dashboard e Financeiro usam a consulta paginada existente. Candidatos
  válidos aparecem ao carregar ou atualizar o recorte autorizado, conforme
  unidade, período, moeda e natureza. Nenhuma nova renderização autenticada
  foi comprovada nesta etapa.

## Famílias do acervo — 07/12

- Os 205 extratos FSC PF com alvo explícito foram agrupados pelos sinais do
  texto: 91 com ações, 80 de renda fixa, fundos ou previdência, 31 de conta
  ou movimentações e 3 sem família. A regra aprovada de subtotal bruto de
  ações reconheceu 20 versões de posições já presentes. Zero datas novas.
- Entre os 1.635 textos sem família ativa, os recortes mais promissores foram
  extratos de conta (370), balanços ou balancetes (69) e posições de
  investimentos (21). São rótulos de triagem. A prévia por ETag exige título
  inequívoco, data da posição, moeda explícita e linha única de cada métrica.
  Os testes positivos e negativos cobriram as três métricas, ambiguidade,
  ausência de moeda, divergência de competência e valor mal formatado.
  A amostra real de oito documentos com valor e moeda explícitos não
  satisfez o contrato completo. Zero novas gravações nesta etapa.
- Lábia: uma DRE cobre 01/01 a 31/07/2026 e deve ser tratada como acumulada.
  Outra confirma exercício encerrado em 31/12/2025. O terceiro texto é
  catalogado em julho/2026, sem período interno comprovado. Os três não
  comprovam a moeda no texto, portanto seguem disponíveis como documentos.
- Dashboard e Financeiro já compartilham a consulta de candidatos por
  unidade e período e o gráfico separado por moeda e natureza do valor.
  A lista do proprietário agora pagina além dos primeiros 100 documentos
  por unidade. As quatro novas posições do lote anterior passaram pelo
  contrato de dados do gráfico. Build e check locais passaram. Permanecem
  100 indicadores em revisão. O aceite visual da conta delegada
  continua condicionado à concessão pelo proprietário.

## Aproveitamento do catálogo — 07/12

- O lote por documento e ETag processou quatro extratos da FSC PF com texto
  existente. Persistiu quatro posições em revisão, de maio/2024, abril e
  agosto/2025 e maio/2026. A transação verificou a origem e o conteúdo de
  cada resultado. A repetição gravou zero. O total consultável subiu de
  96 para 100 indicadores em revisão.
- O recorte por assunto alcançou 2.266 documentos com texto nas sete
  unidades, após o lote. Entre eles, 205 extratos da FSC PF exigem alvo
  explícito e 1.635 textos não têm o cabeçalho de uma família habilitada.
  Essas contagens medem a triagem, sem confirmar novos indicadores.
- A busca em todo o catálogo encontrou 749 versões XLSX dentro do limite
  e 15 PDFs já marcados `needs_ocr`. Nenhuma versão nova elegível para o
  13C. Os 15 OCR esgotaram as tentativas. Entre 101 outros PDFs sem texto
  dentro do limite, 11 estão na rota PDF, ainda sem diagnóstico OCR.
- A seleção privada guarda um XLSX Kawana de julho/2024 já extraído e
  um extrato tributário para diagnóstico PDF. 03, 13B e 14 A/B ativos.
  Ambos os 13C inativos, sem novos pilotos.
- Zero concessões de leitura delegada. O navegador retornou
  `The browser access host is unavailable` ao tentar o aceite visual local.

## Execução das automações — 07/12, antes do lote seletivo

- Os ciclos normais do 03 às 10h00 e 10h15, execuções `42444` e `42463`,
  gravaram o cursor Delta e retornaram zero eventos. Após o segundo ciclo,
  o catálogo confirmou zero pastas, zero amostras e zero versões elegíveis
  ao 13C. Nenhum piloto ou nova cadeia ponta a ponta pôde ser executado.
- 03, 13B e 14 A/B estavam ativos. Os workflows 13C Spreadsheet e 13C OCR
  estavam inativos. A Rota A não tinha novos textos elegíveis para o
  avaliador de famílias. Permanecem 96 indicadores em revisão.
- Zero concessões ativas de leitura delegada. O aceite autenticado
  da conta delegada aguarda a concessão explícita de Fabio.

## Integração controlada — 06/12

- Migration `20261206153350` instalada após backup privado. O teste
  transacional confirmou 14 indicadores da Kawana para a conta delegada
  somente durante a concessão, bloqueio em outra unidade, RLS direta
  intacta, revogação e rollback das permissões. Resultado persistente:
  zero concessões e uma publicação oficial.
- No Dashboard local, o proprietário seleciona a unidade e abre
  **Gerir leitura de candidatos** para conceder ou revogar explicitamente.
  Revisão, reconciliação e publicação usam os controles anteriores.
- 03, 13B e 14 A/B preservados. Os canônicos 13C foram guardados em backup
  e o gerador local restringe o piloto a documento e ETag autorizados. A
  pasta `Deskboard KPIs/Kawana/Amostras 13C/` ainda não foi catalogada.
  Zero arquivos elegíveis, zero pilotos e os dois 13C continuam inativos.
- Os 96 indicadores e a cadeia de versões já processadas seguem verificados.
  A execução 03 `40810` gravou o cursor Delta e retornou zero eventos.
  A validação ponta a ponta com arquivo inédito e o aceite visual autenticado
  ainda dependem de amostras e da sessão do usuário.

## Leitura delegada e automações — 06/12

- A delegação 12A.3 vigente é para reconciliação técnica da Kawana.
  A proposta local de leitura exige concessão ativa do proprietário para
  um membro da unidade e é revogável. A RPC retorna candidatos da versão
  atual, período e nome de origem. A instalação não concede acesso.
  Nenhuma mudança de permissão foi aplicada ao Supabase.
- A role autenticada do proprietário confirmou 96 indicadores, sem incremento
  desde o recorte anterior: Kawana 14, FSC PF 22, FSC Consolidado 20, FSC
  Offshore 8, IRPF - FSC 13 e Tributário 19. Lábia tem 16 documentos com texto.
  O navegador automatizado segue indisponível para o aceite visual.
- 03, 13B e 14 A/B seguem ativos. Execução 03 `40772` confirmou o cursor
  Delta e zero mudanças. A trilha OneDrive/Supabase liga 30 documentos à
  Rota A com ETag atual, incluindo o PDF da execução 13B `7699`.
  Nenhum arquivo inédito passou pelo fluxo nesta verificação.
- 13C sem elegibilidade: 58 planilhas e oito OCR esgotados. Os dois
  workflows continuam inativos. A pasta Kawana já é monitorada. Ainda não há
  subpasta de amostras registrada. O caminho de piloto proposto consta em
  `NEXT_TASKS.md` e exige autorização do proprietário.

## Plano 2.0 — apresentação e acesso em 05/12

- O teste sob RLS da conta administradora delegada da Kawana retornou sete
  unidades no catálogo, uma publicação da Kawana e zero documentos com
  candidatos. O perfil proprietário retornou os 96 indicadores em revisão
  já conferidos. As capturas não identificam a conta efetivamente usada.
- Dashboard e Financeiro exibem um aviso de acesso à revisão e operam a
  fonte oficial independentemente. O topo oculta cartões vazios e fluxo de
  caixa quando faltam entradas e saídas reais. Os filtros da revisão usam
  competências dos candidatos, incluindo os anos fiscais sem mês.
- A apresentação usa perfis por unidade e mantém moedas e períodos
  separados. Lábia mostra distribuição documental por ano e suas fontes.
  A revisão tabular mantém referência à linha ou célula.
- Sem original elegível em Spreadsheet e OCR. A Rota A continua processando
  e registrando exceções no Supabase. Aceite visual na sessão original
  ainda pendente.
- A consulta de proveniência confirmou os PDFs das execuções 13B `7699`,
  `3730` e `3728`, com candidatos posteriores da Rota A e a mesma ETag.
  Essa evidência é de fontes já processadas. A entrada de uma versão inédita
  ainda depende de um arquivo real elegível.

## Finalização local — 05/12

- A consulta com a role autenticada do proprietário confirmou os 77
  candidatos iniciais mais 19 da Rota A (cinco IRPF - FSC e 14 Tributário).
  Os 96 registros atuais são compatíveis com os gráficos. Uma conta sem
  acesso consultou zero registros.
- Dashboard e Financeiro disponibilizam seis unidades com gráficos em
  revisão, separados por período, moeda e unidade. Setembro/2026 da Kawana
  é a publicação oficial. Lábia permanece documental.
- O Dashboard mostra trechos P1/P2 da unidade e período, em páginas de
  quatro documentos. A RPC só devolve a prévia limitada a 4.000 caracteres.
  Em Lábia, julho/2026 retornou duas prévias e ambas bloquearam origem incorreta.
- 03, 13B e 14 ativos. Sem versões elegíveis no 13C (58 planilhas e oito OCR
  com tentativas esgotadas). O OCR existente já trabalha página a página.
  Reunir segmentos em um único texto mantém o teto global da persistência.
  Ambos os 13C seguem inativos.
- Navegador automatizado indisponível. O aceite visual autenticado segue
  com o roteiro manual de `NEXT_TASKS.md`.

## Persistência universal — 04/12

- Migration `20261204154412` instalada. O piloto gravou 45 indicadores em
  revisão, provenientes de 25 documentos. ETags e hashes da evidência
  coincidiram, RLS passou e a repetição inseriu zero. O total de publicações
  oficiais segue em uma competência.
- FSC Consolidado: 20 (10 em 2025, 10 em 2026); FSC Offshore: oito
  (três em 2025, cinco em 2026); FSC PF: quatro posições P2 (duas em 2025,
  duas em 2026); IRPF - FSC: oito (cinco em 2011, três em 2015);
  Tributário: cinco em 2025. As três DREs de Lábia seguem pesquisáveis,
  sem evidência textual ou metadados que confirmem a moeda.
- Workflow 14 publicado na versão `1fbe5406-5701-4f99-87e3-e9e8c9b48f31`.
  O nó de famílias segue o processamento P1 da Rota A, com três documentos
  por ciclo, o mesmo bloqueio da fila durável e as rotas existentes.
  Primeiro lote incremental direto: três exceções, zero indicadores.
  A execução agendada `37187` gravou mais três exceções, sem indicadores.
  A versão anterior e o recorte do piloto estão no backup privado.
- Migration de recuperação 13C `20261204154736` instalada. A reserva adicional
  exige documento, ETag e SHA-256, preserva o contador original e registra
  o job anterior. ETags dos seis originais verificadas antes e depois dos
  downloads nas execuções `37184`, `37188` e `37191`.
  Três planilhas são OOXML criptografadas em contêiner OLE. OCR retornou
  `no_content` em dois PDFs e `content_limit` em um.
  Zero tentativas adicionais reservadas. Spreadsheet e OCR seguem inativos.
  O workflow temporário de diagnóstico foi arquivado.

## Sprint de conteúdo e automação — 03/12

- Amostra das fontes com texto da ETag atual: FSC Consolidado, 20 valores
  patrimoniais arredondados (10 de 2025 e 10 de 2026); FSC Offshore, oito
  posições em USD (três de 2025 e cinco de 2026); IRPF - FSC, oito métricas
  fiscais (cinco de 2011 e três de 2015); Tributário, cinco métricas fiscais
  distintas de 2025. Três cópias fiscais da mesma fonte ficaram fora da
  contagem. Lábia mantém as DREs pesquisáveis: a amostra não comprovou
  moeda declarada para extrair valores.
- FSC PF: quatro posições P2 confirmadas em 31/07/2025, 30/09/2025,
  31/03/2026 e 30/04/2026. Conferidos data, subtotal, cabeçalho,
  linha e ETag. Nenhum indicador novo foi persistido.
- 13C: escolhidas três ETags XLSX e três OCR. Os jobs armazenam
  `extraction_failed` e três tentativas, sem detalhe da causa. Os históricos
  16495, 16470, 16477, 10710, 10717 e 10666 não estão disponíveis no n8n.
  A fila tem teto de três tentativas e nenhuma RPC de recuperação. Seleção
  privada em `.local/mvp-content-sprint/selection.json`. Zero retries.
- Dashboard e Financeiro abrem a pesquisa documental por unidade.
  Documentos aceita links de ano/categoria e filtra textos P1/P2. Gráficos
  em revisão separam BRL de USD e posição de período anual, mensal ou
  acumulado. Totais oficiais continuam separados. As três páginas passaram
  no HTTP local. Aceite no navegador autenticado ainda pendente.

## Entrega local do MVP — 03/12

- Frontend em `http://localhost:4321`. Publicação, domínio, DNS, HTTPS e
  Traefik do frontend estão suspensos. n8n e workers seguem na Hostinger,
  com Supabase em produção.
- MCP confirmou 03, 13B e 14 ativos. O 14 mantém as rotas A/B e o cron
  de cinco minutos. Os dois 13C estão inativos. A fila atual tem zero
  pilotos elegíveis: 58 planilhas e oito OCR com tentativas esgotadas.
- A Rota A tem 348 resultados. Há 18 posições da FSC PF em revisão
  (10 de 2024 e oito de 2025) e 14 fatos históricos da Kawana
  (dois de 2024 e 12 de 2025). Setembro/2026 continua oficial.
- A triagem P2 reaproveitou 200 textos e encontrou 18 observações do subtotal
  bruto de ações da FSC PF. Quatorze coincidem em data, métrica, moeda e valor
  com resultados P1. Quatro são distintas (duas de 2025 e duas de 2026),
  pendentes de revisão de origem e autorização de gravação. Nenhum novo fato gravado.
- Dashboard e Financeiro exibem cobertura e contagem por ano/categoria,
  além de gráficos de revisão separados por natureza. Documentos reutiliza
  pesquisa, prévia e filtros das sete unidades. São 4.285 textos dos 4.728
  documentos, com sete textos ainda sem unidade associada.
- `/dashboard/`, `/financeiro/` e `/documentos/` retornaram HTTP 200 em
  localhost. Build, check e nove testes de regressão passaram. O aceite
  visual com sessão autenticada ficou pendente por indisponibilidade do
  controle do navegador. A prévia e a RLS foram exercitadas nos testes SQL.

## Publicação do frontend — histórico suspenso desde 03/12

- Host autorizado `fabio.jasperdesign.com.br`, com registro A para
  `187.127.38.70`. Os quatro servidores autoritativos ainda não retornam
  registro A para esse nome. O controle do navegador não conseguiu
  identificar a URL ativa para acessar o painel DNS.
- A imagem `fabio-dashboard:20261202-cb354c50` permanece pronta no VPS.
  O Compose passou na validação com o domínio definitivo. A ativação da
  rota, o certificado e o aceite final aguardam a resolução do DNS.
- A RPC `document_text_preview` foi instalada na migration
  `20261203130629`. O teste sob RLS retornou até 4.000 caracteres para o
  proprietário e zero resultados para outra conta, origem ou unidade.
  A role anônima segue sem execução. 03, 13B e 14 confirmados ativos.

## Entrega do frontend — validação anterior à publicação

- A imagem `fabio-dashboard:20261202-cb354c50` está preparada no
  `srv2004641`. O ensaio isolado confirmou Dashboard, Financeiro,
  Documentos, Configurações e health check. A imagem roda sem privilégios.
  O pacote foi verificado por SHA-256 e contém apenas a saída estática e
  a configuração de publicação. `.env`, `.git`, SQL interno e as rotas
  locais de reconciliação retornaram 404 no container de teste.
- O Dashboard agora tem a seção **Documentação e próxima versão**.
  Indicadores oficiais e candidatos históricos continuam em áreas próprias.
  Sob a RLS do proprietário, a consulta verificou sete unidades, filtros
  combinados com busca por conteúdo, setembro/2026 oficial e 14 candidatos
  históricos. A conta de controle retornou zero registros do proprietário.
- A prévia de até 4.000 caracteres passou no teste isolado de sessão,
  unidade e origem. A RPC ainda aguarda a instalação na janela de entrega.
  O domínio de publicação segue sem autorização. HTTPS e aceite em sessão
  real no frontend ficam pendentes. O container de teste foi encerrado.

## Admissão automática da Rota B — 02/12

- Migration `20261202134510` aplicada. Backup privado contém a definição das
  RPCs, as permissões anteriores e o procedimento de rollback. A RLS foi
  preservada. Somente `service_role` recebeu `INSERT` nas quatro colunas
  necessárias para admissão.
- O 14 mantém a versão publicada `bc8e4f81-736e-4bf8-b16e-1d9fbd0dc4d7`.
  A chamada com apenas o proprietário ganhou a seleção automática na RPC
  existente. O agendamento preserva um documento por ciclo de cinco minutos.
- A execução agendada `33380` admitiu julho/2023 automaticamente e registrou
  a incompatibilidade sem criar candidato. Os gates em produção confirmaram
  repetição sem nova gravação, RLS do proprietário, isolamento de outra conta
  e bloqueio mútuo das rotas A/B durante o lease.
- Dois ciclos atingiram o limite de oito segundos do PostgREST antes de
  reservar documento. A migration `20261202141344` limita a consulta ao
  catálogo às versões pré-filtradas. A seleção levou 130 ms no `EXPLAIN
  ANALYZE` em produção, com a função anterior preservada para rollback.
- As oito versões da Kawana foram admitidas pelo cron e concluídas. De
  dezembro/2022 a julho/2023, os IDs por competência são `33437`, `33392`,
  `33430`, `33386`, `33418`, `33399`, `33424` e `33380`. Todas ficaram em
  exceção por conteúdo inesperado na capa, sem candidatos novos.
- Estado final da Rota B: 27 versões, sete relatórios com 14 candidatos em
  revisão, 20 exceções, zero duplicatas, pendências, leases ou interrupções.
  Setembro/2026 permanece publicado. A seleção opera por proprietário,
  unidade ativa e layout. A admissão de uma ETag diferente foi testada
  localmente. Os oito casos em produção eram primeiras admissões, e as
  filas do 13C continuam desabilitadas para produzir novos hashes.

| Unidade | Documentos | Com texto | Resultados da Rota A | Candidatos da Rota B |
| --- | ---: | ---: | ---: | ---: |
| FSC Consolidado | 21 | 21 | 12 | 0 |
| FSC Offshore | 458 | 445 | 0 | 0 |
| FSC PF | 1.221 | 1.024 | 49 | 0 |
| IRPF - FSC | 628 | 585 | 0 | 0 |
| Kawana | 1.605 | 1.490 | 283 | 14 |
| Lábia | 23 | 16 | 4 | 0 |
| Tributário | 759 | 697 | 0 | 0 |

## Cobertura anterior à admissão automática

- Workflows 03, 13B e 14 ativos. O 14 executa as rotas A e B a cada cinco
  minutos. B processa um documento por ciclo, com concorrência 1 e lease
  compartilhado de quatro minutos. C permanece desligada.
- Catálogo com 4.728 documentos ativos, 4.285 com texto e sete unidades
  ativas. A Rota A registrou 348 resultados: 18 candidatos em revisão,
  53 exigem original e 277 são exceções.
- A Rota B concluiu as 19 admissões: sete relatórios geraram 14 candidatos
  em revisão e 12 relatórios ficaram em exceção. Os ciclos `33323`, `33316`
  e `33329` concluíram agosto–outubro/2023 com conteúdo inesperado na capa.
  Zero documentos pendentes na fila admitida, interrupções, duplicatas ou
  leases ativos/expirados na conferência. Duração média entre claim e gravação
  de 3,24 s, com máximo de 5,97 s. Setembro/2026 segue publicado.
- O Dashboard local e Documentos responderam HTTP 200. A política do
  proprietário dá acesso a sete unidades, 4.285 documentos com texto e 14
  candidatos históricos. Os gráficos históricos selecionam relatórios com
  candidatos. As exceções permanecem na trilha da automação.
- A Rota B consome a lista de admissões e descobre novas versões elegíveis
  quando a fila está vazia. A seleção exige proveniência de um job XLSX
  concluído pelo 13C para a mesma ETag e um layout reconhecido pelo worker.
  A consulta somente leitura encontrou as oito versões processadas no
  lote acima. A Rota A estava sem documentos elegíveis pendentes.

## Rota B histórica publicada — 02/12

- O worker `12a3-historical-cover-v4` está saudável no VPS. A regra de capa
  verifica células de apresentação, trata mesclagens pelo valor mestre e
  bloqueia referências da capa, nomes definidos usados em fórmulas e
  dependências dinâmicas ou externas. Backup anterior verificado por SHA-256.
- O lote de dez XLSX foi baixado com ETag antes e depois do download e
  verificação de SHA-256 na RPC. Nove testes anteriores gravaram exceções
  sem fatos. Março/2024, execução `33310`, gravou despesa e resultado como
  candidatos, com célula de origem. Receita e saldo permanecem em revisão.
- O Supabase confirmou RLS, repetição com zero inserções e bloqueio das
  rotas A/B durante o mesmo lease. A versão publicada do 14 é
  `bc8e4f81-736e-4bf8-b16e-1d9fbd0dc4d7`. B usa o cron existente e um
  documento por ciclo. Agosto a outubro/2023 foram admitidos para expansão.
  O primeiro ciclo agendado, `33316`, registrou setembro/2023 com capa de
  conteúdo inesperado e zero candidatos. Os 12 candidatos anteriores e
  setembro/2026 publicado foram confirmados após o piloto.

## Piloto histórico da Rota B — 01/12

- Seis originais Kawana (jul–dez/2025) validados. Para agosto–dezembro,
  Microsoft Graph confirmou a ETag antes e depois de cada download. O
  workflow temporário foi despublicado e arquivado.
- Supabase registrou seis resultados no repositório existente de candidatos,
  versão `kawana-12a3-historical-review-v1`. Cada competência tem despesa e
  resultado conciliados, receita ambígua e saldo sem conciliação bancária.
  A repetição manteve registros e timestamps. RLS retornou seis ao
  proprietário e zero ao controle. Backup e rollback específicos são privados.
- A Rota A mantém 348 registros, 03/13B/14 seguem ativos e as tabelas
  financeiras oficiais ficaram intactas. A interface local tem uma seção
  histórica separada dos gráficos oficiais. Build e check passaram.
- Migration `20261201130208` instalada. As RPCs da Rota B são restritas ao
  `service_role` e compartilham o lease do 14. O Supabase confirmou seis
  ETags admitidas, todas processadas, 12 candidatos e fila vazia.
- Workflow 14 (`F14inc12A3Pilot1`) atualizado em rascunho
  `39c73031-d950-4fc4-887c-704ad96ab1bf` com B desligada. A versão publicada
  `fec76866-34ca-4a2e-91f5-a86883d1a46b` continua operando a Rota A. 03 e
  13B seguem ativos. Nenhuma nova execução da Rota B ou gravação de candidatos.
- O SSH foi confirmado como `root` no `srv2004641`. O worker financeiro roda a
  imagem `12a3-historical-review-v1` e responde HTTP 200 na rede privada do n8n,
  com concorrência 1. Imagem anterior e Compose estão no backup privado do VPS,
  com SHA-256 verificado.
- Junho/2025 foi obtido diretamente na biblioteca do OneDrive, com o tamanho do
  catálogo. O worker implantado confirmou o SHA-256 e devolveu
  `unsupported_layout_or_period`, sem métricas. A aba `Itaú Apl Kawana` não
  consta no contrato. Os textos das ETags atuais de janeiro a maio indicam a
  mesma aba. As seis ETags admitidas continuam sem mudança. A execução manual
  `32179` do rascunho não registrou resultados históricos. Rota B desabilitada.
- Os gráficos históricos estão no build local. O hPanel acessível não lista
  hospedagem web e as abas do Dashboard identificadas apontam para
  `127.0.0.1`. A primeira publicação foi preparada para o VPS via Traefik.
  A RPC de prévia ainda não foi instalada.
- Triagem nova por inventário de abas da ETag corrente em 38 XLSX P1 ainda
  não processados pelo parser histórico. Nenhum encaixa no contrato atual.
  Lote privado de dez exceções da Kawana, 01–08/2024 e 11–12/2023, contém
  `Capa Relatório2` fora do contrato. Zero novos downloads, gravações ou
  execuções integradas nesta triagem. Rota B segue desabilitada.
- Janeiro/2026 permanece preparado, com zero delegações ativas da Kawana.

## Delegação de reconciliação — instalada em 30/11

- A concessão é explícita e restrita ao administrador já vinculado
  à Kawana. Operações gravam o autor real na trilha de revisão e mantêm Fabio
  como proprietário dos fatos. A revogação mantém o histórico da concessão.
- Migration `20261201000533` aplicada com backup privado da definição e ACL
  e script privado de rollback. Supabase confirmou proprietário inalterado,
  ACL preservada, zero concessões e zero substituições. Setembro continua
  publicado. A interface local aguarda a concessão explícita do proprietário.
- O original de julho/2025 foi recuperado pelo Microsoft Graph, com a mesma
  ETag antes e depois. O XLSX passou em CRC, estrutura OOXML e proteção.
  O parser local confirmou despesa e resultado com referências. Receita
  ficou em revisão por duas origens e saldo por falta de conciliação
  bancária. XLSX e evidência ficaram na pasta privada local. O workflow
  temporário foi despublicado e arquivado. 03, 13B e 14 seguem ativos, e B
  segue desabilitada.

## Retomada com sessões autorizadas — 30/11

- Os quatro fatos de janeiro, ETag, células e revisões passaram no gate.
  O hash de janeiro foi registrado em `financial_private`; zero substituições
  ou decisões de revisão foram gravadas. Setembro confere com o backup.
  A página e a API existem somente em `astro dev`. A API local carrega o
  manifesto privado após validar a sessão do Hub, confirma a propriedade
  sob RLS e só chama a RPC em operação manual. O build não contém as rotas
  locais nem o manifesto. O cadastro distingue a conta proprietária da
  conta administradora delegada. A matriz privada de 32 fatos permanece candidata.
- O host do navegador do Codex estava indisponível. O operador abriu o
  Web Console, aguardando evidência de destino publicado e de backup. O
  frontend candidato compilou e foi empacotado em `.local/deploy/`.
- O modo local `--historical-review` registra evidências conciliadas de
  despesa e resultado e separa receita ambígua e saldo sem conciliação
  bancária. Passou em fixture de julho/2025 e bloqueou aba desconhecida.
  O original ainda precisa passar no piloto. Nenhuma alteração nas rotas.

## Finalização operacional — 30/11

- Automação remota: 14 ativo somente na Rota A, com gatilho agendado
  `29734` observado no n8n. O 03 concluiu o gatilho `29732`. O 13B segue
  ativo. O Supabase manteve os 348 resultados duráveis. A retenção do 14
  não conserva os detalhes do gatilho após seu término.
- Julho/2025: a execução privada `29730` verificou identidade, ETag antes
  e depois do download e a assinatura ZIP. O worker 12A.3 retornou
  `422 invalid_xlsx`. O workflow temporário foi arquivado. Nenhum
  indicador foi persistido. O texto da mesma ETag registra 13 abas e
  mês coerente, mas desloca o rótulo TOTAL do resumo para A11, com fórmula
  em B11, e os rótulos de receitas para A20/A21. Ambos os valores conciliam
  no texto, sem uma origem única comprovada. A Rota B segue desabilitada.
- Janeiro a agosto/2026 continuam sem reconciliação e sem publicação.
  A matriz privada de 32 fatos permanece pendente da sessão do proprietário
  e da conferência do responsável. Setembro segue publicado com receita,
  despesa, resultado e saldo.
- O SSH retornou `Permission denied (publickey,password)`. Sem destino
  confirmado e backup recuperável, a RPC de prévia e o frontend aguardam.
  A atualização da documentação interna do Dashboard foi feita localmente.

## Expansão operacional — 30/11

- Rota A do 14 ativa, 03 e 13B ativos. 348 resultados duráveis (332 além
  do primeiro ciclo): 18 candidatos, 277 exceções e 53 originais pendentes.
  Zero chaves duplicadas, leases ativos ou vencidos e erros HTTP observados
  desde a ativação. Última gravação às 02h25 locais.
- Zero competências reconciliadas e zero manifestos registrados. A conta
  proprietária tem identidade de e-mail confirmada, e o formulário local
  em `http://127.0.0.1:4321/login/` foi aberto para entrada do responsável.
  A matriz privada única de 32 fatos segue pronta. Setembro publicado.
- Os quatro binários históricos não estavam no workspace privado. A evidência
  NDJSON com ETag correspondente confirma a competência e abas com conteúdo
  fora do conjunto do 12A.3: 12/2022, 01/2023 e 01/2024 têm seis abas
  observadas, uma inesperada em cada. 01/2025 tem 14 abas, três inesperadas.
  Isso explica a rejeição da estrutura estrita. CRC, XML e proteção dos
  quatro originais continuam sem verificação local.
- O diagnóstico local preserva a causa do parser em saída privada e
  verifica o contêiner com a biblioteca padrão. Controles distinguiram ZIP
  inválido, XLSX íntegro e divergência de competência no parser. Check passou.
- Dos 37 históricos, jul–dez/2025 têm as 13 assinaturas de abas e o
  período esperado no texto. Julho é o único selecionado no manifesto
  privado do piloto B. O catálogo tem zero candidatos elegíveis para
  a rota financeira atual. B segue desabilitada.
- SSH alcançou o VPS e validou a chave do host. O cliente local não ofereceu
  chave e não encontrou agente SSH. O hPanel listou o VPS correto.
  O backup do frontend publicado e a RPC de prévia seguem pendentes.

## Encerramento operacional — 29/11

- Produção recebeu as migrations `20261130022725` (fila durável),
  `20261130023247` (correção do timeout) e `20261130023009` (supersessão 12A.3).
- Pilotos `28847` e `28849` falharam com HTTP 500 e timeout SQL
  `57014`. O 14 foi restaurado e sua RPC bloqueada. A correção limitou a
  classificação aos documentos considerados e reduziu os cruzamentos de linhas.
  Piloto `28855` gravou seis candidatos com ETag e evidência conferidas.
  A repetição `28857` manteve seis chaves únicas. RLS mostrou seis registros
  ao proprietário e zero ao controle. A RPC retornou `busy` sob lease.
- Workflow 14 ativo somente na Rota A. No primeiro ciclo agendado, às
  23h35 de 29/11, o Supabase registrou dez resultados adicionais.
  O primeiro snapshot totalizou 16 (seis candidatos, nove exceções e um
  original pendente). Retenção do n8n desabilitada, sem ID agendado retido.
  Workflows 03 e 13B confirmados ativos.
- Financeiro: zero competências reconciliadas. A sessão disponível foi
  autenticada, mas não pertencia ao proprietário exigido pela RPC. O backup
  privado inclui 32 fatos e setembro. A matriz privada reúne oito meses e
  32 fatos para revisão. Setembro/2026 permaneceu idêntico.
- Histórico: os quatro originais passaram pela checagem de ETag antes e
  depois do download e pela conferência de tamanho e assinatura ZIP.
  O worker retornou HTTP 422 para 12/2022 (`28862`), 01/2023 (`28863`),
  01/2024 (`28864`) e 01/2025 (`28865`). A execução `28868` confirmou
  `invalid_xlsx` em 12/2022. O workflow temporário foi arquivado.
- Prévia e frontend pendentes. O acesso ao host retornou
  `Permission denied (publickey,password)`, impedindo confirmar o backup
  publicado exigido. A RPC de prévia segue ausente.

## MVP Dia 2 — evidência de 29/11

- Consulta somente leitura avaliou os 348 textos P1 com ETag atual: 18
  subtotais brutos de ações em BRL da FSC PF (10 em 2024 e 8 em 2025), 53
  XLSX que exigem o original e 277 exceções de texto. Os subtotais têm linha,
  data da posição, documento e ETag no manifesto privado. Produção recebeu
  zero novos resultados.
- Entre os XLSX, 37 da Kawana de 2022–2025 têm as duas assinaturas textuais do
  layout gerencial. Compatibilidade e valores dependem do original. O lote
  de reconciliação usa os oito manifestos 12A.3 existentes e começa por janeiro.
- Consulta remota confirmou uma competência publicada neste catálogo:
  Kawana setembro/2026, receita, despesa, resultado e saldo. A seção local
  de cobertura consome dados sob RLS e exibe candidatos em revisão em bloco
  próprio. O navegador não iniciou, deixando sessão real e prévia pendentes.
- Rota A preparada para o 14, com piloto de seis documentos, lote de até dez
  e estado durável por documento, ETag e versão. PostgreSQL isolado validou
  idempotência, lease e visibilidade. Revisão mensal isolada validou rollback,
  exclusão de setembro e trilha sem duplicatas. Build e check passaram.
- O 03 e o 13B continuam publicados. O 14 do Dia 1 continua inativo.
  [Janelas de produção do Dia 2](financial/AUTOMATION_MVP_DAY2_AUTHORIZATION.md)
  pendentes de autorização.

## Baseline funcional do repositório

- Astro, TypeScript e SCSS implementam login, dashboard, documentos, upload,
  financeiro, revisão financeira, bancos/contas, relatórios, notificações e
  configurações.
- O navegador reutiliza `src/lib/supabase/browser.ts` sob sessão e RLS.
- Dashboard e Financeiro consultam `financial_monthly_metrics_published` quando
  uma empresa é selecionada; dados legados permanecem separados.
- A fila de revisão usa as RPCs `finance_review_list`, `finance_review_decide`,
  `finance_review_history` e `finance_review_set_document_role`.
- O parser Kawana, o worker XLSX, a persistência v2 e as validações
  determinísticas estão versionados e cobertos por testes.
- O parser mensal 12A.3 seleciona a coluna pela competência, aceita a receita
  canônica nas linhas 23/24 e mantém o saldo como posição na data. O workflow
  local 12B foi alinhado ao mesmo contrato e continua manual e bloqueado.
- Os candidatos locais 13C para planilhas e OCR, o worker documental e o deploy
  manual com rollback foram consolidados na branch de integração; os workflows
  remotos permanecem inativos.
- A publicação mensal é explícita e server-side por
  `finance_publish_monthly_metrics`; aprovar um fato não atualiza o Dashboard.

## Auditoria operacional de 2026-11-25

### Hostinger e VPS 2004641

- MCP Hostinger acessível em modo leitura.
- VPS `srv2004641.hstgr.cloud` em execução, plano KVM 2, com 2 vCPU, 8 GB de
  RAM e 100 GB de armazenamento.
- Janela consultada: CPU média de 1,77% e pico de 8,67%; RAM em torno de
  1,21 GB; disco entre 6,1 e 6,6 GB; uptime aproximado de 32,9 dias.
- Containers observados:
  - `n8n-mhbu-n8n-1`: em execução;
  - `fabio-financial-worker-financial-xlsx-worker-1`: saudável;
  - `fabio-document-content-document-content-worker-1`: saudável, imagem
    diagnóstica `fabio-document-content-worker:13c-diag-v1`;
  - `traefik-traefik-1`: em execução.
- n8n e os dois workers compartilham `n8n-mhbu_default`.
- Do container n8n, os health checks internos dos workers financeiro e de
  conteúdo retornaram HTTP 200. As portas 8787 e 8788 não estão publicadas.

### n8n, OneDrive e Supabase

- MCP n8n acessível em modo leitura.
- Inventário remoto: 16 workflows, 2 ativos e 14 inativos; 11 estão disponíveis
  para inspeção por MCP.
- Ativos: `03 - KAWANA - OneDrive Delta Sync v2 - Bulk Atomico` e
  `13B - KAWANA - PDF text queue`.
- As quatro cópias 13C estavam inativas e sem execuções `new`, `running` ou
  `waiting` no momento da auditoria.
- O workflow 03 tinha 1.347 execuções indexadas; as 200 mais recentes estavam
  concluídas com sucesso. A execução detalhada consultada em 25/11/2026
  confirmou OneDrive sem mudanças e commit atômico do cursor pelo Supabase.
- Os 11 workflows disponíveis incluem 01, 02, 03, as duas versões 12B, 13A,
  13B e as quatro versões 13C. A inspeção foi somente leitura.
- O 12B Recovery possui seis execuções manuais concluídas com sucesso; o 12B
  Original não possui histórico. 13A, 13B e os quatro 13C não retornaram
  execuções pelo MCP.
- Credenciais Microsoft Drive, Supabase KAWANA e autenticação dos workers
  existem no cofre do n8n; valores não foram consultados nem registrados.

### Preflight autorizado de 26/11/2026

- A autorização explícita do pacote foi recebida. O preflight confirmou zero
  execuções `new`, `running` ou `waiting` em 03, 12B, 13B, nos dois 13C canônicos
  e nas duas versões 13C históricas. As três filas Supabase também tinham zero
  jobs `processing` dentro da lease de dez minutos.
- Os workers financeiro e documental estavam `healthy`, sem portas publicadas.
  Imagens anteriores: `sha256:bee707...c39e7` e `sha256:e4a554...ddf6a`.
- O backup recuperável dos Compose e IDs de imagem foi criado com permissão 600
  em `/opt/fabio-automation/backups/20261126-pilot`. Os drafts/version IDs n8n
  foram exportados de forma sanitizada para `n8n/backups/2026-11-26-pilot/`;
  as versões nativas continuam disponíveis para restauração.
- Baseline: 3.127 PDFs extraídos, 652 `needs_ocr`, 101 falhas PDF; 1.154 conteúdos
  13C extraídos e 286 falhas; 10 jobs financeiros em revisão; uma linha mensal
  publicada. Janeiro-agosto continuam com quatro fatos atuais v2 em revisão por
  documento, sem duplicatas no ETag corrente.
- A seleção somente leitura encontrou um único candidato de planilha e nenhum
  PDF direto ou OCR elegível. Criar candidatos exigiria alterar documentos já
  processados ou zerar retries, fora do escopo e contrário ao pacote.
- O gate falhou antes do primeiro deploy. Nenhum workflow foi atualizado,
  publicado, pausado ou executado; nenhum worker foi trocado; nenhuma linha do
  Supabase foi gravada. O 13B permaneceu ativo e o 03 não foi alterado.

### Execução autorizada e gates independentes de 26/11/2026

- O backup de `/opt/fabio-automation/backups/20261126-pilot` foi reutilizado
  após conferência dos arquivos, hashes, IDs das imagens anteriores e saúde dos
  containers. Os drafts/version IDs nativos do n8n continuam disponíveis para
  restauração.
- O worker documental já correspondia byte a byte às fontes locais e não foi
  reconstruído. O worker financeiro 12A.3 foi implantado como
  `fabio-financial-xlsx-worker:12a3-8e6b44c296c0-r3`; ambos estão `healthy`, sem
  portas publicadas. A imagem financeira anterior foi preservada para rollback.
- Os 13C canônicos foram atualizados em lugar, com nomes finais e agenda de
  cinco minutos, mas permanecem inativos e sem versão publicada. O 12B Original
  foi atualizado em lugar para 12A.3, continua manual, bloqueado e inativo.
- O workflow `14 - Financial incremental intake - parser 12A.3` foi instalado
  uma única vez como `F14inc12A3Pilot1`, com 26 nós, credenciais existentes,
  sem versão publicada e inativo. A primeira tentativa de importação foi
  recusada antes de gravar por falta de ID; a importação corrigida foi atômica.
- O piloto documental XLSX real executou no 13C Spreadsheet pela execução
  `24073`. Um documento foi efetivamente tentado e o job auditável persistiu
  `failed/content_limit`, uma tentativa, ETag corrente e execution ID. Nenhum
  texto ou metadata parcial foi gravado; o documento original foi preservado.
  O gate XLSX real falhou e a fila permaneceu inativa.
- Testes diretos e isolados no worker documental passaram para CSV, XLSX, XLS,
  PDF com texto e OCR. Os artefatos eram sintéticos e temporários, não entraram
  no catálogo nem no Supabase. Por isso, PDF e OCR continuam sem rollout de
  produção até passarem por pilotos reais com persistência.
- A análise somente leitura agrupou as falhas atuais: conteúdo documental com
  13 OCR entre 4–8 MiB e 2 OCR até 1 MiB, todos com 3 tentativas; 1 XLS até
  1 MiB com 3 tentativas; 1 XLSX até 1 MiB com 1 tentativa e `content_limit`;
  5 XLSX entre 1–4 MiB e 264 XLSX até 1 MiB com 3 tentativas. A fila PDF possui
  91 falhas até 1 MiB, 9 entre 1–4 MiB e 1 entre 4–8 MiB, todas com 3 tentativas.
- O parser financeiro 12A.3 validou os oito relatórios originais de janeiro a
  agosto após normalizar espaços finais nos nomes das abas. Cada arquivo teve
  13 abas e cinco reconciliações aprovadas. O teste foi isolado antes do claim;
  nenhuma aprovação, publicação ou nova gravação financeira ocorreu.
- A verificação final confirmou 32 fatos, oito documentos, 32 chaves únicas e
  todos em `pending_review`; não há duplicatas. O piloto XLSX real mantém uma
  única linha de job rastreada e zero texto persistido.
- Estado final: workflow 03 e fila 13B ativos; 12B, 13C Spreadsheet, 13C OCR e
  14 inativos. O 13B não foi pausado e o 03 não foi alterado. Nenhuma migration,
  exclusão, aprovação, publicação financeira ou push foi executado.

### Baseline financeira remota

Confirmada anteriormente por consulta direta autorizada ao Supabase e adotada
como baseline desta sprint, sem reprocessamento:

- 5.230 documentos catalogados;
- 40 fatos financeiros extraídos;
- 36 fatos em revisão;
- janeiro a agosto de 2026 aguardando revisão e publicação;
- setembro de 2026 já publicado.

A matriz sanitizada foi materializada em
`docs/financial/FINANCIAL_DELIVERY_REVIEW_2026.md`. Ela confirmou 32 fatos v2
pendentes de janeiro a agosto, quatro fatos legados v1 pendentes e quatro fatos
v2 de setembro aprovados e publicados.

A linha publicada de setembro contém quatro fatos e corresponde aos valores
aprovados: receita de R$ 3.864,63, despesa de R$ 48.440,50, resultado de
-R$ 44.575,87 e saldo de R$ 33.460,11. A igualdade receita menos despesa
confere.

### Consolidação local dos PRs #1 a #4

- Branch local: `codex/integrate-automation-prs`; nenhum push ou merge remoto.
- PR #1: comportamento B23/B24 incorporado e superado pelo parser mensal do
  PR #4, sem reaplicar a versão intermediária.
- PR #2: worker, migrations, workflows 13C, testes e deploy manual com rollback
  integrados; conflitos históricos de `STATUS.md` foram descartados em favor
  desta baseline mais recente.
- PR #3: seleção automática da única empresa acessível integrada, preservando
  filtros explícitos e RLS.
- PR #4: parser 12A.3 e intake incremental integrados. O 12B versionado também
  foi adaptado para rejeitar acumulados e validar a coluna mensal comum.
- A comparação MCP selecionou o 12B Original como canônico financeiro e os dois
  13C `diagnostics` como canônicos documental/OCR. O 12B Recovery e as duas
  filas 13C antigas permanecem históricos e inativos; não serão duplicados.
- O 12B remoto e a definição local canônica agora usam o parser 12A.3 e
  normalizam espaços finais nos nomes das abas. Os 13C diagnósticos canônicos
  correspondem aos locais, incluindo o node `Worker returned content`, nomes
  finais e intervalo de cinco minutos.
- O pacote de autorização, piloto, backup e rollback está em
  `docs/financial/AUTOMATION_PILOT_AUTHORIZATION_2026-11-26.md`. A execução
  controlada está registrada acima; nenhum rollout amplo foi liberado.

## Problemas operacionais conhecidos

- A porta do n8n está publicada em `0.0.0.0:32768` e `:::32768`, além do
  roteamento por Traefik; a VPS não tinha firewall Hostinger associado.
- O n8n registra `X-Forwarded-For` com `trust proxy` desativado, o que pode
  comprometer a identificação correta usada pelo rate limiting.
- O container n8n não expõe healthcheck Docker configurado.
- Logs registraram ausência de `standardFontDataUrl` e avisos de indexação PDF;
  o 13B foi inspecionado, mas o MCP não retornou histórico para associar os
  avisos a uma execução específica.
- O n8n registra periodicamente `Skipped invalid MCP registry entries`.
- O workflow 13B está ativo, mas não apresentou histórico pelo MCP.
- Os 13C canônicos já têm nomes finais, mas permanecem deliberadamente inativos:
  o piloto XLSX real falhou por `content_limit` e PDF/OCR possuem somente
  evidência sintética, insuficiente para rollout de produção.
- Detalhes de execução podem conter cursores privados; não devem ser copiados
  para documentação, logs ou respostas.

## Validações locais de 2026-11-26

- `npm run check`: 0 erros e 5 hints já existentes;
- `npm run build`: 11 rotas estáticas, com alerta de chunk acima de 500 kB;
- suite financeira: 94 aprovados, 3 ignorados e nenhuma falha;
- intake incremental: 5 aprovados e nenhuma falha;
- definição 13C: sintaxe, links, privacidade, erro seguro, nomes e agendas de
  cinco minutos aprovados;
- a fila PGlite não foi repetida porque `@electric-sql/pglite` não está instalado
  neste checkout; os testes Python não foram repetidos porque não há interpretador
  Python disponível no ambiente atual. Em 25/11, essas suites tiveram 2 e 20
  aprovações, respectivamente, com 2 skips dependentes do container Linux;
- `financial-delivery-review-readonly.sql`: executado com sucesso no Supabase
  remoto em transação somente leitura e finalizado com `rollback`.

Os três testes ignorados dependem dos arquivos XLSX reais e não constituem
aprovação documental nem funcional.

## Correções locais de 27/11/2026

- Execução 24073: o JSON por célula atingiu o teto interno de 900.000
  caracteres. O formato antigo ultrapassa esse teto mesmo com registros
  mínimos muito antes de 100.000 células. O XLSX catalogado tem 849.607 bytes.
  O n8n descartou os dados da execução conforme a configuração de retenção.
- A saída XLSX compacta foi implementada localmente, com coordenadas, tipos,
  valores e mapeamento de abas preservados. Quatro testes XLSX passaram,
  incluindo a regressão com 12.000 células, saída de 385.783 unidades UTF-16
  e pico de alocação Python de 3.865.448 bytes. A medição com o original segue
  pendente. O CLI instalado só executa workflows importados, e o teste por
  arquivo não retornou o binário. Não houve importação.
- A execução financeira 24083 forneceu as 32 linhas 12A.3 já validadas.
  A comparação somente leitura confirmou 21 mudanças de valor e origem,
  três só de origem, oito saldos idênticos e uma publicação de setembro.
  Valores exatos ficaram na matriz local ignorada pelo Git.
- Documentos ganhou busca literal paginada por conteúdo e prévia sob demanda,
  usando os filtros existentes e a sessão Supabase. A consulta confirmou 4.284
  documentos ativos com texto, RLS ativa e acesso à coluna por autenticados.
  Build e type check passaram. A validação de sessão e latência segue pendente.
- Gates, recuperação seletiva e proposta de supersessão auditada estão em
  `docs/financial/AUTOMATION_CHANGE_AUTHORIZATION_2026-11-27.md`. Todas as
  mudanças desta etapa são locais. As consultas remotas foram somente leitura.

## Sprint de entrega funcional

- Documentos pagina com desempate por ID e lista só metadados. A prévia
  candidata retorna até 4.000 caracteres em RPC invoker sob RLS. O teste
  PostgreSQL local cobriu duas páginas, empresa, origem, isolamento e busca
  de valor em texto XLSX compacto. As sondas remotas somente leitura com
  identidade autenticada simulada levaram 29–82 ms no banco e retornaram
  zero resultados para o usuário sem acesso. Sessão real no navegador e
  latência ponta a ponta ainda pendentes.
- O candidato de supersessão e o rollback de instalação passaram no
  PostgreSQL local com os 32 fatos da matriz e IDs de teste. Foram 24
  substitutos e 24 rejeições auditadas, oito saldos mantidos, repetição
  sem duplicatas e rollback de falha intermediária. Setembro foi preservado.
  O manifesto privado com os IDs e ETags correntes foi preparado. A
  restrição remota de unicidade legada e seu único consumidor foram
  confirmados por consulta sem escrita.
- Workflow local de download da ETag 77 preparado, inativo e sem nós de
  escrita ou agenda. Sem conexão direta disponível para baixar o original.
  O download via n8n requer autorização de uma execução temporária antes
  de rodar o medidor com o binário real.
- SQL e workflow permanecem candidatos locais. Operações, aceite, rollback
  e autorização estão em
  `docs/financial/AUTOMATION_CHANGE_AUTHORIZATION_2026-11-27.md`.

## Sprint de entrega operacional de 29/11/2026

- O workflow temporário `FabioEtag77Tmp29` foi instalado inativo e executado
  uma vez. A credencial Microsoft existente confirmou a ETag 77 antes e
  depois do download dos 849.607 bytes. O workflow foi arquivado pelo MCP,
  que retornou zero execuções retidas. A cópia isolada e os auxiliares
  temporários foram removidos.
- O medidor no ambiente sem rede, com 768 MiB e timeout de 45 s, contou
  18 abas e 34.004 células com conteúdo. A saída compacta requer 1.324.999
  unidades UTF-16. O teto de 900.000 ainda gera `content_limit`, sem
  entrega de texto parcial. O gate de deploy do worker continua pendente.
- A consulta de produção somente leitura confirmou quatro fatos de janeiro
  idênticos ao manifesto em versão, valor, célula e revisão, todos pendentes.
  Janeiro tem zero publicações e setembro mantém uma. As RPCs candidatas
  de supersessão e prévia ainda não foram instaladas.
- A ferramenta de navegador falhou na inicialização. Permanecem pendentes
  a sessão real de pesquisa, a prévia com a RPC instalada e a latência
  ponta a ponta. Validações locais anteriores foram reaproveitadas.

## MVP Dia 1

- Dry-run de 4.727 documentos ativos. 4.720 raízes identificadas por ID de
  pasta, 360 P1, 1.945 P2, 2.422 P3 e 4.284 com texto. Nenhum novo download
  elegível. Há 77 candidatos com tentativas esgotadas e 12 planilhas
  prioritárias com layout financeiro ainda indeterminado.
- Primeiro lote privado de dez documentos com texto, sete P1 e três P2,
  nas sete unidades e em 2015, 2019 e 2025. Sem download nem extração.
- Implantação autorizada: seis unidades cadastradas no proprietário de
  Kawana. As sete estão ativas e o único membership preexistente confere
  com o backup. SQLs de classificação, claims direcionados e lease foram
  aplicados em uma transação. Dos 4.727 ativos, 4.719 receberam o rótulo
  persistido. Sete sem raiz e um período divergente ficaram sem rótulo.
- Os dez IDs e ETags do lote conferem em unidade, período e prioridade.
  Sob o papel autenticado no banco, dez textos foram encontrados pelo
  proprietário, zero itens ficaram visíveis para a identidade sem acesso e
  zero diferenças foram encontradas na reaplicação lógica. Setembro tem
  uma publicação e o lote reaproveitou os textos existentes.
- 14, 12B, 13B e os dois 13C foram atualizados como rascunho nos IDs
  existentes. O 14 permanece inativo, com todas as rotas desabilitadas.
  A versão publicada do 13B continua a anterior. O workflow 03 foi
  preservado.
- Dashboard local respondeu em `/documentos/` com filtros por unidade,
  categoria e período e busca de conteúdo. Build e type check passaram.
  Validação em sessão real e instalação da RPC de prévia seguem na janela
  própria. Manifesto P1 privado: 360 itens, 348 com texto e 12 em revisão
  de layout, zero elegíveis para nova extração.
  Pacote: `docs/financial/AUTOMATION_MVP_DAY1_AUTHORIZATION.md`.

## Pendências reais

- Validar localmente Dashboard, Financeiro e Revisão com a empresa Kawana e
  setembro de 2026 sob sessão autenticada. As três rotas responderam HTTP 200,
  mas a validação visual/autenticada ficou pendente porque o browser de
  Computer Use estava indisponível e Playwright não está instalado.
- Validar documentalmente as quatro métricas canônicas de janeiro antes de
  solicitar autorização específica para aprovação/publicação.
- Projetar saída XLSX em partes sem alterar o teto por parte e
  diagnosticar uma amostra representativa das falhas com tentativas esgotadas.
- Obter pilotos reais, atuais e persistidos para PDF e OCR. Os testes sintéticos
  confirmam o worker, mas não satisfazem os gates de produção.
- Definir um mecanismo explícito e autorizado de recuperação para falhas na
  mesma ETag. O contrato atual só reinicia tentativas quando chega uma nova ETag;
  nenhuma mutation foi criada para contornar esse limite.
- Confirmar commit e estratégia de hospedagem do Dashboard em produção.
- Reconciliar schema, policies, grants e cadeia completa de migrations do
  Supabase remoto; a existência de dados publicados comprova o contrato em uso,
  mas não substitui inventário completo do schema.
- Corrigir a superfície pública e a configuração de proxy do n8n em janela
  controlada, sem interromper Traefik, OneDrive ou workers.

## Limitação do Graphify

O Graphify foi atualizado após o piloto histórico e contém 1.843 nós.
O grafo representa o código local. A evidência operacional está nesta
documentação e nas verificações dos serviços.
