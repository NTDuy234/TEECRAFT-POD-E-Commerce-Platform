-- ============================================================================
-- TeeCraft – Phân hệ P3: IP Moderation & Fulfillment Operations
-- PostgreSQL Migration DDL (7 bảng độc quyền P3)
-- Lưu ý: Tham chiếu FK tới users(user_id), design_versions(version_id),
--        orders(order_id), order_items(order_item_id) thuộc Identity / P1 / P2.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Bảng approvals (Hồ sơ kiểm duyệt thiết kế & đơn hàng tùy chỉnh [PHASE 2])
CREATE TABLE approvals (
    approval_id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    target_type         VARCHAR(30) NOT NULL,
    design_version_id   UUID REFERENCES design_versions(version_id),
    order_id            UUID REFERENCES orders(order_id),
    reviewer_id         UUID REFERENCES users(user_id),
    status              VARCHAR(20) NOT NULL DEFAULT 'Pending',
    checklist_json      JSONB,
    reason_code         VARCHAR(50),
    reason_detail       TEXT,
    reviewed_at         TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_approvals_target_type
        CHECK (target_type IN ('DESIGN_VERSION', 'ORDER')),
    CONSTRAINT chk_approvals_status
        CHECK (status IN ('Pending', 'Approved', 'Rejected')),
    CONSTRAINT chk_approvals_target_ref
        CHECK (
            (target_type = 'DESIGN_VERSION' AND design_version_id IS NOT NULL)
            OR
            (target_type = 'ORDER' AND order_id IS NOT NULL)
        ),
    CONSTRAINT chk_approvals_reject_reason
        CHECK (status <> 'Rejected' OR reason_code IS NOT NULL)
);

CREATE INDEX idx_approvals_status_created ON approvals (status, created_at);
CREATE INDEX idx_approvals_design_version ON approvals (design_version_id);
CREATE INDEX idx_approvals_order ON approvals (order_id);

-- 2. Bảng approval_logs (Nhật ký kiểm toán kiểm duyệt – Append-Only >= 5 năm)
CREATE TABLE approval_logs (
    approval_log_id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    approval_id         UUID NOT NULL REFERENCES approvals(approval_id),
    actor_id            UUID NOT NULL REFERENCES users(user_id),
    actor_role          VARCHAR(30) NOT NULL,
    action              VARCHAR(30) NOT NULL,
    from_status         VARCHAR(20),
    to_status           VARCHAR(20) NOT NULL,
    evidence_url        TEXT,
    note                TEXT,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_approval_logs_action
        CHECK (action IN ('SUBMITTED', 'APPROVED', 'REJECTED', 'RESUBMITTED', 'TAKEDOWN'))
);

CREATE INDEX idx_approval_logs_approval_created ON approval_logs (approval_id, created_at ASC);

-- 3. Bảng partners (Cấu hình xưởng in đối tác & Mock Print Factory)
CREATE TABLE partners (
    partner_id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name                                VARCHAR(150) NOT NULL,
    code                                VARCHAR(50) NOT NULL,
    api_base_url                        TEXT NOT NULL,
    create_order_path                   VARCHAR(255) NOT NULL,
    revoke_path                         VARCHAR(255) NOT NULL,
    status_lookup_path                  VARCHAR(255),
    outbound_credential_encrypted       TEXT NOT NULL,
    inbound_webhook_secret_encrypted    TEXT NOT NULL,
    priority                            INTEGER NOT NULL DEFAULT 1,
    status                              VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    created_at                          TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_partners_code UNIQUE (code),
    CONSTRAINT chk_partners_status CHECK (status IN ('ACTIVE', 'INACTIVE')),
    CONSTRAINT chk_partners_priority CHECK (priority >= 1)
);

CREATE INDEX idx_partners_status_priority ON partners (status, priority ASC);

-- 4. Bảng production_orders (Lệnh sản xuất tại xưởng in – 8 trạng thái chuẩn)
CREATE TABLE production_orders (
    production_order_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id            UUID NOT NULL REFERENCES orders(order_id),
    partner_id          UUID NOT NULL REFERENCES partners(partner_id),
    partner_order_id    VARCHAR(100),
    status              VARCHAR(30) NOT NULL DEFAULT 'Pending',
    retry_count         INTEGER NOT NULL DEFAULT 0,
    next_retry_at       TIMESTAMPTZ,
    last_error          TEXT,
    packed_at           TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT uq_production_orders_order_id UNIQUE (order_id),
    CONSTRAINT chk_po_status CHECK (
        status IN (
            'Pending', 'Sending', 'Acknowledged', 'Retrying',
            'FailedFinal', 'InProduction', 'Packed', 'Revoked'
        )
    ),
    CONSTRAINT chk_po_retry_count CHECK (retry_count BETWEEN 0 AND 3)
);

