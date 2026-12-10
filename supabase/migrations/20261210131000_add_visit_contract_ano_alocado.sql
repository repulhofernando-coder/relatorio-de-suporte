-- Novos campos do contrato de visitas (client_visit_contracts), aprovados com
-- o usuário:
-- - visitas_por_ano: quando TRUE, os números cadastrados (fixas e/ou "se
--   necessário") são ANUAIS — ex.: 12/ano = 1/mês equivalente na régua de
--   contraste. O número digitado permanece como está.
-- - alocado: quando TRUE, o cliente tem técnico alocado — visitas ficam em
--   branco (0) e ele fica FORA da contagem e dos alertas de visitas.
ALTER TABLE public.client_visit_contracts
  ADD COLUMN IF NOT EXISTS visitas_por_ano boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS alocado boolean NOT NULL DEFAULT false;

-- O CHECK antigo exige fixas + se necessário > 0; com "Alocado" e "por ano"
-- ambas as camadas podem ficar em 0 (alocado) ou a régua converter por ano.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'client_visit_contracts_visitas_check'
      AND conrelid = 'public.client_visit_contracts'::regclass
  ) THEN
    ALTER TABLE public.client_visit_contracts
      DROP CONSTRAINT client_visit_contracts_visitas_check;
  END IF;
END $$;

-- Remove também o CHECK antigo no nome canônico
-- (client_visit_contracts_check), que mantém a mesma regra fixas + se
-- necessário > 0.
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

ALTER TABLE public.client_visit_contracts
  ADD CONSTRAINT client_visit_contracts_visitas_check
  CHECK (
    alocado = true
    OR (visitas_fixas_mes + visitas_se_necessario_mes) > 0
  );
