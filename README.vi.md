<p align="center">
  <img src="docs/brand/logo-256.png" width="96" alt="Logo Torii">
</p>

<h1 align="center">Torii <sup>鳥居</sup></h1>

<p align="center">
  <b>Học tiếng Nhật từ chính những video và bài đọc bạn thích.</b><br>
  YouTube, video trên máy, PDF hoặc văn bản dán vào, có furigana, màu ngữ pháp, bấm là tra từ, ôn thẻ theo lịch FSRS. Chạy trên Windows.
</p>

<p align="center">
  <a href="https://github.com/thuo-huynh/torii/releases/latest"><b>Tải cho Windows</b></a> ·
  <a href="README.md">English</a> ·
  <a href="https://buymeacoffee.com/">Mời tác giả ly cà phê</a>
</p>

![Torii: video, câu tiếng Nhật có furigana, màu ngữ pháp và phần tra từ bên cạnh](docs/images/hero.jpg)

*Torii* (鳥居) là chiếc cổng ở lối vào đền Nhật, cũng là hình trên biểu tượng. Bạn dán link YouTube, đưa vào video kèm phụ đề tiếng Nhật (thêm phụ đề tiếng Việt nếu có), mở PDF hoặc dán một đoạn văn tiếng Nhật. App tách câu, thêm furigana, đánh dấu chủ ngữ, động từ, cụm cố định bằng màu, và cho bạn bấm vào bất kỳ từ nào để tra, lưu từ kèm đúng câu bạn gặp nó. Từ đã lưu thành thẻ ôn, xếp lịch bằng FSRS. Thư viện và từ đã lưu nằm trên máy bạn; chỉ video YouTube và phụ đề của nó là lấy từ mạng.

## Tính năng

- **Link YouTube**: video phát bằng trình phát của YouTube ngay trong app, câu chạy theo video. Phụ đề Nhật lấy từ YouTube (ưu tiên phụ đề do người đăng làm, không có thì dùng phụ đề tự động), có phụ đề Việt thì lấy luôn. Video không có phụ đề Nhật thì app tự làm: chỉ lấy phần âm thanh (không tải video), mô hình tạo phụ đề nghe và viết câu ngay trên máy, Hy-MT2 dịch sang tiếng Việt, xong thì xoá âm thanh. Lần đầu app hỏi một lần để tải hai mô hình.
- **PDF chữ ngang**: trang gốc bên trái, câu bên phải. PDF chữ dọc và PDF ảnh scan chưa hỗ trợ, app sẽ báo rõ.
- **Văn bản dán vào**: dán đoạn văn tiếng Nhật bất kỳ, app tách câu và mở trong màn đọc.
- **Học từng câu**: câu chạy theo video, bấm câu để nhảy tới, lặp câu, chỉnh tốc độ, chỉnh lệch phụ đề từng 0,1 giây.
- **Màu ngữ pháp**: gạch chân màu dưới chủ ngữ, động từ, cụm cố định, có ghi tên ngay dưới từ, gạch chấm ở chỗ app chưa chắc.
- **Tra từ**: dạng từ điển, cách đọc, romaji, âm Hán Việt từng chữ, nghĩa tiếng Việt của các từ thông dụng (dịch máy từ JMdict, bấm một cái để xem tiếng Anh). Phần tra mở bên cạnh video, không che hình. Bấm một nghĩa hoặc tự ghi nghĩa của bạn rồi lưu.
- **Sửa một lần là giữ**: sửa cách đọc hoặc câu dịch tiếng Việt, bản sửa của bạn luôn được ưu tiên.
- **Shadowing**: nghe câu, bấm `S` rồi nói theo, nghe lại giọng mình cạnh câu gốc. Giữ 3 bản ghi gần nhất mỗi câu.
- **Luyện nghe (nghe chép)**: câu tiếng Nhật bị ẩn, bạn gõ lại điều nghe được bằng kana hoặc kanji, app chỉ ra phần đúng, phần sai.
- **Bộ cài nhẹ, phần còn lại app tự tải ngầm**: lần mở đầu app tải từ điển, ffmpeg, yt-dlp và bộ đọc PDF (khoảng 170 MB) trước, rồi tới các mô hình bên dưới. Mở thứ gì mà phần của nó chưa tải xong thì app báo và tự chạy tiếp khi xong.
- **Mô hình offline (app tự tải ở lần mở đầu, khoảng 2,7 GB, không phải cài gì thêm)**: Cohere Transcribe 2 2B tự tạo phụ đề Nhật cho video chưa có phụ đề (khoảng 1,4 GB; máy yếu thì có bản Nano nhẹ 450 MB trong Cài đặt), Hy-MT2 dịch máy trọn câu sang tiếng Việt cho câu chưa có bản dịch (khoảng 1,2 GB, ghi rõ *Dịch máy*, bản bạn sửa luôn được ưu tiên; muốn dịch hay nhất thì tải thêm bản 4,7 GB trong Cài đặt), VOICEVOX đọc từ và câu cho PDF, văn bản, thẻ ôn (khoảng 90 MB). Tải một lần, dùng không cần mạng, tải dở thì tải tiếp được.
- **Ôn tập**: mặt trước là câu gốc, nghe lại đoạn video, rồi chấm Lại / Khó / Được / Dễ. Bạn chọn số thẻ mỗi ngày.
- **Từ đã lưu**: tìm, lọc, sửa nghĩa, mở lại đúng câu bạn đã gặp từ đó.
- **Tìm nhanh** (`Ctrl+K`): tìm cùng lúc trong nguồn học, câu và từ đã lưu, gõ không dấu hoặc romaji đều được.
- **Chế độ tập trung và cửa sổ nhỏ**: chỉ còn hình và câu đang học, hoặc một cửa sổ nhỏ nổi trên cửa sổ khác.
- **13 theme sáng và tối**: màu nhấn của bạn hoặc lấy từ video, trình sửa theme có kiểm tra độ tương phản, đổi được phông, góc bo, cỡ chữ và mọi phím tắt.
- **Khay hệ thống và nhắc ôn**: bật thì app chờ ở khay và nhắc mỗi ngày một lần khi có thẻ đến hạn.
- **Sao lưu** toàn bộ dữ liệu ra một file.