CREATE INDEX idx_po_status_next_retry ON production_orders (status, next_retry_at);
CREATE INDEX idx_po_partner_order_id ON production_orders (partner_id, partner_order_id);

-- 5. Bảng production_items (Snapshot thông số kỹ thuật in từng dòng sản phẩm)
CREATE TABLE production_items (
    production_item_id  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    production_order_id UUID NOT NULL REFERENCES production_orders(production_order_id),
    order_item_id       UUID NOT NULL REFERENCES order_items(order_item_id),
    partner_sku         VARCHAR(100) NOT NULL,
    print_area          VARCHAR(30) NOT NULL,
    print_file_key      TEXT NOT NULL,
    size                VARCHAR(20) NOT NULL,
    color               VARCHAR(50) NOT NULL,
    quantity            INTEGER NOT NULL,

    CONSTRAINT chk_production_items_qty CHECK (quantity >= 1)
);

CREATE INDEX idx_production_items_po_id ON production_items (production_order_id);

-- 6. Bảng production_status_history (Lịch sử chuyển trạng thái sản xuất – Append-Only)
CREATE TABLE production_status_history (
    history_id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    production_order_id UUID NOT NULL REFERENCES production_orders(production_order_id),
    from_status         VARCHAR(30),
    to_status           VARCHAR(30) NOT NULL,
    source              VARCHAR(20) NOT NULL,
    note                TEXT,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_prod_history_to_status CHECK (
        to_status IN (
            'Pending', 'Sending', 'Acknowledged', 'Retrying',
            'FailedFinal', 'InProduction', 'Packed', 'Revoked'
        )
    ),
    CONSTRAINT chk_prod_history_source CHECK (source IN ('SYSTEM', 'CALLBACK', 'OPS'))
);

CREATE INDEX idx_prod_history_po_created ON production_status_history (production_order_id, created_at ASC);

-- 7. Bảng webhook_logs (Nhật ký giao tiếp API/Webhook – Append-Only, 1 dòng / attempt)
CREATE TABLE webhook_logs (
    webhook_log_id      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    production_order_id UUID REFERENCES production_orders(production_order_id),
    partner_id          UUID REFERENCES partners(partner_id),
    direction           VARCHAR(15) NOT NULL,
    event_type          VARCHAR(60) NOT NULL,
    event_id            VARCHAR(120),
    idempotency_key     VARCHAR(120),
    request_payload     JSONB NOT NULL,
    response_payload    JSONB,
    http_status         INTEGER,
    attempt_no          INTEGER NOT NULL DEFAULT 1,
    status              VARCHAR(20) NOT NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_webhook_logs_direction CHECK (direction IN ('OUTBOUND', 'INBOUND')),
    CONSTRAINT chk_webhook_logs_status CHECK (status IN ('Pending', 'Success', 'Failed', 'PendingRetry')),
    CONSTRAINT chk_webhook_logs_attempt_no CHECK (attempt_no >= 1)
);

-- Partial Unique Index chống trùng lặp Inbound Callback theo X-Event-Id (NFR-P3-02)
CREATE UNIQUE INDEX uq_webhook_logs_inbound_event_id
    ON webhook_logs (event_id)
    WHERE direction = 'INBOUND' AND event_id IS NOT NULL;

CREATE INDEX idx_webhook_logs_po_created ON webhook_logs (production_order_id, created_at DESC);
CREATE INDEX idx_webhook_logs_status_dir ON webhook_logs (direction, status, created_at DESC);
CREATE INDEX idx_webhook_logs_partner ON webhook_logs (partner_id, created_at DESC);

-- ============================================================================
-- Append-Only Immutability Triggers (NFR-07: Cấm UPDATE/DELETE 3 bảng log)
-- ============================================================================
CREATE OR REPLACE FUNCTION prevent_append_only_mutation()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'Table % is append-only (NFR-07): UPDATE and DELETE are forbidden.', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_approval_logs_append_only
    BEFORE UPDATE OR DELETE ON approval_logs
    FOR EACH ROW EXECUTE FUNCTION prevent_append_only_mutation();

CREATE TRIGGER trg_production_status_history_append_only
    BEFORE UPDATE OR DELETE ON production_status_history
    FOR EACH ROW EXECUTE FUNCTION prevent_append_only_mutation();

CREATE TRIGGER trg_webhook_logs_append_only
    BEFORE UPDATE OR DELETE ON webhook_logs
    FOR EACH ROW EXECUTE FUNCTION prevent_append_only_mutation();
