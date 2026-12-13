# Integrações

Estado consolidado em 2026-11-25. Nenhuma credencial ou cursor privado deve ser
copiado para este documento.

## Consumo local — 05/12/2026

- O [plano 2.0](AUTOMATION_MVP_2_DAYS.md) é a referência para validar o caminho
  OneDrive → n8n → Supabase → Dashboard. A tela distingue publicações
  concedidas da leitura de candidatos, que as políticas atuais reservam
  ao proprietário. A consulta do catálogo não concede permissão de revisão.
- Proveniência por ETag confirmada para os PDFs 13B `7699`, `3730`, `3728`
  e os candidatos correspondentes da Rota A. O aceite de novos originais
  segue condicionado à elegibilidade de cada formato.

- Dashboard e Financeiro leem candidatos da versão atual sob RLS, em
  `document_mvp_text_results`, sem agregação entre unidades ou moedas.
  Gráficos oficiais usam a publicação mensal aprovada.
- Informações relevantes reutiliza `getDocumentsPage` para metadados de
  quatro documentos P1/P2 e `document_text_preview` para trechos limitados.
- A fila 14 segue em processamento incremental. Os 13C ficam inativos até
  cada formato ter um piloto elegível. A saída da RPC atual é única por
  documento, ainda que a rasterização OCR já seja feita por página.

## Persistência universal — 04/12/2026

- A migration `20261204154412` instalou o avaliador e o lote para
  `service_role`. Workflow 14 chama o lote após a Rota A de textos P1.
  O contrato reutiliza a trava da fila e grava ETag, unidade, período,
  moeda, linha e natureza da evidência em `document_mvp_text_results`.
- A migration `20261204154736` instalou a recuperação isolada do 13C.
  Apenas o worker autorizado pode reservar a tentativa por ETag e finalizar
  com o hash comprovado. O job original é preservado no histórico da recuperação.
- Para reverter a integração universal do workflow 14, republicar a
  versão `bc8e4f81-736e-4bf8-b16e-1d9fbd0dc4d7`. O piloto verificou os
  hashes dentro da própria transação; uma divergência teria revertido o lote.

## Sprint local — 03/12/2026

- O novo avaliador local trata extratos e consolidação patrimonial, DRE com
  moeda explícita e declarações fiscais. O lote planejado para a Rota A é
  restrito a `service_role`, usa a trava durável existente, verifica ETag,
  registra exceções e deduplica conteúdo. Aguarda autorização de instalação.
- O 13C ainda exige diagnóstico isolado por documento e ETag: o histórico
  dos seis jobs selecionados não está disponível no n8n. O contrato atual
  não admite tentativa adicional auditada mantendo o contador original.

- Astro em `localhost:4321` usa o cliente Supabase autenticado e RLS.
  A RPC de prévia instalada limita o retorno a 4.000 caracteres.
  Publicação, domínio, DNS, HTTPS e Traefik do frontend seguem suspensos.
- 03, 13B e 14 permanecem ativos na Hostinger. Rota A usa texto com ETag
  atual e Rota B usa o worker financeiro existente. Os dois 13C aguardam
  pilotos reais elegíveis. O escopo da recuperação continua por ETag.
- A triagem de textos P2 reutiliza `document_mvp_evaluate_text` em leitura.
  Não há integração com IA para os documentos deste sprint.

## MVP Dia 2 — 30/11/2026

- A Rota A do 14 reutiliza a classificação de `document_mvp_catalog` e textos
  com ETag atual. Em produção na Hostinger, a fila durável registrou 348
  resultados por versão e compartilha a trava das rotas B/C. O n8n
  registrou o gatilho agendado `29734`. 03 e 13B seguem ativos.
- O piloto B de julho/2025 reutilizou Microsoft Graph e o worker privado.
  A execução `29730` verificou a ETag antes e depois do download.
  O worker devolveu `422 invalid_xlsx`. B permanece desabilitada.
- A revisão mensal preparada reutiliza `finance_review_decide`. Publicação
  continua pela RPC server-side existente. As fases de reconciliação e
  revisão aguardam suas janelas autorizadas.
- O painel privado usa sessão e RLS para cobertura e candidatos. A RPC de
  prévia é independente da fila e exige validação no frontend autenticado.

## Rota B histórica — 01/12/2026

- O worker financeiro preserva `POST /v1/extractions/xlsx`. A variante
  `kawana-management-report@historical-review-v1` devolve evidência parcial
  revisável com documento, ETag e SHA-256. O teste HTTP usou o original de
  julho/2025 em ambiente local. O VPS usa `12a3-historical-review-v1`, com
  health check HTTP 200 a partir do n8n. A porta 8787 é interna. O backup
  da imagem anterior e do Compose tem SHA-256 verificado.
