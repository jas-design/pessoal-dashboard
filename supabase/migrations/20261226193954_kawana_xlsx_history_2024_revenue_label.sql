-- The 2024 originals label A20 "Receita". Keep every other reconciliation gate.
do $patch$
declare
  definition text := pg_get_functiondef('public.document_mvp_process_kawana_xlsx_reconciled(uuid,integer)'::regprocedure);
  previous_guard constant text := $old$upper(m.cells->'RECEITAS X DESPESAS KWN!A20'->>'value')='RECEITAS'$old$;
  next_guard constant text := $new$(upper(m.cells->'RECEITAS X DESPESAS KWN!A20'->>'value')='RECEITAS'
        or (m.y=2024 and m.cells->'RECEITAS X DESPESAS KWN!A20'->>'value'='Receita'))$new$;
begin
  if strpos(definition, previous_guard) = 0
      or strpos(replace(definition, previous_guard, ''), 'm.y=2024') = 0
      or strpos(definition, next_guard) > 0 then
    raise exception 'kawana_history_2024_revenue_label_unexpected_definition';
  end if;
  execute replace(definition, previous_guard, next_guard);
end;
$patch$;
