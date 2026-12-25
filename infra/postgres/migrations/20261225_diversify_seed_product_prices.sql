-- Diversify SEED_IMPORT TeeFury catalog base_price values across realistic POD tiers
-- (289.000 đ - 389.000 đ, matching storefront banner "Giá từ 289.000 đ" and all 4 price filter buckets).
-- Uses a deterministic 28-bit MD5 bucket of design_id (never negative, no integer overflow).
-- Does NOT modify DESIGNER_UPLOAD designs or historical order_items price snapshots.

WITH tiered AS (
  SELECT
    d.design_id,
    CASE ((('x' || substr(md5(d.design_id::text), 1, 7))::bit(28)::int) % 20)
      WHEN 0  THEN 289000
      WHEN 1  THEN 289000
      WHEN 2  THEN 299000
      WHEN 3  THEN 299000
      WHEN 4  THEN 309000
      WHEN 5  THEN 309000
      WHEN 6  THEN 319000
      WHEN 7  THEN 319000
      WHEN 8  THEN 319000
      WHEN 9  THEN 329000
      WHEN 10 THEN 329000
      WHEN 11 THEN 329000
      WHEN 12 THEN 339000
      WHEN 13 THEN 339000
      WHEN 14 THEN 349000
      WHEN 15 THEN 349000
      WHEN 16 THEN 359000
      WHEN 17 THEN 369000
      WHEN 18 THEN 379000
      ELSE         389000
    END::numeric(12, 2) AS new_price
  FROM designs d
  WHERE d.source_type = 'SEED_IMPORT'
    AND d.status = 'Published'
)
UPDATE designs d
SET base_price = t.new_price,
    updated_at = NOW()
FROM tiered t
WHERE d.design_id = t.design_id
  AND d.base_price IS DISTINCT FROM t.new_price;

UPDATE products p
SET base_price = d.base_price
FROM designs d
WHERE p.design_id = d.design_id
  AND d.source_type = 'SEED_IMPORT'
  AND d.status = 'Published'
  AND p.base_price IS DISTINCT FROM d.base_price;
