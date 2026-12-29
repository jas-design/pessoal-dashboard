# Próximas tarefas recomendadas

Plano de implementação vigente: [AUTOMATION_TEMPLATE_V3.md](AUTOMATION_TEMPLATE_V3.md). O plano 2.0 permanece histórico.

O segundo piloto reaproveita os extratos Morgan Stanley do FSC Offshore.
Confirmar a série USD no Dashboard e no Financeiro com sessão autorizada,
incluindo os fechamentos de abr, set e out/2026. Para ampliar a cobertura,
priorizar os cinco PDFs de mar e mai–ago/2026 já catalogados, ainda
pendentes de extração de texto. A reconciliação dos fatos
legados da Kawana continua pela RPC autorizada e depende de manifesto vigente
por competência.

O histórico Kawana está disponível ao selecionar a empresa no Dashboard ou
no Financeiro, na aba Em revisão. Os links com `?pilot=kawana` encaminham
à mesma seleção. São 32 competências em revisão e todos os meses
de 2024 conciliados. Mar/2026 exige o binário original vinculado à ETag
vigente e uma prova inequívoca da receita. As categorias de abr e set–dez/2024
dependem de detalhamento que concilie e represente corretamente os ajustes.
Preservar as tentativas e ETags registradas.

O ciclo do workflow 14 de 29/12 não gerou novos candidatos. Para continuar
com dados reais, priorizar os documentos mais recentes que ainda possuem
binário ou texto sem resultado por família. Não forçar os P2 do FSC PF sem
uma lista direcionada de documentos e não reprocessar contratos, cópias ou
ETags vencidas. Lábia continua bloqueada até existir DRE ou balanço com
moeda, escala e competência comprovadas.

1. Preservar os 352 fatos documentais em revisão, as 120 categorias conciliadas, os 173
   candidatos vigentes e a publicação oficial de set/2026. As migrations
   `20261217004842`, `20261217155129`, `20261220160246` e `20261222132600` já
   estão aplicadas. Os dois lotes V3.2 recuperaram 15 documentos; a repetição
   retornou zero. Priorizar novos layouts comprovados ou ETags atualizadas.
2. Recuperar pela credencial Microsoft existente cópias locais dos cinco
   binários originais de jan–mai/2025 e conferir os SHA-256 já registrados. Não
   reprocessar os fatos se documento, ETag e hash coincidirem. Junho já passou
   no parser estrito. Não persistir saldo da aba `Itaú Apl Kawana` sem uma
   conciliação independente comprovada.
3. Decidir e implementar retenção mínima e sanitizada no workflow 14. A versão
   ativa `7df843f4-ebb6-404e-b587-fc31e86a92dc` executa os 36 nós a cada cinco
   minutos, mas `saveData*=none` impediu auditar a execução `69865`
   depois do término. Não registrar conteúdo financeiro nos metadados retidos.
4. Repetir o aceite visual de Dashboard e Financeiro com uma sessão que já
   possua a concessão de leitura dos indicadores em revisão. A sessão local
   atual confirmou KPIs, filtros e gráfico oficial, mas a própria UI bloqueou a
   leitura da revisão. Conferir o gráfico empilhado das categorias, tooltips,
   BRL, lacunas e ausência de dupla contagem sem ampliar a RLS.
5. Priorizar as famílias PDF volumosas da Kawana e FSC PF. Investigar 70 XLSX
   e 8 OCR esgotados por arquivo/ETag e manter as 50 exceções V3.2 auditáveis.
   Resolver os três conflitos históricos IRPF 2015 mediante evidência de
   titularidade e declaração. Confirmar moeda e escala de Lábia antes de
   qualquer fato. Registrar cada incompatibilidade e avançar para o próximo
   documento elegível.
