# MilktyWay — Customer Frontend

MilktyWay là website đặt hàng trực tuyến dành cho khách hàng của hệ thống quản lý và bán hàng MilktyWay. Website hỗ trợ lựa chọn sản phẩm, đặt hàng, theo dõi đơn hàng và quản lý thông tin hội viên trên cả máy tính và thiết bị di động.

## Chức năng chính

- Xem thực đơn, tìm kiếm và lọc sản phẩm theo danh mục.
- Lựa chọn chi nhánh và tùy chỉnh đồ uống.
- Quản lý giỏ hàng và đặt hàng trực tuyến.
- Thanh toán khi nhận hàng (COD).
- Tra cứu và theo dõi đơn hàng bằng số điện thoại.
- Đăng ký, đăng nhập hội viên bằng OTP.
- Quản lý thông tin cá nhân và sổ địa chỉ giao hàng.
- Quản lý sản phẩm yêu thích, điểm tích lũy và hạng hội viên.
- Gửi yêu cầu hủy đơn hàng và khiếu nại.

## Công nghệ sử dụng

- React
- TypeScript
- Vite
- React Router
- CSS
- REST API

## Kiến trúc hệ thống

Customer Frontend và Manager Frontend sử dụng chung Backend để đồng bộ dữ liệu sản phẩm, chi nhánh, khách hàng và đơn hàng.

```mermaid
flowchart TD
    A[Customer Frontend] --> C[Backend API]
    B[Manager Frontend] --> C
    C --> D[(PostgreSQL)]
```

## Hướng dẫn cài đặt và chạy dự án

### 1. Yêu cầu môi trường

- Node.js 22 trở lên.
- npm.
- Git.
- Backend MilktyWay đã được cấu hình và kết nối cơ sở dữ liệu.

### 2. Khởi động Backend

Truy cập repository [MilktyWay-BE](https://github.com/AnnieEvar/MilktyWay-BE) và thực hiện cài đặt theo hướng dẫn của dự án.

Đảm bảo file `.env` của Backend sử dụng cấu hình:

```env
PORT=3000
CORS_ORIGINS=http://localhost:1800,http://localhost:5173
```

Khởi động Backend:

```bash
npm run dev
```

Backend hoạt động tại `http://localhost:3000`.

### 3. Cài đặt Customer Frontend

```bash
git clone https://github.com/HienNgo0621/MilktyWay-Customer-FE.git
cd MilktyWay-Customer-FE
npm install
```

### 4. Cấu hình môi trường

Tạo file `.env.development.local` tại thư mục gốc của Customer Frontend với nội dung:

```env
VITE_CUSTOMER_MODE=live
VITE_API_BASE_URL=http://localhost:3000/api/v1
```

### 5. Khởi động Customer Frontend

```bash
npm run dev -- --port 5173 --strictPort
```

Truy cập website tại: http://localhost:5173

## Build dự án

```bash
npm run build
```

Kết quả build được lưu trong thư mục `dist/`.

## Repository liên quan

| Thành phần | Repository | Port |
|---|---|---|
| Customer Frontend | [MilktyWay-Customer-FE](https://github.com/HienNgo0621/MilktyWay-Customer-FE) | 5173 |
| Manager Frontend | [Milkty-Way-FrontEnd](https://github.com/ELDucAnh/Milkty-Way-FrontEnd) | 1800 |
| Backend | [MilktyWay-BE](https://github.com/AnnieEvar/MilktyWay-BE) | 3000 |

---

**MilktyWay - Tea & Moments**

Đồ án xây dựng hệ thống quản lý và bán hàng trực tuyến.
