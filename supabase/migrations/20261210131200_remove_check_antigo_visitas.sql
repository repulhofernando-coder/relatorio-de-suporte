-- Corretiva: a migração 20261210131000_remove_check_antigo_visitas remove o
-- CHECK antigo "client_visit_contracts_check" (fixas + se necessário > 0),
-- que impede salvar um contrato com o cliente marcado como ALOCADO (visitas
-- zeradas) — o novo CHECK client_visit_contracts_visitas_check já cobre a
-- regra (alocado = true OU soma > 0).
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'client_visit_contracts_check'
      AND conrelid = 'public.client_visit_contracts'::regclass
  ) THEN
    ALTER TABLE public.client_visit_contracts
      DROP CONSTRAINT client_visit_contracts_check;
  END IF;
END $$;
