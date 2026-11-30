import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { goiApi } from '../../api/client'
import { TheNoiDung, useThongBao, useXacNhan } from '../../components/ui'
import { dinhDangNgayGio } from '../../utils/dinhDang'
import ChupGiayTo from './ChupGiayTo'
import { AnhGiayTo, ICON } from './KhoGiayTo'

/**
 * GIAY TO CUA TAI XE trong trang ho so (01/12/2026): moi to giay da gan vao ho so nay (bang GiayToQuet, MaTX) —
 * giay tai xe dua (giay to xe, phieu giao nhan, bien ban...), giay van phong chup kem container / xe, ca phieu thong
 * tin, 2 mat CCCD, GPLX luu tu man "Lap ho so bang camera". Nut "Chup giay to" mo camera ngay tai day, luu thang vao ho so.
 */
export default function GiayToTaiXe({ taiXe, xem }) {
  const bao = useThongBao()
  const xacNhan = useXacNhan()
  const [kq, setKq] = useState(null)
  const [loi, setLoi] = useState(null)
  const [moChup, setMoChup] = useState(false)

  const tai = useCallback(async () => {
    try {
      setKq(await goiApi('/api/giay-to-quet?maTX=' + taiXe.maTX))
      setLoi(null)
    } catch (e) {
      setLoi(e.message || 'Không tải được giấy tờ của tài xế.')
    }
  }, [taiXe.maTX])

  useEffect(() => {
    tai()
  }, [tai])

  async function xoa(g) {
    const ok = await xacNhan({
      tieuDe: 'Xóa giấy tờ?',
      noiDung: `Xóa ${g.tenLoai.toLowerCase()}${g.tieuDe ? ' “' + g.tieuDe + '”' : ''} khỏi hồ sơ của ${taiXe.hoTen || taiXe.soGiayTo}. Ảnh và chữ đọc được sẽ mất, không hoàn tác được.`,
      nutDongY: 'Xóa',
      mau: 'danger',
    })
    if (!ok) return
    try {
      await goiApi('/api/giay-to-quet/' + g.maGT, { method: 'DELETE' })
      bao.thanhCong('Đã xóa giấy tờ.')
      tai()
    } catch (e) {
      bao.loi(e.message || 'Xóa thất bại.')
    }
  }

  const ds = kq?.ds || []
  return (
    <TheNoiDung
      tieuDe={'Giấy tờ của tài xế' + (kq ? ` (${kq.tong})` : '')}
      icon="bi-folder2-open"
      phai={
        <button type="button" className={'btn btn-sm ' + (moChup ? 'btn-outline-secondary' : 'btn-primary')} onClick={() => setMoChup((m) => !m)}>
          <i className={'bi me-1 ' + (moChup ? 'bi-x-lg' : 'bi-camera')} />
          {moChup ? 'Đóng khung chụp' : 'Chụp giấy tờ'}
        </button>
      }
    >
      {moChup && (
        <div className="tx-khung-chup-giay mb-3">
          <ChupGiayTo hep maTX={taiXe.maTX} tenTaiXe={taiXe.hoTen || taiXe.soGiayTo} bienSoMacDinh={taiXe.bienSo || ''} khiLuu={tai} />
        </div>
      )}
      {loi && <div className="alert alert-danger small py-2">{loi}</div>}
      {kq && ds.length === 0 ? (
        <p className="small text-body-secondary mb-0">
          Chưa có giấy tờ nào. Khi tài xế đưa một tờ giấy (giấy tờ xe, phiếu giao nhận, biên bản, giấy đi kèm container…), bấm
          “Chụp giấy tờ” — AI đọc chữ, bạn kiểm tra rồi lưu thẳng vào hồ sơ này.
        </p>
      ) : (
        <div className="tx-luoi-anh">
          {ds.map((g) => (
            <figure key={g.maGT} className="tx-o-anh tx-o-giay">
              <AnhGiayTo maGT={g.maGT} xem={(url) => xem(url, g.tenLoai + (g.tieuDe ? ' – ' + g.tieuDe : ''))} />
              <figcaption className="d-block">
                <div className="d-flex align-items-center gap-1">
                  <span className="badge text-bg-info">
                    <i className={'bi me-1 ' + (ICON[g.loai] || 'bi-file-earmark')} />
                    {g.tenLoai}
                  </span>
                  <button type="button" className="btn btn-sm btn-outline-danger ms-auto" onClick={() => xoa(g)} aria-label="Xóa giấy tờ" title="Xóa">
                    <i className="bi bi-trash" />
                  </button>
                </div>
                {g.tieuDe && <div className="fw-semibold small mt-1 text-truncate" title={g.tieuDe}>{g.tieuDe}</div>}
                {(g.soCont || g.bienSo) && (
                  <div className="small mt-1">
                    {g.soCont && (
                      <span className="me-2">
                        <i className="bi bi-box-seam me-1" />
                        <b className="cs-ma">{g.soCont}</b>
                      </span>
                    )}
                    {g.bienSo && (
                      <span>
                        <i className="bi bi-truck me-1" />
                        <b className="cs-ma">{g.bienSo}</b>
                      </span>
                    )}
                  </div>
                )}
                <div className="small text-body-secondary mt-1">
                  {dinhDangNgayGio(g.ngayTao)}
                  {g.nguoiTao ? ' · ' + g.nguoiTao : ''}
                </div>
              </figcaption>
            </figure>
          ))}
        </div>
      )}
      {kq && kq.tong > ds.length && (
        <div className="small mt-2">
          Đang hiện {ds.length}/{kq.tong} giấy mới nhất —{' '}
          <Link to={'/admin/giay-to?maTX=' + taiXe.maTX}>xem tất cả trong Kho giấy tờ</Link>
        </div>
      )}
      {kq && ds.length > 0 && kq.tong <= ds.length && (
        <div className="small mt-2">
          <Link to={'/admin/giay-to?maTX=' + taiXe.maTX}>Mở trong Kho giấy tờ</Link> để sửa chữ AI đọc, số container, biển số.
        </div>
      )}
    </TheNoiDung>
  )
}