- Workflow 14 em rascunho reutiliza as credenciais do Microsoft Graph, worker
  e Supabase. Confere a ETag antes e depois de baixar o original e limita o
  lease a uma versão por ciclo. Resultados de execução e binários ficam fora
  do histórico do n8n. A versão publicada permanece com Rota A.
- Migration `20261201130208` restringe as duas RPCs ao `service_role`.
  O lease de B expira em quatro minutos. Uma tentativa interrompida fica
  registrada para recuperação seletiva. A admissão exige SHA-256 da versão
  validada e classificação P1, sem fixar unidade ou ano. Formatos sem
  perfil reconhecido continuam em revisão de layout.
- Para rollback do worker, manter o rascunho sem publicar e restaurar a
  imagem anterior com a configuração original do Compose. O backup privado
  do 14 registra a versão publicada. Para suspender a migration sem apagar
  evidências ou admissão, revogar `EXECUTE` das duas RPCs históricas de
  `service_role`. O processo de revisão e publicação financeira é independente.

### Rota B publicada em 02/12

- Worker `12a3-historical-cover-v4`, com backup recuperável no VPS. A variante
  `Capa Relatório2` exige conteúdo de apresentação nos endereços conhecidos
  e ausência de dependência entre a capa e as fórmulas do arquivo.
- Workflow 14 publicado com B restrita ao cron existente. A RPC seleciona
  uma ETag admitida por ciclo, valida o SHA-256 no resultado e registra o
  ID da execução junto aos candidatos. A conferência da ETag usa a
  conexão Microsoft já atribuída aos nós. Os candidatos ficam em revisão.

### Admissão e manutenção da Rota B

- Em produção, a RPC consome documentos admitidos por ID, ETag e SHA-256.
  Quando a fila está vazia, o próximo ciclo pode admitir uma versão elegível.
  A retenção do n8n continua desligada para execuções com originais. Consultar
  a trilha do Supabase para ver execução, estado, origem e motivo de revisão.
- `scripts/supabase/staging/mvp-route-b-auto-admission.sql` preserva a RPC
  do workflow e usa o mesmo lock. A seleção exige um job concluído do 13C
  para a ETag corrente, conjunto de abas reconhecido, empresa da mesma
  conta e histórico sem fatos estruturados existentes. O worker ainda
  valida o original. O SQL foi aplicado na migration `20261202134510`.
- A migration `20261202141344` limita a consulta do catálogo às versões
  candidatas do 13C, sem mudar a assinatura, o agendamento ou os grants.
  Para reverter apenas o plano de consulta, restaurar a definição da RPC
  guardada no backup privado anterior a essa migration.
- As filas 13C seguem desabilitadas. Arquivos novos entram na Rota B sem
  intervenção assim que uma execução autorizada do 13C concluir a extração
  para a ETag corrente. A sincronização do OneDrive sozinha não fornece o
  SHA-256 do original exigido para admissão.
- Verificação final do lote: as oito versões foram admitidas no cron,
  com `unexpected_cover_content` persistido e lease liberado. O ajuste
  voltou a processar no ciclo `33418` e a fila encerrou em `33437`.
- Para rollback da admissão automática, usar uma transação. Remover a
  função nova `document_mvp_begin_historical(uuid,uuid,text)`, renomear
  `document_mvp_claim_admitted_historical(uuid,uuid,text)` para o nome
  original e revogar o novo `INSERT` de `service_role` nas quatro colunas
  indicadas pelo SQL. Preservar a fila admitida, evidências e leases.

## Primeira publicação do Dashboard

- Release preparada no VPS em `/opt/fabio-dashboard/releases/20261202-cb354c50`
  com a imagem `fabio-dashboard:20261202-cb354c50`. O teste isolado validou
  as quatro páginas, com porta interna e UID `101:101`. O projeto aguarda
  a resolução DNS do host autorizado `fabio.jasperdesign.com.br` para
  receber a rota Traefik.
- A RPC de prévia está instalada pela migration `20261203130629`. O
  backup privado registra a ausência da função antes da aplicação. A
  conferência sob RLS passou para proprietário, unidade e origem.
  O teste pela URL HTTPS depende da publicação da rota.

- `deploy/dashboard` contém o Dockerfile, a configuração Nginx e o Compose.
  O contexto do artefato contém somente esses arquivos e `site/`, gerado
  pelo build estático Astro com a URL HTTPS e a chave pública do Supabase.
- O Nginx usa UID não privilegiado e volume interno temporário para escrita.
  O serviço tem uma rede bridge própria e porta interna 8080. Traefik roda
  em rede host, com redirecionamento global para `websecure` e resolver
  `letsencrypt`. O Compose adiciona somente a rota do host confirmado.
- O teste isolado no VPS, sem rede e sem portas publicadas, confirmou HTTP
  200 para login, painel, documentos e financeiro, e 404 para as rotas de
  reconciliação local e `.env`. O artefato passou na checagem de segredos
  locais. HTTPS e sessão real aguardam o subdomínio de publicação.
