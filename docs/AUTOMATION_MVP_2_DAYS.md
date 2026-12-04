# FABIO Dashboard — MVP de automação em dois dias

**Versão:** 1.0 — 29/11/2026  
**Status:** entrega local. Publicação do frontend suspensa.  
**Objetivo:** disponibilizar dados úteis de todas as pastas do OneDrive no Dashboard, com automação contínua, sem exigir cobertura perfeita na primeira entrega.

## Entrega local — 03/12/2026

- O recorte de conteúdo encontrou 41 candidatos distintos em leitura:
  patrimônio da FSC Consolidado, contas da FSC Offshore e declarações do
  IRPF - FSC e Tributário. Quatro posições P2 da FSC PF foram rastreadas
  separadamente. O lote preparado usa as leases existentes e espera autorização.
- Sem moeda explícita na amostra de DRE da Lábia, o Dashboard oferece a
  fonte e a cobertura documental. O contrato separa posições, meses, anos
  e acumulados, e conserva BRL, USD e a precisão exibida na origem.
- Os seis documentos escolhidos para diagnóstico do 13C estão no limite
  de tentativas. A causa original ficou sem comprovação. O piloto depende
  de diagnóstico isolado e reserva auditada por ETag.

- O Astro é servido em `localhost:4321`. O n8n e os workers continuam na
  Hostinger e persistem dados no Supabase sob os contratos existentes.
- 03, 13B e 14 seguem ativos. Rota A reaproveita texto atual e Rota B
  usa layouts reconhecidos. Spreadsheet e OCR aguardam pilotos independentes
  com documentos elegíveis, persistência, RLS e idempotência.
- Das sete unidades, todas têm textos no catálogo. Há gráficos oficiais da
  Kawana em setembro/2026, gráficos históricos da Kawana em revisão e
  posições da FSC PF em revisão. As demais unidades têm cobertura e
  pesquisa documental, com ausência de indicadores explícita.
- A triagem P2 reaproveita o avaliador determinístico e descarta coincidências
  antes de preparar gravação; exige fonte e ETag atual, unidade, competência,
  linha de origem e moeda. Valores acumulados ambíguos seguem em exceção.
- Janeiro–agosto/2026 aguardam concessão legítima de Fabio.

## 1. Decisões do MVP

- OneDrive permanece a fonte original. Não mover, excluir ou duplicar arquivos desnecessariamente.
- Cada pasta raiz é uma unidade de catalogação. Reutilizar `companies` como cadastro de unidades de consulta, distinguindo empresa, pessoa física, consolidado e tributário por configuração. Pastas operacionais ficam como categorias; Caixa de Entrada permanece a classificar.
- Reutilizar o workflow 03, o intake 14, os canônicos 12B, 13B e 13C, o worker financeiro 12A.3 e o worker documental. Não criar workflows por empresa ou ano.
- Aproveitar textos existentes e processar primeiro fontes primárias de indicadores. Extrair somente campos relevantes; não transformar qualquer número em KPI.
- Exibir dados financeiros oficiais somente após revisão/publicação autorizada. Separar candidatos, dados parciais e dados publicados. Ausência de dado não equivale a zero.
- Encerrar o sprint com um MVP funcional e fila de exceções, mesmo que existam formatos ainda não suportados.

## 2. Mapeamento inicial de pastas

| Pasta raiz | Unidade de consulta / categoria | Tipo lógico | Prioridade |
|---|---|---|---|
| Kawana | Kawana (reutilizar cadastro existente) | Empresa | P1 |
| Lábia | Lábia | Empresa a confirmar | P1 |
| FSC Consolidado | FSC Consolidado | Consolidado | P1 |
| FSC PF | FSC PF | Pessoal | P1 |
| FSC Offshore | FSC Offshore | Offshore/investimentos | P1 |
| IRPF - FSC | IRPF - FSC | Tributário pessoal | P2 |
| Tributário - IRPF e DCBE | Tributário | Tributário | P2 |
| _DOCS PATRIMONIAIS (mover) | Patrimonial | Categoria operacional | P3 |
| _DOCS TRABALHO (mover) | Administrativo | Categoria operacional | P3 |
| CAIXA DE ENTRADA (PARA CATEGORIZAR) | A classificar | Fila operacional | P3 |

Os tipos são hipóteses de organização baseadas nos nomes das pastas, não identificação jurídica. Confirmar acesso e vínculo com o proprietário autorizado antes do cadastro. Não somar uma visão consolidada aos valores de suas próprias unidades. Normalizar Unicode/acentos e preferir IDs estáveis de pasta; usar correspondência exata de segmento do caminho como alternativa.

## 3. Regras universais de seleção e extração

### Classificação

