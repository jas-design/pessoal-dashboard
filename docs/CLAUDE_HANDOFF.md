# FABIO — pacote de continuidade para Claude Code

## Ponto de partida

- Repositório: dashboard Astro + TypeScript + SCSS, Supabase e n8n.
- Branch: `codex/automation-template-v3`.
- Commit de referência: `a9bf5b2` (`centralize unit dashboards and verify automation extraction`).
- O projeto roda localmente em `http://localhost:4321`.
- O Graphify está em `graphify-out/` e deve ser consultado antes de buscas amplas.

## O que já funciona

- Dashboard e Financeiro usam seleção compartilhada de empresa, período e estado.
- Indicadores oficiais e candidatos em revisão ficam separados.
- Kawana possui dados BRL validados para o piloto/histórico já comprovado.
- FSC Offshore possui dados reais em USD para o piloto de posições.
- O workflow n8n 14 existente (`F14inc12A3Pilot1`) processa lotes incrementais.
- A extração preserva ETag, origem, competência e idempotência.
- Testes do piloto, leitura compartilhada, build, check e Graphify passaram no
  último ciclo.

## Estado real das unidades

Há candidatos financeiros reais em revisão para FSC Consolidado, FSC Offshore,
FSC PF, IRPF - FSC, Kawana e Tributário. Lábia ainda não possui DRE, balanço ou
outro documento com moeda, escala e competência suficientes para criar um fato.

O último ciclo do workflow 14 não criou novos candidatos. Isso é esperado:
documentos sem evidência compatível devem permanecer como lacuna ou exceção.

## Próxima tarefa recomendada

1. Listar documentos recentes por unidade que têm texto/binário vigente, mas não
   têm candidato financeiro.
2. Agrupar por família, layout, competência e ETag.
3. Priorizar layouts que já passaram pelo avaliador da respectiva família.
4. Direcionar manualmente os P2 do FSC PF; não forçar o avaliador genérico.
5. Processar um lote pequeno pelo workflow 14.
6. Validar moeda, período, ETag, SHA-256 e `receita - despesa = resultado`.
7. Persistir somente candidatos comprovados em revisão.
8. Confirmar a leitura no serviço compartilhado e nos gráficos existentes.

## Regras que não podem ser violadas

- Não criar workflow n8n paralelo.
- Não criar tabela financeira ou componente gráfico duplicado.
- Não alterar RLS, migrations ou indicadores oficiais sem solicitação explícita.
- Não alterar originais do OneDrive.
- Não somar PDF e XLSX que representem a mesma competência.
- Não transformar ausência de dado em zero.
- Não misturar BRL e USD.
- Não publicar candidatos automaticamente.
- Uma exceção individual não deve interromper o lote.

## Validação de entrega

```text
npm run check
npm run build
npm.cmd exec -- tsx --test tests/financial/kawana-pilot.test.ts tests/financial/shared-unit-reading.test.ts tests/build/static-dashboard-imports.test.ts
graphify update .
```

Antes do commit, conferir `git diff --check`, `git status` e registrar em
`docs/STATUS.md`, `docs/NEXT_TASKS.md` e `docs/AUTOMATION_TEMPLATE_V3.md`.

## Acessos

As variáveis e permissões necessárias estão descritas em
`docs/INTEGRATIONS.md` e `docs/ACCESS_MATRIX.md`. Nunca coloque credenciais,
tokens, cursores Delta ou dumps no Git ou neste documento.
