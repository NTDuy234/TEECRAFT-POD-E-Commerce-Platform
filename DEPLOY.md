# Hướng dẫn đóng gói & đưa TeeCraft lên Domain thật (Production)

## 1. Yêu cầu VPS / Server
- Ubuntu 22.04+ (hoặc Debian/macOS), tối thiểu **2 vCPU · 4 GB RAM**, đã cài `Docker` + `Docker Compose v2`.
- Đã trỏ DNS domain (ví dụ `teecraft.vn` và `cdn.teecraft.vn`) về IP public của VPS (`A Record`).

## 2. Cấu hình biến môi trường Production
```bash
cp .env.production.example .env.production
nano .env.production
```
Điền đầy đủ các khóa bảo mật (`>= 16 ký tự`):
- `JWT_SECRET`, `VNPAY_HASH_SECRET`, `PARTNER_WEBHOOK_SECRET`, `THREEPL_WEBHOOK_SECRET`, `VIETQR_WEBHOOK_TOKEN`
- `CORS_ORIGINS=https://teecraft.vn`
- `S3_PUBLIC_ENDPOINT=https://cdn.teecraft.vn` (hoặc URL public của MinIO / Cloudflare R2 / AWS S3 để khách hàng, Designer và Xưởng in tải ảnh Signed URL qua HTTPS).
- **VietQR tự động (VCB `1026742159 · NGUYEN TUAN DUY`)**: Cấu hình SePay / Casso trỏ webhook về `POST https://teecraft.vn/api/payments/vietqr/webhook` kèm header `Authorization: Bearer <VIETQR_WEBHOOK_TOKEN>`.
- **SMTP Email thật**: Cấu hình `MAIL_HOST`, `MAIL_PORT`, `MAIL_SECURE=true`, `MAIL_USER`, `MAIL_PASS`.
- **Giao vận 3PL**: Bật `THREEPL_DEFAULT_CARRIER=GHN` (hoặc `GHTK`) và điền `GHN_TOKEN` + `GHN_SHOP_ID` (hoặc `GHTK_TOKEN`).

## 3. Khởi chạy Stack Production
```bash
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
```
- Container `web` (Nginx) phục vụ giao diện SPA đã tách chunk tại cổng `80` và tự động proxy `/api/*` + `/health` sang `api:4000` (giới hạn upload `25M`).
- Bật **HTTPS / SSL** phía trước bằng Caddy hoặc Nginx + Certbot (`teecraft.vn -> 127.0.0.1:80`, `cdn.teecraft.vn -> 127.0.0.1:9000`).

## 4. Migration & Sao lưu Database
- Chạy migration không làm mất dữ liệu:
  ```bash
  DATABASE_URL="postgresql://teecraft:<PASS>@127.0.0.1:5432/teecraft_db" ./infra/scripts/migrate-db.sh
  ```
- Sao lưu database định kỳ:
  ```bash
  ./infra/scripts/backup-db.sh
  ```
