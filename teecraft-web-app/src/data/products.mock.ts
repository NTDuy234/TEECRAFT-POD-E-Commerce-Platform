import { productPhotos } from "../assets/images";

export const photos = productPhotos;

export const COLOR_SWATCHES = [
  { name: "Đen Classic", hex: "#22252A" },
  { name: "Xanh Navy", hex: "#1F2A44" },
  { name: "Trắng Tinh", hex: "#F8FAFC" },
  { name: "Xám Heather", hex: "#94A3B8" },
  { name: "Xanh Rừng", hex: "#1E5641" },
] as const;

const DESIGNERS = ["Linh Nguyễn", "Minh Trần", "An Lê", "Khoa Phạm"] as const;

export const products = [
  ["Sài Gòn Sau Nửa Đêm", "Bộ sưu tập Đô thị", 329000],
  ["Hổ Đông Dương", "Nghệ thuật Việt", 349000],
  ["Mất Tín Hiệu", "Đồ họa tối giản", 299000],
  ["Đường Phố 1995", "Cảm hứng Hoài cổ", 319000],
  ["Rồng Neon", "Nghệ thuật Việt", 369000],
  ["Đêm Không Ngủ", "Bộ sưu tập Đô thị", 329000],
  ["Cà Phê & Hạn Chót", "Văn hóa Gen Z", 289000],
  ["Dáng Hình Thành Phố", "Đồ họa tối giản", 309000],
  ["Tự Do Trong Tim", "Chữ & Thông điệp", 319000],
  ["Sóng Biển Miền Trung", "Thiên nhiên", 349000],
  ["Hẻm Nhỏ Sài Gòn", "Cảm hứng Hoài cổ", 329000],
  ["Mèo Bất Cần", "Văn hóa Gen Z", 299000],
  ["Vệt Nắng", "Đồ họa tối giản", 289000],
  ["Nhiệt Đới Mới", "Thiên nhiên", 359000],
  ["Kẻ Mộng Mơ", "Chữ & Thông điệp", 319000],
  ["Trạm Cuối", "Bộ sưu tập Đô thị", 339000],
  ["Phượng Hoàng", "Nghệ thuật Việt", 379000],
  ["Bình Minh 05:30", "Thiên nhiên", 309000],
  ["Ngoài Vùng Phủ Sóng", "Văn hóa Gen Z", 299000],
  ["Hà Nội Mùa Thu", "Cảm hứng Hoài cổ", 349000],
  ["Đi Chậm Lại", "Chữ & Thông điệp", 289000],
  ["Khối Hình 01", "Đồ họa tối giản", 319000],
  ["Mê Cung Đô Thị", "Bộ sưu tập Đô thị", 339000],
  ["Trống Đồng Mới", "Nghệ thuật Việt", 389000],
].map((item, index) => ({
  id: index + 1,
  name: item[0] as string,
  category: item[1] as string,
  price: item[2] as number,
  designer: DESIGNERS[index % DESIGNERS.length],
  image: photos[index % photos.length],
  rating: (4.7 + (index % 3) * 0.1).toFixed(1),
  sold: 140 + ((index * 37) % 620),
  swatches: ["#22252A", "#1F2A44", "#F8FAFC", "#1E5641"].slice(0, 3 + (index % 2)),
  tag: index < 4 ? "Bán chạy" : index % 5 === 0 ? "Mới" : "",
}));

export const formatPrice = (value: number) =>
  new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(value);

export type Product = {
  id: number;
  apiProductId?: string;
  apiDesignId?: string;
  name: string;
  category: string;
  price: number;
  designer: string;
  image: string;
  extraImages?: string[];
  rating: string;
  sold: number;
  reviewCount?: number;
  soldCount?: number;
  garmentKey?: string;
  description?: string;
  license?: string;
  swatches: string[];
  tag: string;
};
