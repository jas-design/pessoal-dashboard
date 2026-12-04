# Pacote de autorização para a próxima janela

Preparado em 27/11/2026. Cada etapa tem aprovação e critérios de aceite próprios.

## Pesquisa documental

- O catálogo devolve metadados paginados, com ordenação por data e ID. O
  conteúdo é consultado sob demanda pela função `document_text_preview`
  em `scripts/supabase/staging/document-text-preview.sql`. A função usa
  `security invoker`, preserva a RLS do catálogo e devolve até 4.000 caracteres.
- Os testes PostgreSQL locais cobrem duas páginas sem sobreposição, texto XLSX
  compacto pesquisável, empresa e origem divergentes, usuário sem acesso,
  sessão ausente e role anônima. Build e type check aprovados. No Supabase
  remoto, duas buscas somente leitura com role autenticada e identidade
  simulada no SQL levaram 29–82 ms no banco e devolveram zero linhas para
  outro usuário. Isso mede o banco. A sessão PostgREST real e a latência
  ponta a ponta ainda são gates de publicação.
- Operação: guardar a revisão atual do frontend. Autorizar o SQL da prévia
  primeiro, depois publicar só o Dashboard. Conferir uma sessão da empresa,
  segunda página, uma busca global paginada, isolamento de outra conta e o
  payload na rede. A listagem deve conter apenas metadados, a prévia até
  4.000 caracteres e a busca deve cumprir 1 s no percentil 95 em 20 consultas
  representativas após aquecimento, na rede de uso. Parar se houver erro,
  exposição ou regressão de latência. Restaurar primeiro o frontend e depois
  remover a função nova se ela não estiver em uso.

## XLSX documental e recuperação seletiva

- A execução 24073 ficou registrada em `document_content_jobs` como
  `failed/content_limit`. O XLSX catalogado tem 849.607 bytes e a ETag termina
  em 77. O n8n não reteve os dados da execução. O código do worker produz
  `content_limit` somente no acumulador de células e texto. Uma linha mínima
  do formato XLSX anterior tem 62 caracteres incluindo a quebra. O limite
  de 900.000 caracteres é ultrapassado até a célula 14.517, antes que o limite
  de 100.000 células possa ser atingido.
- O worker local serializa uma célula por linha em
  `[índice da aba, coordenada, tipo, valor]`. `metadata.sheets` mapeia os
  índices e `metadata.text_format` identifica o formato. O limite é contado
  em unidades UTF-16 para respeitar a validação JavaScript do 13C. O RPC
  existente verifica 900.000 caracteres, ETag, claim e versão. Mantidos os
  tetos de arquivo, ZIP expandido, abas, linhas, colunas, células e tempo.
- Antes do deploy, disponibilizar o XLSX de ETag 77 via canal privado somente
  leitura e executar `python tests/document-content/measure_xlsx.py <arquivo>`
  com as dependências do worker. Registrar hash, dimensões, primeiro limite,
  volume de saída, integridade e pico de alocação Python. Medir também RSS e
  tempo no runtime Linux isolado com 768 MiB e timeout de 45 s. Se a saída ainda
  exceder o teto, interromper. Um contrato de partes exigiria desenho e
  autorização próprios.
- A conexão n8n existente pode ser usada mediante autorização específica do
  workflow local `n8n/local/xlsx-etag77-download-only.json`. Preencher os três
  valores exatos do catálogo para o documento de `24073` e selecionar a
  credencial Microsoft Drive existente nos dois nós de metadados. Importar
  inativo, rodar uma única vez no editor e baixar só o binário verificado em
  pasta privada local. Desativar a retenção de execuções e remover apenas o
  workflow temporário autorizado. Verificar identidade, ETag e 849.607 bytes
  antes/depois do download, assinatura ZIP e ausência de redirecionamento
  para outro host. Se a ETag atual divergir, parar e solicitar a versão 77
  exata. O original ainda não foi obtido.
- Após aprovação e aceite local, guardar versão do 13C, digest e configuração do
  worker anterior. Implantar somente o worker documental e testar somente o
  documento e ETag aprovados. O claim atual escolhe o próximo da fila.
  Verificar que a seleção está vinculada ao documento aprovado antes de
  executar. Se não houver garantia, adiar a execução até existir seleção
  explícita validada. Conferir um job, ETag e hash esperados, texto integral,
  metadata e ausência de gravação repetida.
- Recuperar inicialmente apenas `content_limit` confirmado na mesma ETag,
  com tentativa disponível. Agrupar os demais por código observado no
  diagnóstico offline, versão, formato, tamanho e tentativas. O código
  histórico `extraction_failed` não distingue a causa. Amostrar sem claim
  para separar assinatura/estrutura inválida, falha de download/credencial,
  limite/timing e ausência de conteúdo. Só reprocessar a lista explícita de
  casos com causa comprovada e correção validada. Jobs esgotados exigem
  contrato separado que mantenha as tentativas e o histórico.
- Critérios de parada incluem ETag divergente, lacuna de células, timeout,
  falha de saúde, duplicata ou alteração fora do documento previsto. Manter
  13C inativo e restaurar o digest e a configuração anteriores se o gate
  falhar. Preservar o registro do piloto e os documentos originais.

## Reconciliação e publicação financeira

Comparação da execução 24083 com os 32 fatos v2 pendentes correntes, por
documento, ETag, competência e métrica, com valores comparados em centavos.
O relatório com valores exatos está na cópia local ignorada pelo Git
`n8n/backups/2026-11-26-pilot/financial-diff-24083.local.json`.

