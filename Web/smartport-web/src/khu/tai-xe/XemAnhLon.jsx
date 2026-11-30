import { useEffect } from 'react'
import { createPortal } from 'react-dom'

/**
 * Xem anh lon ngay trong trang (thay link target=_blank toi data: URL — Chrome / Edge chan mo tab moi bang data: URL).
 * Bam nen toi, nut dong hoac phim Esc de dong. Ve qua portal vao <body>: khung trang co transform (hieu ung chuyen
 * trang) lam position: fixed bi giam trong vung noi dung.
 */
export default function XemAnhLon({ src, alt, dong }) {
  useEffect(() => {
    if (!src) return
    const phim = (e) => e.key === 'Escape' && dong()
    window.addEventListener('keydown', phim)
    return () => window.removeEventListener('keydown', phim)
  }, [src, dong])
  if (!src) return null
  return createPortal(
    <div className="tx-xem-anh" role="dialog" aria-modal="true" aria-label={alt} onClick={dong}>
      <img src={src} alt={alt} onClick={(e) => e.stopPropagation()} />
      <button type="button" className="btn btn-light tx-xem-anh-dong" onClick={dong} aria-label="Đóng" autoFocus>
        <i className="bi bi-x-lg" />
      </button>
    </div>,
    document.body,
  )
}
