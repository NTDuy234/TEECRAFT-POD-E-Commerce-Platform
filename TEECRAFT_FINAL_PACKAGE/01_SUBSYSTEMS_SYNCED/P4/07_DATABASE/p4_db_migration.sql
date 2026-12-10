-- ============================================================================
-- TeeCraft – Phân hệ P4: Giao hàng, Tra cứu OTP, Đổi trả–Hoàn tiền & Dòng tiền 4 bên
-- PostgreSQL Migration DDL (10 bảng sở hữu độc quyền P4)
-- Sinh viên phụ trách: Nguyễn Đức Duy (MSSV: 24520385)
-- Cập nhật: Phương án B (06/12/2026) — Mở rộng lên 10 bảng P4 (toàn hệ thống 35 bảng)
-- Lưu ý: Tham chiếu FK tới orders(order_id), order_items(order_item_id),
--        payments(payment_id) thuộc P2; users(user_id) thuộc Identity;
--        designer_profiles(designer_profile_id) thuộc P1;
--        production_orders(production_order_id), partners(partner_id) thuộc P3.
-- Tham chiếu thiết kế:
--   • Coolmate (/order-tracking, /return): tracking_requests OTP + chính sách POD
--   • Printway & Printful: return_evidences, lưu kho RTS 30 ngày & reship_fee
--   • BurgerPrints: fault_party & resolution_type (REFUND | REPRINT)
--   • Redbubble: designer_payouts chu kỳ ngày 15 & RolledOver + Escrow Hold T+7
--   • GHN / GHTK: failed_attempts (0..3), bồi thường 4× cước -> insured_value
--   • VNPay Refund API v2.1.0: idempotency_key (vnp_RequestId) & refund_type (FULL | PARTIAL)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Bảng shipments (Vận đơn 3PL & Kiểm soát giao thất bại tối đa 3 lần)
CREATE TABLE shipments (
    shipment_id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id            UUID NOT NULL REFERENCES orders(order_id),
    production_order_id UUID NOT NULL REFERENCES production_orders(production_order_id),
    carrier_code        VARCHAR(30) NOT NULL DEFAULT 'MOCK_3PL',
    tracking_number     VARCHAR(100) NOT NULL,
    tracking_url        TEXT,
    status              VARCHAR(30) NOT NULL DEFAULT 'Created',
    failed_attempts     INTEGER NOT NULL DEFAULT 0,
    last_fail_reason    TEXT,
    next_retry_at       TIMESTAMPTZ,
    insured_value       NUMERIC(12, 2) NOT NULL DEFAULT 0,
    reship_fee          NUMERIC(12, 2) NOT NULL DEFAULT 0,
    shipped_at          TIMESTAMPTZ,
    delivered_at        TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_shipments_order_id UNIQUE (order_id),
    CONSTRAINT uq_shipments_tracking_number UNIQUE (tracking_number),
    CONSTRAINT chk_shipments_carrier CHECK (carrier_code IN ('MOCK_3PL', 'GHN', 'GHTK')),
    CONSTRAINT chk_shipments_status CHECK (
        status IN ('Created', 'PickedUp', 'InTransit', 'Delivered', 'DeliveryFailed')
    ),
    CONSTRAINT chk_shipments_failed_attempts CHECK (failed_attempts BETWEEN 0 AND 3),
    CONSTRAINT chk_shipments_insured_value CHECK (insured_value >= 0),
    CONSTRAINT chk_shipments_reship_fee CHECK (reship_fee >= 0)
);

CREATE INDEX idx_shipments_status_retry ON shipments (status, next_retry_at);
CREATE INDEX idx_shipments_delivered_at ON shipments (delivered_at);

-- 2. Bảng tracking_history (Lịch sử hành trình 3PL – Append-Only & Idempotent NFR-P4-01)
CREATE TABLE tracking_history (
    tracking_history_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    shipment_id         UUID NOT NULL REFERENCES shipments(shipment_id),
    from_status         VARCHAR(30),
    to_status           VARCHAR(30) NOT NULL,
    source              VARCHAR(20) NOT NULL,
    event_id            VARCHAR(120),
    location            VARCHAR(200),
    description         TEXT,
    raw_payload         JSONB,
    occurred_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_thist_to_status CHECK (
        to_status IN ('Created', 'PickedUp', 'InTransit', 'Delivered', 'DeliveryFailed')
    ),
    CONSTRAINT chk_thist_source CHECK (source IN ('3PL_WEBHOOK', 'SYSTEM', 'OPS'))
);

