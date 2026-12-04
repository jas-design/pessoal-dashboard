# Pacote único de autorização — automação documental e financeira

Preparado em 26/11/2026 para a branch `codex/integrate-automation-prs`, a partir
do commit `7153bf5`. Este documento é um plano de mudança: nada aqui autoriza
execução até a aprovação explícita do pacote.

## Estado verificado e seleção canônica

O MCP do n8n expõe 11 workflows. O inventário total contém 16 workflows, com
o Delta Sync 03 e a fila PDF 13B ativos. As duas versões 12B e as quatro 13C
estão inativas. O 03 continua saudável nas 200 execuções recentes consultadas;
12B Recovery teve seis execuções manuais bem-sucedidas e os candidatos 13C não
possuem histórico de execução retornado pelo MCP.

| Função | Workflow remoto canônico | Versão antes da mudança | Decisão |
| --- | --- | --- | --- |
| Delta do catálogo | `03 - KAWANA - OneDrive Delta Sync v2 - Bulk Atomico` | `7d9611e2-634c-4e2b-9fed-460a2acd6f1c` | Não alterar |
| Extração financeira XLSX | `12B - KAWANA - Original Reports Jan-Aug 2026 Batch v2 (manual inactive)` | `94515733-864e-4f48-9f32-5727fddd38df` | Atualizar em lugar com parser 12A.3; manter inativo/manual |
| PDF com texto | `13B - KAWANA - PDF text queue` | `46e1bae3-d227-400a-922a-877a25047de1` | Reutilizar; piloto controlado antes de retomar agenda |
| OCR | `13C - KAWANA - ocr diagnostics - AGUARDA VPS` | `13b9050e-79ca-485e-8d6d-df4bc5ce2972` | Atualizar em lugar e renomear como fila canônica |
| Planilhas documentais | `13C - KAWANA - spreadsheet diagnostics - AGUARDA VPS` | `9ea2ab2c-456f-4aef-b607-80333ec837b0` | Atualizar em lugar e renomear como fila canônica |

As versões 12B Recovery e as duas filas 13C antigas são históricas, não
canônicas. Elas não serão editadas nem executadas. O arquivamento só ocorrerá
em uma mudança posterior, após aceitação do piloto; assim, o rollback não
depende de recriar workflows. Nenhum workflow duplicado será importado.

## Escopo solicitado para uma única janela

1. Fazer backup dos drafts e versões publicadas dos workflows acima e registrar
   os IDs de versão; exportar JSON sanitizado sem valores de credenciais.
2. Registrar o digest das imagens atuais e copiar os arquivos Compose dos dois
   workers para diretório restrito na VPS. Não copiar `.env` para o repositório.
3. Obter uma baseline somente leitura de filas, jobs e fatos financeiros antes
   do primeiro processamento.
4. Implantar no worker financeiro a imagem produzida pelo código 12A.3, validar
   health check e preservar a imagem anterior para rollback. Reutilizar o worker
   documental existente; não criar serviço, porta pública ou credencial nova.
5. Atualizar o 12B canônico com a definição local 12A.3. Ele permanece inativo,
   manual, sequencial e sem aprovação ou publicação automática.
6. Atualizar em lugar os dois 13C diagnósticos, usando as definições locais de
   17 nodes com saída de erro do worker. Renomeá-los para filas canônicas,
   configurar intervalo de 5 minutos e mantê-los inativos durante o piloto.
7. Pausar temporariamente a agenda publicada do 13B, sem mudar seu contrato,
   para que o piloto de PDF tenha exatamente um claim controlado. Após aceitação,
   republicá-lo com intervalo inicial de 5 minutos.
8. Instalar uma única vez o subworkflow 14 de intake financeiro incremental,
   inativo e sem agenda, para receber somente lotes explícitos de 1 a 10 UUIDs.
   Não conectá-lo ao 03 nesta janela.

Não fazem parte deste pacote: migration, alteração de RLS, exclusão de dados,
aprovação/publicação financeira, mudança do cursor Delta, exposição de portas,
arquivamento de workflows históricos ou processamento irrestrito da fila.

## Piloto controlado

Executar nesta ordem, sempre com um documento atual e autorizado selecionado
por consulta somente leitura. IDs e conteúdo privado ficam apenas na evidência
restrita da janela.

1. **XLSX financeiro 12A.3:** executar o 12B para um relatório canônico. Exigir
   competência/coluna mensal comum, cinco reconciliações aprovadas e exatamente
   quatro fatos `pending_review`. Repetir o mesmo documento e confirmar ausência
   de fatos adicionais.
2. **XLSX documental:** executar manualmente o 13C Spreadsheet para um documento
   elegível. Confirmar texto, proveniência, ETag e job concluído; não criar fatos
   financeiros.
3. **PDF direto:** executar manualmente o 13B para um PDF com camada de texto.
   Confirmar version guard, texto e auditoria do job.
4. **OCR:** executar manualmente o 13C OCR para um PDF marcado `needs_ocr`.
   Confirmar páginas, proveniência, ETag e ausência de conteúdo privado em erro.

Interromper imediatamente em caso de documento/ETag divergente, claim inesperado,
parser diferente de 12A.3, sobreposição de execução, alteração de cursor, criação
de aprovação/publicação ou falha de health check.

## Processamento incremental após o piloto

- Publicar 13B, 13C Spreadsheet e 13C OCR em intervalos de 5 minutos. Cada
  execução reivindica no máximo um documento; as RPCs atuais mantêm concorrência
  efetiva igual a 1 por proprietário, limite de três tentativas e retry tardio.
- Observar os dez primeiros claims de planilha/PDF antes de manter a agenda. Para
  OCR, observar os três primeiros por ter custo e latência maiores.
- Processar documentos financeiros pelo 14 somente com listas explícitas de até
  10 UUIDs, sequencialmente, verificando cada resultado. `isolated` é falha.
- O workflow 03 continua apenas sincronizando o catálogo e confirmando o cursor
  atomicamente. O 14 não será ligado ao 03 até existir uma seleção/outbox durável
  que sobreviva à perda de payload de execução.

## Aceitação, backup e rollback

Aceitar somente se todos os quatro pilotos concluírem com a mesma versão de
origem, jobs auditáveis, nenhum segredo em payload/log e nenhuma duplicação. O
financeiro deve permanecer em revisão e o Dashboard não pode mudar.

Rollback, na ordem:

1. despublicar 13C e pausar 13B;
2. restaurar as versões n8n registradas na tabela acima e republicar apenas o
   13B anterior se ele estava saudável;
3. restaurar o digest anterior do worker financeiro e o Compose salvo, validar
   health check a partir do container n8n;
4. manter jobs e fatos já auditados — não apagar nem sobrescrever evidência;
5. reconsultar filas, fatos e execução 03 em modo somente leitura.

O 12B, o 14 e os 13C permanecem inativos se qualquer gate falhar. O backup só
pode ser descartado após a aceitação documentada.

## Texto de autorização

Para aprovar exatamente este escopo, responder:

> Autorizo o pacote de implantação e piloto de 26/11/2026, incluindo backup,
> atualização em lugar dos canônicos 12B/13C, implantação do worker 12A.3,
> instalação manual e inativa do 14, pausa controlada do 13B, quatro pilotos e
> rollout incremental limitado conforme os gates, com rollback ao primeiro erro.

A autorização não inclui aprovação/publicação financeira, migrations, exclusões,
mudança do workflow 03 ou arquivamento dos workflows históricos.
