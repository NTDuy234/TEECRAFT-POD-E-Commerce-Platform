-- Normalize legacy seed ledger directions & settlement_status for TC-2026-1839
-- so it matches the canonical party-perspective convention written by p4.service.ts:
--   ORDER_REVENUE    : CREDIT / SETTLED
--   FACTORY_COST     : CREDIT / AVAILABLE
--   CARRIER_FEE      : CREDIT / AVAILABLE
--   FACTORY_CLAWBACK : DEBIT  / AVAILABLE

DO $$
DECLARE
  v_ord_id UUID;
BEGIN
  SELECT order_id INTO v_ord_id FROM orders WHERE order_code = 'TC-2026-1839' LIMIT 1;
  IF v_ord_id IS NULL THEN
    RETURN;
  END IF;

  ALTER TABLE financial_ledger_entries DISABLE TRIGGER trg_financial_ledger_append_only;

  UPDATE financial_ledger_entries
  SET settlement_status = 'SETTLED'
  WHERE order_id = v_ord_id
    AND entry_type = 'ORDER_REVENUE'
    AND direction = 'CREDIT'
    AND settlement_status = 'AVAILABLE'
    AND note = 'Doanh thu đơn TC-2026-1839';

  UPDATE financial_ledger_entries
  SET direction = 'CREDIT'
  WHERE order_id = v_ord_id
    AND entry_type = 'FACTORY_COST'
    AND direction = 'DEBIT'
    AND note = 'Chi phí in xưởng CoolXPrint';

  UPDATE financial_ledger_entries
  SET direction = 'CREDIT'
  WHERE order_id = v_ord_id
    AND entry_type = 'CARRIER_FEE'
    AND direction = 'DEBIT'
    AND note = 'Cước vận chuyển 3PL';

  UPDATE financial_ledger_entries
  SET direction = 'DEBIT'
  WHERE order_id = v_ord_id
    AND entry_type = 'FACTORY_CLAWBACK'
    AND direction = 'CREDIT'
    AND note = 'Cấn trừ lỗi in đơn TC-2026-1839';

  ALTER TABLE financial_ledger_entries ENABLE TRIGGER trg_financial_ledger_append_only;
END $$;
