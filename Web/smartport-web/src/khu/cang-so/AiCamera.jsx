import { useCallback, useEffect, useRef, useState } from 'react'
import { goiApi } from '../../api/client'
import { dinhDangBienSo } from '../../utils/dinhDang'
import { NhanTrangThai, TheNoiDung } from '../../components/ui'
import { MAU_BIEN_CHAC, MAU_BIEN_NGHI, MAU_LOP, veKhung } from './aiMau'

const LOAI = [
  { gt: 'ca-hai', ten: 'Cả hai', icon: 'bi-layers' },
  { gt: 'bien-so', ten: 'Biển số', icon: 'bi-car-front' },
  { gt: 'container', ten: 'Mã container', icon: 'bi-box-seam' },
]
const CANH_GUI = 1280 // canh dai khung gui len may chu (camera 1080p thu nho lai: bo tim van chay o 640 / 1024)
const NHIP_TOI_THIEU = 200 // ms giua 2 khung (<= 5 khung/giay)
const taoMaPhien = () => 'cam-' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36)

/** tieng "bip" ngan khi chot duoc 1 bien so / ma container (WebAudio, khong can tep am thanh) */
function bip() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext
    if (!Ctx) return
    const ctx = bip.ctx || (bip.ctx = new Ctx())
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    o.frequency.value = 880
    g.gain.setValueAtTime(0.0001, ctx.currentTime)
    g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + 0.01)
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.16)
    o.connect(g).connect(ctx.destination)
    o.start()
    o.stop(ctx.currentTime + 0.17)
  } catch {
    /* trinh duyet chan am thanh: bo qua */
  }
}

/**
 * CAMERA TRUC TIEP (dich vu AI Python + GPU): mo camera (webcam / camera dien thoai), gui lien tuc 3-5 khung/giay toi
 * /api/ai-thi-giac/camera/khung. May chu giu PHIEN cho camera nay: gom ket qua tung khung theo doi tuong, bo phieu va
 * gop tung ky tu giua cac khung, CHOT bien so / ma container khi du khung dong y (thuong sau 1-2 giay).
 * Khung sau chi gui khi khung truoc co ket qua -> khong don hang doi khi mang / GPU cham.
 */
