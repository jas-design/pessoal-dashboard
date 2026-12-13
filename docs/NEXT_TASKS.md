# Próximas tarefas recomendadas

Plano vigente em [AUTOMATION_MVP_2_DAYS.md](AUTOMATION_MVP_2_DAYS.md).
Prioridade de aceite em `http://localhost:4321`, no prazo desse plano.

- Validar em sessão proprietária ou concedida o filtro único de Dashboard
  e Financeiro. Conferir Todos os períodos, setembro/2026 oficial, uma
  posição por data, BRL e USD separados, IRPF e Tributário por exercício
  sem mês e as DREs da Lábia com o período interno identificado.
  A troca de unidade retorna a Todos os períodos. Ao carregar a página,
  os gráficos buscam candidatos autorizados da versão vigente.
- Em 08/12, os dois 13C estavam inativos, a pasta de amostras tinha zero
  arquivos catalogados e havia zero concessões de leitura. Para o
  diagnóstico, é necessária a autorização dos dois originais listados
  na seleção privada. A validação ponta a ponta também exige uma amostra
  inédita e autorizada. O aceite visual requer uma sessão proprietária ou
  delegada nas unidades do teste. O navegador automatizado falhou ao iniciar
  (`os error 3`), enquanto as páginas locais retornaram HTTP 200.
- A extração inicial está encerrada com 100 indicadores em revisão.
  Continuar apenas por incremento comprovado, usando o contrato e o
  avaliador existentes. Dashboard e Financeiro já expõem prévias P1/P2
  e as competências comprovadas nas DREs da Lábia.
- Para ampliar a cobertura além da regra de ações da FSC PF, use a
  [prévia de posições](../scripts/supabase/staging/mvp-position-evidence-preview.sql)
  por documento e ETag. Priorize saldo final bancário, patrimônio líquido
  e posição bruta consolidada. Antes de persistir, confirme o layout
  em originais ou textos suficientes e descarte posições repetidas ou
  conflitantes por unidade, data, métrica, moeda e fonte.
- Na Lábia, buscar uma indicação de moeda vinculada à DRE, como o cabeçalho
  ou nota do mesmo relatório que declare a moeda de apresentação da tabela
  e a escala, por exemplo valores em reais ou em milhares de reais. O símbolo
  na própria coluna também serve se identificar inequivocamente a moeda e
  as unidades. Manter separados o acumulado até julho/2026 e o encerramento
  de 2025. A terceira DRE também precisa confirmar o período interno.
- Para layouts desconhecidos, usar primeiro o
  [contrato JSON de proposta](../scripts/supabase/staging/mvp-indicator-proposal.schema.json)
  com seleção manual de linhas no texto já armazenado. Antes de gravar,
  validar no avaliador a unidade e o ETag vigentes, reler os trechos nas
  linhas indicadas, extrair o decimal e aplicar a escala declarada, verificar
  competência e natureza e rejeitar colunas múltiplas sem vínculo inequívoco,
  conflitos e duplicatas. Persistir apenas como `candidate` pelo processamento
  existente da Rota A. O JSON sozinho não autoriza uma gravação.
  Mapear a unidade e a versão nos campos já existentes e a métrica validada
  em `evidence.facts`, com `amount` numérico e `line` de origem para o gráfico.
  Qualquer uso futuro de IA fica limitado a sugerir os mesmos campos e linhas,
  com a mesma conferência determinística antes da fila de persistência.
- A leitura delegada está instalada e o teste em produção foi revertido.
  Fabio entra como proprietário no Dashboard local, escolhe a unidade,
  abre **Gerir leitura de candidatos**, escolhe a conta vinculada e confirma
  **Conceder leitura**. Use **Revogar leitura** para retirar. Cada unidade
  exige vínculo vigente e uma concessão específica.
- A busca no catálogo completo não encontrou versão nova elegível ao 13C.
  Para aproveitar o acervo, Fabio pode autorizar em conjunto o diagnóstico
  isolado e somente leitura do XLSX Kawana de julho/2024 e do extrato
  tributário identificados por documento e ETag em
  `.local/mvp-content-sprint/13c-catalog-2026-12-07.json`. O XLSX já
  concluído serve de controle, com o job e o texto de produção preservados.
  Para o PDF, o gate exige confirmação de digitalização legível e
  `needs_ocr` da versão corrente.
