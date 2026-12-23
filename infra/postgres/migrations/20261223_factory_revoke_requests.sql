-- P3: one decision per print job, separate from its production status.
CREATE TABLE IF NOT EXISTS factory_revoke_requests (
  production_order_id uuid PRIMARY KEY REFERENCES production_orders(production_order_id) ON DELETE CASCADE,
  requested_by uuid NOT NULL REFERENCES users(user_id),
  reason text NOT NULL,
  requested_at timestamptz NOT NULL DEFAULT now(),
  decision text CHECK (decision IN ('ACCEPT', 'REJECT')),
  decided_by uuid REFERENCES users(user_id),
  decided_at timestamptz,
  CHECK ((decision IS NULL) = (decided_at IS NULL))
);
