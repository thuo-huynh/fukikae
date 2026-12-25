<p align="center">
  <img src="docs/brand/logo-256.png" width="96" alt="Logo Fukikae">
</p>

<h1 align="center">Fukikae <sup>吹替</sup></h1>

<p align="center">
  <b>Học tiếng Nhật từ chính những video và bài đọc bạn thích.</b><br>
  YouTube, video trên máy, PDF hoặc văn bản dán vào, có furigana, tô màu ngữ pháp, bấm là tra từ, ôn thẻ theo lịch FSRS. Chạy trên Windows.
</p>

<p align="center">
  <a href="https://github.com/thuo-huynh/fukikae/releases/latest"><b>Tải cho Windows</b></a> ·
  <a href="README.md">English</a>
</p>

![Fukikae: video, câu tiếng Nhật có furigana, tô màu ngữ pháp và cửa sổ tra từ](docs/images/hero.png)

*Fukikae* (吹替) nghĩa là lồng tiếng. Bạn dán link YouTube, đưa vào video kèm phụ đề tiếng Nhật (thêm phụ đề tiếng Việt nếu có), mở PDF hoặc dán một đoạn văn tiếng Nhật. App tách câu, thêm furigana, tô chủ ngữ, động từ, cụm cố định như bút dạ quang trong vở, và cho bạn bấm vào bất kỳ từ nào để tra, lưu từ kèm đúng câu bạn gặp nó. Từ đã lưu thành thẻ ôn, xếp lịch bằng FSRS. Thư viện và từ đã lưu nằm trên máy bạn; chỉ video YouTube và phụ đề của nó là lấy từ mạng.

## Tính năng

- **Link YouTube**: video phát bằng trình phát của YouTube ngay trong app, câu chạy theo video. Phụ đề Nhật lấy từ YouTube (ưu tiên phụ đề do người đăng làm, không có thì dùng phụ đề tự động), có phụ đề Việt thì lấy luôn. Video không có phụ đề Nhật thì app tự làm: chỉ lấy phần âm thanh (không tải video), Whisper nghe và viết câu ngay trên máy, NLLB dịch sang tiếng Việt, xong thì xoá âm thanh. Lần đầu app hỏi một lần để tải hai mô hình.
- **PDF chữ ngang**: trang gốc bên trái, câu bên phải. PDF chữ dọc và PDF ảnh scan chưa hỗ trợ, app sẽ báo rõ.
- **Văn bản dán vào**: dán đoạn văn tiếng Nhật bất kỳ, app tách câu và mở trong màn đọc.
- **Học từng câu**: câu chạy theo video, bấm câu để nhảy tới, lặp câu, chỉnh tốc độ, chỉnh lệch phụ đề từng 0,1 giây.
- **Màu ngữ pháp**: xanh là chủ ngữ, hồng là động từ, vàng là cụm cố định, trợ từ màu xám, gạch chấm ở chỗ app chưa chắc.
- **Tra từ**: dạng từ điển, cách đọc, romaji, âm Hán Việt từng chữ, nghĩa tiếng Anh từ JMdict. Bạn tự ghi nghĩa tiếng Việt rồi lưu.
- **Sửa một lần là giữ**: sửa cách đọc hoặc câu dịch tiếng Việt, bản sửa của bạn luôn được ưu tiên.
- **Shadowing**: nghe câu, bấm `S` rồi nói theo, nghe lại giọng mình cạnh câu gốc. Giữ 3 bản ghi gần nhất mỗi câu.
- **Luyện nghe (nghe chép)**: câu tiếng Nhật bị ẩn, bạn gõ lại điều nghe được bằng kana hoặc kanji, app chỉ ra phần đúng, phần sai.
- **Mô hình offline (app tự tải ở lần mở đầu, khoảng 1,6 GB, không phải cài gì thêm)**: Whisper tự tạo phụ đề Nhật cho video chưa có phụ đề (khoảng 570 MB), NLLB dịch máy sang tiếng Việt cho câu chưa có bản dịch (khoảng 900 MB, ghi rõ *Dịch máy*, bản bạn sửa luôn được ưu tiên), VOICEVOX đọc từ và câu cho PDF, văn bản, thẻ ôn (khoảng 90 MB). Tải một lần, dùng không cần mạng, tải dở thì tải tiếp được.
- **Ôn tập**: mặt trước là câu gốc, nghe lại đoạn video, rồi chấm Lại / Khó / Được / Dễ.
- **Thư viện, sao lưu, giao diện sáng và tối.**

| | |
|---|---|
| ![Ôn tập](docs/images/review.png) | ![Trang chủ](docs/images/home.png) |
| ![Chế độ tối](docs/images/study-dark.png) | ![Lần mở đầu](docs/images/welcome.png) |

*Ảnh chụp dùng dữ liệu mẫu.*

## Cài đặt

Tải `Fukikae_x.y.z_x64_en-US.msi` hoặc `Fukikae_x.y.z_x64-setup.exe` ở [Releases](https://github.com/thuo-huynh/fukikae/releases/latest), hoặc `Fukikae_x.y.z_x64-portable.zip` để giải nén là chạy, không cần cài. Đã kèm sẵn ffmpeg, yt-dlp, pdfium, onnxruntime và từ điển.

> Bộ cài chưa được ký số, Windows SmartScreen có thể cảnh báo. Chọn **More info → Run anyway**.

File hỗ trợ: video `.mp4 .mkv .webm .mov`, phụ đề `.srt .ass .ssa .vtt`, `.pdf`. Phụ đề nằm sẵn trong file `.mkv` cũng đọc được. Video HEVC và các định dạng khác mà app không phát thẳng được sẽ tự chuyển sang H.264 khi mở; video dài phải chờ ở lần đầu. Link YouTube dạng `youtube.com/watch?v=…`, `youtu.be/…`, `/shorts/…`, `/live/…`.

## Sắp có

- PDF chữ dọc, trang web, tăng tốc Whisper bằng GPU.

## Tự build

Xem phần *Build from source* trong [README.md](README.md).

## Giấy phép

Fukikae là phần mềm **mở mã nguồn để xem** theo giấy phép [PolyForm Noncommercial 1.0.0](LICENSE.md): bạn được dùng, sửa và chia sẻ cho mọi mục đích phi thương mại (tự học, nghiên cứu, dự án cá nhân, tổ chức phi lợi nhuận). Không được dùng cho mục đích thương mại. Dữ liệu đi kèm (JMdict, Unihan, UniDic, FFmpeg, PDFium, phông chữ) giữ giấy phép riêng của chúng.
