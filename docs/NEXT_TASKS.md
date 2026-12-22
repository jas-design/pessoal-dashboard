# Próximas tarefas recomendadas

Plano de implementação vigente: [AUTOMATION_TEMPLATE_V3.md](AUTOMATION_TEMPLATE_V3.md). O plano 2.0 permanece histórico.

1. Não reaplicar as migrations `20261217004842`, `20261217155129` ou
   `20261220160246`. Preservar os 296 fatos em revisão, as 54 categorias
   conciliadas e a única publicação oficial de set/2026. Os processadores
   textual, de famílias e XLSX retornaram zero no lote de 21/12; aguardar novos
   documentos ou ETags antes de ampliar o histórico.
2. Recuperar pela credencial Microsoft existente cópias locais dos cinco
   binários originais de jan–mai/2025 e conferir os SHA-256 já registrados. Não
   reprocessar os fatos se documento, ETag e hash coincidirem. Junho já passou
   no parser estrito. Não persistir saldo da aba `Itaú Apl Kawana` sem uma
   conciliação independente comprovada.
3. Decidir e implementar retenção mínima e sanitizada no workflow 14. A versão
   ativa `851aa6b1-dd19-4f00-ac47-5b89d92ae8cc` executa os 35 nós a cada cinco
   minutos, mas `saveData*=none` impediu auditar as execuções `68193` e `68205`
   depois do término. Não registrar conteúdo financeiro nos metadados retidos.
4. Repetir o aceite visual de Dashboard e Financeiro com uma sessão que já
   possua a concessão de leitura dos indicadores em revisão. A sessão local
   atual confirmou KPIs, filtros e gráfico oficial, mas a própria UI bloqueou a
   leitura da revisão. Conferir o gráfico empilhado das categorias, tooltips,
   BRL, lacunas e ausência de dupla contagem sem ampliar a RLS.
5. Continuar os sete templates somente quando houver novas famílias ou ETags
   comprovados. Revalidar 13C por arquivo/ETag; não resetar tentativas em massa,
   inferir moeda/escala da Lábia ou duplicar IRPF com Tributário. Registrar cada
   incompatibilidade isoladamente e avançar para o próximo documento elegível.
