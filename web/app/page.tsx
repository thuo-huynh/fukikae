import Image, { type StaticImageData } from "next/image";
import dictation from "../../docs/images/dictation.jpg";
import review from "../../docs/images/review.jpg";
import shadowing from "../../docs/images/shadowing.jpg";
import { DownloadButton } from "../components/DownloadButton";
import { FEEDBACK } from "../components/Frame";
import { Plus } from "../components/Icons";
import { ThemePicker } from "../components/ThemePicker";
import { TryLine } from "../components/TryLine";
import { latestRelease, RELEASES } from "../lib/release";

export const revalidate = 3600;

const Shot = ({ src, alt, sizes }: { src: StaticImageData; alt: string; sizes: string }) => <Image className="shot" src={src} alt={alt} sizes={sizes} quality={85} placeholder="blur" />;

const QUESTIONS: [string, string][] = [
  ["Torii có mất tiền không?", "Không. Bạn được dùng, sửa và chia sẻ Torii cho mọi mục đích phi thương mại. Mã nguồn mở để xem trên GitHub."],
  ["Có bản cho Mac hay điện thoại không?", "Chưa có. Torii hiện chỉ chạy trên Windows 10 và 11, 64-bit."],
  ["Bản dịch có đáng tin không?", "Bản dịch do máy làm nên có câu sai, và app luôn ghi rõ “Dịch máy” ở những câu đó. Bạn sửa câu nào thì app giữ bản sửa của bạn. Nếu video có sẵn phụ đề tiếng Việt, app dùng phụ đề đó."],
  ["Video không có phụ đề tiếng Nhật thì sao?", "App nghe phần âm thanh và tự viết phụ đề ngay trên máy bạn, rồi dịch sang tiếng Việt. Máy yếu sẽ phải chờ lâu hơn, và có thể chọn mô hình nhẹ hơn trong Cài đặt."],
  ["Có học được PDF không?", "Được, với PDF chữ ngang. PDF chữ dọc và PDF scan thành ảnh thì chưa, app sẽ báo khi gặp."],
];

export default async function Home() {
  const release = await latestRelease();
  return (
    <>
      <section className="hero wrap">
        <h1>Học tiếng Nhật từ chính những video và bài đọc bạn thích</h1>
        <div className="hero-side">
          <p className="lead">Dán link YouTube, mở video trên máy, một file PDF hay một đoạn văn. Torii tách từng câu, thêm furigana, tô màu ngữ pháp và dịch sang tiếng Việt.</p>
          <DownloadButton />
        </div>
      </section>
      <div className="wrap">
        <TryLine />
      </div>

      <section className="wrap part" id="hoc">
        <h2>Một video, học được nhiều cách</h2>
        <div className="modes">
          <figure>
            <Shot src={shadowing} alt="Màn hình Shadowing: video, nút ghi âm và danh sách câu song ngữ" sizes="(max-width: 900px) 100vw, 720px" />
            <figcaption>
              <h3>Nói theo</h3>
              <p>Video dừng sau mỗi câu để tới lượt bạn. Ghi âm rồi nghe giọng mình ngay cạnh câu gốc.</p>
            </figcaption>
          </figure>
          <figure>
            <Shot src={dictation} alt="Màn hình Luyện nghe: câu tiếng Nhật bị ẩn và ô để gõ lại" sizes="(max-width: 900px) 100vw, 480px" />
            <figcaption>
              <h3>Nghe rồi chép lại</h3>
              <p>Câu tiếng Nhật được ẩn đi. Gõ bằng kana, romaji hay kanji đều được, app chỉ ra chỗ đúng và chỗ sai.</p>
            </figcaption>
          </figure>
        </div>
      </section>

      <section className="wrap part review">
        <div>
          <h2>Từ đã lưu quay lại cùng câu bạn từng gặp</h2>
          <p>Lưu một từ là có một thẻ ôn. Mặt trước là đúng câu trong video đó, bấm một cái là nghe lại đoạn gốc. Lịch ôn tính theo FSRS, nên từ khó gặp thường hơn, từ dễ thưa dần.</p>
        </div>
        <Shot src={review} alt="Màn hình Ôn tập: câu gốc, nghĩa của từ và bốn nút Lại, Khó, Được, Dễ" sizes="(max-width: 900px) 100vw, 780px" />
      </section>

      <section className="wrap part">
        <h2>13 theme, bấm thử ngay trên trang này</h2>
        <p className="under">Trong app bạn còn đổi được màu nhấn, phông chữ, góc bo, cỡ chữ và tự tạo theme riêng.</p>
        <ThemePicker />
      </section>

      <section className="wrap part own">
        <h2>Mọi thứ nằm trên máy bạn</h2>
        <div>
          <p>Không cần tài khoản. Phụ đề, bản dịch và giọng đọc đều do máy bạn tạo ra, không gửi lên dịch vụ AI nào. Thư viện và từ đã lưu cũng ở lại trên máy.</p>
          <p>App chỉ cần mạng khi tải mô hình ở lần mở đầu và khi bạn học từ link YouTube.</p>
        </div>
      </section>

      <section className="wrap part" id="cai-dat">
        <h2>Trước khi cài</h2>
        <dl className="needs">
          <div>
            <dt>Máy tính</dt>
            <dd>Windows 10 hoặc 11, 64-bit, CPU có hỗ trợ AVX2.</dd>
          </div>
          <div>
            <dt>Lần mở đầu</dt>
            <dd>App tự tải khoảng 2,9 GB từ điển và mô hình. Tải dở thì lần sau tải tiếp, và bạn dùng được từng phần ngay khi phần đó xong.</dd>
          </div>
          <div>
            <dt>Windows cảnh báo</dt>
            <dd>
              Bộ cài chưa có chữ ký số nên SmartScreen có thể chặn. Chọn <b>More info</b>, rồi <b>Run anyway</b>.
            </dd>
          </div>
          <div>
            <dt>Bản khác</dt>
            <dd>
              {release?.msi && <a href={release.msi.url}>File .msi</a>}
              {release?.msi && release.portable && ", "}
              {release?.portable && <a href={release.portable.url}>bản portable, giải nén là chạy</a>}
              {(release?.msi || release?.portable) && ", hoặc "}
              <a href={RELEASES}>xem trên GitHub</a>.
            </dd>
          </div>
        </dl>
        <DownloadButton />
      </section>

      <section className="wrap part ask">
        <h2>Câu hỏi thường gặp</h2>
        <div>
          {QUESTIONS.map(([q, a]) => (
            <details key={q}>
              <summary>
                {q} <Plus />
              </summary>
              <p>{a}</p>
            </details>
          ))}
          <p className="muted">
            Còn điều gì chưa rõ, hoặc muốn app có thêm gì? <a href={FEEDBACK}>Góp ý cho Torii</a>.
          </p>
        </div>
      </section>
    </>
  );
}
