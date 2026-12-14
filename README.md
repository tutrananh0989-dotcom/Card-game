# Sòng Bài Việt - Chơi Với Bot

Trang tổng hợp các trò chơi bài Việt để chơi với bot ngay trên trình duyệt. Sảnh hiển thị 11 trò chơi dự kiến. Chọn **Xem bàn mẫu** để thử chọn bài, đánh bài, xem gợi ý và đọc hướng dẫn.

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

Lệnh này gọi `node --test` để chạy các bài kiểm thử bộ bài và tự tìm các tệp `test.js` của từng trò chơi.

## Thêm trò chơi

Đọc [AGENTS.md](AGENTS.md) để xem cấu trúc `games/<game-id>/`, giao diện chung và quy tắc viết nội dung tiếng Việt. Đăng ký mô-đun trong mảng `games` tại [games/index.js](games/index.js) với `id` trùng mục trong [games/catalog.js](games/catalog.js) để mở nút **Chơi ngay**.

Bàn chơi gọi các hàm trong mô-đun như sau.

| Giao diện | Dữ liệu bàn chơi sử dụng |
| --- | --- |
| `playerCount` | Một số hoặc mảng các số ghế được hỗ trợ, từ 4 đến 6. |
| `createInitialState({ playerCount, chips })` | Tạo `state` có `players` và `currentPlayerIndex` tính từ 0. Người dùng ở `players[0]`. Mỗi người có `name` và `hand` hoặc `cardCount`; người dùng luôn có `hand`. Dùng lá bài của `core/deck.js` cho các lá hiển thị. `tableCards` và `log` có thể bỏ qua; nếu có, chúng lần lượt là mảng lá bài ngửa và mảng câu tiếng Việt. |
| `getValidMoves(state)` | Trả về mảng nước đi có `id` duy nhất trong lượt, `label` tiếng Việt và `cardIds` là mảng ID lá cần chọn. Có thể bỏ qua `cardIds` với nước đi như Bỏ lượt. Dùng chung `label` cho các nước chỉ khác tổ hợp bài để hiển thị một nút. |
| `applyMove(state, move)` | Trả về trạng thái tiếp theo. Khi kết thúc, thêm `result` với `outcome` là `win`, `loss` hoặc `draw` theo kết quả của người dùng, `chipsDelta` là số Xu tăng hoặc giảm, và `message` tiếng Việt nếu cần. |
| `getBotMove(state)` | Trả về một nước đi hợp lệ cho người đang đến lượt. |
| `getHint(state)` | Trả về `{ move, explanation }` với nước đi hợp lệ và một câu tiếng Việt giải thích lý do đề xuất, hoặc `null` khi chưa có gợi ý. |

Tệp `tutorial.json` chứa năm chuỗi tiếng Việt: `objective` (Mục tiêu), `dealing` (Chia bài), `ranking` (Thứ tự mạnh yếu), `specialRules` (Luật đặc biệt), `tips` (Mẹo chơi).

Thống kê lưu số ván thắng, thua và số Xu trên trình duyệt đang dùng. Người chơi bắt đầu với 1.000 Xu. Bàn mẫu không tính kết quả.

## Đưa lên GitHub Pages

Trong kho GitHub, vào **Settings → Pages**, chọn **Deploy from a branch**, rồi chọn nhánh chứa dự án và thư mục **`/ (root)`**. GitHub Pages sẽ phục vụ trực tiếp `index.html` và các tệp tĩnh. [Hướng dẫn cấu hình GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).
