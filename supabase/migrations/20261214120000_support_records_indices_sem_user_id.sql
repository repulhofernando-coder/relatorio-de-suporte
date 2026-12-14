-- Índices de support_records SEM o prefixo user_id.
--
-- Os dados são compartilhados entre todos os usuários autenticados (RLS
-- liberada — decisão v0.x): as consultas do app filtram por
-- data_chamado/departamento/tecnico/cliente SEM user_id, então os índices
-- antigos (todos prefixados com user_id: idx_support_records_user_data etc.)
-- não são escolhidos e a tabela inteira (~69 mil linhas) vai a seq scan.
-- Os índices antigos são MANTIDOS (baixo risco; remoção fica para depois).
CREATE INDEX IF NOT EXISTS idx_support_records_data_chamado
  ON public.support_records (data_chamado);
CREATE INDEX IF NOT EXISTS idx_support_records_departamento
  ON public.support_records (departamento);
CREATE INDEX IF NOT EXISTS idx_support_records_tecnico
  ON public.support_records (tecnico);
CREATE INDEX IF NOT EXISTS idx_support_records_cliente
  ON public.support_records (cliente);
-- Composto para o recorte mais comum da Visão Geral (período + departamento):
-- dá para aplicar o filtro de departamento já no scan do índice de datas.
CREATE INDEX IF NOT EXISTS idx_support_records_data_departamento
  ON public.support_records (data_chamado, departamento);
-- O filtro de técnico costuma vir acompanhado do período (drill-down de técnico).
CREATE INDEX IF NOT EXISTS idx_support_records_data_tecnico
  ON public.support_records (data_chamado, tecnico);
