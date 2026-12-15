-- ============================================================================
-- TEECRAFT STAGE 2 VERIFICATION SCRIPT (35 Tables, 7 Triggers, Seed & Q1-Q6)
-- ============================================================================

-- 1. Kiểm tra đủ 35 bảng
SELECT COUNT(*) AS total_tables
FROM information_schema.tables
WHERE table_schema = 'public' AND table_type = 'BASE TABLE';

-- 2. Kiểm tra đủ 7 trigger bất biến / append-only
SELECT COUNT(*) AS total_triggers
FROM information_schema.triggers
WHERE trigger_schema = 'public';

-- 3. Kiểm tra sản lượng seed (FR-D-07 / NFR-06)
SELECT
    (SELECT COUNT(*) FROM designs) AS total_designs,
    (SELECT COUNT(*) FROM products WHERE status = 'Published') AS published_products,
    (SELECT COUNT(*) FROM product_variants) AS total_variants;

-- Q1: Hàng đợi kiểm duyệt thiết kế theo thời gian gửi (P3)
SELECT a.approval_id, d.title, dv.version_no, a.status, a.created_at
FROM approvals a
JOIN design_versions dv ON dv.version_id = a.design_version_id
JOIN designs d ON d.design_id = dv.design_id
WHERE a.status = 'Pending'
ORDER BY a.created_at ASC;

-- Q2: Đơn Approved chưa có Partner Order ID hoặc chạm ngưỡng retry (P3)
SELECT o.order_code, po.status, po.partner_order_id, po.retry_count
FROM orders o
LEFT JOIN production_orders po ON po.order_id = o.order_id
WHERE o.status = 'Approved'
  AND (po.partner_order_id IS NULL OR po.retry_count >= 3);

-- Q3: Timeline tra cứu đơn hợp nhất P3 + P4 sau OTP Verified (P4)
SELECT 'PRODUCTION' AS stage, h.to_status AS status, h.note AS detail, h.created_at AS event_time
FROM production_status_history h
JOIN production_orders po ON po.production_order_id = h.production_order_id
JOIN orders o ON o.order_id = po.order_id
WHERE o.order_code = 'TC-2026-1839'
UNION ALL
SELECT 'SHIPPING' AS stage, th.to_status AS status, th.description AS detail, th.occurred_at AS event_time
FROM tracking_history th
JOIN shipments s ON s.shipment_id = th.shipment_id
JOIN orders o ON o.order_id = s.order_id
WHERE o.order_code = 'TC-2026-1839'
ORDER BY event_time ASC;

-- Q4: Doanh thu & số lượng áo bán theo Designer (P1 + P2)
SELECT dp.display_name, COUNT(DISTINCT oi.order_id) AS total_orders,
       COALESCE(SUM(oi.quantity), 0) AS total_units,
       COALESCE(SUM(oi.unit_price * oi.quantity), 0) AS gross_vnd
FROM designer_profiles dp
JOIN designs d ON d.designer_id = dp.designer_profile_id
JOIN design_versions dv ON dv.design_id = d.design_id
JOIN order_items oi ON oi.design_version_id = dv.version_id
GROUP BY dp.display_name;

-- Q5: Tỷ lệ khiếu nại & chi phí hoàn tiền theo fault_party (P4)
SELECT rr.fault_party, COUNT(*) AS total_claims,
       COALESCE(SUM(rf.amount), 0) AS total_refunded_vnd
FROM return_requests rr
LEFT JOIN refunds rf ON rf.return_request_id = rr.return_request_id AND rf.status = 'Succeeded'
GROUP BY rr.fault_party;

-- Q6: Giải ngân Designer Payout qua hạn Escrow T+7 (không có ReturnRequest mở) (P4)
SELECT fle.party_id AS designer_profile_id,
       SUM(fle.amount) AS releasable_royalty_vnd
FROM financial_ledger_entries fle
WHERE fle.entry_type = 'DESIGNER_ROYALTY'
  AND fle.settlement_status = 'ON_HOLD'
  AND fle.hold_until <= NOW()
  AND NOT EXISTS (
      SELECT 1 FROM return_requests rr
      WHERE rr.order_id = fle.order_id
        AND rr.status IN ('Submitted', 'UnderReview', 'Approved', 'RefundPending')
  )
GROUP BY fle.party_id;
