import { useCallback, useEffect, useRef, useState } from 'react'
import { goiApi } from '../../api/client'
import { useThongBao } from '../../components/ui'
import { dinhDangBienSo } from '../../utils/dinhDang'
import { anhTuTep, cho, chupKhung, lechGoc, veTuGiac } from './camGiay'
import ChonTaiXe from './ChonTaiXe'

/**
 * CHUP GIAY TO BAT KY VA LUU VAO HO SO TAI XE (01/12/2026)
 * Tai xe dua 1 to giay (giay to xe, phieu giao hang, bien ban, giay gioi thieu...) hoac van phong chup giay di kem 1
 * container / xe -> camera tu chup khi giay dung yen (hoac "Chup ngay" / "Chon anh") -> mo hinh AI doc: loai giay, chu,
 * cac truong (ho ten, CCCD, bien so, so container...) -> nhan vien sua, gan ho so tai xe (+ so container, bien so) -> luu
 * vao Kho giay to (bang GiayToQuet, MaTX). Dung o trang ho so tai xe (maTX co san) va trang Kho giay to (chon tai xe,
 * goi y tu dong theo so CCCD / bien so doc duoc tren giay).
 */
const KHUNG_ON_DINH = 5
const LECH_TOI_DA = 0.02
const DO_NET_TOI_THIEU = 40
const LOAI_LUU = ['phieu', 'cccd_mat_truoc', 'cccd_mat_sau', 'gplx', 'van_ban', 'khac']
const MAU = { cho: 'text-body-secondary', chay: 'text-info-emphasis', ok: 'text-success-emphasis', loi: 'text-danger-emphasis' }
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
const FORM_RONG = { tieuDe: '', vanBan: '', soCont: '', bienSo: '' }

