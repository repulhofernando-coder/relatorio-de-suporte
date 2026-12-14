-- Logs de atividade: a tentativa falha de login acontece SEM sessão ativa
-- (token anônimo, user_id null). A política anterior exigia o papel
-- authenticated e rejeitava o INSERT do 'login_falha'. Passa a aceitar também
-- o papel anon. SELECT continua restrito a admin.

DROP POLICY IF EXISTS "authenticated_insert_activity_logs" ON public.activity_logs;
CREATE POLICY "activity_logs_insert_anon_ou_authenticated" ON public.activity_logs
  FOR INSERT TO anon, authenticated
  WITH CHECK (true);
