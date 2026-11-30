/**
 * Cho tai du lieu: KHUNG XUONG (cac thanh xam co vet sang chay qua) thay cho dong chu tro troi — nguoi dung thay ngay
 * noi dung sap hien o dau. Dong chu `chu` van giu (nho, phia duoi) cho nguoi dung trinh doc man hinh va de biet dang cho gi.
 * Kieu o src/hieu-ung.css (.sp-dang-tai, .sp-xuong).
 */
export default function DangTai({ chu = 'Đang tải dữ liệu từ API…' }) {
  return (
    <div className="sp-dang-tai text-center text-muted py-4" role="status" aria-live="polite">
      <div className="sp-xuong" style={{ width: '34%' }} />
      <div className="sp-xuong" style={{ width: '88%' }} />
      <div className="sp-xuong" style={{ width: '72%' }} />
      <div className="sp-xuong" style={{ width: '80%' }} />
      <div className="sp-dang-tai-chu">
        <span className="spinner-border spinner-border-sm me-2" />
        {chu}
      </div>
    </div>
  )
}
