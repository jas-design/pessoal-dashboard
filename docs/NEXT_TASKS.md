# Próximas tarefas recomendadas

Plano de implementação vigente: [AUTOMATION_TEMPLATE_V3.md](AUTOMATION_TEMPLATE_V3.md). O plano 2.0 permanece histórico.

O piloto Kawana está disponível em `/dashboard?pilot=kawana` e
`/financeiro?pilot=kawana`. O recorte atual termina em agosto/2025, com
categorias somente em junho. A RPC real foi conferida em leitura e a interface
foi exercitada separadamente com respostas controladas. Qualquer ampliação
futura exige evidência vigente e conciliação da competência.

1. Preservar os 319 fatos em revisão, as 63 categorias conciliadas, os 162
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