-- Partial Unique Index chống trùng callback 3PL (NFR-P4-01)
CREATE UNIQUE INDEX uq_tracking_history_event_id
    ON tracking_history (event_id)
    WHERE event_id IS NOT NULL;

CREATE INDEX idx_thist_shipment_occurred ON tracking_history (shipment_id, occurred_at ASC);

-- 3. Bảng tracking_requests (Yêu cầu xác thực OTP tra cứu đơn – NFR-05)
CREATE TABLE tracking_requests (
    tracking_request_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id            UUID NOT NULL REFERENCES orders(order_id),
    email               VARCHAR(255) NOT NULL,
    otp_hash            VARCHAR(255) NOT NULL,
    status              VARCHAR(20) NOT NULL DEFAULT 'OTPSent',
    resend_count        INTEGER NOT NULL DEFAULT 0,
    last_sent_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at          TIMESTAMPTZ NOT NULL,
    failed_attempts     INTEGER NOT NULL DEFAULT 0,
    locked_until        TIMESTAMPTZ,
    verified_at         TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_treq_status CHECK (status IN ('OTPSent', 'Verified', 'Locked')),
    CONSTRAINT chk_treq_failed CHECK (failed_attempts BETWEEN 0 AND 5),
    CONSTRAINT chk_treq_resend CHECK (resend_count >= 0)
);

CREATE INDEX idx_treq_order_email_created ON tracking_requests (order_id, email, created_at DESC);
CREATE INDEX idx_treq_locked_until ON tracking_requests (locked_until);

-- 4. Bảng return_requests (Yêu cầu đổi/trả hàng POD – Chính sách 2.5 & Fault Party)
CREATE TABLE return_requests (
    return_request_id   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id            UUID NOT NULL REFERENCES orders(order_id),
    order_item_id       UUID REFERENCES order_items(order_item_id),
    customer_id         UUID NOT NULL REFERENCES users(user_id),
    reviewer_id         UUID REFERENCES users(user_id),
    reason_code         VARCHAR(50) NOT NULL,
    reason_detail       TEXT NOT NULL,
    resolution_type     VARCHAR(20) NOT NULL DEFAULT 'REFUND',
    fault_party         VARCHAR(30),
    status              VARCHAR(20) NOT NULL DEFAULT 'Submitted',
    reject_reason       TEXT,
    reviewed_at         TIMESTAMPTZ,
    closed_at           TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_ret_reason_code CHECK (
        reason_code IN (
            'PRINT_DEFECT', 'WRONG_ITEM_SIZE_COLOR', 'FABRIC_DAMAGE',
            'COPYRIGHT_TAKEDOWN', 'BUYER_REMORSE', 'WRONG_SIZE_BY_CUSTOMER'
        )
    ),
    CONSTRAINT chk_ret_resolution CHECK (resolution_type IN ('REFUND', 'REPRINT')),
    CONSTRAINT chk_ret_fault_party CHECK (
        fault_party IS NULL OR fault_party IN ('FACTORY', 'CARRIER', 'DESIGNER_TEECRAFT', 'CUSTOMER')
    ),
    CONSTRAINT chk_ret_status CHECK (
        status IN ('Submitted', 'UnderReview', 'Approved', 'Rejected', 'RefundPending', 'Refunded', 'Closed')
    ),
    CONSTRAINT chk_ret_reject_reason CHECK (
        status <> 'Rejected' OR reject_reason IS NOT NULL
    )
);

CREATE INDEX idx_ret_status_created ON return_requests (status, created_at DESC);
CREATE INDEX idx_ret_order_id ON return_requests (order_id);
CREATE INDEX idx_ret_fault_party ON return_requests (fault_party);

-- 5. Bảng return_evidences (Ảnh/Video bằng chứng bắt buộc từ khách – MinIO Private Bucket)
CREATE TABLE return_evidences (
    evidence_id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    return_request_id   UUID NOT NULL REFERENCES return_requests(return_request_id),
    file_key            TEXT NOT NULL,
    media_type          VARCHAR(20) NOT NULL,
    mime_type           VARCHAR(80) NOT NULL,
    file_size_bytes     BIGINT NOT NULL,
    caption             VARCHAR(255),
    uploaded_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_evid_media_type CHECK (media_type IN ('IMAGE', 'VIDEO')),
    CONSTRAINT chk_evid_size CHECK (file_size_bytes > 0 AND file_size_bytes <= 20971520)
);

