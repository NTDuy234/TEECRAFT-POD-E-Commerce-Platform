-- Sync cloud Neon DB (bootstrapped from 02_seed.sql) with 01_teecraft_full_dump.sql.gz:
-- Take down legacy placeholder product "Sài Gòn Sau Nửa Đêm" (which fell back to photos[0])
-- and align the 3 seeded demo design titles/mockups without touching immutable design_versions.

UPDATE products
SET status = 'TakenDown',
    updated_at = NOW()
WHERE product_id = '73000000-0000-4000-8000-000000000001';

UPDATE designs
SET title = 'Alchemist Brothers',
    source_type = 'SEED_IMPORT',
    status = 'Draft',
    updated_at = NOW()
WHERE design_id = '70000000-0000-4000-8000-000000000001';

UPDATE mockups
SET image_key = 'https://cdn.shopify.com/s/files/1/1869/0319/products/33158-collection-tee-men-bas-color-whi.jpg?width=900'
WHERE mockup_id = '72000000-0000-4000-8000-000000000001'
  AND image_key = 'mockups/saigon-after-dark-black.webp';

UPDATE designs
SET title = 'Samurai Neon Sketch',
    updated_at = NOW()
WHERE design_id = '70000000-0000-4000-8000-000000000002'
  AND title = 'Rồng Neon';

UPDATE designs
SET title = 'Mecha Pilot Draft',
    updated_at = NOW()
WHERE design_id = '70000000-0000-4000-8000-000000000003'
  AND title = 'Nhịp Điệu Thành Phố';