- Para disponibilizar amostras reais novas, Fabio pode autorizar a subpasta
  `Deskboard KPIs/Kawana/Amostras 13C/` sob a origem já monitorada. Nela,
  disponibilizar cópias reais e autorizadas de `Extrato amostra 13C.xlsx`
  (OOXML válido sem senha, até 8 MiB) e `Extrato digitalizado amostra 13C.pdf`
  (PDF de imagens legíveis, sem senha, até 8 MiB e 30 páginas).
  Preservar originais. Confirmar unidade, ETag e classificação após o 03.
  Para OCR, aguardar 13B registrar `needs_ocr`. Executar cada piloto em
  separado. Comparar SHA-256 com o catálogo antes de persistir e manter
  as amostras fora dos indicadores oficiais. Usar o
  [gerador de operações](../n8n/local/prepare-13c-sample-pilot.mjs) com o
  backup privado e o alvo validado, que mantém o agendamento suspenso e
  restringe o claim ao documento e à ETag. Conferir persistência, RLS e
  idempotência antes de ativar.
  O ciclo normal de 07/12 às 10h15 (`42463`) fechou sem eventos.
  A subpasta e os arquivos continuam ausentes do catálogo.

Aceite visual com uma sessão autenticada:

- Reabra com a conta proprietária os sete perfis listados no plano. Depois
  da concessão explícita, repita com a conta delegada e confirme que apenas
  a unidade concedida exibe candidatos. Setembro/2026 segue oficial.

- `/dashboard/`: selecione FSC Consolidado e confira BRL e USD em grupos
  distintos. Selecione Lábia, indique 2026 e mês 07 em Informações relevantes
  e abra as duas prévias. Retire o filtro para testar a paginação em uma unidade
  com mais de quatro textos.
- `/financeiro/`: em Kawana, confira setembro/2026 nos oficiais e despesas e
  resultado de 2024–2025 em revisão. Em IRPF - FSC ou Tributário, confira
  o filtro anual e o estado vazio para um período sem candidato.
- `/documentos/`: selecione Lábia, ano 2026, mês 07 e somente P1/P2 com texto.
  Abra a prévia de uma DRE e confira a mesma origem exibida no Dashboard.

- O
  [avaliador](../scripts/supabase/staging/mvp-content-family-evaluator.sql) e o
  [lote restrito](../scripts/supabase/staging/mvp-content-family-batch.sql)
  foram instalados e integrados à Rota A. Acompanhar lotes de três e revisar
  as exceções por família. Os 45 candidatos do recorte inicial já estão em revisão.
- A [recuperação auditada do 13C](../scripts/supabase/staging/document-content-recovery.sql)
  está instalada. Manter em exceção as três planilhas criptografadas,
  os dois PDFs sem saída OCR e o PDF acima do limite. Somente reservar
  uma tentativa após comprovar correção para a ETag e validar cada formato
  separadamente antes de ativar seu workflow. O recorte atual não tem
  nenhum candidato elegível. Dividir o OCR por página não elimina o
  limite de saída da gravação única.
  Para o aceite real, usar um XLSX válido, sem senha, e um PDF digitalizado
  legível da origem autorizada. Conferir ETag, execução, RLS e idempotência
  antes de ativar o 13C respectivo.

1. A migration `20261201000533` já está instalada. O proprietário
   autentica no Hub, abre `/mvp-reconciliacao-local/`, seleciona o
   administrador da Kawana e confirma **Autorizar reconciliação 12A.3**.
   A mesma seção revoga a concessão. Em rollback técnico, restaurar a
   definição original, preservando o registro de autorizações e a auditoria.
2. O proprietário pode reconciliar diretamente ao entrar em `http://127.0.0.1:4321/login/` com
   a conta cadastrada da Kawana e deixar a sessão aberta. Usar essa sessão
   autenticada em `/mvp-reconciliacao-local/`. O servidor local carrega
   o manifesto privado automaticamente e exibe o papel e os sufixos dos IDs.
   O hash de janeiro já está registrado na migration 12A.3 instalada.
   Conferir quatro IDs, três substituições, saldo reutilizado, trilha e
   repetição com zero inserções. Liberar fevereiro a agosto pelas
   transações individuais após o aceite de janeiro. A publicação depende
   da liberação do responsável sobre a matriz privada de 32 fatos.
3. Conferir em sessão local autenticada as três páginas, seus gráficos e a
   pesquisa com prévia. Separar posições patrimoniais e fatos mensais dos
   totais oficiais. As quatro posições P2 da FSC PF já estão em revisão. Ver a
   [consulta de triagem](../scripts/supabase/staging/mvp-local-text-candidate-preview.sql).
4. Manter A e B no cron de cinco minutos. B está sem pendências na fila
   admitida e mantém um documento por ciclo. Aumentar o limite somente
   com fila suficiente e teste de lease, falhas e concorrência em carga.
5. Monitorar a [admissão automática](../scripts/supabase/staging/mvp-route-b-auto-admission.sql)
   instalada. Acompanhar a próxima ETag nova de ponta a ponta pelos registros
   da Rota B. ETags que ainda dependam da extração XLSX do 13C mantêm o gate
   próprio, com os agendamentos do 13C desabilitados. As oito versões do
   lote autorizado estão concluídas. Preservar as 20 exceções da Rota B e
   reavaliar apenas por documento e versão quando houver nova evidência.