CREATE INDEX idx_evid_return_req ON return_evidences (return_request_id);

-- 6. Bảng refunds (Giao dịch hoàn tiền idempotent qua P2 Payment Service / VNPay Refund v2.1.0)
-- Cho phép return_request_id NULL khi hoàn tiền do Hủy đơn trước in (ORDER_CANCEL) hoặc P3 Reject (ORDER_REJECTED)
CREATE TABLE refunds (
    refund_id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    return_request_id       UUID REFERENCES return_requests(return_request_id),
    order_id                UUID NOT NULL REFERENCES orders(order_id),
    payment_id              UUID NOT NULL REFERENCES payments(payment_id),
    refund_source           VARCHAR(30) NOT NULL DEFAULT 'RETURN_REQUEST',
    gateway                 VARCHAR(20) NOT NULL DEFAULT 'VNPAY',
    idempotency_key         VARCHAR(120) NOT NULL,
    refund_type             VARCHAR(20) NOT NULL DEFAULT 'FULL',
    amount                  NUMERIC(12, 2) NOT NULL,
    status                  VARCHAR(20) NOT NULL DEFAULT 'Processing',
    gateway_refund_txn_id   VARCHAR(120),
    gateway_response        JSONB,
    failure_reason          TEXT,
    retry_count             INTEGER NOT NULL DEFAULT 0,
    processed_by            UUID REFERENCES users(user_id),
    completed_at            TIMESTAMPTZ,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_refunds_idempotency_key UNIQUE (idempotency_key),
    CONSTRAINT chk_refunds_source CHECK (
        refund_source IN ('RETURN_REQUEST', 'ORDER_CANCEL', 'ORDER_REJECTED', 'COPYRIGHT_TAKEDOWN')
    ),
    CONSTRAINT chk_refunds_source_ret CHECK (
        refund_source <> 'RETURN_REQUEST' OR return_request_id IS NOT NULL
    ),
    CONSTRAINT chk_refunds_gateway CHECK (gateway IN ('VNPAY', 'MOMO', 'VIETQR')),
    CONSTRAINT chk_refunds_type CHECK (refund_type IN ('FULL', 'PARTIAL')),
    CONSTRAINT chk_refunds_amount CHECK (amount > 0),
    CONSTRAINT chk_refunds_status CHECK (status IN ('Processing', 'Succeeded', 'Failed')),
    CONSTRAINT chk_refunds_retry CHECK (retry_count >= 0)
);

-- 1 ReturnRequest chỉ sinh tối đa 1 lệnh Refund khi return_request_id NOT NULL
CREATE UNIQUE INDEX uq_refunds_return_req
    ON refunds (return_request_id)
    WHERE return_request_id IS NOT NULL;

CREATE INDEX idx_refunds_order_status ON refunds (order_id, status);

-- 7. Bảng notifications (Nhật ký thông báo hậu mãi – Append-Only >= 5 năm & Che PII NĐ 13/2023)
CREATE TABLE notifications (
    notification_id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id            UUID REFERENCES orders(order_id),
    recipient_id        UUID REFERENCES users(user_id),
    channel             VARCHAR(20) NOT NULL,
    template_code       VARCHAR(60) NOT NULL,
    recipient_masked    VARCHAR(255) NOT NULL,
    payload_summary     JSONB NOT NULL,
    status              VARCHAR(20) NOT NULL DEFAULT 'Queued',
    error_message       TEXT,
    sent_at             TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_notif_channel CHECK (channel IN ('EMAIL', 'ZNS', 'IN_APP')),
    CONSTRAINT chk_notif_status CHECK (status IN ('Queued', 'Sent', 'Failed'))
);

CREATE INDEX idx_notif_order_created ON notifications (order_id, created_at DESC);
CREATE INDEX idx_notif_template_status ON notifications (template_code, status);

