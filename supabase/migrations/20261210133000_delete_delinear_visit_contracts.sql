-- Exclui os 3 contratos de visitas Delinear (decisão do usuário: cliente 0/0
-- sem alocação não fica cadastrado). Eles estavam com 1 fixa/mês por força do
-- CHECK antigo; a planilha "Relatório de Visitas" diz 0/0. A planilha separa
-- as outras empresas do grupo (Delinear Clicheria Eireli permanece com 2 fixas).
-- Idempotente: nomes exatos, casando pela MESMA expressão do índice único
-- lower(trim(cliente)) — rodar de novo não apaga nada além deles.
DELETE FROM public.client_visit_contracts
WHERE lower(trim(cliente)) IN (
  lower(trim('Delinear Bahia Clicheria')),
  lower(trim('Delinear Rs')),
  lower(trim('Delinear Manaus'))
);
