import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { goiApi, taiBlob } from '../../api/client'
import { HopThoai, TheNoiDung, useThongBao, useXacNhan } from '../../components/ui'
import { dinhDangNgayGio } from '../../utils/dinhDang'
import ChonTaiXe from './ChonTaiXe'
import ChupGiayTo from './ChupGiayTo'
import XemAnhLon from './XemAnhLon'
import './tai-xe.css'

/**
 * KHO GIAY TO DA QUET (01/12/2026) — /admin/giay-to
 * Moi to giay chup o man "Lap ho so bang camera" (phieu thong tin, 2 mat the CCCD, GPLX, van ban / chu viet tay, giay khac)
 * va giay chup o day / o trang ho so tai xe (giay tai xe dua, giay di kem container / xe):
 * loc theo loai / ho so (?maTX=), tim trong tieu de + chu doc duoc + so container + bien so, xem anh + chu + cac truong AI
 * doc, sua chu (AI chep sai), so container, bien so, gan / bo gan ho so tai xe, xoa.
 * Du lieu ca nhan: chi Admin / Nhan vien (API kiem quyen).
 */
export const LOAI_GIAY = [
  ['phieu', 'Phiếu thông tin', 'bi-file-earmark-person'],
  ['cccd_mat_truoc', 'CCCD mặt trước', 'bi-person-vcard'],
  ['cccd_mat_sau', 'CCCD mặt sau', 'bi-person-vcard-fill'],
  ['gplx', 'Giấy phép lái xe', 'bi-card-heading'],
  ['van_ban', 'Văn bản / viết tay', 'bi-pencil'],
  ['khac', 'Giấy tờ khác', 'bi-question-square'],
]
export const ICON = Object.fromEntries(LOAI_GIAY.map(([m, , i]) => [m, i]))
const TEN_TRUONG = {
  hoTen: 'Họ tên',
  soCCCD: 'Số CCCD',
  ngaySinh: 'Ngày sinh',
  gioiTinh: 'Giới tính',
  ngayCapCCCD: 'Ngày cấp CCCD',
  diaChi: 'Địa chỉ',
  dienThoai: 'Điện thoại',
  soGPLX: 'Số GPLX',
  hangGPLX: 'Hạng GPLX',
  hanGPLX: 'GPLX hạn đến',
  bienSo: 'Biển số',
  soContainer: 'Số container',
  congTy: 'Công ty',
  ghiChu: 'Ghi chú',
}
const ngayVN = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v.split('-').reverse().join('/') : v)

function docNoiDung(s) {
  try {
    return s ? JSON.parse(s) : null
  } catch {
    return null
  }
}

export function AnhGiayTo({ maGT, xem }) {
  const [url, setUrl] = useState(null)
  const [loi, setLoi] = useState(false)
  useEffect(() => {
    let huy = false
    let tam = null
    taiBlob('/api/giay-to-quet/' + maGT + '/anh')
      .then((b) => {
        tam = URL.createObjectURL(b)
        if (huy) URL.revokeObjectURL(tam)
        else setUrl(tam)
      })
      .catch(() => !huy && setLoi(true))
    return () => {
      huy = true
      if (tam) URL.revokeObjectURL(tam)
    }
  }, [maGT])
  if (loi) return <div className="tx-anh-trong"><i className="bi bi-image-alt" /></div>
  if (!url) return <div className="tx-anh-trong tx-anh-cho" aria-label="Đang tải ảnh" />
  return (
    <button type="button" className="tx-nut-anh d-block w-100" title="Xem ảnh lớn" onClick={() => xem(url)}>
      <img className="tx-anh-phieu" src={url} alt="Ảnh giấy tờ đã quét" />
    </button>
  )
}

