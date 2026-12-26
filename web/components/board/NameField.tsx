export const NameField = ({ name }: { name: string | null }) => (
  <label className="field-row">
    Tên của bạn (không bắt buộc)
    <input className="field short" name="name" maxLength={30} defaultValue={name ?? ""} placeholder="Để trống là ẩn danh" autoComplete="nickname" />
  </label>
);
