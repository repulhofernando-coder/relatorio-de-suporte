-- Técnicos de campo (entidade própria — NÃO reutiliza department_capacity nem
-- client_contracts): lista de nomes de técnicos que atendem a fila "Campo" e
-- cujos chamados contam como visita na régua de contratos de visitas.
-- RLS igual às tabelas de contratos: leitura para autenticados, escrita só admin.

CREATE TABLE IF NOT EXISTS public.field_technicians (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tecnico text NOT NULL,
  ativo boolean NOT NULL DEFAULT true,
  criado_por uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT field_technicians_tecnico_not_blank CHECK (btrim(tecnico) <> '')
);

CREATE INDEX IF NOT EXISTS field_technicians_tecnico_idx
  ON public.field_technicians (tecnico);

ALTER TABLE public.field_technicians ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "authenticated_select_field_technicians" ON public.field_technicians;
CREATE POLICY "authenticated_select_field_technicians" ON public.field_technicians
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "admin_insert_field_technicians" ON public.field_technicians;
CREATE POLICY "admin_insert_field_technicians" ON public.field_technicians
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "admin_update_field_technicians" ON public.field_technicians;
CREATE POLICY "admin_update_field_technicians" ON public.field_technicians
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "admin_delete_field_technicians" ON public.field_technicians;
CREATE POLICY "admin_delete_field_technicians" ON public.field_technicians
  FOR DELETE TO authenticated
  USING (public.is_admin());
