<p align="center">
  <img src="docs/brand/logo-256.png" width="96" alt="Logo Fukikae">
</p>

<h1 align="center">Fukikae <sup>吹替</sup></h1>

<p align="center">
  <b>Học tiếng Nhật từ chính những video bạn thích xem.</b><br>
  Phụ đề song ngữ có furigana, tô màu ngữ pháp, bấm là tra từ, ôn thẻ theo lịch FSRS. Chạy offline trên Windows.
</p>

<p align="center">
  <a href="https://github.com/thuo-huynh/fukikae/releases/latest"><b>Tải cho Windows</b></a> ·
  <a href="README.md">English</a>
</p>

![Fukikae: video, câu tiếng Nhật có furigana, tô màu ngữ pháp và cửa sổ tra từ](docs/images/hero.png)

*Fukikae* (吹替) nghĩa là lồng tiếng. Bạn đưa vào một video kèm phụ đề tiếng Nhật (thêm phụ đề tiếng Việt nếu có). App tách câu, thêm furigana, tô chủ ngữ, động từ, cụm cố định như bút dạ quang trong vở, và cho bạn bấm vào bất kỳ từ nào để tra, lưu từ kèm đúng câu bạn gặp nó. Từ đã lưu thành thẻ ôn, xếp lịch bằng FSRS. Không có gì rời khỏi máy bạn.

## Tính năng

- **Học từng câu**: câu chạy theo video, bấm câu để nhảy tới, lặp câu, chỉnh tốc độ, chỉnh lệch phụ đề từng 0,1 giây.
- **Màu ngữ pháp**: xanh là chủ ngữ, hồng là động từ, vàng là cụm cố định, trợ từ màu xám, gạch chấm ở chỗ app chưa chắc.
- **Tra từ**: dạng từ điển, cách đọc, romaji, âm Hán Việt từng chữ, nghĩa tiếng Anh từ JMdict. Bạn tự ghi nghĩa tiếng Việt rồi lưu.
- **Sửa một lần là giữ**: sửa cách đọc hoặc câu dịch tiếng Việt, bản sửa của bạn luôn được ưu tiên.
- **Ôn tập**: mặt trước là câu gốc, nghe lại đoạn video, rồi chấm Lại / Khó / Được / Dễ.
- **Thư viện, sao lưu, giao diện sáng và tối.**

| | |
|---|---|
| ![Ôn tập](docs/images/review.png) | ![Trang chủ](docs/images/home.png) |
| ![Chế độ tối](docs/images/study-dark.png) | ![Lần mở đầu](docs/images/welcome.png) |

*Ảnh chụp dùng dữ liệu mẫu.*

## Cài đặt

Tải `Fukikae_x.y.z_x64_en-US.msi` hoặc `Fukikae_x.y.z_x64-setup.exe` ở [Releases](https://github.com/thuo-huynh/fukikae/releases/latest). Đã kèm sẵn ffmpeg và từ điển, không cần cài thêm gì.

> Bộ cài chưa được ký số, Windows SmartScreen có thể cảnh báo. Chọn **More info → Run anyway**.

File hỗ trợ: video `.mp4 .mkv .webm .mov`, phụ đề `.srt .ass .ssa .vtt`. Phụ đề nằm sẵn trong file `.mkv` cũng đọc được. Video mã HEVC chưa phát được.

## Sắp có

- M2: link YouTube kèm phụ đề có sẵn.
- M3: tự tạo phụ đề bằng Whisper, dịch máy Nhật sang Việt offline, giọng đọc VOICEVOX.
- M4: Shadowing có ghi âm, nghe chép, PDF và văn bản dán vào.

## Tự build

Xem phần *Build from source* trong [README.md](README.md).

## Giấy phép

Fukikae là phần mềm **mở mã nguồn để xem** theo giấy phép [PolyForm Noncommercial 1.0.0](LICENSE.md): bạn được dùng, sửa và chia sẻ cho mọi mục đích phi thương mại (tự học, nghiên cứu, dự án cá nhân, tổ chức phi lợi nhuận). Không được dùng cho mục đích thương mại. Dữ liệu đi kèm (JMdict, Unihan, UniDic, FFmpeg, phông chữ) giữ giấy phép riêng của chúng.
