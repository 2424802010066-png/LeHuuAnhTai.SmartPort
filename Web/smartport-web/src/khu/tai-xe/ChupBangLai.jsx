import { useCallback, useEffect, useRef, useState } from 'react'
import { goiApi } from '../../api/client'
import { anhTuTep, cho, chupKhung, lechGoc, veTuGiac } from './camGiay'

/**
 * CHUP BANG LAI (GPLX) BANG CAMERA (01/12/2026) — muc 2 cua trang Quet giay to tai xe.
 *  - Bat camera: may chu AI tim mep the (~6 ms/khung, /giay-to/khung); the dung yen + du net ~1 giay thi TU CHUP o do phan
 *    giai cao nhat cua camera -> lam phang -> mo hinh doc giay to (Qwen3-VL) doc so, hang, han, ho ten, ngay sinh
 *    (/giay-to/doc voi mat="gplx"); may chu kiem so GPLX the PET 12 chu so, hang trong danh muc, han, ten khop CCCD.
 *  - "Chup ngay" khi the cam tay khong tach duoc mep; "Chon anh" cung doc bang mo hinh; dich vu AI tat thi quay ve OCR
 *    tren trinh duyet (duPhongOcr) nhu truoc.
 */
const KHUNG_ON_DINH = 5 // so khung lien tiep the dung yen truoc khi tu chup (~0,8 giay)
const LECH_TOI_DA = 0.02 // goc the xe dich < 2% duong cheo giua 2 khung
const DO_NET_TOI_THIEU = 40 // phuong sai Laplacian (anh 640 px) — duoi muc nay la anh nhoe
const MAU = { cho: 'text-body-secondary', chay: 'text-info-emphasis', ok: 'text-success-emphasis', loi: 'text-danger-emphasis' }
const TEN_TRUONG = [
  ['soGPLX', 'Số GPLX'],
  ['hangGPLX', 'Hạng'],
  ['hanGPLX', 'Có giá trị đến'],
  ['hoTen', 'Họ tên'],
  ['ngaySinh', 'Ngày sinh'],
]
const ngayVN = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v.split('-').reverse().join('/') : v)

