# FABIO Dashboard — MVP de automação em dois dias

**Versão:** 1.0 — 29/11/2026  
**Status:** plano de implementação; não representa implantação concluída.  
**Objetivo:** disponibilizar dados úteis de todas as pastas do OneDrive no Dashboard, com automação contínua, sem exigir cobertura perfeita na primeira entrega.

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
