# PDF Form Studio

Ứng dụng web để thêm ô văn bản, hộp kiểm, nút radio và trường chữ ký số vào PDF. Tài liệu được xử lý trong bộ nhớ trình duyệt và không được gửi lên máy chủ.

## Yêu cầu

- Node.js 24 và npm.
- Trình duyệt hiện đại như Chrome, Edge hoặc Firefox.

Ứng dụng không cần backend, cơ sở dữ liệu hay khóa API.

## Chạy trên máy local

Sau khi clone repository, mở terminal tại thư mục `pdf-editor` và chạy:

```bash
npm ci
npm run dev
```

Mở địa chỉ Vite in ra trong terminal, mặc định là <http://localhost:5173>. Để kiểm tra nhanh, mở PDF mẫu có sẵn hoặc chọn **Mở PDF**, thêm một trường rồi bấm **Tải PDF xuống**. Nhấn Ctrl+C trong terminal để dừng máy chủ phát triển.

## Build và chạy thử bản production

Từ thư mục dự án sau khi cài phụ thuộc:

```bash
npm run build
npm run preview
```

Lệnh build tạo các tệp tĩnh trong `dist/`. Mở địa chỉ Vite in ra, mặc định là <http://localhost:4173>, để kiểm tra bản build. Khi triển khai, đưa toàn bộ nội dung `dist/` lên dịch vụ hosting tệp tĩnh. `npm run preview` chỉ dùng để kiểm tra bản build trên máy local.

## Đặt export value cho Checkbox

Chọn ô **Checkbox** và nhập **Export value** (ví dụ `Accepted`). Mặc định là `Yes`. PDF dùng giá trị này khi ô được tick và dùng trạng thái `Off` khi bỏ tick. Dùng ký tự ASCII và giữ `Off` cho trạng thái bỏ tick.

## Xuất PDF để gửi agreement

1. Thêm trường **Text**, **Checkbox**, **Radio** hoặc **Signature**. Chọn từng trường để đặt tên tiếng Anh, nhập tooltip và đánh dấu **Bắt buộc điền** nếu cần. Các nút radio cùng tên nhóm dùng chung tooltip và thiết lập bắt buộc.
2. Chọn **Adobe Acrobat Sign** trong **Định dạng xuất**, rồi tải PDF xuống. Mỗi ô **Signature** có thể chọn **Signer** theo thứ tự người nhận trong Acrobat Sign, chẳng hạn `signer1` hoặc `signer2`. Mặc định là `signer1`. Khi chọn ô **Signature**, bạn có thể chỉnh chiều rộng, chiều cao và cỡ chữ của nhãn trong ô, tính bằng point. Acrobat Sign tự hiển thị chữ ký sau khi người nhận ký. Ví dụ, ô có tên `Approver` và signer `signer2` được xuất thành `Approver_es_:signer2:signature`. Các trường khác dùng `signer1`.
3. Trong Acrobat Sign, tải PDF vào agreement, thêm người nhận và vào bước xem trước để xác nhận vị trí, người nhận, loại trường, tooltip và thiết lập bắt buộc trước khi gửi.

Chọn **PDF biểu mẫu** để xuất AcroForm thông thường với trường chữ ký số PDF gốc. Tooltip được lưu trong PDF ở cả hai định dạng.

## Triển khai lên GitHub Pages

Trong repository GitHub, chọn **Settings → Pages → Build and deployment → Source → GitHub Actions**. Chỉ cần thiết lập nguồn triển khai một lần.

Mỗi khi có commit mới trên `main`, kể cả khi merge pull request, workflow **Deploy GitHub Pages** sẽ cài phụ thuộc, build với đường dẫn `/pdf-editor/` và triển khai nội dung `dist/` nếu build thành công. Bạn cũng có thể chạy lại workflow từ tab **Actions** trên nhánh `main`.

Địa chỉ sau khi triển khai thành công là <https://dqvinh98.github.io/pdf-editor/>.