export default function AiCamera({ tatDichVu }) {
  const [loai, setLoai] = useState('ca-hai')
  const [dangChay, setDangChay] = useState(false)
  const [dangMo, setDangMo] = useState(false)
  const [thietBi, setThietBi] = useState([])
  const [maThietBi, setMaThietBi] = useState('')
  const [kq, setKq] = useState(null)
  const [loi, setLoi] = useState('')
  const [canhBao, setCanhBao] = useState('')
  const [amBao, setAmBao] = useState(true)
  const [nhip, setNhip] = useState(null)
  const videoRef = useRef(null)
  const canvasRef = useRef(null)
  const chupRef = useRef(null)
  const luongRef = useRef(null)
  const phienRef = useRef(taoMaPhien())
  const vongRef = useRef(0)
  const loaiRef = useRef(loai)
  const amRef = useRef(amBao)
  loaiRef.current = loai
  amRef.current = amBao

  const veLop = useCallback((r) => {
    const c = canvasRef.current
    const v = videoRef.current
    if (!c || !v) return
    const w = v.clientWidth
    const h = v.clientHeight
    if (c.width !== w || c.height !== h) {
      c.width = w
      c.height = h
    }
    const g = c.getContext('2d')
    g.clearRect(0, 0, w, h)
    if (!r || !r.rong) return
    // video hien kieu "contain": tinh vung anh thuc trong khung hien thi
    const ti = Math.min(w / r.rong, h / r.cao)
    const ox = (w - r.rong * ti) / 2
    const oy = (h - r.cao * ti) / 2
    const doi = ([x1, y1, x2, y2]) => [ox + x1 * ti, oy + y1 * ti, ox + x2 * ti, oy + y2 * ti]
    const kh = r.khung || {}
    if (kh.cont) {
      for (const vg of kh.cont.vung) veKhung(g, doi(vg.hop), MAU_LOP[vg.lop] ?? '#3b82f6', null)
      if (kh.cont.giaTri && kh.cont.vung.length) {
        const [x1, y1] = doi(kh.cont.vung[0].hop)
        veKhung(g, [x1, y1, x1, y1], '#dc2626', kh.cont.giaTri, 16)
      }
    }
    if (kh.bien) veKhung(g, doi(kh.bien.hop), kh.bien.chac ? MAU_BIEN_CHAC : MAU_BIEN_NGHI, kh.bien.giaTri ? dinhDangBienSo(kh.bien.giaTri) : 'biển số', 16)
  }, [])

  const dungCamera = useCallback(() => {
    vongRef.current += 1 // vong gui dang chay tu thoat o lan lap ke tiep
    luongRef.current?.getTracks().forEach((tr) => tr.stop())
    luongRef.current = null
    if (videoRef.current) videoRef.current.srcObject = null
    setDangChay(false)
    veLop(null)
  }, [veLop])

  // vong gui khung: chup -> gui -> ve -> nghi toi khi du NHIP_TOI_THIEU -> lap lai
  const chayVong = useCallback(
    async (token) => {
      const v = videoRef.current
      const cv = chupRef.current || (chupRef.current = document.createElement('canvas'))
      const t0 = performance.now()
      let demLoi = 0
      const lichSu = []
      while (vongRef.current === token) {
        const batDau = performance.now()
        if (document.hidden || !v || v.readyState < 2 || !v.videoWidth) {
          await new Promise((ok) => setTimeout(ok, 300))
          continue
        }
        const ti = Math.min(1, CANH_GUI / Math.max(v.videoWidth, v.videoHeight))
        cv.width = Math.round(v.videoWidth * ti)
        cv.height = Math.round(v.videoHeight * ti)
        cv.getContext('2d').drawImage(v, 0, 0, cv.width, cv.height)
        const anh = cv.toDataURL('image/jpeg', 0.85)
        try {
          const r = await goiApi('/api/ai-thi-giac/camera/khung', {
            method: 'POST',
            body: { phien: phienRef.current, loai: loaiRef.current, t: (performance.now() - t0) / 1000, anh },
          })
          if (vongRef.current !== token) break
          demLoi = 0
          setCanhBao('')
          setKq(r)
          veLop(r)
          if (r.vuaChot?.length && amRef.current) bip()
          lichSu.push(performance.now())
          while (lichSu.length > 1 && lichSu[lichSu.length - 1] - lichSu[0] > 3000) lichSu.shift()
          if (lichSu.length > 1) setNhip({ fps: (1000 * (lichSu.length - 1)) / (lichSu[lichSu.length - 1] - lichSu[0]), ms: r.ms })
        } catch (e) {
          if (vongRef.current !== token) break
          const ma = e?.trangThai ?? e?.status
          if (ma === 401 || ma === 403) {
            setLoi(e.message || 'Phiên đăng nhập hết hạn.')
            dungCamera()
            break
          }
          demLoi += 1
          setCanhBao((e?.message || 'Lỗi gửi khung') + (demLoi > 1 ? ` (thử lại lần ${demLoi})` : ''))
          await new Promise((ok) => setTimeout(ok, Math.min(4000, 600 * demLoi)))
          continue
        }
        const da = performance.now() - batDau
        if (da < NHIP_TOI_THIEU) await new Promise((ok) => setTimeout(ok, NHIP_TOI_THIEU - da))
      }
    },
    [dungCamera, veLop],
  )

  const moCamera = useCallback(
    async (maTb) => {
      setLoi('')
      if (!navigator.mediaDevices?.getUserMedia) {
        setLoi('Trình duyệt không hỗ trợ camera (cần HTTPS hoặc localhost).')
        return
      }
      dungCamera()
      setDangMo(true)
      try {
        const luong = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: maTb
            ? { deviceId: { exact: maTb }, width: { ideal: 1920 }, height: { ideal: 1080 } }
            : { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        })
        luongRef.current = luong
        const v = videoRef.current
        v.srcObject = luong
        await v.play()
        const ds = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput')
        setThietBi(ds)
        setMaThietBi(luong.getVideoTracks()[0]?.getSettings?.().deviceId || maTb || '')
        setDangChay(true)
        const token = ++vongRef.current
        chayVong(token)
      } catch (e) {
        setLoi(
          e?.name === 'NotAllowedError'
            ? 'Bạn chưa cho phép dùng camera — bấm biểu tượng camera trên thanh địa chỉ để cho phép.'
            : e?.name === 'NotFoundError'
              ? 'Không tìm thấy camera nào trên máy.'
              : 'Không mở được camera: ' + (e?.message || e?.name),
        )
      } finally {
        setDangMo(false)
      }
    },
    [chayVong, dungCamera],
  )

  // roi trang / doi tab: tat camera, khong de vong gui chay ngam
  useEffect(() => dungCamera, [dungCamera])

  const xoaKetQua = async () => {
    const cu = phienRef.current
    phienRef.current = taoMaPhien()
    setKq(null)
    veLop(null)
    try {
      await goiApi('/api/ai-thi-giac/camera/' + encodeURIComponent(cu), { method: 'DELETE' })
    } catch {
      /* phien cu tu het han sau 2 phut */
    }
  }

  const doiTuong = kq?.doiTuong ?? []
  const daChot = doiTuong.filter((d) => d.daChot)
  const dangDoc = doiTuong.filter((d) => !d.daChot && d.dangThay)
  const moiNhat = daChot[0]

  return (
    <div className="row g-3">
      <div className="col-12 col-xl-8">
        <TheNoiDung tieuDe="Camera trực tiếp" icon="bi-webcam">
          <div className="d-flex flex-wrap align-items-center gap-2 mb-3">
            <div className="btn-group btn-group-sm" role="group" aria-label="Loại nhận diện">
              {LOAI.map((l) => (
                <button
                  key={l.gt}
                  type="button"
                  className={'btn ' + (loai === l.gt ? 'btn-primary' : 'btn-outline-primary')}
                  aria-pressed={loai === l.gt}
                  onClick={() => setLoai(l.gt)}
                >
                  <i className={'bi ' + l.icon + ' me-1'} />
                  {l.ten}
                </button>
              ))}
            </div>
            {thietBi.length > 1 && (
              <select
                className="form-select form-select-sm w-auto"
                value={maThietBi}
                aria-label="Chọn camera"
                onChange={(e) => {
                  setMaThietBi(e.target.value)
                  moCamera(e.target.value)
                }}
              >
                {thietBi.map((d, i) => (
                  <option key={d.deviceId || i} value={d.deviceId}>
                    {d.label || 'Camera ' + (i + 1)}
                  </option>
                ))}
              </select>
            )}
            <div className="form-check form-switch ms-1 mb-0">
              <input className="form-check-input" type="checkbox" id="camAmBao" checked={amBao} onChange={(e) => setAmBao(e.target.checked)} />
              <label className="form-check-label small" htmlFor="camAmBao">
                Âm báo khi chốt
              </label>
            </div>
            <div className="ms-auto d-flex gap-2">
              {dangChay ? (
                <button type="button" className="btn btn-sm btn-outline-danger" onClick={dungCamera}>
                  <i className="bi bi-stop-circle me-1" />
                  Dừng camera
                </button>
              ) : (
                <button type="button" className="btn btn-sm btn-primary" disabled={tatDichVu || dangMo} onClick={() => moCamera(maThietBi)}>
                  {dangMo ? <span className="spinner-border spinner-border-sm me-1" /> : <i className="bi bi-camera-video me-1" />}
                  Bật camera
                </button>
              )}
              <button type="button" className="btn btn-sm btn-outline-secondary" onClick={xoaKetQua} disabled={!kq}>
                <i className="bi bi-arrow-counterclockwise me-1" />
                Xóa kết quả
              </button>
            </div>
          </div>

          {loi && <div className="alert alert-danger small py-2">{loi}</div>}
          {canhBao && <div className="alert alert-warning small py-2">{canhBao}</div>}

          <div className="cs-video cs-camera">
            <video ref={videoRef} muted playsInline aria-label="Hình camera đang nhận diện" />
            <canvas ref={canvasRef} aria-hidden="true" />
            {!dangChay && (
              <div className="cs-camera-trong">
                <i className="bi bi-webcam fs-1 d-block mb-2" />
                {tatDichVu ? 'Dịch vụ AI máy chủ chưa chạy.' : 'Bấm “Bật camera”, đưa biển số xe hoặc cửa container vào khung hình.'}
              </div>
            )}
            {moiNhat && dangChay && (
              <div className="cs-camera-chot" key={moiNhat.ma + moiNhat.giaTri}>
                <i className={'bi ' + (moiNhat.loai === 'container' ? 'bi-box-seam' : 'bi-car-front')} />
                <span className="cs-ma">{moiNhat.loai === 'container' ? moiNhat.giaTri : dinhDangBienSo(moiNhat.giaTri)}</span>
              </div>
            )}
          </div>
          <div className="small text-body-secondary mt-2 d-flex flex-wrap gap-3">
            <span>
              <span style={{ color: MAU_BIEN_CHAC }}>■</span> biển số đọc chắc · <span style={{ color: MAU_BIEN_NGHI }}>■</span> đang đọc ·{' '}
              <span style={{ color: '#f97316' }}>■</span> vùng mã container
            </span>
            {dangChay && nhip && (
              <span className="ms-auto">
                {nhip.fps.toFixed(1)} khung/giây · máy chủ {nhip.ms} ms/khung · {kq?.soKhung ?? 0} khung
              </span>
            )}
          </div>
        </TheNoiDung>
      </div>

      <div className="col-12 col-xl-4">
        <TheNoiDung tieuDe={`Đã chốt (${daChot.length})`} icon="bi-check2-circle">
          {daChot.length === 0 ? (
            <div className="small text-body-secondary">
              {dangChay ? 'Đang tìm biển số / mã container… giữ yên camera 1–2 giây.' : 'Chưa có kết quả.'}
            </div>
          ) : (
            <ul className="list-unstyled mb-0 cs-cam-ds">
              {daChot.map((d) => (
                <li key={d.ma} className={d.dangThay ? 'dang-thay' : ''}>
                  <div className="d-flex align-items-center gap-2">
                    <i className={'bi ' + (d.loai === 'container' ? 'bi-box-seam text-warning' : 'bi-car-front text-success')} />
                    <span className="fs-4 cs-ma">{d.loai === 'container' ? d.giaTri : dinhDangBienSo(d.giaTri)}</span>
                    <NhanTrangThai giaTri="Đã chốt" mau="ok" />
                  </div>
                  <div className="small text-body-secondary">
                    {d.loai === 'container' ? 'Mã container, đúng ISO 6346' : 'Biển số xe'} · chốt sau {d.giayDenKhiChot} giây ({d.khungDenKhiChot}{' '}
                    khung) · {d.soKhungDongY}/{d.soKhung} khung đồng ý
                    {d.cachChot === 'gop-ky-tu' && ' · ghép từng ký tự giữa các khung'}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </TheNoiDung>

        {dangDoc.length > 0 && (
          <TheNoiDung tieuDe="Đang đọc" icon="bi-hourglass-split">
            <ul className="list-unstyled mb-0 cs-cam-ds">
              {dangDoc.map((d) => (
                <li key={d.ma}>
                  <span className="cs-ma">{d.loai === 'container' ? d.giaTri : dinhDangBienSo(d.giaTri)}</span>{' '}
                  <span className="small text-body-secondary">
                    {d.soKhungDongY} khung khớp · {Math.round(100 * d.tyLePhieu)}% phiếu
                  </span>
                </li>
              ))}
            </ul>
          </TheNoiDung>
        )}

        <TheNoiDung tieuDe="Cách nhận diện qua camera" icon="bi-diagram-3">
          <ol className="small mb-0 cs-giai-thich ps-3">
            <li>Trình duyệt gửi 3–5 khung/giây lên máy chủ AI; khung sau chỉ gửi khi khung trước đã có kết quả.</li>
            <li>Mỗi khung chạy đủ bộ đọc ảnh: YOLO26 tìm biển / vùng mã, YOLO26 + RF-DETR + bộ phân loại đọc ký tự, CRNN + ISO 6346.</li>
            <li>Khung của cùng một xe / container được gom lại; mỗi khung bỏ một phiếu theo độ tin cậy, các khung cùng khuôn ghép từng ký tự.</li>
            <li>Đủ khung đồng ý và đúng mẫu biển VN / số kiểm tra ISO thì chốt, kèm tiếng bíp; kết quả đã chốt giữ nguyên.</li>
          </ol>
        </TheNoiDung>
      </div>
    </div>
  )
}
