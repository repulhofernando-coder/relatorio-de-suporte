-- Contratos de visitas por cliente: visitas fixas/mês + visitas
-- "se necessário"/mês. Espelha a estrutura e as políticas da tabela
-- client_contracts (dados compartilhados entre autenticados; escrita admin).
CREATE TABLE IF NOT EXISTS public.client_visit_contracts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cliente text NOT NULL,
  visitas_fixas_mes integer NOT NULL DEFAULT 0 CHECK (visitas_fixas_mes >= 0),
  visitas_se_necessario_mes integer NOT NULL DEFAULT 0 CHECK (visitas_se_necessario_mes >= 0),
  CHECK ((visitas_fixas_mes + visitas_se_necessario_mes) > 0),
  criado_por uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS client_visit_contracts_cliente_idx
  ON public.client_visit_contracts USING btree (cliente);

-- Um contrato de visitas por cliente (nome trimado/low-case).
CREATE UNIQUE INDEX IF NOT EXISTS client_visit_contracts_cliente_norm_unique
  ON public.client_visit_contracts USING btree (lower(TRIM(BOTH FROM cliente)));

ALTER TABLE public.client_visit_contracts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "authenticated_select_client_visit_contracts" ON public.client_visit_contracts;
CREATE POLICY "authenticated_select_client_visit_contracts" ON public.client_visit_contracts
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "admin_insert_client_visit_contracts" ON public.client_visit_contracts;
CREATE POLICY "admin_insert_client_visit_contracts" ON public.client_visit_contracts
  FOR INSERT TO authenticated WITH CHECK (is_admin());

DROP POLICY IF EXISTS "admin_update_client_visit_contracts" ON public.client_visit_contracts;
CREATE POLICY "admin_update_client_visit_contracts" ON public.client_visit_contracts
  FOR UPDATE TO authenticated USING (is_admin()) WITH CHECK (is_admin());

DROP POLICY IF EXISTS "admin_delete_client_visit_contracts" ON public.client_visit_contracts;
CREATE POLICY "admin_delete_client_visit_contracts" ON public.client_visit_contracts
  FOR DELETE TO authenticated USING (is_admin());
