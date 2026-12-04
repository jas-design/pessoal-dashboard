# Autorização operacional do MVP Dia 2

## 1. RPC de prévia e frontend

- Fazer backup da versão publicada do frontend e verificar o estado da RPC. Instalar `scripts/supabase/staging/document-text-preview.sql` por migration autorizada, mantendo o acesso sob RLS. Publicar o frontend somente após o teste autenticado da build candidata contra a RPC.
- Aceite em sessão real: sete unidades do proprietário, filtros por unidade, ano, mês e categoria, busca por conteúdo, páginas sem duplicatas, prévia limitada com origem e rejeição em outra sessão. Verificar no navegador que a listagem omite o texto completo e medir a latência da primeira e da segunda página, comparando com a versão em uso. Verificar que os gráficos mantêm setembro e que candidatos aparecem separados.
- Se falhar, restaurar o frontend publicado e reverter a RPC adicionada, conforme o snapshot. Preservar os textos de origem.

## 2. Reconciliação financeira

- Fazer backup da chave e RPC legadas, fatos, revisões, trilha correspondente e setembro. Aplicar a migration `kawana-12a3-supersession.sql` da janela de 27/11. Registrar somente o hash privado de janeiro/2026 e chamar `finance_supersede_kawana_12a3` como proprietário autenticado, usando o manifesto existente.
- Aceite de janeiro: quatro IDs, três novos fatos pendentes e rejeições auditadas dos anteriores, saldo reutilizado, zero inserções ao repetir e setembro idêntico. Usar os sete manifestos de fevereiro a agosto, um mês por transação, somente após esse gate. Parar no primeiro erro.
- Antes da primeira reconciliação confirmada, restaurar a instalação por `kawana-12a3-supersession-rollback.sql`. A função é transacional. Após uma reconciliação confirmada, suspender os próximos meses e preservar a trilha. Qualquer compensação requer autorização própria.

## 3. Aprovação e publicação dos indicadores

- Instalar a migration `mvp-day2-finance-review-batch.sql` somente na janela de revisão. Conferir com o responsável os quatro valores, células, documento primário, ETag e revisões de cada competência reconciliada. A aprovação em lote usa `finance_review_decide` e preserva o ator e as quatro trilhas. Um erro reverte a competência inteira.
- Publicar somente os quatro IDs aprovados por competência pela RPC server-side existente `finance_publish_monthly_metrics`. Conferir janeiro nos gráficos e na trilha antes de seguir para fevereiro–agosto. Validar o snapshot de setembro antes e depois. A janela não abrange candidatos de patrimônio, investimento ou tributos.
- Se falhar antes da publicação, interromper a janela. Depois de um commit, guardar a trilha e solicitar autorização específica para eventual compensação. O rollback do wrapper pode remover apenas a função recém-instalada depois de suspender seu uso, preservando as decisões registradas.

## 4. Ativação de filas validadas

- Fazer backup recuperável do workflow 14 e conferir ausência de execuções conflitantes. Instalar, em uma transação, `mvp-day2-text-template.sql` seguido de `mvp-day2-text-route.sql` (usar uma única abertura e um único commit). Atualizar o 14 em lugar com a Rota A desabilitada. Manter o cron inativo e testar manualmente os seis IDs de `mvp-day2-route-a-pilot.local.json` no caminho A. Retirar os IDs do payload antes de agendar.
- Aceite: seis subtotais com mesmo valor e origem do manifesto privado, mesma ETag, acesso do proprietário e isolamento, segunda execução com zero inserções e concorrência bloqueada sob lease. Após o aceite, liberar apenas a Rota A do 14 no agendamento existente, até dez documentos por chamada, com registro durável por ID, ETag e versão do parser. Confirmar a primeira execução agendada. Restaurar a versão do 14 e bloquear a RPC se algum gate falhar, preservando os resultados de auditoria.
- A rota B permanece condicionada a piloto do fluxo estruturado. As rotas XLSX, PDF e OCR permanecem condicionadas aos respectivos pilotos reais. A janela mantém o 03 e a fila 13B publicada em operação.

## Texto para autorização

> Autorizo, em janelas independentes e com backup e rollback conforme este pacote: (1) aplicar a migration da RPC de prévia e implantar o frontend após teste autenticado de pesquisa, prévia, RLS e latência; (2) aplicar a migration 12A.3 e reconciliar janeiro de 2026 da Kawana usando o manifesto privado, seguindo para fevereiro a agosto somente se janeiro passar em todos os gates; (3) instalar a RPC de revisão mensal em lote e, nas competências reconciliadas, aprovar e publicar exclusivamente os quatro fatos conferidos e liberados pelo responsável por competência, começando por janeiro e preservando setembro de 2026; (4) instalar a fila durável da Rota A, atualizar o workflow 14 em lugar, executar o piloto manual privado de seis documentos e ativar somente a Rota A após validar persistência, isolamento, idempotência e ausência de sobreposição. As rotas B e C ficam bloqueadas para produção até autorização e piloto próprios. Não autorizo alteração do workflow 03, pausa da fila 13B, alteração dos originais, recuperação de tentativas esgotadas ou qualquer outra publicação financeira.