export default function ChupGiayTo({ maTX, tenTaiXe, bienSoMacDinh = '', soContMacDinh = '', khiLuu, choChonTaiXe = false, hep = false }) {
  const cot = hep ? 'col-12' : 'col-md-6' // hep: dat trong cot hep (trang ho so) -> camera tren, ket qua duoi
  const bao = useThongBao()
  const videoRef = useRef(null)
  const lopRef = useRef(null)
  const fileRef = useRef(null)
  const luongRef = useRef(null)
  const vongRef = useRef(0)
  const conRef = useRef(true)
  const [dangQuay, setDangQuay] = useState(false)
  const [dangDoc, setDangDoc] = useState(false)
  const [giay, setGiay] = useState(0)
  const [onDinh, setOnDinh] = useState(0)
  const [tt, setTt] = useState({ chu: '', mau: 'cho' })
  const [kq, setKq] = useState(null)
  const [form, setForm] = useState({ ...FORM_RONG, soCont: soContMacDinh, bienSo: bienSoMacDinh })
  const [taiXe, setTaiXe] = useState(null) // { maTX, hoTen, soGiayTo } khi chon o trang Kho giay to
  const [goiY, setGoiY] = useState(null) // ho so khop so CCCD / bien so doc duoc tren giay
  const [dangLuu, setDangLuu] = useState(false)

  const xoaLop = () => {
    const c = lopRef.current
    if (c) c.getContext('2d').clearRect(0, 0, c.width, c.height)
  }

  const tat = useCallback(() => {
    vongRef.current += 1
    luongRef.current?.getTracks().forEach((t) => t.stop())
    luongRef.current = null
    if (videoRef.current) videoRef.current.srcObject = null
    setDangQuay(false)
    setOnDinh(0)
    xoaLop()
  }, [])

  useEffect(() => {
    conRef.current = true
    return () => {
      conRef.current = false
      tat()
    }
  }, [tat])

  useEffect(() => {
    if (!dangDoc) return undefined
    const t0 = Date.now()
    setGiay(0)
    const id = setInterval(() => setGiay(Math.floor((Date.now() - t0) / 1000)), 500)
    return () => clearInterval(id)
  }, [dangDoc])

  /** tim ho so tai xe khop giay vua doc: so CCCD (chac nhat) -> so container (container trong ho so / luot xe qua cong) -> bien so */
  async function timGoiY(t) {
    if (maTX || !choChonTaiXe || !(t.soCCCD || t.soContainer || t.bienSo)) return
    try {
      const q = new URLSearchParams()
      if (t.soCCCD) q.set('soCCCD', t.soCCCD)
      if (t.soContainer) q.set('soCont', t.soContainer)
      if (t.bienSo) q.set('bienSo', dinhDangBienSo(t.bienSo))
      const d = await goiApi('/api/giay-to-quet/goi-y-tai-xe?' + q)
      if (d?.co) setGoiY({ maTX: d.maTX, hoTen: d.hoTen, soGiayTo: d.soGiayTo, vi: d.vi })
    } catch {
      // khong goi y duoc thi nhan vien tu chon
    }
  }

  async function doc(anh, goc) {
    setDangDoc(true)
    setGoiY(null)
    setTt({ chu: 'Đã chụp — AI đang đọc tờ giấy (vài giây)…', mau: 'chay' })
    try {
      // mat 'giay': chep nguyen van chu + tieu de -> ten loai giay + so container / bien so / CCCD rut tu chu (dich vu AI)
      const r = await goiApi('/api/ai-thi-giac/giay-to/doc', { method: 'POST', body: { anh, goc, mat: 'giay' } })
      if (r.loai === 'giay_trang') {
        setTt({ chu: 'Không có chữ trên giấy (giấy trắng) — đưa mặt có chữ vào camera.', mau: 'loi' })
        return false
      }
      setKq(r)
      const t = r.truong || {}
      const tomTat = Object.entries(t)
        .filter(([, v]) => v)
        .map(([k, v]) => (TEN_TRUONG[k] || k) + ': ' + (k === 'bienSo' ? dinhDangBienSo(v) : ngayVN(String(v))))
        .join('\n')
      const vanBan = r.vanBan || tomTat
      const ten = r.loai === 'van_ban' ? (r.vanBan || '').split('\n')[0] : r.tenLoai || ''
      setForm((f) => ({
        tieuDe: (t.hoTen && !ten.includes(t.hoTen) ? ten + ' – ' + t.hoTen : ten).slice(0, 150),
        vanBan,
        soCont: t.soContainer || f.soCont,
        bienSo: t.bienSo ? dinhDangBienSo(t.bienSo) : f.bienSo,
      }))
      timGoiY(t)
      setTt({ chu: `AI đọc xong trong ${(r.ms / 1000).toFixed(1)} giây — kiểm tra, sửa nếu cần rồi bấm “Lưu giấy tờ”.`, mau: 'ok' })
      return true
    } finally {
      setDangDoc(false)
    }
  }

  async function docRoiTiep(anh, goc) {
    let xong = false
    try {
      xong = await doc(anh, goc)
    } catch (e) {
      setTt({ chu: e.message || 'Không đọc được tờ giấy.', mau: 'loi' })
    }
    xoaLop()
    setOnDinh(0)
    if (xong) {
      tat()
      return
    }
    await cho(1500)
    if (conRef.current && luongRef.current) vong(++vongRef.current)
  }

  async function vong(token) {
    const v = videoRef.current
    let truoc = null
    let dem = 0
    setTt({ chu: 'Đưa cả tờ giấy vào khung, giữ yên khoảng 1 giây — hệ thống tự chụp.', mau: 'chay' })
    while (vongRef.current === token && conRef.current) {
      if (document.hidden || !v || v.readyState < 2) {
        await cho(250)
        continue
      }
      const t0 = performance.now()
      const k = chupKhung(v, 960, 0.8)
      let r
      try {
        r = await goiApi('/api/ai-thi-giac/giay-to/khung', { method: 'POST', body: { anh: k.anh } })
      } catch (e) {
        setTt({ chu: e.message || 'Dịch vụ AI chưa sẵn sàng.', mau: 'loi' })
        await cho(800)
        continue
      }
      if (vongRef.current !== token) break
      const cheo = Math.hypot(r.rong, r.cao)
      const yen = r.co && truoc && lechGoc(r.goc, truoc, cheo) < LECH_TOI_DA && r.doNet >= DO_NET_TOI_THIEU
      dem = r.co ? (yen ? dem + 1 : 0) : 0
      truoc = r.co ? r.goc : null
      setOnDinh(Math.min(1, dem / KHUNG_ON_DINH))
      veTuGiac(lopRef.current, videoRef.current, r, dem >= KHUNG_ON_DINH)
      if (!r.co) setTt({ chu: 'Chưa thấy mép giấy — đưa cả 4 góc tờ giấy vào khung, nền phía sau tối hơn giấy, hoặc bấm “Chụp ngay”.', mau: 'chay' })
      else if (r.doNet < DO_NET_TOI_THIEU) setTt({ chu: 'Ảnh hơi nhòe — giữ yên tay hoặc lùi ra một chút để camera lấy nét.', mau: 'chay' })
      else if (dem < KHUNG_ON_DINH) setTt({ chu: 'Đã thấy tờ giấy — giữ yên…', mau: 'chay' })
      if (dem >= KHUNG_ON_DINH) {
        vongRef.current += 1
        const lon = chupKhung(v, 3840, 0.92)
        await docRoiTiep(lon.anh, r.goc.map(([x, y]) => [(x / k.ti) * lon.ti, (y / k.ti) * lon.ti]))
        return
      }
      const da = performance.now() - t0
      if (da < 140) await cho(140 - da)
    }
  }

  async function batCamera() {
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setTt({ chu: 'Camera chỉ chạy trên HTTPS hoặc localhost — dùng nút "Chọn ảnh".', mau: 'loi' })
      return
    }
    try {
      const luong = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
      })
      if (!conRef.current || !videoRef.current) {
        luong.getTracks().forEach((t) => t.stop())
        return
      }
      const track = luong.getVideoTracks()[0]
      if (track?.getCapabilities?.().focusMode?.includes('continuous'))
        track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {})
      luongRef.current = luong
      videoRef.current.srcObject = luong
      setDangQuay(true)
      setKq(null)
      await videoRef.current.play()
      vong(++vongRef.current)
    } catch (e) {
      setTt({ chu: 'Không mở được camera' + (e?.name === 'NotAllowedError' ? ' (chưa cấp quyền)' : '') + '. Dùng nút "Chọn ảnh".', mau: 'loi' })
    }
  }

  async function chupNgay() {
    const v = videoRef.current
    if (!v || v.readyState < 2 || dangDoc) return
    vongRef.current += 1
    await docRoiTiep(chupKhung(v, 3840, 0.92).anh, null)
  }

  async function chonAnh(e) {
    const tep = e.target.files?.[0]
    e.target.value = ''
    if (!tep || dangDoc) return
    if (dangQuay) tat()
    try {
      await doc(await anhTuTep(tep), null)
    } catch (err) {
      setTt({ chu: err.message || 'Không đọc được ảnh — chọn ảnh JPG / PNG khác.', mau: 'loi' })
    }
  }

  const maTXLuu = maTX || taiXe?.maTX || null

  async function luu() {
    if (!kq?.anhPhang) return
    setDangLuu(true)
    try {
      const r = await goiApi('/api/giay-to-quet', {
        method: 'POST',
        body: {
          loai: LOAI_LUU.includes(kq.loai) ? kq.loai : 'khac',
          anh: kq.anhPhang,
          tieuDe: form.tieuDe.trim() || null,
          vanBan: form.vanBan.trim() || null,
          noiDung: JSON.stringify({ truong: kq.truong, canhBao: kq.canhBao, moHinh: kq.moHinh, msDoc: kq.msDoc, netChu: kq.netChu }),
          maTX: maTXLuu,
          soCont: form.soCont.trim() || null,
          bienSo: form.bienSo.trim() || null,
        },
      })
      bao.thanhCong(
        (r.thongBao || 'Đã lưu giấy tờ.') + (maTXLuu ? ' Đã gắn vào hồ sơ ' + (maTX ? tenTaiXe || 'tài xế' : taiXe.hoTen) + '.' : ''),
      )
      setKq(null)
      setGoiY(null)
      if (!maTX) setTaiXe(null) // to giay sau co the cua tai xe khac -> chon lai
      setForm({ ...FORM_RONG, soCont: soContMacDinh, bienSo: bienSoMacDinh })
      setTt({ chu: 'Đã lưu. Đưa tờ giấy tiếp theo vào, hoặc bấm “Chụp bằng camera”.', mau: 'ok' })
      khiLuu?.(r.id)
    } catch (e) {
      bao.loi(e.message || 'Lưu giấy tờ thất bại.')
    } finally {
      setDangLuu(false)
    }
  }

  const doi = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  return (
    <div className="row g-3">
      <div className={cot}>
        <div className="tx-khung-quet">
          <video ref={videoRef} className={'tx-video' + (dangQuay ? '' : ' d-none')} playsInline muted aria-label="Camera chụp giấy tờ" />
          <canvas ref={lopRef} className={'tx-lop-gplx' + (dangQuay ? '' : ' d-none')} aria-hidden="true" />
          {!dangQuay &&
            (kq?.anhPhang ? (
              <img className="tx-anh-gplx" src={kq.anhPhang} alt="Tờ giấy vừa chụp" />
            ) : (
              <div className="tx-camera-trong">
                <i className="bi bi-file-earmark-text" />
                <div className="small mt-1">Camera đang tắt</div>
              </div>
            ))}
          {dangQuay && onDinh > 0 && !dangDoc && <div className="tx-gplx-giu-yen" style={{ width: Math.round(onDinh * 100) + '%' }} aria-hidden="true" />}
          {dangDoc && (
            <div className="tx-gplx-dang-doc">
              <span className="spinner-border spinner-border-sm me-2" />
              AI đang đọc tờ giấy… {giay > 0 && giay + ' giây'}
            </div>
          )}
        </div>
        <div className="d-flex gap-2 mt-2">
          <button type="button" className={'btn flex-fill ' + (dangQuay ? 'btn-outline-danger' : 'btn-primary')} onClick={dangQuay ? tat : batCamera} disabled={dangDoc && !dangQuay}>
            <i className={'bi me-1 ' + (dangQuay ? 'bi-stop-circle' : 'bi-camera-video')} />
            {dangQuay ? 'Tắt camera' : 'Chụp bằng camera'}
          </button>
          {dangQuay && (
            <button type="button" className="btn btn-outline-primary" onClick={chupNgay} disabled={dangDoc}>
              <i className="bi bi-camera me-1" />
              Chụp ngay
            </button>
          )}
          <button type="button" className="btn btn-outline-secondary" onClick={() => fileRef.current?.click()} disabled={dangDoc}>
            <i className="bi bi-image me-1" />
            Chọn ảnh
          </button>
          <input ref={fileRef} type="file" accept="image/*" className="d-none" onChange={chonAnh} />
        </div>
        {tt.chu && (
          <div className={'small mt-2 tx-trang-thai ' + MAU[tt.mau]} role="status" aria-live="polite">
            {tt.chu}
          </div>
        )}
      </div>

      <div className={cot}>
        {!kq ? (
          <p className="small text-body-secondary mb-0">
            Chụp tờ giấy tài xế đưa (giấy tờ xe, phiếu giao nhận, biên bản, giấy giới thiệu…) hoặc giấy đi kèm container / xe. AI nhận
            loại giấy, đọc chữ và các số trên giấy; bạn kiểm tra rồi lưu
            {maTX ? ' vào hồ sơ ' + (tenTaiXe || 'tài xế này') : choChonTaiXe ? ' và gắn vào hồ sơ tài xế' : ''}.
          </p>
        ) : (
          <>
            <div className="mb-2">
              <span className="badge text-bg-info fs-6">
                <i className="bi bi-file-earmark-text me-1" />
                {kq.tenLoai || kq.loai}
              </span>
              <span className="small text-body-secondary ms-2">AI nhận diện · {((kq.ms || 0) / 1000).toFixed(1)} giây</span>
            </div>
            {kq.canhBao?.length > 0 && (
              <div className="alert alert-warning small py-2">
                {kq.canhBao.map((c) => (
                  <div key={c}>{c}</div>
                ))}
              </div>
            )}
            {Object.entries(kq.truong || {}).some(([k, v]) => v && k !== 'soContainer' && k !== 'bienSo') && (
              <div className="small mb-2">
                {Object.entries(kq.truong)
                  .filter(([k, v]) => v && k !== 'soContainer' && k !== 'bienSo')
                  .map(([k, v]) => (
                    <span key={k} className="badge text-bg-light border fw-normal me-1 mb-1">
                      {TEN_TRUONG[k] || k}: <b>{ngayVN(String(v))}</b>
                    </span>
                  ))}
              </div>
            )}
            <label className="form-label small mb-1" htmlFor="cgt-tieu-de">
              Tiêu đề
            </label>
            <input id="cgt-tieu-de" className="form-control form-control-sm mb-2" maxLength={150} value={form.tieuDe} onChange={doi('tieuDe')} />
            <label className="form-label small mb-1" htmlFor="cgt-van-ban">
              Chữ / thông tin đọc được (sửa nếu AI đọc sai)
            </label>
            <textarea id="cgt-van-ban" className="form-control form-control-sm mb-2" rows={5} value={form.vanBan} onChange={doi('vanBan')} />
            <div className="row g-2 mb-2">
              <div className="col-6">
                <label className="form-label small mb-1" htmlFor="cgt-cont">
                  Số container đi kèm
                </label>
                <input id="cgt-cont" className="form-control form-control-sm text-uppercase" maxLength={15} placeholder="VD MSCU2201417" value={form.soCont} onChange={doi('soCont')} />
              </div>
              <div className="col-6">
                <label className="form-label small mb-1" htmlFor="cgt-bien">
                  Biển số xe
                </label>
                <input id="cgt-bien" className="form-control form-control-sm text-uppercase" maxLength={20} placeholder="VD 51C-638.72" value={form.bienSo} onChange={doi('bienSo')} />
              </div>
            </div>

            {maTX ? (
              <div className="small mb-2">
                <i className="bi bi-person-check me-1 text-success" />
                Lưu vào hồ sơ <b>{tenTaiXe || '#' + maTX}</b>
              </div>
            ) : (
              choChonTaiXe && (
                <div className="mb-2">
                  <ChonTaiXe taiXe={taiXe} datTaiXe={setTaiXe} goiY={goiY} />
                </div>
              )
            )}
            <button type="button" className="btn btn-primary w-100" disabled={dangLuu || dangDoc} onClick={luu}>
              {dangLuu ? <span className="spinner-border spinner-border-sm me-1" /> : <i className="bi bi-save me-1" />}
              Lưu giấy tờ{maTXLuu ? ' vào hồ sơ' : ''}
            </button>
          </>
        )}
      </div>
    </div>
  )
}