-- 8. Bảng financial_ledger_entries (Sổ cái Dòng tiền 4 bên – Append-Only NFR-P4-03 & Escrow T+7)
CREATE TABLE financial_ledger_entries (
    ledger_entry_id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id            UUID NOT NULL REFERENCES orders(order_id),
    return_request_id   UUID REFERENCES return_requests(return_request_id),
    refund_id           UUID REFERENCES refunds(refund_id),
    party_type          VARCHAR(20) NOT NULL,
    party_id            UUID,
    entry_type          VARCHAR(40) NOT NULL,
    direction           VARCHAR(10) NOT NULL,
    amount              NUMERIC(12, 2) NOT NULL,
    hold_until          TIMESTAMPTZ,
    settlement_status   VARCHAR(20) NOT NULL DEFAULT 'AVAILABLE',
    fault_party         VARCHAR(30),
    note                TEXT,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_ledger_party_type CHECK (
        party_type IN ('PLATFORM', 'FACTORY', 'CARRIER', 'DESIGNER', 'CUSTOMER')
    ),
    CONSTRAINT chk_ledger_entry_type CHECK (
        entry_type IN (
            'ORDER_REVENUE', 'FACTORY_COST', 'CARRIER_FEE', 'GATEWAY_FEE',
            'DESIGNER_ROYALTY', 'PLATFORM_MARGIN', 'REFUND_CUSTOMER',
            'FACTORY_CLAWBACK', 'CARRIER_CLAIM', 'DESIGNER_CLAWBACK',
            'RESHIP_FEE', 'ORDER_CANCEL_REVERSAL'
        )
    ),
    CONSTRAINT chk_ledger_direction CHECK (direction IN ('CREDIT', 'DEBIT')),
    CONSTRAINT chk_ledger_amount CHECK (amount > 0),
    CONSTRAINT chk_ledger_settlement_status CHECK (
        settlement_status IN ('ON_HOLD', 'AVAILABLE', 'SETTLED', 'CANCELED')
    ),
    CONSTRAINT chk_ledger_fault_party CHECK (
        fault_party IS NULL OR fault_party IN ('FACTORY', 'CARRIER', 'DESIGNER_TEECRAFT', 'CUSTOMER')
    )
);

CREATE INDEX idx_ledger_order_created ON financial_ledger_entries (order_id, created_at ASC);
CREATE INDEX idx_ledger_party_escrow ON financial_ledger_entries (party_type, party_id, settlement_status, hold_until);

-- 9. Bảng designer_payouts (Chi trả Hoa hồng Designer ngày 15 hàng tháng – Chuẩn Redbubble & Escrow T+7)
CREATE TABLE designer_payouts (
    payout_id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    designer_profile_id UUID NOT NULL REFERENCES designer_profiles(designer_profile_id),
    period_month        VARCHAR(7) NOT NULL,
    gross_royalty       NUMERIC(12, 2) NOT NULL DEFAULT 0,
    clawback_amount     NUMERIC(12, 2) NOT NULL DEFAULT 0,
    net_amount          NUMERIC(12, 2) NOT NULL,
    min_threshold       NUMERIC(12, 2) NOT NULL DEFAULT 200000,
    status              VARCHAR(20) NOT NULL DEFAULT 'Pending',
    bank_ref            VARCHAR(120),
    note                TEXT,
    paid_at             TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_designer_payout_period UNIQUE (designer_profile_id, period_month),
    CONSTRAINT chk_payout_gross CHECK (gross_royalty >= 0),
    CONSTRAINT chk_payout_clawback CHECK (clawback_amount >= 0),
    CONSTRAINT chk_payout_threshold CHECK (min_threshold > 0),
    CONSTRAINT chk_payout_status CHECK (
        status IN ('Pending', 'Processing', 'Paid', 'RolledOver', 'Failed')
    )
);

CREATE INDEX idx_payout_period_status ON designer_payouts (period_month, status);

