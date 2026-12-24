# Hướng dẫn đóng gói & đưa TeeCraft lên Domain thật

---

## Phần A: Deploy 0đ tự động cập nhật khi push GitHub *(Cloudflare Pages + Render Free + Neon)*

Phù hợp để chạy web live miễn phí (không cần thẻ tín dụng, push code lên nhánh `main` là web trên domain tự cập nhật):

### Bước 1: Tạo PostgreSQL miễn phí trên Neon (không hết hạn)
1. Đăng ký tài khoản miễn phí tại `neon.tech` → tạo Project mới (chọn region **AWS Singapore** để thấp ping về Việt Nam).
2. Copy **Connection String** (dạng `postgresql://neondb_owner:...@ep-xxx.aws.neon.tech/neondb?sslmode=require`).
   *(Hệ thống đã tích hợp `AUTO_INIT_DB=true` nên khi Backend khởi động lần đầu sẽ tự tạo đủ bảng gốc, seed demo, áp dụng các migration mới nhất gồm `20261223_factory_revoke_requests.sql` và nâng cấp mật khẩu scrypt `teecraft123`. Nếu muốn nạp toàn bộ dump 38 bảng / 500 mẫu TeeFury thật vào Neon trống, chạy thêm một lần: `gzip -dc infra/postgres/init/01_teecraft_full_dump.sql.gz | psql "$DATABASE_URL"` trước khi khởi động Backend.)*

### Bước 2: Deploy Backend + Redis miễn phí lên Render
1. Đăng nhập `render.com` bằng GitHub → chọn **New → Blueprint** → chọn repo `TEECRAFT-POD-E-Commerce-Platform` (nhận diện sẵn file `render.yaml` ở thư mục gốc).
2. Dán **Connection String** từ Neon ở Bước 1 vào ô `DATABASE_URL` → bấm **Apply**.
3. Đợi Render build xong dịch vụ `teecraft-api`, lấy đường dẫn backend (ví dụ `https://teecraft-api.onrender.com`), kiểm tra `https://teecraft-api.onrender.com/health` trả về `{"ok":true,...}`.
   *(Lưu ý gói Free của Render tự ngủ sau 15 phút không ai truy cập; lần mở lại đầu tiên chờ ~30–60 giây để khởi động.)*

### Bước 3: Deploy Frontend & gắn Domain lên Cloudflare Pages
1. Vào **Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git** → chọn repo `TEECRAFT-POD-E-Commerce-Platform`.
2. Điền thông số build:
   - **Root directory (path):** `teecraft-web-app`
   - **Build command:** `npm install && npm run build`
   - **Build output directory:** `dist`
3. Trong **Settings → Environment variables**, thêm biến:
   - `VITE_API_BASE_URL` = `https://teecraft-api.onrender.com` *(link Render ở Bước 2, không có dấu `/` ở cuối)*.
4. Bấm **Save and Deploy** → nhận domain `https://<ten-du-an>.pages.dev`.
5. Để gắn **Domain riêng**: vào tab **Custom domains** trên Cloudflare Pages để thêm domain của bạn, rồi quay lại Render Dashboard (`teecraft-api → Environment`) bổ sung domain đó vào biến `CORS_ORIGINS` (ví dụ `https://*.pages.dev,https://domaincuaban.com`).

> **Tự động cập nhật khi nhóm push code:** Từ lúc này, mỗi khi bạn hoặc thành viên push code mới lên nhánh `main` của GitHub, **Cloudflare Pages** tự build lại giao diện và **Render** tự build lại Backend + áp dụng SQL migration mới (nếu có) mà không mất dữ liệu Neon PostgreSQL.

---

## Phần B: Deploy VPS Riêng với Docker (Production đầy đủ & MinIO/R2)

### 1. Yêu cầu VPS / Server
- Ubuntu 22.04+ (hoặc Debian/macOS), tối thiểu **2 vCPU · 4 GB RAM**, đã cài `Docker` + `Docker Compose v2`.
- Đã trỏ DNS domain (ví dụ `teecraft.vn` và `cdn.teecraft.vn`) về IP public của VPS (`A Record`).

### 2. Cấu hình biến môi trường Production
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

### 3. Khởi chạy Stack Production
```bash
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
```
- Container `web` (Nginx) phục vụ giao diện SPA đã tách chunk tại cổng `80` và tự động proxy `/api/*` + `/health` sang `api:4000` (giới hạn upload `25M`).
- Bật **HTTPS / SSL** phía trước bằng Caddy hoặc Nginx + Certbot (`teecraft.vn -> 127.0.0.1:80`, `cdn.teecraft.vn -> 127.0.0.1:9000`).

### 4. Migration & Sao lưu Database
- Chạy migration không làm mất dữ liệu:
  ```bash
  DATABASE_URL="postgresql://teecraft:<PASS>@127.0.0.1:5432/teecraft_db" ./infra/scripts/migrate-db.sh
  ```
- Sao lưu database định kỳ:
  ```bash
  ./infra/scripts/backup-db.sh
  ```
