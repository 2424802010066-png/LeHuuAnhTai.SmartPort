import { useCallback, useEffect, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { duongDanAnh, goiApi, taiBlob } from '../../api/client'
import { useApi } from '../../api/useApi'
import { BaoLoi, DangTai, TheNoiDung, useXacNhan } from '../../components/ui'
import { useThaoTac } from '../../hooks/useThaoTac'
import { dinhDangNgay, dinhDangNgayGio, dinhDangSo } from '../../utils/dinhDang'
import GiayToTaiXe from './GiayToTaiXe'
import XemAnhLon from './XemAnhLon'
import './tai-xe.css'

/**
 * HO SO TAI XE (23/11/2026) — ly lich + giay to da chup:
 *   - giay to cua tai xe (01/12/2026): giay tai xe dua / giay di kem container, chup bang camera ngay tai trang nay
 *   - anh to phieu thong tin (da lam phang) + cac truong AI doc duoc
 *   - anh bien so, anh ma container chup tu camera luc lap ho so
 *   - can xe: khoi luong nhap / lay tu phieu can + cac phieu can cua tram can theo bien so / container
 *   - luot xe ra vao cong gan nhat (anh xe tu camera cong)
 * Du lieu ca nhan -> chi Quan tri / Nhan vien xem duoc (API kiem tra quyen).
 */
const TEN_LOAI = { PhieuThongTin: 'Phiếu thông tin', BienSo: 'Biển số', Container: 'Mã container', CanXe: 'Cân xe' }

function docNoiDung(s) {
  try {
    return s ? JSON.parse(s) : null
  } catch {
    return null
  }
}

/** Anh tai lieu: danh sach ho so KHONG kem anh (moi anh ~1-2 MB) -> tai tung anh bang fetch co token roi tao URL tam */
function AnhTaiLieu({ maTL, alt, lop, xem }) {
  const [url, setUrl] = useState(null)
  const [loi, setLoi] = useState(false)
  useEffect(() => {
    let huy = false
    let tam = null
    taiBlob('/api/ho-so-tai-xe/tai-lieu/' + maTL + '/anh')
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
  }, [maTL])
  if (loi) return <div className={'tx-anh-trong ' + (lop || '')}><i className="bi bi-image-alt" /></div>
  if (!url) return <div className={'tx-anh-trong tx-anh-cho ' + (lop || '')} aria-label="Đang tải ảnh" />
  return (
    <button type="button" className="tx-nut-anh d-block w-100" title="Xem ảnh lớn" onClick={() => xem(url, alt)}>
      <img className={lop} src={url} alt={alt} />
    </button>
  )
}

function Dong({ nhan, children }) {
  return (
    <div className="tx-dong">
      <dt>{nhan}</dt>
      <dd>{children ?? <span className="text-body-secondary">—</span>}</dd>
    </div>
  )
}

export default function ChiTietTaiXe() {
  const { id } = useParams()
  // /admin/taixe/index (dia chi cu ban MVC) cung khop ':id' -> ve danh sach
  if (!/^\d+$/.test(id || '')) return <Navigate to="/admin/taixe" replace />
  return <HoSoTaiXe id={id} />
}

function HoSoTaiXe({ id }) {
  const hoSo = useApi('/api/ho-so-tai-xe/' + id)
  const tl = useApi('/api/ho-so-tai-xe/' + id + '/tai-lieu')
  const { chay, dangChay } = useThaoTac()
  const xacNhan = useXacNhan()
  const [xemAnh, setXemAnh] = useState(null)
  const xem = useCallback((src, alt) => setXemAnh({ src, alt }), [])
  const dongXem = useCallback(() => setXemAnh(null), [])

  if (hoSo.loi) return <BaoLoi loi={hoSo.loi} thuLai={hoSo.taiLai} />
  if (hoSo.dangTai && !hoSo.duLieu) return <DangTai />
  const t = hoSo.duLieu
  if (!t) return null
  const ds = tl.duLieu?.taiLieu || []
  const theoLoai = (l) => ds.filter((x) => x.loai === l)
  const phieu = theoLoai('PhieuThongTin')
  const anhXe = ds.filter((x) => x.loai === 'BienSo' || x.loai === 'Container')
  const can = theoLoai('CanXe')
  const phieuCan = tl.duLieu?.phieuCan || []
  const luotXe = tl.duLieu?.luotXe || []

  async function xoa(x) {
    const ok = await xacNhan({
      tieuDe: 'Xóa tài liệu?',
      noiDung: `Xóa ${TEN_LOAI[x.loai] || x.loai}${x.giaTri ? ' ' + x.giaTri : ''} khỏi hồ sơ của ${t.hoTen || t.soGiayTo}.`,
      nutDongY: 'Xóa',
      mau: 'danger',
    })
    if (ok && (await chay(() => goiApi('/api/ho-so-tai-xe/tai-lieu/' + x.maTL, { method: 'DELETE' })))) tl.taiLai({ im: true })
  }

  const nutXoa = (x) => (
    <button type="button" className="btn btn-sm btn-outline-danger" disabled={dangChay} onClick={() => xoa(x)} aria-label="Xóa tài liệu" title="Xóa">
      <i className="bi bi-trash" />
    </button>
  )

  return (
    <div className="tx-ho-so">
      <XemAnhLon src={xemAnh?.src} alt={xemAnh?.alt} dong={dongXem} />
      <div className="d-flex flex-wrap align-items-center gap-2 mb-3">
        <Link to="/admin/taixe" className="btn btn-sm btn-outline-secondary">
          <i className="bi bi-arrow-left me-1" />
          Danh sách
        </Link>
        <h2 className="h4 mb-0 me-auto">{t.hoTen || t.soGiayTo}</h2>
        <Link className="btn btn-sm btn-primary" to={'/admin/taixe/camera?maTX=' + t.maTX}>
          <i className="bi bi-camera-video me-1" />
          Bổ sung bằng camera
        </Link>
        <Link className="btn btn-sm btn-outline-primary" to={'/admin/taixe/quet?maTX=' + t.maTX}>
          <i className="bi bi-qr-code-scan me-1" />
          Quét CCCD / GPLX
        </Link>
      </div>

      <div className="row g-3">
        <div className="col-12 col-lg-5">
          <TheNoiDung tieuDe="Lý lịch tài xế" icon="bi-person-vcard">
            <dl className="tx-ly-lich mb-0">
              <Dong nhan="Họ và tên">{t.hoTen}</Dong>
              <Dong nhan={t.loaiGiayTo || 'Số giấy tờ'}>{t.soGiayTo}</Dong>
              <Dong nhan="Ngày sinh">{t.ngaySinh ? dinhDangNgay(t.ngaySinh) + (t.tuoi != null ? ` (${t.tuoi} tuổi)` : '') : null}</Dong>
              <Dong nhan="Giới tính">{t.gioiTinh}</Dong>
              <Dong nhan="Ngày cấp CCCD">{t.ngayCapCCCD ? dinhDangNgay(t.ngayCapCCCD) : null}</Dong>
              <Dong nhan="Địa chỉ">{t.diaChi}</Dong>
              <Dong nhan="Điện thoại">{t.dienThoai}</Dong>
              <Dong nhan="Bằng lái">
                {t.soGPLX || t.hangGPLX || t.hanGPLX ? (
                  <>
                    {t.soGPLX || '—'}
                    {t.hangGPLX && <> · hạng <b>{t.hangGPLX}</b></>}
                    {t.hanGPLX && (
                      <div className={t.gplxHetHan ? 'text-danger-emphasis fw-bold' : t.gplxSapHetHan ? 'text-warning-emphasis fw-bold' : 'small'}>
                        {t.gplxHetHan ? 'Hết hạn ' : t.gplxSapHetHan ? 'Sắp hết hạn ' : 'Hạn '}
                        {dinhDangNgay(t.hanGPLX)}
                      </div>
                    )}
                  </>
                ) : null}
              </Dong>
              <Dong nhan="Biển số xe">
                {t.bienSo ? (
                  <Link className="sp-bien-so text-decoration-none" to={'/admin/gate/hosoxe?bienSo=' + encodeURIComponent(t.bienSo)}>
                    {t.bienSo}
                  </Link>
                ) : null}
              </Dong>
              <Dong nhan="Ra vào cổng">
                {t.soLanVao} lượt{t.lanVaoCuoi ? ', gần nhất ' + dinhDangNgayGio(t.lanVaoCuoi) : ''}
              </Dong>
              <Dong nhan="Ghi chú">{t.ghiChu}</Dong>
              <Dong nhan="Lập hồ sơ">{dinhDangNgayGio(t.ngayTao)}</Dong>
            </dl>
          </TheNoiDung>

          <TheNoiDung tieuDe="Cân xe" icon="bi-speedometer" khongDem>
            {can.length === 0 && phieuCan.length === 0 ? (
              <p className="small text-body-secondary m-3">Chưa có khối lượng xe — thêm ở bước “Cân xe” khi lập hồ sơ bằng camera.</p>
            ) : (
              <div className="table-responsive">
                <table className="table table-sm align-middle mb-0 small tx-bang-can">
                  <thead>
                    <tr>
                      <th>Nguồn</th>
                      <th className="text-end">Toàn bộ (kg)</th>
                      <th className="text-end">Bì (kg)</th>
                      <th className="text-end">Hàng (kg)</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {can.map((x) => (
                      <tr key={'c' + x.maTL}>
                        <td className="small">
                          Hồ sơ{x.soPhieuCan ? ' · phiếu ' + x.soPhieuCan : ''}
                          <div className="text-body-secondary">{dinhDangNgayGio(x.ngayTao)}</div>
                        </td>
                        <td className="text-end">{x.canTongKg == null ? '—' : dinhDangSo(x.canTongKg)}</td>
                        <td className="text-end">{x.canBiKg == null ? '—' : dinhDangSo(x.canBiKg)}</td>
                        <td className="text-end fw-semibold">{x.canHangKg == null ? '—' : dinhDangSo(x.canHangKg)}</td>
                        <td className="text-end">{nutXoa(x)}</td>
                      </tr>
                    ))}
                    {phieuCan.map((p) => (
                      <tr key={'p' + p.maPC}>
                        <td className="small">
                          Trạm cân · {p.soPhieu}
                          <div className="text-body-secondary">
                            {p.bienSoXe}
                            {p.soCont ? ' / ' + p.soCont : ''} · {dinhDangNgayGio(p.luc2 || p.luc1)}
                          </div>
                        </td>
                        <td className="text-end">{dinhDangSo(Math.max(p.canLan1, p.canLan2 ?? 0))}</td>
                        <td className="text-end">{p.canLan2 == null ? '—' : dinhDangSo(Math.min(p.canLan1, p.canLan2))}</td>
                        <td className="text-end fw-semibold">{p.khoiLuongHang == null ? '—' : dinhDangSo(p.khoiLuongHang)}</td>
                        <td />
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </TheNoiDung>
        </div>

        <div className="col-12 col-lg-7">
          {tl.loi && <BaoLoi loi={tl.loi} thuLai={tl.taiLai} />}

          <GiayToTaiXe taiXe={t} xem={xem} />

          <TheNoiDung tieuDe="Phiếu thông tin đã chụp" icon="bi-file-earmark-person">
            {phieu.length === 0 ? (
              <p className="small text-body-secondary mb-0">
                Chưa có. Bấm “Bổ sung bằng camera” rồi đưa tờ phiếu thông tin vào khung hình — hệ thống tự chụp và đọc.
              </p>
            ) : (
              phieu.map((x) => {
                const nd = docNoiDung(x.noiDung)
                return (
                  <div className="tx-phieu" key={x.maTL}>
                    <AnhTaiLieu maTL={x.maTL} lop="tx-anh-phieu" alt={'Phiếu thông tin chụp ' + dinhDangNgayGio(x.ngayTao)} xem={xem} />
                    <div className="small text-body-secondary d-flex align-items-center gap-2 mt-1">
                      <span className="me-auto">
                        Chụp {dinhDangNgayGio(x.ngayTao)}
                        {x.nguoiTao ? ' bởi ' + x.nguoiTao : ''}
                        {nd?.moHinh ? ' · đọc bằng ' + nd.moHinh : ''}
                      </span>
                      {nutXoa(x)}
                    </div>
                    {nd?.canhBao?.length > 0 && <div className="small text-warning-emphasis mt-1">{nd.canhBao.join(' · ')}</div>}
                  </div>
                )
              })
            )}
          </TheNoiDung>

          <TheNoiDung tieuDe="Ảnh biển số và mã container" icon="bi-images">
            {anhXe.length === 0 ? (
              <p className="small text-body-secondary mb-0">Chưa có ảnh — các bước “Biển số xe” và “Mã container” khi lập hồ sơ bằng camera sẽ tự chụp.</p>
            ) : (
              <div className="tx-luoi-anh">
                {anhXe.map((x) => (
                  <figure key={x.maTL} className="tx-o-anh">
                    <AnhTaiLieu maTL={x.maTL} alt={(TEN_LOAI[x.loai] || x.loai) + ' ' + (x.giaTri || '')} xem={xem} />
                    <figcaption>
                      <span className="badge text-bg-secondary me-1">{TEN_LOAI[x.loai]}</span>
                      <b className="cs-ma">{x.giaTri}</b>
                      <span className="ms-auto">{nutXoa(x)}</span>
                    </figcaption>
                  </figure>
                ))}
              </div>
            )}
          </TheNoiDung>

          <TheNoiDung tieuDe="Lượt xe ra vào gần nhất" icon="bi-sign-turn-right">
            {luotXe.length === 0 ? (
              <p className="small text-body-secondary mb-0">Chưa có lượt xe nào của tài xế / biển số này.</p>
            ) : (
              <div className="tx-luoi-anh">
                {luotXe.map((l) => (
                  <figure key={l.maXV} className="tx-o-anh">
                    {l.anhXe ? <img src={duongDanAnh(l.anhXe)} alt={'Xe ' + l.bienSo} loading="lazy" /> : <div className="tx-anh-trong"><i className="bi bi-truck" /></div>}
                    <figcaption>
                      <b className="cs-ma">{l.bienSo}</b>
                      {l.soCont && <span className="ms-1 small">{l.soCont}</span>}
                      <span className="ms-auto small text-body-secondary">{dinhDangNgayGio(l.thoiGian)}</span>
                    </figcaption>
                  </figure>
                ))}
              </div>
            )}
          </TheNoiDung>
        </div>
      </div>
    </div>
  )
}
