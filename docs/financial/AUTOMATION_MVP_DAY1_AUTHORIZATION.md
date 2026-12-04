# MVP Dia 1 — pacote de autorização

Dry-run de 29/11/2026, todo o catálogo ativo em leitura, sem download.
Plano de origem: `docs/FABIO-Dashboard-MVP-Automacao-2-Dias.md`.

| Pasta | P1 | P2 | P3 |
| --- | ---: | ---: | ---: |
| Kawana | 293 | 995 | 317 |
| Lábia | 5 | 1 | 18 |
| FSC Consolidado | 12 | 0 | 9 |
| FSC PF | 50 | 457 | 714 |
| FSC Offshore | 0 | 156 | 302 |
| IRPF - FSC | 0 | 131 | 497 |
| Tributário - IRPF e DCBE | 0 | 205 | 554 |
| _DOCS PATRIMONIAIS (mover) | 0 | 0 | 2 |
| _DOCS TRABALHO (mover) | 0 | 0 | 2 |
| Caixa de Entrada | 0 | 0 | 0 |
| Sem raiz reconhecida | 0 | 0 | 7 |
| Total | 360 | 1.945 | 2.422 |

Dos 4.727 documentos, 4.720 foram reconhecidos por pasta e 4.284 já têm texto.
Há 2.211 relevantes com texto reutilizável, 77 com tentativas esgotadas
(11 PDF, 8 OCR, 58 planilhas), 12 planilhas com layout financeiro a revisar,
5 fontes não suportadas e 1 divergência de período. Nenhum item passou
o gate de novo download. O XLSX da ETag 77 continua fora do piloto.

O primeiro lote em `n8n/backups/2026-11-26-pilot/mvp-day1-pilot.local.json`
congela IDs e ETags de dez documentos existentes, sete P1 e três P2, das sete
unidades. Inclui 2015, 2019 e 2025. Usar o lote para validar vínculo, classe,
texto pesquisável e isolamento. Preservar os textos e evitar qualquer claim
de extração nesse lote. O arquivo fica ignorado pelo Git.

## Ordem, aceite e rollback

1. Confirmar a identidade do proprietário Kawana, snapshots recuperáveis de
   company_id e metadata dos documentos afetados e versões dos workflows.
   Instalar os SQLs candidatos de `scripts/supabase/staging/` na ordem
   `mvp-day1-catalog.sql`, `mvp-day1-units.sql`,
   `mvp-day1-targeted-claims.sql` e `mvp-day1-batch.sql`. O cadastro e a
   classificação histórica são uma transação. As seis unidades herdam o
   proprietário autorizado de Kawana. Membros existentes são preservados
   e nenhuma permissão delegada é copiada. Concessões explícitas a outros
   usuários demandam identificação, unidade e role aprovadas.
2. Validar sete unidades, zero alteração de associação conflitante e o
   lote privado por ID e ETag. Testar a sessão do proprietário e uma conta
   sem acesso. A RLS de documents segue owner/admin e não concede
   documentos por membership financeiro. A busca existente reaproveita os
   textos. A instalação da RPC de prévia e o deploy da interface continuam
   na janela própria do pacote de 27/11.
3. Usar os cinco rascunhos privados gerados por
   `n8n/local/mvp-day1-workflows.mjs` como atualização nos IDs existentes.
   Confirmar a versão remota antes da troca. Validar em rascunho a chamada
   por ID e ETag, retorno isolado, lease e limite de dez por lote (dois OCR).
   O 14 e a rota financeira começam desabilitados. O 12B conserva o
   inventário conhecido e a aprovação manual separada. Os claims agendados
   originais continuam nas RPCs antigas. Publicar os adapters somente com
   piloto elegível e autorização por rota. Preservar a agenda do 13B e o 03.
4. Em falha, manter o 14 inativo, restaurar versões nativas dos workflows
   afetados e desabilitar as novas RPCs. Restaurar associações e a chave
   `automation_mvp` pelo snapshot, condicionando a restauração à ETag e ao
   valor escrito pelo lote para evitar sobrescrever mudanças concorrentes.
   Desativar apenas unidades criadas nessa janela se ainda estiverem sem
   dependências. Preservar históricos, texto, fatos e tentativas.

## Texto de autorização

> Autorizo aplicar os quatro SQLs do MVP Dia 1, com backup verificado, para
> cadastrar as seis unidades com o proprietário da Kawana e classificar o
> catálogo histórico no escopo dessa conta. Preserve a Kawana, RLS,
> memberships existentes e associações conflitantes. Autorizo atualizar
> em lugar os rascunhos de 14, 12B, 13B e dos dois 13C canônicos, com as
> novas rotas desabilitadas, preservando o workflow 03 e a execução atual
> do 13B. Autorizo validar somente os dez documentos e ETags do manifesto
> privado do Dia 1, aproveitando os textos existentes. Aplique o aceite e
> rollback deste pacote. Ativação das novas rotas, downloads, recuperação
> de jobs, deploy do Dashboard, reconciliação financeira, aprovação e
> publicação requerem autorização específica.