export default function KhoGiayTo() {
  const bao = useThongBao()
  const xacNhan = useXacNhan()
  const [loai, setLoai] = useState('')
  const [tim, setTim] = useState('')
  const [tuKhoa, setTuKhoa] = useState('')
  const [trang, setTrang] = useState(1)
  const [kq, setKq] = useState(null)
  const [dangTai, setDangTai] = useState(false)
  const [chon, setChon] = useState(null) // chi tiet dang mo
  const [sua, setSua] = useState({ tieuDe: '', vanBan: '', soCont: '', bienSo: '' })
  const [txSua, setTxSua] = useState(null) // ho so gan voi giay dang sua
  const [dangLuu, setDangLuu] = useState(false)
  const [xemAnh, setXemAnh] = useState(null)
  const [moChup, setMoChup] = useState(false)
  const [thamSo, setThamSo] = useSearchParams()
  const maTXLoc = /^\d+$/.test(thamSo.get('maTX') || '') ? thamSo.get('maTX') : null

  const taiDs = useCallback(async () => {
    setDangTai(true)
    try {
      const q = new URLSearchParams({ trang: String(trang) })
      if (loai) q.set('loai', loai)
      if (tuKhoa) q.set('q', tuKhoa)
      if (maTXLoc) q.set('maTX', maTXLoc)
      setKq(await goiApi('/api/giay-to-quet?' + q))
    } catch (e) {
      bao.loi(e.message || 'Không tải được kho giấy tờ.')
    } finally {
      setDangTai(false)
    }
  }, [loai, tuKhoa, trang, maTXLoc, bao])

  useEffect(() => {
    taiDs()
  }, [taiDs])

  async function mo(maGT) {
    try {
      const g = await goiApi('/api/giay-to-quet/' + maGT)
      setChon(g)
      setSua({ tieuDe: g.tieuDe || '', vanBan: g.vanBan || '', soCont: g.soCont || '', bienSo: g.bienSo || '' })
      setTxSua(g.maTX ? { maTX: g.maTX, hoTen: g.tenTaiXe } : null)
    } catch (e) {
      bao.loi(e.message || 'Không mở được giấy tờ.')
    }
  }

  async function luuSua() {
    setDangLuu(true)
    try {
      await goiApi('/api/giay-to-quet/' + chon.maGT, {
        method: 'PUT',
        body: { tieuDe: sua.tieuDe, vanBan: sua.vanBan, maTX: txSua?.maTX ?? null, soCont: sua.soCont, bienSo: sua.bienSo },
      })
      bao.thanhCong('Đã lưu thay đổi.')
      setChon(null)
      taiDs()
    } catch (e) {
      bao.loi(e.message || 'Lưu thất bại.')
    } finally {
      setDangLuu(false)
    }
  }

  async function xoa() {
    const dongY = await xacNhan({
      tieuDe: 'Xóa giấy tờ?',
      noiDung: `Xóa ${chon.tenLoai.toLowerCase()} #${chon.maGT} khỏi kho giấy tờ. Ảnh và chữ đọc được sẽ mất, không hoàn tác được.`,
      nutDongY: 'Xóa',
      mau: 'danger',
    })
    if (!dongY) return
    try {
      await goiApi('/api/giay-to-quet/' + chon.maGT, { method: 'DELETE' })
      bao.thanhCong('Đã xóa giấy tờ.')
      setChon(null)
      taiDs()
    } catch (e) {
      bao.loi(e.message || 'Xóa thất bại.')
    }
  }

  const dem = kq?.demTheoLoai || {}
  const tong = Object.values(dem).reduce((a, b) => a + b, 0)
  const nd = docNoiDung(chon?.noiDung)
  const truong = nd?.truong ? Object.entries(nd.truong).filter(([, v]) => v) : []

  return (
    <div className="tx-kho-giay-to">
      <XemAnhLon src={xemAnh} alt="Ảnh giấy tờ đã quét" dong={() => setXemAnh(null)} />
      <TheNoiDung
        tieuDe="Kho giấy tờ đã quét"
        icon="bi-folder2-open"
        phai={
          <button type="button" className={'btn btn-sm ' + (moChup ? 'btn-outline-secondary' : 'btn-primary')} onClick={() => setMoChup((m) => !m)}>
            <i className={'bi me-1 ' + (moChup ? 'bi-x-lg' : 'bi-camera')} />
            {moChup ? 'Đóng khung chụp' : 'Chụp giấy tờ mới'}
          </button>
        }
      >
        {moChup && (
          <div className="tx-khung-chup-giay mb-3">
            <ChupGiayTo choChonTaiXe khiLuu={taiDs} />
          </div>
        )}
        <p className="small text-body-secondary">
          Mọi tờ giấy chụp ở màn <Link to="/admin/taixe/camera">Lập hồ sơ bằng camera</Link>, ở trang hồ sơ tài xế hoặc bằng nút “Chụp
          giấy tờ mới”: phiếu thông tin, hai mặt thẻ CCCD, giấy phép lái xe, giấy tài xế đưa, giấy đi kèm container / xe, chữ viết tay.
          Bấm một dòng để xem ảnh, chữ AI đọc được, sửa lại nếu AI chép sai hoặc gắn vào hồ sơ tài xế.
        </p>
        {maTXLoc && (
          <div className="alert alert-info small py-2 d-flex align-items-center gap-2">
            <span className="me-auto">
              Đang xem giấy tờ của hồ sơ{' '}
              <Link to={'/admin/taixe/' + maTXLoc}>{kq?.ds?.[0]?.tenTaiXe || '#' + maTXLoc}</Link>
            </span>
            <button
              type="button"
              className="btn btn-sm btn-outline-secondary"
              onClick={() => {
                setThamSo({})
                setTrang(1)
              }}
            >
              Xem cả kho
            </button>
          </div>
        )}
        <div className="d-flex flex-wrap gap-2 mb-3" role="group" aria-label="Lọc theo loại giấy tờ">
          <button type="button" className={'btn btn-sm ' + (loai === '' ? 'btn-primary' : 'btn-outline-secondary')} onClick={() => { setLoai(''); setTrang(1) }}>
            Tất cả <span className="badge text-bg-light ms-1">{tong}</span>
          </button>
          {LOAI_GIAY.map(([m, ten, icon]) => (
            <button key={m} type="button" className={'btn btn-sm ' + (loai === m ? 'btn-primary' : 'btn-outline-secondary')} onClick={() => { setLoai(m); setTrang(1) }}>
              <i className={'bi me-1 ' + icon} />
              {ten} <span className="badge text-bg-light ms-1">{dem[m] || 0}</span>
            </button>
          ))}
        </div>
        <form
          className="d-flex gap-2 mb-3"
          onSubmit={(e) => {
            e.preventDefault()
            setTuKhoa(tim.trim())
            setTrang(1)
          }}
        >
          <input className="form-control form-control-sm" placeholder="Tìm theo họ tên, chữ trên giấy, số container, biển số…" value={tim} onChange={(e) => setTim(e.target.value)} aria-label="Tìm giấy tờ" />
          <button className="btn btn-sm btn-outline-primary text-nowrap" type="submit">
            <i className="bi bi-search me-1" />
            Tìm
          </button>
        </form>
        {dangTai && !kq ? (
          <div className="text-body-secondary small">Đang tải…</div>
        ) : kq?.ds?.length ? (
          <div className="table-responsive">
            <table className="table table-sm table-hover align-middle">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Loại</th>
                  <th>Tiêu đề / chữ đọc được</th>
                  <th>Container / xe</th>
                  <th>Hồ sơ</th>
                  <th>Lưu lúc</th>
                </tr>
              </thead>
              <tbody>
                {kq.ds.map((g) => (
                  <tr key={g.maGT} role="button" tabIndex={0} onClick={() => mo(g.maGT)} onKeyDown={(e) => e.key === 'Enter' && mo(g.maGT)}>
                    <td className="text-body-secondary">{g.maGT}</td>
                    <td className="text-nowrap">
                      <i className={'bi me-1 ' + (ICON[g.loai] || 'bi-file-earmark')} />
                      {g.tenLoai}
                    </td>
                    <td>
                      <div className="fw-semibold">{g.tieuDe || '—'}</div>
                      {g.vanBan && <div className="small text-body-secondary text-truncate" style={{ maxWidth: 520 }}>{g.vanBan}</div>}
                    </td>
                    <td className="small text-nowrap">
                      {g.soCont && <div className="cs-ma fw-semibold">{g.soCont}</div>}
                      {g.bienSo && <div className="cs-ma">{g.bienSo}</div>}
                      {!g.soCont && !g.bienSo && <span className="text-body-secondary">—</span>}
                    </td>
                    <td>
                      {g.maTX ? (
                        <Link to={'/admin/taixe/' + g.maTX} onClick={(e) => e.stopPropagation()}>
                          {g.tenTaiXe || '#' + g.maTX}
                        </Link>
                      ) : (
                        <span className="text-body-secondary small">Lưu riêng</span>
                      )}
                    </td>
                    <td className="small text-nowrap">
                      {dinhDangNgayGio(g.ngayTao)}
                      <div className="text-body-secondary">{g.nguoiTao}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="alert alert-secondary small">Chưa có giấy tờ nào{loai || tuKhoa || maTXLoc ? ' khớp bộ lọc' : ''}.</div>
        )}
        {kq && kq.soTrang > 1 && (
          <div className="d-flex align-items-center gap-2">
            <button type="button" className="btn btn-sm btn-outline-secondary" disabled={trang <= 1} onClick={() => setTrang((t) => t - 1)}>
              Trang trước
            </button>
            <span className="small">
              Trang {kq.trang} / {kq.soTrang} · {kq.tong} giấy tờ
            </span>
            <button type="button" className="btn btn-sm btn-outline-secondary" disabled={trang >= kq.soTrang} onClick={() => setTrang((t) => t + 1)}>
              Trang sau
            </button>
          </div>
        )}
      </TheNoiDung>

      <HopThoai
        mo={!!chon}
        dong={() => setChon(null)}
        tieuDe={chon ? `${chon.tenLoai} #${chon.maGT}` : ''}
        icon={chon ? ICON[chon.loai] : undefined}
        kichThuoc="lg"
        khoaDong={dangLuu}
        chan={
          chon && (
            <>
              <button type="button" className="btn btn-outline-danger me-auto" onClick={xoa} disabled={dangLuu}>
                <i className="bi bi-trash me-1" />
                Xóa
              </button>
              <button type="button" className="btn btn-light" onClick={() => setChon(null)} disabled={dangLuu}>
                Đóng
              </button>
              <button type="button" className="btn btn-primary" onClick={luuSua} disabled={dangLuu}>
                {dangLuu ? <span className="spinner-border spinner-border-sm me-1" /> : <i className="bi bi-save me-1" />}
                Lưu thay đổi
              </button>
            </>
          )
        }
      >
        {chon && (
          <div className="row g-3">
            <div className="col-md-5">
              <AnhGiayTo maGT={chon.maGT} xem={setXemAnh} />
              <div className="small text-body-secondary mt-2">
                Lưu lúc {dinhDangNgayGio(chon.ngayTao)} bởi {chon.nguoiTao || '—'}
                {nd?.moHinh && <> · đọc bằng {nd.moHinh}</>}
                {chon.maTX && (
                  <>
                    {' '}
                    · hồ sơ <Link to={'/admin/taixe/' + chon.maTX}>{chon.tenTaiXe || '#' + chon.maTX}</Link>
                  </>
                )}
              </div>
            </div>
            <div className="col-md-7">
              <label className="form-label small mb-1" htmlFor="gt-tieu-de">
                Tiêu đề
              </label>
              <input id="gt-tieu-de" className="form-control form-control-sm mb-2" maxLength={150} value={sua.tieuDe} onChange={(e) => setSua((s) => ({ ...s, tieuDe: e.target.value }))} />
              <label className="form-label small mb-1" htmlFor="gt-van-ban">
                Chữ đọc được {chon.loai === 'van_ban' ? '(AI chép nguyên văn — sửa nếu sai)' : ''}
              </label>
              <textarea id="gt-van-ban" className="form-control form-control-sm mb-2" rows={chon.loai === 'van_ban' ? 6 : 3} value={sua.vanBan} onChange={(e) => setSua((s) => ({ ...s, vanBan: e.target.value }))} />
              <div className="row g-2 mb-2">
                <div className="col-6">
                  <label className="form-label small mb-1" htmlFor="gt-cont">
                    Số container đi kèm
                  </label>
                  <input id="gt-cont" className="form-control form-control-sm text-uppercase" maxLength={15} placeholder="VD MSCU2201417" value={sua.soCont} onChange={(e) => setSua((s) => ({ ...s, soCont: e.target.value }))} />
                </div>
                <div className="col-6">
                  <label className="form-label small mb-1" htmlFor="gt-bien">
                    Biển số xe
                  </label>
                  <input id="gt-bien" className="form-control form-control-sm text-uppercase" maxLength={20} placeholder="VD 51C-638.72" value={sua.bienSo} onChange={(e) => setSua((s) => ({ ...s, bienSo: e.target.value }))} />
                </div>
              </div>
              <div className="mb-2">
                <ChonTaiXe taiXe={txSua} datTaiXe={setTxSua} ghiChu={null} />
              </div>
              {truong.length > 0 && (
                <table className="table table-sm small mb-2">
                  <tbody>
                    {truong.map(([k, v]) => (
                      <tr key={k}>
                        <th className="fw-normal text-body-secondary" style={{ width: '38%' }}>
                          {TEN_TRUONG[k] || k}
                        </th>
                        <td>{ngayVN(String(v))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {nd?.canhBao?.length > 0 && (
                <div className="alert alert-warning small py-2 mb-0">
                  {nd.canhBao.map((c) => (
                    <div key={c}>{c}</div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </HopThoai>
    </div>
  )
}