1. Identificar a pasta raiz pelo ID/caminho do OneDrive.
2. Classificar a unidade e categoria; arquivos sem correspondência ficam em revisão, sem atribuição arbitrária.
3. Identificar competência por nome, subpasta e cabeçalho; data de modificação não substitui competência. Divergências ficam em revisão. Distinguir mês, exercício anual e posição em uma data.
4. Selecionar versão primária atual. Detectar cópias por identidade, versão e evidência de equivalência; não excluir arquivos.
5. Encaminhar somente documentos relevantes às filas adequadas. Preservar textos já existentes e versão de origem.

### Prioridade por documento

- P1: relatório gerencial, DRE, fluxo de caixa, balancete, balanço, posição patrimonial, extrato consolidado de investimentos, relatório consolidado.
- P2: declaração tributária, informe de rendimentos, extrato detalhado, contrato ou documento com informação relevante comprovada.
- P3: comprovante individual já consolidado, recibo secundário, cópia, versão substituída, arquivo de teste, instrução administrativa. Manter catalogado; extrair sob demanda se necessário.
- O nome é apenas um sinal inicial. Confirmar o tipo pela estrutura ou pelo conteúdo, priorizando textos existentes antes de baixar originais.

### Contrato mínimo de dados

Reutilizar os campos e tabelas existentes. Para uma métrica estruturada, exigir unidade/escopo, tipo de documento, métrica, valor numérico, unidade/moeda, período ou data de posição, natureza mensal/acumulada/anual/posição, documento de origem, ETag, aba/célula ou página/trecho, versão do parser e status de revisão. Datas ou campos desconhecidos ficam nulos. Para textos: título, categoria, trecho, versão de origem e referência ao documento. Se a estrutura existente for insuficiente para indicadores não financeiros, propor apenas uma estrutura complementar mínima, com RLS e testes.

### Templates iniciais

| Família | Campos úteis |
|---|---|
| Financeiro gerencial | Receita, despesa, resultado, saldo |
| Caixa/contas | Entradas, saídas, saldo, categoria quando disponível |
| Patrimônio/investimentos | Posição, ativo/categoria, moeda, data de referência; rentabilidade apenas quando comprovada |
| Tributário | Exercício, rendimentos, imposto, bens/direitos e obrigações quando disponíveis |
| Genérico | Texto, categoria, metadados e referência; sem KPI inventado |

Para layouts conhecidos, aplicar parser determinístico. Para desconhecidos, manter texto disponível e separar candidatos para revisão, sem travar a fila. Evitar IA como dependência obrigatória do MVP.

## 4. Arquitetura n8n

`OneDrive → 03 Delta Sync → Supabase documents → 14 intake/classificador agendado → 12B financeiro ou 13B PDF ou 13C planilhas/OCR → Supabase → Dashboard`

- Preservar o 03 sem alteração. O 14 pode consultar o catálogo em agenda própria, com fila/claim durável e retomada, evitando dependência de uma chamada imediata do 03. Usar as RPCs existentes; caso não suportem a fila necessária, preparar uma migration mínima para autorização.
- Primeiro executar dry-run em todo o catálogo, sem baixar arquivos. Depois processar o histórico prioritário e, pela mesma lógica, novos documentos/versões.
- Começar com 10 documentos por lote a cada 5 minutos, concorrência 1, sem sobreposição. OCR com lote menor. Ajustar somente por medição real. A capacidade teórica é 120 documentos/hora por fila nesse ritmo, não garantia de vazão.
- Idempotência por documento, ETag, operação e versão do parser; usar claims/leases, retries limitados, backoff e fila de exceções. Não zerar tentativas antigas indiscriminadamente.
- Não ativar versões duplicadas. Preservar 03 e 13B operacionais. Validar o worker/contrato antes de ativar cada fila. Falha de um formato não interrompe filas independentes.
- Erros de `content_limit`: utilizar correção compacta após validação real ou encaminhar para exceção; não remover proteções nem bloquear o MVP.

## 5. Plano de dois dias

| Janela | Entrega |
|---|---|
| Dia 1 — manhã | Dry-run por pasta; cadastrar unidades e permissões após autorização; classificar documentos por unidade, período, categoria e prioridade; relatório de exceções. |
| Dia 1 — tarde | Generalizar intake 14 e parâmetros do parser; testar amostra de cada família prioritária; preparar e iniciar lote piloto histórico autorizado. Usar textos existentes para pesquisa. |
| Dia 2 — manhã | Expandir lotes elegíveis para todos os anos e unidades; reconciliar janeiro/2026 e demais competências autorizadas com contrato existente; revisar e publicar em lote apenas dados confiáveis. |
| Dia 2 — tarde | Validar Dashboard autenticado, filtros, gráficos e pesquisa; ativar filas que passaram nos gates; apresentar cobertura, pendências e documentação. |

