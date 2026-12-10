-- Logs de atividade do sistema (auditoria de acesso).
-- Registra login, tentativa de login falha, logout e importações concluídas.
-- Leitura apenas para admin (RLS consulta user_profiles); INSERT para qualquer
-- usuário autenticado — os logs são gravados pelo próprio app.

CREATE TABLE IF NOT EXISTS public.activity_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  user_email TEXT,
  tipo TEXT NOT NULL,
  detalhes TEXT
);

-- Tipo restrito aos valores conhecidos (o app envia exatamente estes).
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'activity_logs_tipo_check' AND conrelid = 'public.activity_logs'::regclass
  ) THEN
    ALTER TABLE public.activity_logs
      ADD CONSTRAINT activity_logs_tipo_check
      CHECK (tipo IN ('login', 'login_falha', 'logout', 'importacao'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS activity_logs_created_at_idx ON public.activity_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS activity_logs_tipo_idx ON public.activity_logs (tipo);

ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;

-- SELECT somente para perfis admin (mesma tabela user_profiles do app).
DROP POLICY IF EXISTS "admin_select_activity_logs" ON public.activity_logs;
CREATE POLICY "admin_select_activity_logs" ON public.activity_logs
  FOR SELECT TO authenticated
  USING (public.is_admin());

-- INSERT para qualquer usuário autenticado (o app grava os próprios eventos).
DROP POLICY IF EXISTS "authenticated_insert_activity_logs" ON public.activity_logs;
CREATE POLICY "authenticated_insert_activity_logs" ON public.activity_logs
  FOR INSERT TO authenticated
  WITH CHECK (true);