Manter as exceções das 77 tentativas esgotadas, 12 planilhas sem layout e
oito documentos sem rótulo. XLSX, PDF e OCR seguem com gates próprios.

## Próxima versão após a entrega local

- Ampliar a cobertura financeira por unidade e competência.
- Validar 13C Spreadsheet e OCR por formato ao existir candidato elegível.
  No recorte atual, as 58 planilhas e os oito documentos de OCR têm
  tentativas esgotadas. Qualquer recuperação exige escopo por documento e ETag.
- Reconciliar janeiro a agosto de 2026 após a concessão de Fabio.
- Tratar os layouts históricos incompatíveis por família validada.

## 1. Recuperação seletiva por causa

- O original da ETag 77 foi medido. São 34.004 células e 1.324.999 unidades
  UTF-16 no formato compacto. Preparar um contrato de partes delimitadas em
  registros completos, com ordem, checksum, ETag e persistência íntegra,
  antes de solicitar deploy ou piloto live. O teto por parte continua 900.000.
- Selecionar amostras somente leitura dos grupos com três tentativas: PDF por
  faixa de tamanho, OCR, XLS e XLSX. Validar diretamente no worker e registrar
  causa técnica, versão e formato, sem reenfileirar.
- Separar falhas corrigíveis por nova versão do worker das falhas de documento,
  credencial, download, conteúdo vazio ou limite de segurança.
- Não zerar tentativas. Para a mesma ETag, qualquer mecanismo de recuperação
  exige contrato explícito e autorização separada; uma nova ETag continua sendo
  o único reset automático já existente.

**Gate:** correção demonstrada em validação isolada, sem regressão, sem escrita e
com rollback definido para o componente alterado.

## 2. Repetir somente o gate afetado

- Após corrigir `content_limit`, repetir apenas o piloto XLSX real pelo 13C
  Spreadsheet e confirmar texto, metadata, job, execution ID e idempotência.
- Manter o 13C Spreadsheet inativo enquanto o piloto real não persistir com
  sucesso. Como XLS, XLSX e CSV compartilham a fila, os testes sintéticos de XLS
  e CSV não autorizam publicar a fila inteira.
- Realizar pilotos reais independentes de PDF e OCR quando houver candidatos
  elegíveis atuais; não esperar passivamente nem fabricar elegibilidade.
- Testes sintéticos podem ser repetidos somente após mudança no worker e nunca
  substituem persistência real.

**Gate:** mesma ETag não duplica dados; documento original preservado; job e
resultado rastreáveis; zero aprovação/publicação financeira.

## 3. Rollout incremental por fila

- Publicar somente a fila cujo gate real individual tiver passado.
- Observar até dez claims iniciais para Spreadsheet/PDF e até três para OCR,
  concorrência efetiva 1 e rollback ao primeiro erro.
- O 13B deve permanecer ativo; eventual pausa deve ser estritamente limitada à
  janela necessária e revertida imediatamente.
- 12B e 14 permanecem manuais e inativos. O 14 processa apenas lotes explícitos
  de até dez UUIDs e não deve ser conectado ao workflow 03.

## 4. Financeiro

- O parser 12A.3 já validou os oito originais de janeiro a agosto com cinco
  reconciliações por arquivo. Não repetir essa validação sem mudança de código.
- O contrato candidato e o rollback passaram no PostgreSQL local. Após
  autorização específica para a migration, confirmar a chave legada, backup e ETags, instalar
  a operação e registrar primeiro o hash de janeiro. Conferir três
  substitutos, três eventos, saldo e idempotência antes de avançar.
  Os quatro fatos de janeiro ainda coincidem com o manifesto, segundo a
  consulta somente leitura de 29/11/2026.
- Aprovação, correção de fatos e publicação financeira continuam fora do escopo
  e exigem autorização separada.

## 5. Produto e segurança

- Validar Dashboard, Financeiro e Revisão sob sessão autenticada.
- Validar pesquisa e prévia com sessão real, paginação e latência ponta a
  ponta. A RPC candidata limita o tráfego da prévia. A sonda de RLS no
  Postgres e a suíte local já passaram.
- Corrigir bind público, firewall, proxy confiável e healthcheck do n8n em uma
  janela própria, com backup específico e sem misturar com o piloto documental.

## Estado que deve ser preservado

- 03 e 13B ativos.
- 12B, 13C Spreadsheet, 13C OCR e 14 inativos.
- Backups de 26/11/2026 e imagens anteriores preservados.
- Nenhuma migration, exclusão, reset de tentativas, aprovação, publicação
  financeira, alteração do workflow 03 ou push sem nova autorização.