Prazo é timebox do MVP, não garantia de processar todos os arquivos ou descobrir todos os layouts. Se houver bloqueios, entregar o que estiver validado e manter o restante em fila de exceções. Não prolongar o sprint tentando resolver documentos secundários.

## 6. Dashboard

- Reutilizar o layout Astro e os gráficos atuais.
- Seletores por unidade, ano, mês/intervalo e categoria, com opções derivadas dos dados autorizados.
- Financeiro: receitas, despesas, resultado e saldo oficiais, por competência.
- Patrimônio, investimento e tributário: apresentar apenas indicadores comprovados e autorizados; não reutilizar semanticamente campos financeiros inadequados.
- Documentos: pesquisa de conteúdo, prévia sob demanda e link para origem; usar RLS e paginação.
- Mostrar cobertura por unidade, última atualização, pendências e estado de revisão. Dados pendentes não entram nos totais oficiais. Não inventar zeros.

## 7. Critérios de encerramento do MVP

- Catálogo classificado automaticamente nas pastas reconhecidas, com relatório das exceções e sem associações incorretas conhecidas.
- Cadastro e permissões das unidades prioritárias confirmados; teste de isolamento entre usuários/unidades.
- Pelo menos um piloto real de cada família/rota ativada, com persistência, proveniência, idempotência e ausência de duplicação verificadas.
- Dashboard autenticado funcionando com dados oficiais disponíveis e pesquisa de textos autorizados.
- Histórico relevante selecionado e processado ou enfileirado; novas versões entram automaticamente nas filas habilitadas.
- Setembro publicado preservado; janeiro–agosto reconciliados apenas conforme autorização e gates financeiros.
- Relatório real de cobertura: documentos classificados / elegíveis; relevantes processados / selecionados; competências publicadas / elegíveis; falhas por causa. Meta operacional proposta: pelo menos 95% de classificação correta dos caminhos reconhecidos, confirmada por amostragem, sem impor meta artificial para extrações desconhecidas.

## 8. Autorizações, segurança e documentação

Agrupar autorizações de produção para cadastro e classificação, migrations necessárias, atualização/ativação de filas, processamento histórico limitado, deploy e revisão/publicação financeira. Não interpretar autorização de extração como autorização de publicação. Preservar RLS, membership e segregação de dados pessoais. Usar backup, dry-run, lotes controlados e rollback por componente. Evitar armazenar credenciais, valores privados e manifestos reais em repositório público.

Salvar este documento no repositório como `docs/AUTOMATION_MVP_2_DAYS.md`. Atualizar `docs/STATUS.md`, `docs/NEXT_TASKS.md`, `docs/INTEGRATIONS.md` e `docs/PROJECT_MAP.md` somente com mudanças efetivas. Atualizar Graphify quando disponível. Disponibilizar no Dashboard privado, em Configurações/Ajuda ou seção equivalente, um resumo sanitizado das regras, cobertura, fontes e estado da automação. Manter cópia do documento na pasta do projeto.

**Baseline da análise anterior:** 4.727 documentos ativos, 4.284 com texto, 792 planilhas, 106 candidatos a relatórios gerenciais na Kawana. São contagens de catálogo, não de indicadores validados. Reconsultar somente o necessário antes de executar.

## Implantação MVP Dia 1

Seis unidades cadastradas além da Kawana. A classificação persistiu 4.719
rótulos no catálogo de 4.727 documentos. Oito ficaram sem rótulo por exceção.
O lote de dez textos das sete unidades passou na validação de ID, ETag,
classificação e isolamento no PostgreSQL. O Dashboard local abre com filtros
por unidade, categoria e período e mantém a busca de conteúdo.

Os cinco canônicos receberam rascunhos no lugar. O 14 continua inativo e o
13B continua na versão publicada anterior. O manifesto P1 tem 348 textos
reutilizáveis e 12 planilhas em revisão de layout. A ativação de rotas exige
piloto real. A próxima entrega é validar a busca em sessão real e encaminhar
a janela independente da RPC de prévia e do frontend.

## Entrega MVP Dia 2

Os 348 textos P1 foram avaliados em leitura no Supabase. A FSC PF produziu
18 candidatos com origem e competência: 10 em 2024 e 8 em 2025. São
subtotais brutos de ações, mantidos no manifesto privado. 53 XLSX exigem
o original e 277 textos ficaram em exceção. Entre os XLSX, 37 da Kawana
de 2022–2025 têm assinatura candidata do relatório gerencial.

