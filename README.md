# Tòa nhà 3D – Trang xem trên điện thoại

Trang web **chỉ để xem** mô hình tòa nhà 5 tầng (10 × 40 m) dựng từ dự án chỉnh sửa **ARCHI VIEW**.
Người xem chỉ cần mở link, không phải cài gì.

- **Kéo một ngón** (hoặc kéo chuột): xoay 360° quanh tòa nhà.
- **Chụm / mở hai ngón** (hoặc cuộn chuột): thu nhỏ / phóng to.
- **Nút ⛶ góc trên bên phải**: bật / tắt toàn màn hình.
- **Chạm (bấm) vào một mảng sơn**: hiện tên mảng và mã màu theo 3 dạng HEX, RGB, HSL; chạm vào mã để sao chép. Kéo xoay hoặc bấm ✕ để ẩn.
- Tự căn tòa nhà vừa màn hình, khi cầm dọc lẫn cầm ngang.
- Không có bảng điều khiển, chỉnh sửa, đo đạc hay đi bộ.

Đây là dự án riêng: không đọc, không ghi gì vào dự án chỉnh sửa.

## 1. Chạy thử trên máy

Cần **Node.js 20.19+** (giống dự án chỉnh sửa).

```bash
npm install
npm run dev
```

Trên Windows có thể nhấp đúp `START-WINDOWS.bat`.

**Xem thử trên điện thoại:** điện thoại và máy tính dùng chung một mạng Wi-Fi, mở địa chỉ
`Network: http://192.168.x.x:5173` mà terminal hiện ra.

## 2. Cập nhật mô hình mới nhất

Mô hình lấy từ tệp `src/data/model.json`.

1. Ở trang chỉnh sửa ARCHI VIEW, bấm **Xuất JSON**.
2. Đổi tên tệp vừa tải thành `model.json` và chép đè vào `src/data/`.
3. Chạy lại `npm run build` (hoặc đẩy lên Git nếu hosting tự build).

**Logo ba lá trên mặt Bắc:** mô hình dùng ảnh `logo-ba-la.png`. Hãy chép tệp này từ thư mục
`public/` của dự án chỉnh sửa sang thư mục `public/` của dự án này. Nếu thiếu ảnh, trang tự vẽ
logo ba lá đơn giản để thay, nên không bị ô xám.

## 3. Đưa lên mạng (hosting miễn phí)

```bash
npm run build
```

Thư mục `dist/` là bản hoàn chỉnh. Chọn một trong các cách:

| Dịch vụ | Cách làm |
| --- | --- |
| **Netlify Drop** | Kéo thả thư mục `dist/` vào https://app.netlify.com/drop |
| **Vercel** | Nhập dự án từ GitHub, Vercel tự nhận Vite (lệnh build `npm run build`, thư mục `dist`) |
| **GitHub Pages** | Đưa nội dung `dist/` lên nhánh `gh-pages` (đã cấu hình `base: './'` nên chạy được ở thư mục con) |

Sau khi có link, có thể tạo **mã QR** từ link để quét bằng điện thoại.

**Một tệp HTML duy nhất:** `npm run build:single` tạo `dist-single/index.html` chứa toàn bộ mô hình
(không kèm ảnh logo và biểu tượng ứng dụng). Hợp để gửi nhanh hoặc nhúng vào nơi khác; trên điện
thoại nên dùng link hơn là mở tệp.

## 4. Toàn màn hình trên từng loại máy

| Thiết bị | Cách xem toàn màn hình |
| --- | --- |
| Android (Chrome, Samsung Internet…) | Bấm nút ⛶ |
| iPad, máy tính | Bấm nút ⛶ |
| iPhone | Safari trên iPhone chưa cho trang web chiếm toàn màn hình. Bấm ⛶ sẽ hiện hướng dẫn: **Chia sẻ → Thêm vào MH chính**, rồi mở từ biểu tượng **Tòa nhà 3D**; khi đó không còn thanh địa chỉ và nút ⛶ tự ẩn |

## 5. Cấu trúc

```text
toa-nha-3d-viewer/
├─ index.html                 # Khung trang: vùng 3D, nút toàn màn hình, gợi ý, hướng dẫn iPhone
├─ vite.config.js             # base './', chế độ build một tệp (--mode single)
├─ public/                    # manifest + biểu tượng "Thêm vào MH chính" (đặt logo-ba-la.png ở đây)
└─ src/
   ├─ main.js                 # Nạp model.json, tải ảnh, nút toàn màn hình, gợi ý thao tác
   ├─ style.css               # Giao diện toàn màn hình, vùng an toàn tai thỏ
   ├─ data/model.json         # Mô hình xuất từ ARCHI VIEW (thay tệp này để cập nhật)
   └─ scene/
      ├─ modelData.js         # Hằng số & hàm tra cứu sàn / mặt đứng (rút từ facades.js)
      ├─ BuildingScene.js     # Ánh sáng, camera, căn khung, sàn, tường, nội thất (rút gọn, chỉ xem)
      └─ FacadeScene.js       # Mặt đứng, ban công, lan can, rào, hoa văn, ảnh (rút gọn, chỉ xem)
```

`BuildingScene.js` và `FacadeScene.js` là bản rút gọn của hai tệp cùng tên trong dự án chỉnh sửa:
cách dựng hình giữ nguyên, chỉ bỏ phần chỉnh sửa. Nếu sau này đổi cách vẽ một loại phần tử ở dự án
chỉnh sửa (thêm hoa văn mới chẳng hạn), cần chép thay đổi đó sang đây.

## 6. Hiệu năng trên điện thoại

- Chỉ vẽ lại khi người xem đang xoay / thu phóng; đứng yên thì không tốn pin.
- Độ nét tối đa 2× mật độ điểm ảnh của màn hình, có khử răng cưa và bóng đổ.
