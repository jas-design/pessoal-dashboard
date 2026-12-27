-- Preserve review evidence already created. This rollback only removes the executor.
drop function if exists public.document_mvp_process_kawana_xlsx_reconciled(uuid,integer);