-- 10. Bảng partner_settlements (Kỳ đối soát công nợ Xưởng in & 3PL – Cấn trừ Debit Note / Claim)
CREATE TABLE partner_settlements (
    settlement_id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    partner_type            VARCHAR(20) NOT NULL,
    partner_id              UUID REFERENCES partners(partner_id),
    partner_code            VARCHAR(50) NOT NULL,
    period_start            DATE NOT NULL,
    period_end              DATE NOT NULL,
    gross_payable           NUMERIC(12, 2) NOT NULL DEFAULT 0,
    debit_note_clawback     NUMERIC(12, 2) NOT NULL DEFAULT 0,
    carrier_claim_recovered NUMERIC(12, 2) NOT NULL DEFAULT 0,
    net_payable             NUMERIC(12, 2) NOT NULL,
    status                  VARCHAR(20) NOT NULL DEFAULT 'Draft',
    approved_by             UUID REFERENCES users(user_id),
    settled_at              TIMESTAMPTZ,
    note                    TEXT,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_partner_settlement_period UNIQUE (partner_type, partner_code, period_start, period_end),
    CONSTRAINT chk_settlement_partner_type CHECK (partner_type IN ('FACTORY', 'CARRIER')),
    CONSTRAINT chk_settlement_period CHECK (period_end >= period_start),
    CONSTRAINT chk_settlement_gross CHECK (gross_payable >= 0),
    CONSTRAINT chk_settlement_debit CHECK (debit_note_clawback >= 0),
    CONSTRAINT chk_settlement_claim CHECK (carrier_claim_recovered >= 0),
    CONSTRAINT chk_settlement_status CHECK (
        status IN ('Draft', 'Reconciling', 'Approved', 'Settled')
    )
);

CREATE INDEX idx_settlement_status_period ON partner_settlements (partner_type, status, period_end DESC);

-- ============================================================================
-- Append-Only Immutability Triggers (NFR-07 & NFR-P4-03: Cấm UPDATE/DELETE 3 bảng)
-- (Dùng chung hàm prevent_append_only_mutation() nếu đã cài ở P3 migration)
-- ============================================================================
CREATE OR REPLACE FUNCTION prevent_p4_append_only_mutation()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'Table % is append-only (NFR-07/NFR-P4-03): UPDATE and DELETE are forbidden.', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_tracking_history_append_only
    BEFORE UPDATE OR DELETE ON tracking_history
    FOR EACH ROW EXECUTE FUNCTION prevent_p4_append_only_mutation();

CREATE TRIGGER trg_notifications_append_only
    BEFORE UPDATE OR DELETE ON notifications
    FOR EACH ROW EXECUTE FUNCTION prevent_p4_append_only_mutation();

CREATE TRIGGER trg_financial_ledger_append_only
    BEFORE UPDATE OR DELETE ON financial_ledger_entries
    FOR EACH ROW EXECUTE FUNCTION prevent_p4_append_only_mutation();

-- ============================================================================
-- Truy vấn nghiệp vụ minh chứng P4 (Outline Mục 4.2 – Câu 3 & Câu 5)
-- ============================================================================
-- Q1 (Outline #3): Hợp nhất Timeline tra cứu từ P3 + P4 sau OTP Verified:
-- SELECT 'PRODUCTION' AS stage, h.to_status AS status, h.note AS detail, h.created_at AS event_time
-- FROM production_status_history h
-- JOIN production_orders po ON po.production_order_id = h.production_order_id
-- WHERE po.order_id = :order_id
-- UNION ALL
-- SELECT 'SHIPPING' AS stage, th.to_status AS status, th.description AS detail, th.occurred_at AS event_time
-- FROM tracking_history th
-- JOIN shipments s ON s.shipment_id = th.shipment_id
-- WHERE s.order_id = :order_id
-- ORDER BY event_time ASC;

-- Q2 (Outline #5): Thống kê tỷ lệ yêu cầu đổi trả & chi phí hoàn tiền theo fault_party:
-- SELECT rr.fault_party, COUNT(*) AS total_claims,
--        COALESCE(SUM(rf.amount), 0) AS total_refunded_vnd
-- FROM return_requests rr
-- LEFT JOIN refunds rf ON rf.return_request_id = rr.return_request_id AND rf.status = 'Succeeded'
-- WHERE rr.status IN ('Approved', 'RefundPending', 'Refunded', 'Closed')
-- GROUP BY rr.fault_party;

-- Q3 (P4 G4): Danh sách vận đơn giao thất bại đủ 3 lần chờ Ops xử lý:
-- SELECT shipment_id, order_id, tracking_number, carrier_code, last_fail_reason, updated_at
-- FROM shipments
-- WHERE status = 'DeliveryFailed' AND failed_attempts >= 3
-- ORDER BY updated_at ASC;