| | |
|---|---|
| ![Ôn tập](docs/images/review.jpg) | ![Từ đã lưu](docs/images/words.jpg) |
| ![Trang chủ](docs/images/home.jpg) | ![Chọn theme](docs/images/themes.jpg) |

![Màn Học với theme sáng Pastel](docs/images/study-light.jpg)

*Ảnh chụp dùng dữ liệu mẫu.*

## Cài đặt

Tải `Torii_x.y.z_x64_en-US.msi` hoặc `Torii_x.y.z_x64-setup.exe` ở [Releases](https://github.com/thuo-huynh/torii/releases/latest), hoặc `Torii_x.y.z_x64-portable.zip` để giải nén là chạy, không cần cài. App tự tải từ điển, ffmpeg, yt-dlp và bộ đọc PDF ở lần mở đầu, nên lần đó cần có mạng.

> Bộ cài chưa được ký số, Windows SmartScreen có thể cảnh báo. Chọn **More info → Run anyway**.

File hỗ trợ: video `.mp4 .mkv .webm .mov`, phụ đề `.srt .ass .ssa .vtt`, `.pdf`. Phụ đề nằm sẵn trong file `.mkv` cũng đọc được. Video HEVC và các định dạng khác mà app không phát thẳng được sẽ tự chuyển sang H.264 khi mở; video dài phải chờ ở lần đầu. Link YouTube dạng `youtube.com/watch?v=…`, `youtu.be/…`, `/shorts/…`, `/live/…`.

## Sắp có

- PDF chữ dọc, trang web, tăng tốc tạo phụ đề bằng GPU.

## Tự build

Xem phần *Build from source* trong [README.md](README.md).

## Giấy phép

Torii là phần mềm **mở mã nguồn để xem** theo giấy phép [PolyForm Noncommercial 1.0.0](LICENSE.md): bạn được dùng, sửa và chia sẻ cho mọi mục đích phi thương mại (tự học, nghiên cứu, dự án cá nhân, tổ chức phi lợi nhuận). Không được dùng cho mục đích thương mại. Dữ liệu đi kèm (JMdict, Unihan, UniDic, FFmpeg, PDFium, phông chữ) giữ giấy phép riêng của chúng.
