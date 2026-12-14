# Sòng Bài Việt - Chơi Với Bot

Trang tổng hợp các trò chơi bài Việt để chơi với bot ngay trên trình duyệt. Danh sách hiện chưa có trò chơi.

## Chạy trên máy

Mở thư mục dự án rồi chạy lệnh sau với Python 3:

```sh
python -m http.server 8000
```

Truy cập [http://localhost:8000](http://localhost:8000). Nếu dùng tiện ích Live Server trong VS Code, mở `index.html` và chọn **Open with Live Server**.

Trang dùng HTML5, Tailwind CSS qua CDN và các mô-đun JavaScript thuần. Trình duyệt cần kết nối Internet để tải Tailwind CSS.

## Chạy kiểm thử

Cài Node.js kèm npm, rồi chạy lệnh sau từ thư mục gốc:

```sh
npm test
```

Lệnh này gọi `node --test` và sẽ tự tìm các tệp `test.js` khi có trò chơi. Dự án hiện có 0 bài kiểm thử.

## Thêm trò chơi

Đọc [AGENTS.md](AGENTS.md) để xem cấu trúc `games/<game-id>/`, giao diện chung và quy tắc viết nội dung tiếng Việt. Đăng ký mô-đun trò chơi trong [games/index.js](games/index.js) để hiển thị trò chơi trong danh sách.

## Đưa lên GitHub Pages

Trong kho GitHub, vào **Settings → Pages**, chọn **Deploy from a branch**, rồi chọn nhánh chứa dự án và thư mục **`/ (root)`**. GitHub Pages sẽ phục vụ trực tiếp `index.html` và các tệp tĩnh. [Hướng dẫn cấu hình GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).
