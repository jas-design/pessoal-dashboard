# Próximas tarefas recomendadas

Plano de implementação vigente: [AUTOMATION_TEMPLATE_V3.md](AUTOMATION_TEMPLATE_V3.md). O plano 2.0 permanece histórico.

1. Não reaplicar as migrations `20261217004842`, `20261217155129` ou
   `20261220160246`. Preservar os 296 fatos em revisão e a única publicação
   oficial de set/2026. O complemento XLSX de jan–jun/2025 já gravou 18
   indicadores e 54 categorias reconciliadas; repetição retornou zero.
2. Recuperar pela credencial Microsoft existente cópias locais dos cinco
   binários originais de jan–mai/2025 e conferir os SHA-256 já registrados. Não
   reprocessar os fatos se documento, ETag e hash coincidirem. Junho já passou
   no parser estrito. Não persistir saldo da aba `Itaú Apl Kawana` sem uma
   conciliação independente comprovada.
3. Decidir e implementar retenção mínima de execução no workflow 14, sem
   registrar conteúdo financeiro sensível. A execução agendada `60984` iniciou,
   mas a configuração `saveData*=none` impede confirmar o caminho terminal por
   nó. Depois disso, repetir um ciclo elegível e registrar somente ID, ramo,
   contagens e exceções sanitizadas.
4. Fazer o aceite visual autenticado de Dashboard e Financeiro para Kawana
   jan–jun/2025. As rotas locais e a regressão das três séries passaram, mas o
   helper visual não iniciou. Conferir filtros, tooltips, BRL, lacunas e ausência
   de dupla contagem. Não usar `service_role` no frontend nem publicar deploy.
5. Continuar os demais templates apenas com novas famílias comprovadas. Revalidar
   13C por arquivo/ETag; não resetar tentativas em massa, inferir moeda da Lábia
   ou duplicar IRPF com Tributário. Registrar exceções individuais e avançar.