| Competência | Receita | Despesa | Resultado | Mudança |
| --- | --- | --- | --- | --- |
| Jan | B23 → C23 | B8 → C8 | B6 → C6 | Referências |
| Fev | B23 → D23 | B8 → D8 | B6 → D6 | Valores e referências |
| Mar | B23 → E23 | B8 → E8 | B6 → E6 | Valores e referências |
| Abr | B23 → F23 | B8 → F8 | B6 → F6 | Valores e referências |
| Mai | B23 → G23 | B8 → G8 | B6 → G6 | Valores e referências |
| Jun | B24 → H24 | B8 → H8 | B6 → H6 | Valores e referências |
| Jul | B24 → I24 | B8 → I8 | B6 → I6 | Valores e referências |
| Ago | B24 → J24 | B8 → J8 | B6 → J6 | Valores e referências |

As três métricas vêm de `RECEITAS X DESPESAS KWN`. Os oito saldos
`RESUMO KWM!B10` coincidem em valor e referência.

1. Usar `kawana-12a3-manifests.local.json` na mesma pasta privada da matriz.
   Os oito manifestos contêm os IDs correntes, revisão, ETag, valores e células.
   Revalidar essas identidades e fazer backup do schema, corpo/ACL da RPC
   legada, fatos/revisões relacionados e snapshot de setembro.
2. Aplicar, quando autorizado, o candidato
   `scripts/supabase/staging/kawana-12a3-supersession.sql` em janela própria.
   A chave legada ignora a coluna e impede coexistência de B23/C23. O SQL
   conserva essa unicidade para os fatos originais, ajusta o único consumidor
   legado encontrado e cria o vínculo único `supersedes_fact_id`. Restringe
   a chamada ao proprietário autenticado da Kawana, jan–ago de 2026, uma
   versão de documento e quatro fatos que passem no manifesto aprovado.
   Registrar na tabela privada, pelo operador privilegiado, somente a
   competência autorizada. O hash é
   `sha256(convert_to(jsonb_agg(value order by value->>'metric')::text,'UTF8'))`
   sobre `jsonb_array_elements(p_rows)`, vinculado a empresa, documento,
   ETag e data. Chamar `finance_supersede_kawana_12a3` autenticado com os
   dados desse manifesto. Testar janeiro antes de liberar os outros hashes.
   Aceite por mês: três substitutos pendentes, três rejeições auditadas com
   vínculo, saldo reutilizado, quatro IDs retornados e zero inserções ao
   repetir, com os mesmos IDs. Mudança de ETag, revisão ou manifesto aborta.
3. Revisar a competência com o documento marcado como primário por
   `finance_review_set_document_role` e registrar decisões humanas pela
   `finance_review_decide` com revisão esperada. Publicação requer aprovação
   específica sobre os quatro IDs por competência. Usar
   `finance_publish_monthly_metrics` server-side, em ordem de janeiro a
   agosto. Travar o lote nessa janela de datas e verificar o snapshot de
   setembro antes e depois. Processar janeiro como primeiro gate.
4. Os oito meses passaram no PostgreSQL local com os 32 valores e referências
   da matriz, identidades de teste, rejeição via função baseline e 24 vínculos.
   Falha após inserções intermediárias reverteu fatos e auditoria. Repetição
   devolveu os mesmos IDs. Outro ator, manifesto adulterado e setembro foram
   recusados. Antes do primeiro commit financeiro, o rollback de instalação
   `scripts/supabase/staging/kawana-12a3-supersession-rollback.sql` restaura
   a chave e RPC legadas. Após uma supersessão registrada, o script recusa
   remoção. Interromper chamadas, manter o histórico e tratar qualquer
   compensação posterior em autorização própria.

## Texto para autorização

> Autorizo instalar a RPC limitada de prévia e publicar a revisão local de
> Documentos, com backup e rollback, condicionados ao teste com sessão real,
> permissões, paginação e latência descritos neste pacote. Autorizo a
> importação inativa e uma execução do workflow temporário exclusivo para
> download privado do XLSX de 24073, ETag 77, com a credencial existente,
> seguida da remoção apenas desse workflow e da medição offline. Autorizo,
> em janela separada, instalar o contrato financeiro candidato, registrar
> apenas o manifesto privado de janeiro de 2026 e executar somente a
> supersessão auditada dessa competência, sob os critérios de aceite e
> rollback do pacote. Setembro, workflow 03, tentativas de fila e
> documentos originais devem ser preservados. Fevereiro a agosto,
> decisões humanas de aprovação, publicação financeira, deploy do worker
> e recuperação de jobs exigem novas autorizações específicas.

Após os gates correspondentes, os textos para as janelas seguintes são:

> Autorizo registrar e executar os sete manifestos privados restantes de
> fevereiro a agosto de 2026, um mês por transação, somente após o aceite
> de janeiro. Interrompa à primeira divergência e preserve setembro.

> Autorizo publicar exclusivamente as competências e os quatro IDs por
> competência que aprovei no manifesto de publicação identificado nesta
> autorização. Use a RPC existente, verifique o resultado por mês e
> mantenha setembro intacto.

> Autorizo implantar o worker documental validado com o original da ETag 77,
> mantendo backup recuperável e 13C inativo. Autorizo apenas o piloto
> selecionado para o documento de 24073 e sua ETag, se a seleção explícita
> estiver comprovada, com rollback ao primeiro erro. O lote e a ativação
> da fila ficam para autorização posterior.