export default function ChupBangLai({ hoTen, khiDoc, truocKhiBatCamera, duPhongOcr, dangOcr }) {
  const videoRef = useRef(null)
  const lopRef = useRef(null)
  const fileRef = useRef(null)
  const luongRef = useRef(null)
  const vongRef = useRef(0)
  const conRef = useRef(true)
  const hoTenRef = useRef(hoTen)
  hoTenRef.current = hoTen
  const [dangQuay, setDangQuay] = useState(false)
  const [dangDoc, setDangDoc] = useState(false)
  const [giay, setGiay] = useState(0)
  const [onDinh, setOnDinh] = useState(0)
  const [tt, setTt] = useState({ chu: '', mau: 'cho' })
  const [kq, setKq] = useState(null)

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

  // dong ho "AI dang doc… n giay"
  useEffect(() => {
    if (!dangDoc) return undefined
    const t0 = Date.now()
    setGiay(0)
    const id = setInterval(() => setGiay(Math.floor((Date.now() - t0) / 1000)), 500)
    return () => clearInterval(id)
  }, [dangDoc])

  const veKhung = (r, xanh) => veTuGiac(lopRef.current, videoRef.current, r, xanh)

  /** gui anh len mo hinh doc GPLX. true = doc duoc thong tin bang lai (da dien form); loi API -> nem loi */
  async function doc(anh, goc) {
    setDangDoc(true)
    setTt({ chu: 'Đã chụp — AI đang đọc bằng lái (vài giây)…', mau: 'chay' })
    try {
      const r = await goiApi('/api/ai-thi-giac/giay-to/doc', {
        method: 'POST',
        body: { anh, goc, mat: 'gplx', hoTen: hoTenRef.current || undefined },
      })
      setKq(r)
      if (r.loai === 'giay_trang') {
        setTt({ chu: 'Không có chữ trên ảnh — đưa MẶT TRƯỚC bằng lái (mặt có ảnh chân dung) vào camera.', mau: 'loi' })
        return false
      }
      const t = r.truong || {}
      if (!t.soGPLX && !t.hangGPLX && !t.hanGPLX) {
        setTt({ chu: 'Không đọc được thông tin bằng lái — đây có đúng là giấy phép lái xe không? Chụp lại rõ hơn.', mau: 'loi' })
        return false
      }
      khiDoc(t, r)
      setTt({ chu: `AI đọc xong trong ${(r.ms / 1000).toFixed(1)} giây — kiểm tra số, hạng, hạn ở biểu mẫu bên phải.`, mau: 'ok' })
      return true
    } finally {
      setDangDoc(false)
    }
  }

  async function vong(token) {
    const v = videoRef.current
    let truoc = null
    let dem = 0
    setTt({ chu: 'Đưa MẶT TRƯỚC bằng lái vào khung, giữ yên khoảng 1 giây — hệ thống tự chụp.', mau: 'chay' })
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
      veKhung(r, dem >= KHUNG_ON_DINH)
      if (!r.co) setTt({ chu: 'Chưa thấy mép thẻ — đưa cả 4 góc bằng lái vào khung, nền phía sau tối hơn thẻ, hoặc bấm “Chụp ngay”.', mau: 'chay' })
      else if (r.doNet < DO_NET_TOI_THIEU) setTt({ chu: 'Ảnh hơi nhòe — giữ yên tay hoặc lùi ra một chút để camera lấy nét.', mau: 'chay' })
      else if (dem < KHUNG_ON_DINH) setTt({ chu: 'Đã thấy bằng lái — giữ yên…', mau: 'chay' })
      if (dem >= KHUNG_ON_DINH) {
        vongRef.current += 1
        const lon = chupKhung(v, 3840, 0.92)
        const goc = r.goc.map(([x, y]) => [(x / k.ti) * lon.ti, (y / k.ti) * lon.ti])
        await docRoiTiep(lon.anh, goc)
        return
      }
      const da = performance.now() - t0
      if (da < 140) await cho(140 - da)
    }
  }

  /** doc 1 anh chup tu camera: doc duoc -> tat camera; khong -> 1,5 giay sau tu do lai */
  async function docRoiTiep(anh, goc) {
    let xong = false
    try {
      xong = await doc(anh, goc)
    } catch (e) {
      setTt({ chu: e.message || 'Không đọc được bằng lái.', mau: 'loi' })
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

  async function batCamera() {
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setTt({ chu: 'Camera chỉ chạy trên HTTPS hoặc localhost — dùng nút "Chọn ảnh".', mau: 'loi' })
      return
    }
    truocKhiBatCamera?.() // tat camera quet QR (1 camera chi mo 1 luong)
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
    vongRef.current += 1 // dung vong tu chup
    await docRoiTiep(chupKhung(v, 3840, 0.92).anh, null)
  }

  async function chonAnh(e) {
    const tep = e.target.files?.[0]
    e.target.value = ''
    if (!tep || dangDoc) return
    if (dangQuay) tat()
    let anh
    try {
      anh = await anhTuTep(tep)
    } catch {
      setTt({ chu: 'Không mở được ảnh — chọn ảnh JPG / PNG khác.', mau: 'loi' })
      return
    }
    try {
      await doc(anh, null)
    } catch {
      // dich vu AI chua chay / qua tai -> OCR tren trinh duyet nhu truoc
      if (duPhongOcr) {
        setTt({ chu: 'Dịch vụ AI chưa sẵn sàng — chuyển sang OCR trên trình duyệt (kém chính xác hơn)…', mau: 'chay' })
        duPhongOcr(tep)
      } else setTt({ chu: 'Dịch vụ AI chưa sẵn sàng — thử lại sau ít giây.', mau: 'loi' })
    }
  }

  const t = kq?.loai === 'gplx' ? kq.truong || {} : null
  return (
    <div>
      <div className="tx-khung-quet">
        <video ref={videoRef} className={'tx-video' + (dangQuay ? '' : ' d-none')} playsInline muted aria-label="Camera chụp bằng lái" />
        <canvas ref={lopRef} className={'tx-lop-gplx' + (dangQuay ? '' : ' d-none')} aria-hidden="true" />
        {!dangQuay &&
          (kq?.anhPhang ? (
            <img className="tx-anh-gplx" src={kq.anhPhang} alt="Bằng lái vừa chụp" />
          ) : (
            <div className="tx-camera-trong">
              <i className="bi bi-card-heading" />
              <div className="small mt-1">Camera đang tắt</div>
            </div>
          ))}
        {dangQuay && onDinh > 0 && !dangDoc && <div className="tx-gplx-giu-yen" style={{ width: Math.round(onDinh * 100) + '%' }} aria-hidden="true" />}
        {dangDoc && (
          <div className="tx-gplx-dang-doc">
            <span className="spinner-border spinner-border-sm me-2" />
            AI đang đọc bằng lái… {giay > 0 && giay + ' giây'}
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
        <button type="button" className="btn btn-outline-secondary" onClick={() => fileRef.current?.click()} disabled={dangDoc || dangOcr}>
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
      {t && (
        <div className="small mt-2">
          <span className="badge text-bg-info me-1">
            <i className="bi bi-card-heading me-1" />
            {kq.tenLoai || 'Giấy phép lái xe'}
          </span>
          {TEN_TRUONG.filter(([k]) => t[k]).map(([k, nhan]) => (
            <span key={k} className="me-2">
              {nhan}: <b>{ngayVN(t[k])}</b>
            </span>
          ))}
        </div>
      )}
      {kq?.canhBao?.length > 0 && (
        <div className={'alert small py-2 mt-2 mb-0 ' + (kq.canhBao.some((c) => c.includes('HẾT HẠN')) ? 'alert-danger' : 'alert-warning')}>
          {kq.canhBao.map((c) => (
            <div key={c}>{c}</div>
          ))}
        </div>
      )}
    </div>
  )
}
