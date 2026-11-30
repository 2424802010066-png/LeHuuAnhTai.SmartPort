import { useState } from 'react'
import { goiApi } from '../../api/client'

/**
 * Chon ho so tai xe de gan giay to (01/12/2026) — dung o khung chup giay to (trang Kho giay to) va hop sua giay to.
 * taiXe: { maTX, hoTen, soGiayTo } dang chon (null = chua gan); goiY: ho so he thong doan tu so CCCD / bien so tren giay.
 */
export default function ChonTaiXe({ taiXe, datTaiXe, goiY, ghiChu = 'Không chọn thì giấy được lưu riêng trong kho (gắn hồ sơ sau cũng được).' }) {
  const [tim, setTim] = useState('')
  const [ds, setDs] = useState(null)
  const [dangTim, setDangTim] = useState(false)
  const [loi, setLoi] = useState(null)

  async function timTaiXe() {
    const q = tim.trim()
    if (!q) return
    setDangTim(true)
    try {
      const d = await goiApi('/api/ho-so-tai-xe?coTrang=6&q=' + encodeURIComponent(q))
      setDs(d?.danhSach?.items || [])
      setLoi(null)
    } catch (e) {
      setLoi(e.message || 'Không tìm được hồ sơ tài xế.')
    } finally {
      setDangTim(false)
    }
  }

  if (taiXe)
    return (
      <div className="small d-flex align-items-center gap-2">
        <i className="bi bi-person-check text-success" />
        <span>
          Gắn vào hồ sơ <b>{taiXe.hoTen || '#' + taiXe.maTX}</b>
          {taiXe.soGiayTo ? ' (' + taiXe.soGiayTo + ')' : ''}
        </span>
        <button type="button" className="btn btn-sm btn-link p-0 ms-auto" onClick={() => datTaiXe(null)}>
          Bỏ gắn
        </button>
      </div>
    )

  return (
    <div>
      {goiY && (
        <div className="alert alert-info small py-2 d-flex align-items-center gap-2">
          <span className="me-auto">
            Gợi ý: hồ sơ <b>{goiY.hoTen}</b> ({goiY.vi})
          </span>
          <button type="button" className="btn btn-sm btn-primary" onClick={() => datTaiXe(goiY)}>
            Gắn vào hồ sơ này
          </button>
        </div>
      )}
      <div className="d-flex gap-2">
        <input
          className="form-control form-control-sm"
          placeholder="Gắn hồ sơ tài xế: tìm họ tên, CCCD, biển số…"
          value={tim}
          onChange={(e) => setTim(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              timTaiXe()
            }
          }}
          aria-label="Tìm hồ sơ tài xế"
        />
        <button type="button" className="btn btn-sm btn-outline-primary text-nowrap" onClick={timTaiXe} disabled={dangTim}>
          {dangTim ? <span className="spinner-border spinner-border-sm" /> : 'Tìm'}
        </button>
      </div>
      {loi && <div className="small text-danger-emphasis mt-1">{loi}</div>}
      {ds && (
        <div className="list-group list-group-flush small mt-1">
          {ds.length === 0 && <div className="text-body-secondary">Không thấy hồ sơ nào.</div>}
          {ds.map((h) => (
            <button key={h.maTX} type="button" className="list-group-item list-group-item-action py-1" onClick={() => datTaiXe({ maTX: h.maTX, hoTen: h.hoTen, soGiayTo: h.soGiayTo })}>
              <b>{h.hoTen || '(chưa có tên)'}</b> · {h.soGiayTo}
              {h.bienSo ? ' · ' + h.bienSo : ''}
            </button>
          ))}
        </div>
      )}
      {ghiChu && <div className="small text-body-secondary mt-1">{ghiChu}</div>}
    </div>
  )
}
