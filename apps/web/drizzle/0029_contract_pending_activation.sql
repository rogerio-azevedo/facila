-- 0029_contract_pending_activation.sql
-- Adiciona status 'pending_activation' (Em implantação) ao ciclo de vida dos contratos
-- para distinguir vendas ganhas/assinadas aguardando implantação de contratos suspensos.
-- 100% aditiva e idempotente.

ALTER TYPE "public"."contract_status" ADD VALUE IF NOT EXISTS 'pending_activation';
