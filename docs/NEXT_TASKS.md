# Próximas tarefas recomendadas

Prioridade atual em `http://localhost:4321`. A publicação do frontend,
domínio, DNS, HTTPS e Traefik ficam para uma etapa posterior.

- Após autorização, instalar na ordem o
  [avaliador](../scripts/supabase/staging/mvp-content-family-evaluator.sql) e o
  [lote restrito](../scripts/supabase/staging/mvp-content-family-batch.sql).
  Aplicar primeiro às fontes verificadas e às quatro ETags da FSC PF em
  revisão. Testar repetição sem inserções e só então integrar à Rota A.
- Para 13C, obter diagnóstico isolado dos seis originais com conferência
  de ETag. A recuperação auditada precisa preservar os três registros
  de tentativas e só reservar a tentativa adicional com correção comprovada.
  Validar Spreadsheet e OCR em separado antes de qualquer ativação.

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
   totais oficiais. As quatro posições P2 distintas da FSC PF têm origem
   conferida e aguardam lote específico em revisão. Ver a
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