O Dashboard local mostra cobertura, atualização e estado de revisão por
unidade. Setembro/2026 da Kawana permanece a única competência oficial deste
catálogo, com receita, despesa, resultado e saldo. Sessão real, prévia e
latência aguardam validação no navegador.

A Rota A do 14 passou no PostgreSQL isolado com resultado durável e RLS.
O 14 permanece inativo, com seis documentos selecionados para o piloto real.
O contrato de revisão mensal passou no teste de rollback e repetição. Janeiro
é a primeira competência da reconciliação 12A.3. As quatro janelas estão no
[pacote de autorização do Dia 2](financial/AUTOMATION_MVP_DAY2_AUTHORIZATION.md).

## Situação operacional ao fim do MVP

O 14 opera na Hostinger somente na Rota A e concluiu os 348 textos P1.
Os 18 candidatos ficam em revisão, 277 resultados são exceções e 53
exigem o original. 03 e 13B seguem ativos. Setembro/2026 é a única
competência publicada da Kawana.

O piloto de julho/2025 conferiu o original e sua ETag, mas falhou no
12A.3 com `422 invalid_xlsx`. A variante exige uma origem por métrica
e as conciliações do original antes de qualquer persistência. As novas
rotas continuam desabilitadas. Restam a sessão do proprietário para
reconciliar 2026 e o acesso ao destino publicado para o backup e a
validação da prévia.

## Piloto histórico em produção — 01/12

Os seis relatórios originais jul–dez/2025 da Kawana renderam 12 candidatos
em revisão no Supabase, dois por mês. Receita e saldo ficaram pendentes
em cada competência. Idempotência, proveniência e RLS foram confirmadas na
tabela existente, sem migration. O Dashboard local exibe o histórico em
seção própria, com gráficos locais de despesas e resultado em revisão.
A migration `20261201130208` reutiliza o lease do 14 e admite apenas versões
com layout e hash comprovados. O rascunho do 14 tem B desabilitada e agenda
um documento por ciclo de cinco minutos quando ativada. As seis ETags já
processadas não entram na fila. O worker histórico está implantado e saudável.
O original de junho/2025 retornou revisão de layout sem métricas. A triagem
dos 38 históricos P1 com inventário de abas atual encontrou zero versões
compatíveis com o contrato instalado. Dez ficaram registradas no lote
privado para avaliação da variante `Capa Relatório2`, sujeita à autorização.
03, 13B e a Rota A permanecem ativos.

A Rota B foi publicada em 02/12 após o piloto manual `33310` gravar dois
candidatos de março/2024. A variante `Capa Relatório2` passa apenas quando
o worker prova que falta vínculo com as fórmulas. Nove exceções anteriores
do lote permanecem registradas. O primeiro ciclo da expansão, `33316`,
isolou setembro/2023 por conteúdo inesperado na capa.

### Cobertura e manutenção ao encerrar o MVP

O 03 mantém o catálogo do OneDrive e o 13B continua extraindo texto de PDF.
No 14, A reaproveita textos P1 da ETag corrente. B compara a ETag antes e
depois da leitura no Graph, valida competência, layout e células com o
worker 12A.3 e grava evidência por documento, ETag e versão do parser.
Dados em revisão e indicadores publicados seguem em consultas distintas.

O catálogo tem 4.728 documentos e 4.285 com texto. A concluiu 348 resultados.
B concluiu as 19 admissões, com 14 candidatos em sete relatórios e 12
exceções. Os três documentos da expansão de 2023 foram tratados pelo cron.
A configuração continua em um documento B por ciclo de cinco minutos.
Para manutenção, verificar duração entre claim e gravação, candidatos,
duplicatas e leases. Investigar exceção por ETag sem reiniciar tentativas.
A admissão automática para versões com proveniência do 13C está em
produção desde a migration `20261202134510`. Rota B conserva o mesmo
workflow e a concorrência definida para o MVP.

As oito versões históricas restantes foram admitidas pelo cron e
registradas como exceções por conteúdo inesperado na capa. A migration
`20261202141344` resolveu o timeout da seleção. A conclusão do MVP deixa
27 versões tratadas, 14 candidatos em sete relatórios, 20 exceções e fila
vazia. A admissão continua ativa para ETags que obtenham proveniência
válida numa execução autorizada do 13C.

A primeira publicação do Dashboard foi preparada em `deploy/dashboard`
como serviço Docker isolado. Depende de subdomínio com DNS para o VPS,
autorização de publicação e aceite autenticado na janela de prévia.
A imagem `fabio-dashboard:20261202-cb354c50` está pronta no VPS e já passou
no teste das páginas Dashboard, Financeiro, Documentos e Configurações.
A primeira publicação foi autorizada em `fabio.jasperdesign.com.br` e
aguarda a criação do registro DNS A. A RPC de prévia já está instalada.