- Após autorizar a primeira publicação, apontar o DNS do subdomínio para o
  VPS, guardar o estado anterior do DNS e o SHA-256 do artefato, definir
  `DASHBOARD_HOST` e `DASHBOARD_RELEASE` e subir apenas o projeto
  `fabio-dashboard`. Desativar somente esse projeto e restaurar seu DNS se
  os testes de HTTPS, autenticação e isolamento falharem. As rotas locais
  de reconciliação estão excluídas do artefato, e a autorização de dados
  continua aplicada pelo Supabase.

## GitHub

**Finalidade:** versionamento, revisão e automação de entrega.

**Verificado localmente:** o repositório possui remote `origin`. O estado de
branch protection, environments, secrets e Actions deve ser conferido no
GitHub antes de qualquer deploy; não é inferido pelo conteúdo local.

**Segurança:** `.env`, tokens, chaves, dumps e credenciais permanecem fora do
Git. Antes de push, executar o secret check de `docs/PRODUCTION_SECURITY.md`.

## Supabase

**Finalidade:** Auth, PostgreSQL, RLS, Storage, catálogo, revisão, publicação
financeira, preferências, notificações e auditoria.

**Verificado no código:** o browser usa `src/lib/supabase/browser.ts`. A revisão
usa `finance_review_*`; a publicação mensal usa
`finance_publish_monthly_metrics`; Dashboard e Financeiro leem
`financial_monthly_metrics_published` quando há empresa selecionada.

**Evidência operacional:** o Delta Sync remoto leu o estado de sincronização e
concluiu a RPC atômica do Supabase. Consulta direta anterior confirmou 5.230
documentos, 40 fatos financeiros, 36 pendentes e setembro de 2026 publicado.

**Ainda pendente:** inventário integral de migrations, schema, policies, grants,
buckets e ACLs no projeto remoto. Dados publicados provam que o contrato está
em uso, não que toda a cadeia versionada esteja reconciliada.

## n8n

**Finalidade:** Microsoft Graph, OneDrive, workers privados, persistência e
automações controladas.

**Evidência operacional:** MCP conectado; 16 workflows encontrados. Estavam
ativos somente o Delta Sync 03 e a fila PDF 13B. As quatro cópias 13C estavam
inativas. O workflow 03 tinha 1.346 execuções indexadas e as 200 mais recentes
terminaram com sucesso.

Somente 01, 02 e 03 permitem inspeção detalhada por MCP. Os demais aparecem no
inventário, mas bloqueiam detalhes por configuração `Available in MCP`.

**Problemas conhecidos:** `trust proxy` incompatível com o cabeçalho recebido,
porta 32768 publicada diretamente, ausência de healthcheck Docker, warnings de
PDF e entradas inválidas no registro MCP.

**Segurança:** detalhes de execução podem carregar cursores privados. Consultas
devem ser mínimas e sanitizadas; valores de credenciais permanecem no cofre.

## Hostinger VPS 2004641

**Finalidade:** hospedar n8n, Traefik e workers privados.

**Evidência operacional:** VPS em execução com 2 vCPU, 8 GB de RAM e 100 GB de
disco. n8n, Traefik, financial-xlsx-worker e document-content-worker estavam em
execução. Os workers estavam saudáveis e acessíveis pelo n8n na rede
`n8n-mhbu_default`, sem portas publicadas.

O worker financeiro usava `fabio-financial-xlsx-worker:fix-bedfa3f`; o worker de
conteúdo usava a imagem diagnóstica `fabio-document-content-worker:13c-diag-v1`.

**Segurança pendente:** a porta pública 32768 e a ausência de firewall Hostinger
associado precisam de correção planejada com backup e rollback. Nenhuma mudança
de infraestrutura foi autorizada nesta etapa.

## Microsoft Graph e OneDrive

**Finalidade:** manter arquivos na origem e sincronizar catálogo e metadados.

**Evidência operacional:** a credencial Microsoft Drive está associada aos
workflows MCP-visíveis. A execução detalhada do Delta Sync em 25/11/2026
consultou o Microsoft Graph com sucesso e retornou `NoChanges`; o cursor foi
confirmado atomicamente pelo Supabase.

**Ainda pendente:** inventário administrativo do App Registration, permissões
concedidas, expiração/renovação e comportamento de erro. Cursores Delta são
dados privados e não devem ser documentados.

## Workers privados

- `financial-xlsx-worker:8787`: health check HTTP 200 a partir do n8n, zero jobs
  ativos na consulta e porta somente interna.
- `document-content-worker:8788`: health check HTTP 200 a partir do n8n, imagem
  diagnóstica e porta somente interna.

Health check comprova processo e rede; não substitui piloto autenticado do
endpoint de processamento. Pilotos continuam condicionados a autorização.
