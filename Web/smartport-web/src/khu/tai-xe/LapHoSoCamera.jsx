import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { goiApi } from '../../api/client'
import { TheNoiDung, useThongBao } from '../../components/ui'
import { dinhDangBienSo, dinhDangSo } from '../../utils/dinhDang'
import XemAnhLon from './XemAnhLon'
import '../cang-so/cang-so.css'
import './tai-xe.css'

/**
 * LAP HO SO TAI XE BANG CAMERA (23/11/2026) — 5 buoc tren CUNG 1 camera:
 *  1. Phieu thong tin: dua to giay vao khung -> may chu AI tim mep to giay (~6 ms/khung); giay dung yen + du net
 *     ~1 giay thi TU CHUP o do phan giai cao nhat cua camera -> lam phang -> Qwen3-VL doc tung truong -> dien san form.
 *  2. Bien so xe / 3. Ma container: dung luong camera truc tiep (/api/ai-thi-giac/camera/khung) — chot xong tu cat anh
 *     vung bien / vung ma tu chinh khung da chot.
 *  4. Can xe: lay phieu can gan nhat cua bien so / container (tram can) hoac nhap tay.
 *  5. Luu: ho so tai xe (POST /api/ho-so-tai-xe) + tung tai lieu (anh phieu, anh bien so, anh ma container, can xe).
 *  The CCCD thay cho to phieu (01/12/2026): ngay cap chi in o MAT SAU -> AI bao loai giay (cccd_mat_truoc / cccd_mat_sau);
 *  doc xong 1 mat thi nhac lat the, vong chup chay lai cho mat con lai (mat sau gui mat="sau": chi lay ngay cap, noi cu tru,
 *  so CCCD doi chieu). Luu ca 2 anh vao ho so (2 tai lieu PhieuThongTin: MAT TRUOC CCCD / MAT SAU CCCD).
 */
const BUOC = [
  { ma: 'phieu', ten: 'Phiếu thông tin', icon: 'bi-file-earmark-person' },
  { ma: 'bien', ten: 'Biển số xe', icon: 'bi-car-front' },
  { ma: 'cont', ten: 'Mã container', icon: 'bi-box-seam' },
  { ma: 'can', ten: 'Cân xe', icon: 'bi-speedometer' },
  { ma: 'luu', ten: 'Lưu hồ sơ', icon: 'bi-save' },
]
const FORM_RONG = {
  hoTen: '',
  soGiayTo: '',
  ngaySinh: '',
  gioiTinh: '',
  ngayCapCCCD: '',
  diaChi: '',
  dienThoai: '',
  soGPLX: '',
  hangGPLX: '',
  hanGPLX: '',
  bienSo: '',
  ghiChu: '',
}
const KHUNG_ON_DINH = 6 // so khung lien tiep giay dung yen truoc khi tu chup (~1 giay)
const LECH_TOI_DA = 0.02 // goc to giay xe dich < 2% duong cheo giua 2 khung
const DO_NET_TOI_THIEU = 40 // phuong sai Laplacian (tren anh 640 px) — duoi muc nay la anh nhoe
const taoMaPhien = () => 'hs-' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36)
const cho = (ms) => new Promise((ok) => setTimeout(ok, ms))

function chupKhung(video, canhDai, chatLuong = 0.88) {
  const ti = Math.min(1, canhDai / Math.max(video.videoWidth, video.videoHeight))
  const c = document.createElement('canvas')
  c.width = Math.round(video.videoWidth * ti)
  c.height = Math.round(video.videoHeight * ti)
  c.getContext('2d').drawImage(video, 0, 0, c.width, c.height)
  return { canvas: c, ti, anh: c.toDataURL('image/jpeg', chatLuong) }
}

/** cat vung [x1,y1,x2,y2] (toa do canvas) them le, thu nho <= 900 px -> data URL JPEG */
function catVung(canvas, [x1, y1, x2, y2], le = 0.45) {
  const w = x2 - x1
  const h = y2 - y1
  const a = Math.max(0, x1 - w * le)
  const b = Math.max(0, y1 - h * le * 1.4)
  const c2 = Math.min(canvas.width, x2 + w * le)
  const d = Math.min(canvas.height, y2 + h * le * 1.4)
  const ti = Math.min(1, 900 / Math.max(c2 - a, d - b))
  const ra = document.createElement('canvas')
  ra.width = Math.max(1, Math.round((c2 - a) * ti))
  ra.height = Math.max(1, Math.round((d - b) * ti))
  ra.getContext('2d').drawImage(canvas, a, b, c2 - a, d - b, 0, 0, ra.width, ra.height)
  return ra.toDataURL('image/jpeg', 0.88)
}

// loai giay dich vu AI tra ve -> mau nhan, bieu tuong (hien "AI nhan dien: ..." o buoc 1)
const MAU_LOAI = {
  phieu: 'text-bg-success',
  cccd_mat_truoc: 'text-bg-primary',
  cccd_mat_sau: 'text-bg-primary',
  gplx: 'text-bg-info',
  van_ban: 'text-bg-secondary',
  giay_trang: 'text-bg-warning',
  khac: 'text-bg-dark',
}
const ICON_LOAI = {
  phieu: 'bi-file-earmark-person',
  cccd_mat_truoc: 'bi-person-vcard',
  cccd_mat_sau: 'bi-person-vcard-fill',
  gplx: 'bi-card-heading',
  van_ban: 'bi-pencil',
  giay_trang: 'bi-file-earmark',
  khac: 'bi-question-square',
}

const lechGoc = (g1, g2, cheo) => Math.max(...g1.map((p, i) => Math.hypot(p[0] - g2[i][0], p[1] - g2[i][1]))) / cheo

const ngay = (v) => (v ? String(v).slice(0, 10) : '')

export default function LapHoSoCamera() {
  const bao = useThongBao()
  const [thamSo] = useSearchParams()
  const maTXCo = thamSo.get('maTX')
  const [buoc, setBuoc] = useState('phieu')
  const [dangChay, setDangChay] = useState(false)
  const [loiCam, setLoiCam] = useState('')
  const [thietBi, setThietBi] = useState([])
  const [maTB, setMaTB] = useState('')
  const [trangThai, setTrangThai] = useState('')
  const [onDinh, setOnDinh] = useState(0)
  const [phieu, setPhieu] = useState(null)
  const [phieuSau, setPhieuSau] = useState(null) // mat sau the CCCD (ngay cap)
  const [choMat, setChoMat] = useState('') // '' | 'sau' | 'truoc': da doc 1 mat the CCCD, dang cho mat con lai
  const [docCuoi, setDocCuoi] = useState(null) // ket qua AI cua lan chup gan nhat (moi loai giay, ke ca giay trang)
  const [vanBanSua, setVanBanSua] = useState('') // chu AI chep tu giay van ban / viet tay (nhan vien sua duoc)
  const [dangLuuKho, setDangLuuKho] = useState(false)
  const [daKho, setDaKho] = useState({}) // maDoc -> { id, tieuDe, vanBan } da luu vao kho giay to
  const [dangDoc, setDangDoc] = useState(false)
  const [giayDoc, setGiayDoc] = useState(0)
  const [bien, setBien] = useState(null)
  const [cont, setCont] = useState(null)
  // chuoi AI dang doc nhung CHUA tu chot (chua khung nao du chac chan): hien ngay de nguoi truc doi chieu va bam Xac nhan
  const [deXuat, setDeXuat] = useState(null)
  const [form, setForm] = useState(FORM_RONG)
  const [can, setCan] = useState({ tongKg: '', biKg: '', hangKg: '', soPhieuCan: '' })
  const [goiYCan, setGoiYCan] = useState(null)
  const [dangLuu, setDangLuu] = useState(false)
  const [daLuu, setDaLuu] = useState(null)
  const [dangMo, setDangMo] = useState(false)
  const [xemAnh, setXemAnh] = useState(null)
  const videoRef = useRef(null)
  const lopRef = useRef(null)
  const luongRef = useRef(null)
  const vongRef = useRef(0)
  const buocRef = useRef(buoc)
  const dangDocRef = useRef(false) // dang doc phieu -> quay lai buoc 1 khong mo vong chup moi (tranh doc 2 lan)
  const moRef = useRef(0) // moi lan mo / tat camera +1: getUserMedia ve muon (da tat / da mo lan khac) -> tat luong do ngay
  const conRef = useRef(true) // trang con gan (chua roi trang)
  const batVongRef = useRef(null)
  // tai lieu DA luu cua lan luu truoc (bam Luu lai sau loi giua chung khong them ban sao): { maTX, loai: Set }
  const daGuiRef = useRef({ maTX: null, loai: new Set() })
  const matRef = useRef('') // mat se chup tiep: '' (to phieu / mat truoc the) | 'sau'
  const formRef = useRef(FORM_RONG)
  const phieuRef = useRef(null)
  const phieuSauRef = useRef(null)
  const demDocRef = useRef(0) // danh so moi ket qua doc (khoa cua daKho)
  const daKhoRef = useRef({})
  buocRef.current = buoc
  formRef.current = form
  phieuRef.current = phieu
  phieuSauRef.current = phieuSau

  const doiForm = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  // /admin/taixe/camera?maTX=… : bo sung giay to cho ho so da co -> dien san ly lich hien tai
  useEffect(() => {
    if (!maTXCo) return
    let huy = false
    goiApi('/api/ho-so-tai-xe/' + encodeURIComponent(maTXCo))
      .then((t) => {
        if (huy || !t) return
        setForm({
          hoTen: t.hoTen || '',
          soGiayTo: t.soGiayTo || '',
          ngaySinh: ngay(t.ngaySinh),
          gioiTinh: t.gioiTinh || '',
          ngayCapCCCD: ngay(t.ngayCapCCCD),
          diaChi: t.diaChi || '',
          dienThoai: t.dienThoai || '',
          soGPLX: t.soGPLX || '',
          hangGPLX: t.hangGPLX || '',
          hanGPLX: ngay(t.hanGPLX),
          bienSo: t.bienSo || '',
          ghiChu: t.ghiChu || '',
        })
      })
      .catch((e) => bao.loi(e.message || 'Không tải được hồ sơ tài xế.'))
    return () => {
      huy = true
    }
  }, [maTXCo, bao])

  // ---------------------------------------------------------------- ve lop phu
  const ve = useCallback((rong, cao, ham) => {
    const c = lopRef.current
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
    if (!ham || !rong) return
    const ti = Math.min(w / rong, h / cao)
    ham(g, (x, y) => [(w - rong * ti) / 2 + x * ti, (h - cao * ti) / 2 + y * ti], ti)
  }, [])

  const dungCamera = useCallback(() => {
    vongRef.current += 1
    moRef.current += 1
    setDangMo(false)
    luongRef.current?.getTracks().forEach((t) => t.stop())
    luongRef.current = null
    if (videoRef.current) videoRef.current.srcObject = null
    setDangChay(false)
    setOnDinh(0)
    ve(0, 0, null)
  }, [ve])

  useEffect(() => {
    conRef.current = true
    return () => {
      conRef.current = false
      dungCamera()
    }
  }, [dungCamera])

  // dong ho "AI dang doc… n giay": doc to phieu mat 5-25 giay tuy GPU — cho nguoi dung thay he thong van chay
  useEffect(() => {
    if (!dangDoc) return
    const t0 = Date.now()
    setGiayDoc(0)
    const id = setInterval(() => setGiayDoc(Math.floor((Date.now() - t0) / 1000)), 500)
    return () => clearInterval(id)
  }, [dangDoc])

  // ---------------------------------------------------------------- buoc 1: phieu thong tin
  // doc xong 1 mat the: 1,5 giay sau mo lai vong chup cho mat con lai (neu van o buoc 1 va camera dang bat)
  const henChupTiep = useCallback(() => {
    setTimeout(() => {
      if (conRef.current && buocRef.current === 'phieu' && luongRef.current && !dangDocRef.current) batVongRef.current?.('phieu')
    }, 1500)
  }, [])

  const docPhieu = useCallback(
    async (video, gocNho, tiNho) => {
      setDangDoc(true)
      dangDocRef.current = true
      const mat = matRef.current
      setTrangThai(mat === 'sau' ? 'Đã chụp mặt sau — AI đang đọc ngày cấp (vài giây)…' : 'Đã chụp — AI đang đọc tờ phiếu (vài giây)…')
      try {
        // chup lai o do phan giai cao nhat cua camera (chu nho tren to A4 can du diem anh), goc doi theo ti le
        const lon = chupKhung(video, 3840, 0.92)
        const goc = gocNho ? gocNho.map(([x, y]) => [(x / tiNho) * lon.ti, (y / tiNho) * lon.ti]) : null
        const f0 = formRef.current
        const r = await goiApi('/api/ai-thi-giac/giay-to/doc', {
          method: 'POST',
          body: { anh: lon.anh, goc, mat: mat || undefined, ngaySinh: f0.ngaySinh || undefined, soCCCD: f0.soGiayTo || undefined },
        })
        const t = r.truong || {}
        r.maDoc = ++demDocRef.current
        setDocCuoi(r)
        if (r.loai === 'giay_trang') {
          // giay trang / mat khong co chu: khong dien gi, cho dua mat co chu vao (vong chup tu mo lai)
          if (buocRef.current === 'phieu') {
            setTrangThai('Không có chữ trên giấy (giấy trắng) — đưa mặt có chữ vào khung, hệ thống tự chụp lại.')
            henChupTiep()
          } else bao.loi('Tờ giấy vừa chụp không có chữ — quay lại bước 1 để chụp lại.')
          return false
        }
        if (r.loai === 'van_ban' || r.loai === 'khac') {
          // giay tu do (chu in / chu viet tay) hoac khong nhan ra: hien chu doc duoc, KHONG dien vao ho so
          setVanBanSua(r.vanBan || '')
          if (buocRef.current === 'phieu')
            setTrangThai(
              r.loai === 'van_ban'
                ? `Đã đọc chữ trên giấy trong ${(r.ms / 1000).toFixed(1)} giây — xem, sửa bên phải rồi lưu vào kho giấy tờ.`
                : 'Không nhận ra loại giấy tờ — xem kết quả AI bên phải, hoặc bấm “Chụp ngay” để chụp lại.',
            )
          else bao.thanhCong('Đã đọc chữ trên giấy — xem ở bước 1.')
          return true
        }
        if (mat === 'sau' || r.loai === 'cccd_mat_sau') {
          // MAT SAU: chi ngay cap (+ noi cu tru voi the Can cuoc moi); khong de len ho ten, so CCCD cua mat truoc
          setPhieuSau(r)
          setForm((f) => ({ ...f, ngayCapCCCD: t.ngayCapCCCD || f.ngayCapCCCD, diaChi: f.diaChi || t.diaChi || '' }))
          matRef.current = ''
          const conTruoc = !phieuRef.current
          setChoMat(conTruoc ? 'truoc' : '')
          if (buocRef.current === 'phieu')
            setTrangThai(
              conTruoc
                ? 'Đã đọc MẶT SAU. Lật thẻ, đưa MẶT TRƯỚC vào khung — tự chụp khi giữ yên, hoặc bấm “Chụp ngay”.'
                : `Đã đọc mặt sau trong ${(r.ms / 1000).toFixed(1)} giây` +
                    (t.ngayCapCCCD ? ' — ngày cấp ' + t.ngayCapCCCD.split('-').reverse().join('/') : ' — chưa thấy ngày cấp') +
                    '. Kiểm tra lại các trường bên phải.',
            )
          else bao.thanhCong('Đã đọc mặt sau thẻ CCCD — kiểm tra lại ở bước 1.')
          if (conTruoc) henChupTiep()
          return true
        }
        setPhieu(r)
        setForm((f) => ({
          ...f,
          hoTen: t.hoTen || f.hoTen,
          soGiayTo: t.soCCCD || f.soGiayTo,
          ngaySinh: t.ngaySinh || f.ngaySinh,
          gioiTinh: t.gioiTinh || f.gioiTinh,
          ngayCapCCCD: t.ngayCapCCCD || f.ngayCapCCCD,
          diaChi: t.diaChi || f.diaChi,
          dienThoai: t.dienThoai || f.dienThoai,
          soGPLX: t.soGPLX || f.soGPLX,
          hangGPLX: t.hangGPLX || f.hangGPLX,
          hanGPLX: t.hanGPLX || f.hanGPLX,
          bienSo: t.bienSo || f.bienSo,
          ghiChu: [t.congTy && 'Đơn vị vận tải: ' + t.congTy, t.soContainer && 'Container trên phiếu: ' + t.soContainer, t.ghiChu]
            .filter(Boolean)
            .join('. ') || f.ghiChu,
        }))
        // MAT TRUOC the CCCD: ngay cap in o mat sau -> nhac lat the, vong chup chay lai cho mat sau
        if (r.loai === 'cccd_mat_truoc' && !phieuSauRef.current) {
          matRef.current = 'sau'
          setChoMat('sau')
          if (buocRef.current === 'phieu') {
            setTrangThai('Đã đọc MẶT TRƯỚC thẻ CCCD. Lật thẻ, đưa MẶT SAU vào khung để lấy ngày cấp — tự chụp khi giữ yên, hoặc bấm “Chụp mặt sau”.')
            henChupTiep()
          } else bao.thanhCong('Đã đọc mặt trước thẻ của ' + (t.hoTen || 'tài xế') + ' — quay lại bước 1 để chụp mặt sau (ngày cấp).')
          return true
        }
        // nguoi dung co the da sang buoc bien so trong luc AI doc -> khong de trang thai cua buoc do, bao bang thong bao
        if (buocRef.current === 'phieu') setTrangThai(`Đã đọc xong trong ${(r.ms / 1000).toFixed(1)} giây — kiểm tra lại các trường bên phải.`)
        else bao.thanhCong('Đã đọc xong phiếu thông tin của ' + (t.hoTen || 'tài xế') + ' — kiểm tra lại ở bước 1.')
        return true
      } catch (e) {
        bao.loi(e.message || 'Không đọc được tờ phiếu.')
        if (buocRef.current === 'phieu' && luongRef.current) {
          setTrangThai('Chưa đọc được — đưa tờ phiếu vào lại khung hình, hệ thống sẽ tự chụp lại.')
          setTimeout(() => {
            if (conRef.current && buocRef.current === 'phieu' && luongRef.current && !dangDocRef.current) batVongRef.current?.('phieu')
          }, 1500)
        }
        return false
      } finally {
        setDangDoc(false)
        dangDocRef.current = false
        // xoa khung to giay ve luc chup: camera van chay, khung cu dung yen tren hinh moi (vd da cat phieu, dua container
        // vao) trong nhu he thong dang khoanh vat khac lam "to giay" (do 01/12/2026). Vong chup mo lai se ve khung moi.
        ve(0, 0, null)
        setOnDinh(0)
      }
    },
    [bao, henChupTiep, ve],
  )

  const vongPhieu = useCallback(
    async (token) => {
      const v = videoRef.current
      let truoc = null
      let dem = 0
      const matSau = matRef.current === 'sau'
      setTrangThai(
        matSau
          ? 'Lật thẻ — đưa MẶT SAU thẻ CCCD vào khung, giữ yên khoảng 1 giây hoặc bấm “Chụp mặt sau”.'
          : 'Đưa cả tờ phiếu thông tin vào khung hình, giữ yên khoảng 1 giây…',
      )
      while (vongRef.current === token) {
        if (document.hidden || v.readyState < 2) {
          await cho(250)
          continue
        }
        const t0 = performance.now()
        const k = chupKhung(v, 960, 0.8)
        let r
        try {
          r = await goiApi('/api/ai-thi-giac/giay-to/khung', { method: 'POST', body: { anh: k.anh } })
        } catch (e) {
          setTrangThai(e.message)
          await cho(800)
          continue
        }
        if (vongRef.current !== token) break
        const cheo = Math.hypot(r.rong, r.cao)
        const yen = r.co && truoc && lechGoc(r.goc, truoc, cheo) < LECH_TOI_DA && r.doNet >= DO_NET_TOI_THIEU
        dem = r.co ? (yen ? dem + 1 : 0) : 0
        truoc = r.co ? r.goc : null
        setOnDinh(Math.min(1, dem / KHUNG_ON_DINH))
        ve(r.rong, r.cao, (g, doi) => {
          if (!r.co) return
          g.lineWidth = 4
          g.strokeStyle = dem >= KHUNG_ON_DINH ? '#22c55e' : '#f59e0b'
          g.fillStyle = dem >= KHUNG_ON_DINH ? 'rgba(34,197,94,0.12)' : 'rgba(245,158,11,0.10)'
          g.beginPath()
          r.goc.forEach(([x, y], i) => (i ? g.lineTo(...doi(x, y)) : g.moveTo(...doi(x, y))))
          g.closePath()
          g.fill()
          g.stroke()
        })
        if (!r.co)
          setTrangThai(
            matSau
              ? 'Chưa thấy mép thẻ — đưa cả 4 góc MẶT SAU thẻ vào khung, nền phía sau tối hơn thẻ, hoặc bấm “Chụp mặt sau”.'
              : 'Chưa thấy tờ giấy — đưa cả 4 góc tờ phiếu vào khung hình, nền phía sau tối hơn giấy.',
          )
        else if (r.doNet < DO_NET_TOI_THIEU) setTrangThai('Ảnh hơi nhòe — giữ yên tay hoặc đưa giấy ra xa một chút để camera lấy nét.')
        else if (dem < KHUNG_ON_DINH) setTrangThai('Đã thấy tờ phiếu — giữ yên…')
        if (dem >= KHUNG_ON_DINH) {
          vongRef.current += 1 // dung vong
          await docPhieu(v, r.goc, k.ti)
          break
        }
        const da = performance.now() - t0
        if (da < 140) await cho(140 - da)
      }
    },
    [docPhieu, ve],
  )

  // ---------------------------------------------------------------- buoc 2 + 3: bien so / container
  const vongNhanDien = useCallback(
    async (token, loai) => {
      const v = videoRef.current
      const phien = taoMaPhien()
      const t0 = performance.now()
      setTrangThai(loai === 'bien-so' ? 'Đưa biển số xe vào khung hình…' : 'Đưa mã số trên cửa / hông container vào khung hình…')
      while (vongRef.current === token) {
        if (document.hidden || v.readyState < 2) {
          await cho(250)
          continue
        }
        const batDau = performance.now()
        const k = chupKhung(v, 1280, 0.85)
        let r
        try {
          r = await goiApi('/api/ai-thi-giac/camera/khung', { method: 'POST', body: { phien, loai, t: (performance.now() - t0) / 1000, anh: k.anh } })
        } catch (e) {
          setTrangThai(e.message)
          await cho(800)
          continue
        }
        if (vongRef.current !== token) break
        const kh = r.khung || {}
        ve(r.rong, r.cao, (g, doi) => {
          const hop = (h, mau, nhan) => {
            const [a, b] = doi(h[0], h[1])
            const [c, d] = doi(h[2], h[3])
            g.lineWidth = 3
            g.strokeStyle = mau
            g.strokeRect(a, b, c - a, d - b)
            if (nhan) {
              g.font = '600 16px system-ui'
              g.fillStyle = mau
              g.fillRect(a, b - 24, g.measureText(nhan).width + 10, 22)
              g.fillStyle = '#fff'
              g.fillText(nhan, a + 5, b - 7)
            }
          }
          if (kh.bien) hop(kh.bien.hop, kh.bien.chac ? '#22c55e' : '#eab308', kh.bien.giaTri && dinhDangBienSo(kh.bien.giaTri))
          if (kh.cont) kh.cont.vung.forEach((vg, i) => hop(vg.hop, '#f97316', i === 0 ? kh.cont.giaTri : null))
        })
        const chot = (r.doiTuong || []).find((d) => d.daChot && r.vuaChot?.includes(d.ma))
        if (chot) {
          setDeXuat(null)
          vongRef.current += 1
          let anh = null
          if (loai === 'bien-so' && kh.bien?.hop) anh = catVung(k.canvas, kh.bien.hop.map((x) => x * 1), 0.6)
          else if (kh.cont?.vung?.length) {
            const vs = kh.cont.vung.map((vg) => vg.hop)
            anh = catVung(k.canvas, [Math.min(...vs.map((h) => h[0])), Math.min(...vs.map((h) => h[1])), Math.max(...vs.map((h) => h[2])), Math.max(...vs.map((h) => h[3]))], 0.35)
          }
          if (!anh) anh = k.anh
          const kq = { giaTri: chot.giaTri, anh, giay: chot.giayDenKhiChot, soKhung: chot.soKhungDongY }
          if (loai === 'bien-so') {
            setBien(kq)
            setForm((f) => ({ ...f, bienSo: dinhDangBienSo(chot.giaTri) }))
          } else setCont(kq)
          setTrangThai(`Đã chốt ${loai === 'bien-so' ? dinhDangBienSo(chot.giaTri) : chot.giaTri} sau ${chot.giayDenKhiChot} giây.`)
          goiApi('/api/ai-thi-giac/camera/' + encodeURIComponent(phien), { method: 'DELETE' }).catch(() => {})
          break
        }
        const dangDocDuoc = (r.doiTuong || []).find((d) => d.dangThay)
        if (dangDocDuoc)
          setTrangThai(
            `Đang đọc ${loai === 'bien-so' ? dinhDangBienSo(dangDocDuoc.giaTri) : dangDocDuoc.giaTri} — ${dangDocDuoc.soKhungDongY} khung khớp, giữ yên…`,
          )
        // de xuat cho nguoi truc: chuoi dang doc dung mau (bien VN / ma container) + anh cat vung + do tin cay trung binh
        const hopLeMau = (g) => (loai === 'bien-so' ? /^\d{2}[A-Z][A-Z0-9]?\d{3,6}$/ : /^[A-Z]{4}\d{7}$/).test(g || '')
        if (dangDocDuoc && hopLeMau(dangDocDuoc.giaTri)) {
          const p0 = (dangDocDuoc.phieu || [])[0]
          let anhDx = null
          if (loai === 'bien-so' && kh.bien?.hop) anhDx = catVung(k.canvas, kh.bien.hop, 0.6)
          else if (kh.cont?.vung?.length) {
            const vs = kh.cont.vung.map((vg) => vg.hop)
            anhDx = catVung(k.canvas, [Math.min(...vs.map((h) => h[0])), Math.min(...vs.map((h) => h[1])), Math.max(...vs.map((h) => h[2])), Math.max(...vs.map((h) => h[3]))], 0.35)
          }
          setDeXuat((cu) => ({
            loai,
            phien,
            giaTri: dangDocDuoc.giaTri,
            soKhung: dangDocDuoc.soKhungDongY,
            tc: p0 && p0.soKhung ? p0.trongSo / p0.soKhung : null,
            giay: Math.round((performance.now() - t0) / 100) / 10,
            anh: anhDx || (cu && cu.giaTri === dangDocDuoc.giaTri ? cu.anh : null) || k.anh,
          }))
        }
        const da = performance.now() - batDau
        if (da < 200) await cho(200 - da)
      }
    },
    [ve],
  )

  const batVong = useCallback(
    (b) => {
      const token = ++vongRef.current
      setOnDinh(0)
      ve(0, 0, null)
      if (b === 'phieu') vongPhieu(token)
      else if (b === 'bien') vongNhanDien(token, 'bien-so')
      else if (b === 'cont') vongNhanDien(token, 'container')
      else setTrangThai('')
    },
    [ve, vongNhanDien, vongPhieu],
  )
  batVongRef.current = batVong

  const moCamera = useCallback(
    async (ma) => {
      setLoiCam('')
      if (!navigator.mediaDevices?.getUserMedia) {
        setLoiCam('Trình duyệt không hỗ trợ camera (cần HTTPS hoặc localhost).')
        return
      }
      dungCamera()
      const lan = ++moRef.current
      setDangMo(true)
      try {
        const luong = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: ma
            ? { deviceId: { exact: ma }, width: { ideal: 1920 }, height: { ideal: 1080 } }
            : { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        })
        if (lan !== moRef.current || !conRef.current || !videoRef.current) {
          luong.getTracks().forEach((t) => t.stop()) // da tat / da mo lan khac / da roi trang trong luc cho quyen
          return
        }
        luongRef.current = luong
        videoRef.current.srcObject = luong
        await videoRef.current.play()
        setThietBi((await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput'))
        setMaTB(luong.getVideoTracks()[0]?.getSettings?.().deviceId || ma || '')
        setDangChay(true)
        batVong(buocRef.current)
      } catch (e) {
        if (lan === moRef.current)
          setLoiCam(e?.name === 'NotAllowedError' ? 'Bạn chưa cho phép dùng camera.' : 'Không mở được camera: ' + (e?.message || e?.name))
      } finally {
        if (lan === moRef.current) setDangMo(false)
      }
    },
    [batVong, dungCamera],
  )

  // doi buoc: dung vong cu, chay vong cua buoc moi (neu camera dang bat va buoc do chua co ket qua)
  const sangBuoc = (b) => {
    setBuoc(b)
    buocRef.current = b
    vongRef.current += 1
    setOnDinh(0)
    ve(0, 0, null)
    setTrangThai('')
    setDeXuat(null)
    const daCo = (b === 'phieu' && ((phieu && !choMat) || dangDocRef.current)) || (b === 'bien' && bien) || (b === 'cont' && cont)
    const laCamera = b === 'phieu' || b === 'bien' || b === 'cont'
    if (!laCamera) dungCamera() // buoc can / luu khong can camera: tat han (den camera tat)
    else if (dangChay && !daCo) batVong(b)
    if (b === 'can') timPhieuCan()
  }

  // ---------------------------------------------------------------- kho giay to
  // Luu 1 ket qua doc vao kho giay to (/admin/giay-to). Da luu roi ma nay co ho so -> chi gan ho so (PUT), khong luu trung anh.
  async function luuKho(doc, { vanBan, maTX } = {}) {
    if (!doc?.anhPhang) return null
    const cu = daKhoRef.current[doc.maDoc]
    if (cu && !maTX) return cu.id
    setDangLuuKho(true)
    try {
      if (cu) {
        await goiApi('/api/giay-to-quet/' + cu.id, { method: 'PUT', body: { tieuDe: cu.tieuDe, vanBan: cu.vanBan, maTX } })
        return cu.id
      }
      const t = doc.truong || {}
      const vb = (vanBan ?? doc.vanBan ?? '').trim() || null
      const tieuDe = (t.hoTen || (vb || '').split('\n')[0] || doc.tenLoai || '').slice(0, 150)
      const kq = await goiApi('/api/giay-to-quet', {
        method: 'POST',
        body: {
          loai: ['phieu', 'cccd_mat_truoc', 'cccd_mat_sau', 'gplx', 'van_ban', 'khac'].includes(doc.loai) ? doc.loai : 'khac',
          anh: doc.anhPhang,
          tieuDe,
          vanBan: vb,
          noiDung: JSON.stringify({ truong: doc.truong, canhBao: doc.canhBao, moHinh: doc.moHinh, msDoc: doc.msDoc, netChu: doc.netChu }),
          maTX: maTX ?? null,
        },
      })
      daKhoRef.current = { ...daKhoRef.current, [doc.maDoc]: { id: kq.id, tieuDe, vanBan: vb } }
      setDaKho(daKhoRef.current)
      if (!maTX) bao.thanhCong(kq.thongBao || 'Đã lưu vào kho giấy tờ.')
      return kq.id
    } catch (e) {
      bao.loi((maTX ? 'Hồ sơ đã lưu nhưng chưa đưa được ảnh vào kho giấy tờ: ' : '') + (e.message || 'Lưu vào kho giấy tờ thất bại.'))
      return null
    } finally {
      setDangLuuKho(false)
    }
  }

  const luuKhoGiayThe = async () => {
    for (const d of [phieu, phieuSau]) if (d?.anhPhang) await luuKho(d)
  }

  const xoaMatThe = () => {
    setPhieuSau(null)
    setChoMat('')
    matRef.current = ''
  }

  const boQuaMatSau = () => {
    vongRef.current += 1 // dung vong chup
    xoaMatThe()
    setOnDinh(0)
    ve(0, 0, null)
    setTrangThai('Đã bỏ qua mặt sau — nhập ngày cấp CCCD bằng tay nếu cần.')
  }

  // nguoi truc nhin bien / ma that, thay khop chuoi AI dang doc -> chot tay (ghi ro la xac nhan tay trong ho so)
  const xacNhanDeXuat = () => {
    const d = deXuat
    if (!d) return
    vongRef.current += 1 // dung vong nhan dien
    const kq = { giaTri: d.giaTri, anh: d.anh, giay: d.giay, soKhung: d.soKhung, xacNhanTay: true, doTinCay: d.tc }
    if (d.loai === 'bien-so') {
      setBien(kq)
      setForm((f) => ({ ...f, bienSo: dinhDangBienSo(d.giaTri) }))
    } else setCont(kq)
    setDeXuat(null)
    ve(0, 0, null)
    setTrangThai(`Đã xác nhận ${d.loai === 'bien-so' ? dinhDangBienSo(d.giaTri) : d.giaTri} (người trực đối chiếu) sau ${d.giay} giây.`)
    goiApi('/api/ai-thi-giac/camera/' + encodeURIComponent(d.phien), { method: 'DELETE' }).catch(() => {})
  }

  const lamLai = (b) => {
    setDeXuat(null)
    if (b === 'phieu') {
      setPhieu(null)
      xoaMatThe()
      setDocCuoi(null)
      setVanBanSua('')
    }
    if (b === 'bien') setBien(null)
    if (b === 'cont') setCont(null)
    if (dangChay) batVong(b)
  }

  const chupNgay = async () => {
    const v = videoRef.current
    if (!v || v.readyState < 2) return
    vongRef.current += 1
    await docPhieu(v, null, 1)
  }

  // ---------------------------------------------------------------- buoc 4: can xe
  async function timPhieuCan() {
    const bs = form.bienSo || bien?.giaTri || ''
    const sc = cont?.giaTri || ''
    if (!bs && !sc) {
      setGoiYCan(null)
      return
    }
    try {
      const r = await goiApi('/api/ho-so-tai-xe/phieu-can-gan-nhat?bienSo=' + encodeURIComponent(bs) + '&soCont=' + encodeURIComponent(sc))
      setGoiYCan(r?.co ? r : false)
    } catch {
      setGoiYCan(false)
    }
  }

  const dungPhieuCan = (p) => {
    const tong = Math.max(p.canLan1, p.canLan2 ?? 0)
    const bi = p.canLan2 == null ? '' : Math.min(p.canLan1, p.canLan2)
    setCan({ tongKg: String(tong), biKg: String(bi), hangKg: p.khoiLuongHang == null ? '' : String(p.khoiLuongHang), soPhieuCan: p.soPhieu || '' })
  }

  const hangTinh = can.tongKg && can.biKg ? Math.max(0, Number(can.tongKg) - Number(can.biKg)) : null

  // ---------------------------------------------------------------- buoc 5: luu
  async function luu() {
    if (!form.soGiayTo.trim()) {
      bao.loi('Thiếu số CCCD — nhập ở bước Phiếu thông tin.')
      setBuoc('phieu')
      return
    }
    setDangLuu(true)
    try {
      const kq = await goiApi('/api/ho-so-tai-xe', {
        method: 'POST',
        body: {
          soGiayTo: form.soGiayTo.trim(),
          loaiGiayTo: 'CCCD',
          hoTen: form.hoTen,
          ngaySinh: form.ngaySinh || null,
          gioiTinh: form.gioiTinh,
          ngayCapCCCD: form.ngayCapCCCD || null,
          diaChi: form.diaChi,
          dienThoai: form.dienThoai,
          soGPLX: form.soGPLX,
          hangGPLX: form.hangGPLX,
          hanGPLX: form.hanGPLX || null,
          bienSo: form.bienSo,
          ghiChu: form.ghiChu.slice(0, 300),
        },
      })
      const maTX = kq.id
      if (daGuiRef.current.maTX !== maTX) daGuiRef.current = { maTX, loai: new Set() }
      const da = daGuiRef.current.loai
      // khoa: chong luu trung khi bam Luu lai (2 mat the CCCD cung loai PhieuThongTin nen can khoa rieng)
      const them = async ({ khoa, ...body }) => {
        const k = khoa || body.loai
        if (da.has(k)) return // da luu o lan bam truoc (loi o tai lieu sau) -> khong them ban sao
        await goiApi('/api/ho-so-tai-xe/' + maTX + '/tai-lieu', { method: 'POST', body })
        da.add(k)
      }
      if (phieu?.anhPhang)
        await them({
          loai: 'PhieuThongTin',
          giaTri: phieu.loai === 'cccd_mat_truoc' ? 'Mặt trước CCCD' : undefined,
          anh: phieu.anhPhang,
          noiDung: JSON.stringify({ truong: phieu.truong, canhBao: phieu.canhBao, moHinh: phieu.moHinh, msDoc: phieu.msDoc }),
        })
      if (phieuSau?.anhPhang)
        await them({
          khoa: 'PhieuMatSau',
          loai: 'PhieuThongTin',
          giaTri: 'Mặt sau CCCD',
          anh: phieuSau.anhPhang,
          noiDung: JSON.stringify({ mat: 'sau', truong: phieuSau.truong, canhBao: phieuSau.canhBao, moHinh: phieuSau.moHinh, msDoc: phieuSau.msDoc }),
        })
      if (bien?.anh) await them({ loai: 'BienSo', giaTri: bien.giaTri, anh: bien.anh, noiDung: JSON.stringify({ giayChot: bien.giay, soKhung: bien.soKhung, xacNhanTay: !!bien.xacNhanTay, doTinCay: bien.doTinCay ?? null }) })
      if (cont?.anh) await them({ loai: 'Container', giaTri: cont.giaTri, anh: cont.anh, noiDung: JSON.stringify({ giayChot: cont.giay, soKhung: cont.soKhung, xacNhanTay: !!cont.xacNhanTay, doTinCay: cont.doTinCay ?? null }) })
      const so = (x) => (x === '' || x == null ? null : Number(x))
      if (can.tongKg || can.biKg || can.hangKg || hangTinh != null)
        await them({
          loai: 'CanXe',
          giaTri: can.soPhieuCan || null,
          canTongKg: so(can.tongKg),
          canBiKg: so(can.biKg),
          canHangKg: so(can.hangKg) ?? hangTinh,
          soPhieuCan: can.soPhieuCan || null,
        })
      // luu luon anh giay vao kho giay to, gan vao ho so vua lap (loi o day khong lam hong ho so da luu)
      for (const d of [phieu, phieuSau]) if (d?.anhPhang) await luuKho(d, { maTX })
      setDaLuu({ maTX, hoTen: form.hoTen || form.soGiayTo })
      bao.thanhCong(kq.thongBao || 'Đã lưu hồ sơ.')
      dungCamera()
    } catch (e) {
      bao.loi(e.message || 'Lưu hồ sơ thất bại.')
    } finally {
      setDangLuu(false)
    }
  }

  const lapMoi = () => {
    setPhieu(null)
    xoaMatThe()
    setDocCuoi(null)
    setVanBanSua('')
    setBien(null)
    setCont(null)
    setForm(FORM_RONG)
    setCan({ tongKg: '', biKg: '', hangKg: '', soPhieuCan: '' })
    setGoiYCan(null)
    setDaLuu(null)
    daGuiRef.current = { maTX: null, loai: new Set() }
    setBuoc('phieu')
    buocRef.current = 'phieu'
  }

  const xong = { phieu: !!phieu, bien: !!bien, cont: !!cont, can: !!(can.tongKg || can.hangKg), luu: !!daLuu }
  const chiSo = BUOC.findIndex((b) => b.ma === buoc)
  const coCamera = buoc === 'phieu' || buoc === 'bien' || buoc === 'cont'
  // mat sau da cho ngay cap -> bo canh bao "ngay cap khong hop ly" cua mat truoc (mat truoc khong in ngay cap)
  const canhBaoPhieu = [
    ...(phieu?.canhBao || []).filter((c) => !(phieuSau?.truong?.ngayCapCCCD && c.startsWith('Ngày cấp CCCD'))),
    ...(phieuSau?.canhBao || []).map((c) => 'Mặt sau: ' + c),
  ]
  const haiMat = !!(phieu?.anhPhang && phieuSau?.anhPhang)

  return (
    <div className="tx-lap-ho-so">
      <XemAnhLon src={xemAnh} alt="Tờ phiếu thông tin đã làm phẳng" dong={() => setXemAnh(null)} />
      <ol className="tx-buoc" aria-label="Các bước lập hồ sơ">
        {BUOC.map((b, i) => (
          <li key={b.ma} className={(b.ma === buoc ? 'dang ' : '') + (xong[b.ma] ? 'xong' : '')}>
            <button type="button" onClick={() => sangBuoc(b.ma)} aria-current={b.ma === buoc ? 'step' : undefined} disabled={!!daLuu}>
              <span className="tx-buoc-so">{xong[b.ma] ? <i className="bi bi-check-lg" /> : i + 1}</span>
              <span>{b.ten}</span>
            </button>
          </li>
        ))}
      </ol>

      {daLuu ? (
        <TheNoiDung tieuDe="Đã lưu hồ sơ" icon="bi-check2-circle">
          <p className="mb-3">
            Hồ sơ của <b>{daLuu.hoTen}</b> đã lưu kèm {phieuSau ? 'ảnh 2 mặt thẻ CCCD' : 'ảnh phiếu thông tin'}
            {bien ? ', ảnh biển số' : ''}
            {cont ? ', ảnh mã container' : ''}
            {xong.can ? ' và thông tin cân xe' : ''}.
          </p>
          <div className="d-flex gap-2 flex-wrap">
            <Link className="btn btn-primary" to={'/admin/taixe/' + daLuu.maTX}>
              <i className="bi bi-person-vcard me-1" />
              Mở hồ sơ tài xế
            </Link>
            <button type="button" className="btn btn-outline-primary" onClick={lapMoi}>
              <i className="bi bi-plus-lg me-1" />
              Lập hồ sơ khác
            </button>
          </div>
        </TheNoiDung>
      ) : (
        <div className="row g-3">
          <div className="col-12 col-xl-7">
            <TheNoiDung tieuDe={coCamera ? 'Camera — ' + BUOC[chiSo].ten.toLowerCase() : BUOC[chiSo].ten} icon={BUOC[chiSo].icon}>
              {/* video LUON gan (chi an) — go ra roi gan lai thi mat srcObject, camera mo lai se den */}
              <div className={coCamera ? '' : 'd-none'}>
                  <div className="d-flex flex-wrap gap-2 align-items-center mb-2">
                    {dangChay ? (
                      <button type="button" className="btn btn-sm btn-outline-danger" onClick={dungCamera}>
                        <i className="bi bi-stop-circle me-1" />
                        Tắt camera
                      </button>
                    ) : (
                      <button type="button" className="btn btn-sm btn-primary" disabled={dangMo} onClick={() => moCamera(maTB)}>
                        {dangMo ? <span className="spinner-border spinner-border-sm me-1" /> : <i className="bi bi-camera-video me-1" />}
                        Bật camera
                      </button>
                    )}
                    {thietBi.length > 1 && (
                      <select className="form-select form-select-sm w-auto" value={maTB} disabled={dangMo} aria-label="Chọn camera" onChange={(e) => moCamera(e.target.value)}>
                        {thietBi.map((d, i) => (
                          <option key={d.deviceId || i} value={d.deviceId}>
                            {d.label || 'Camera ' + (i + 1)}
                          </option>
                        ))}
                      </select>
                    )}
                    {buoc === 'phieu' && dangChay && (!phieu || choMat) && (
                      <button type="button" className="btn btn-sm btn-outline-secondary ms-auto" disabled={dangDoc} onClick={chupNgay}>
                        <i className={'bi me-1 ' + (choMat === 'sau' ? 'bi-arrow-repeat' : 'bi-camera')} />
                        {choMat === 'sau' ? 'Chụp mặt sau' : 'Chụp ngay'}
                      </button>
                    )}
                    {buoc === 'phieu' && choMat === 'sau' && (
                      <button type="button" className="btn btn-sm btn-outline-secondary" disabled={dangDoc} onClick={boQuaMatSau}>
                        Bỏ qua mặt sau
                      </button>
                    )}
                  </div>
                  {loiCam && <div className="alert alert-danger small py-2">{loiCam}</div>}
                  <div className="cs-video cs-camera">
                    <video ref={videoRef} muted playsInline aria-label="Hình camera" />
                    <canvas ref={lopRef} aria-hidden="true" />
                    {!dangChay && (
                      <div className="cs-camera-trong">
                        <i className="bi bi-webcam fs-1 d-block mb-2" />
                        Bấm “Bật camera”.{' '}
                        {buoc === 'phieu'
                          ? 'Đưa cả tờ phiếu thông tin tài xế vào khung hình, hệ thống tự chụp khi giấy đứng yên.'
                          : buoc === 'bien'
                            ? 'Đưa biển số xe vào khung hình.'
                            : 'Đưa mã số container vào khung hình.'}
                      </div>
                    )}
                    {buoc === 'phieu' && dangChay && (!phieu || choMat) && onDinh > 0 && (
                      <div className="tx-on-dinh" style={{ '--tx-on-dinh': onDinh }} aria-label="Đang giữ yên" />
                    )}
                    {dangDoc && (
                      <div className="cs-camera-trong tx-dang-doc">
                        <span className="spinner-border mb-2" />
                        {choMat === 'sau' ? 'AI đang đọc mặt sau thẻ…' : 'AI đang đọc tờ phiếu…'} {giayDoc > 0 && <span className="ms-1">{giayDoc} giây</span>}
                        <div className="small opacity-75 mt-1">Ảnh đã chụp xong — có thể cất tờ giấy và sang bước Biển số trong lúc chờ.</div>
                      </div>
                    )}
                  </div>
                  <div className="small mt-2 text-body-secondary" role="status" aria-live="polite">
                    {trangThai || ' '}
                  </div>
              </div>

              {buoc === 'can' && (
                <div>
                  <p className="small text-body-secondary">
                    Khối lượng xe theo biển số <b>{form.bienSo || bien?.giaTri || '—'}</b>
                    {cont ? (
                      <>
                        {' '}
                        / container <b>{cont.giaTri}</b>
                      </>
                    ) : null}
                    . Lấy từ phiếu cân gần nhất hoặc nhập tay.
                  </p>
                  {goiYCan && (
                    <div className="alert alert-info small d-flex flex-wrap align-items-center gap-2">
                      <span>
                        Phiếu cân <b>{goiYCan.soPhieu}</b>: lần 1 {dinhDangSo(goiYCan.canLan1)} kg
                        {goiYCan.canLan2 != null && <> · lần 2 {dinhDangSo(goiYCan.canLan2)} kg</>}
                        {goiYCan.khoiLuongHang != null && <> · hàng {dinhDangSo(goiYCan.khoiLuongHang)} kg</>}
                      </span>
                      <button type="button" className="btn btn-sm btn-primary ms-auto" onClick={() => dungPhieuCan(goiYCan)}>
                        Dùng phiếu cân này
                      </button>
                    </div>
                  )}
                  {goiYCan === false && <div className="alert alert-secondary small">Chưa có phiếu cân nào cho xe / container này — nhập tay nếu có.</div>}
                  <div className="row g-2">
                    {[
                      ['tongKg', 'Khối lượng toàn bộ (kg)'],
                      ['biKg', 'Khối lượng bì / xe không (kg)'],
                      ['hangKg', 'Khối lượng hàng (kg)'],
                      ['soPhieuCan', 'Số phiếu cân'],
                    ].map(([k, nhan]) => (
                      <div className="col-sm-6" key={k}>
                        <label className="form-label small mb-1" htmlFor={'can-' + k}>
                          {nhan}
                        </label>
                        <input
                          id={'can-' + k}
                          className="form-control"
                          inputMode={k === 'soPhieuCan' ? 'text' : 'decimal'}
                          value={can[k]}
                          placeholder={k === 'hangKg' && hangTinh != null ? String(hangTinh) : ''}
                          onChange={(e) => setCan((c) => ({ ...c, [k]: e.target.value }))}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {buoc === 'luu' && (
                <div>
                  <ul className="list-unstyled tx-tom-tat mb-3">
                    <li className={form.soGiayTo ? 'co' : 'thieu'}>
                      <i className={'bi ' + (form.soGiayTo ? 'bi-check-circle-fill' : 'bi-exclamation-circle')} /> Thông tin tài xế:{' '}
                      <b>{form.hoTen || '—'}</b>, CCCD {form.soGiayTo || 'chưa có (bắt buộc)'}
                    </li>
                    <li className={phieu ? 'co' : 'thieu'}>
                      <i className={'bi ' + (phieu ? 'bi-check-circle-fill' : 'bi-dash-circle')} /> Ảnh phiếu thông tin{' '}
                      {phieu ? (phieuSau ? '(2 mặt thẻ CCCD)' : '') : '(chưa chụp)'}
                    </li>
                    <li className={bien ? 'co' : 'thieu'}>
                      <i className={'bi ' + (bien ? 'bi-check-circle-fill' : 'bi-dash-circle')} /> Ảnh biển số {bien ? dinhDangBienSo(bien.giaTri) : '(chưa có)'}
                    </li>
                    <li className={cont ? 'co' : 'thieu'}>
                      <i className={'bi ' + (cont ? 'bi-check-circle-fill' : 'bi-dash-circle')} /> Ảnh mã container {cont ? cont.giaTri : '(chưa có)'}
                    </li>
                    <li className={xong.can ? 'co' : 'thieu'}>
                      <i className={'bi ' + (xong.can ? 'bi-check-circle-fill' : 'bi-dash-circle')} /> Cân xe{' '}
                      {xong.can ? `${can.tongKg || '—'} kg toàn bộ, hàng ${can.hangKg || hangTinh || '—'} kg` : '(chưa có)'}
                    </li>
                  </ul>
                  <button type="button" className="btn btn-primary" disabled={dangLuu || !form.soGiayTo.trim()} onClick={luu}>
                    {dangLuu ? <span className="spinner-border spinner-border-sm me-1" /> : <i className="bi bi-save me-1" />}
                    Lưu hồ sơ tài xế
                  </button>
                </div>
              )}
            </TheNoiDung>
          </div>

          <div className="col-12 col-xl-5">
            {buoc === 'phieu' && (
              <TheNoiDung tieuDe="Thông tin đọc được" icon="bi-person-lines-fill">
                {docCuoi && (
                  <div className="d-flex flex-wrap align-items-center gap-2 small mb-2" aria-live="polite">
                    <span className={'badge fs-6 fw-semibold ' + (MAU_LOAI[docCuoi.loai] || 'text-bg-secondary')}>
                      <i className={'bi me-1 ' + (ICON_LOAI[docCuoi.loai] || 'bi-file-earmark')} />
                      {docCuoi.tenLoai || docCuoi.loai}
                    </span>
                    <span className="text-body-secondary">
                      AI nhận diện lần chụp gần nhất · {((docCuoi.ms || 0) / 1000).toFixed(1)} giây
                      {docCuoi.netChu != null && <> · {docCuoi.netChu} nét chữ</>}
                    </span>
                  </div>
                )}
                {docCuoi?.loai === 'giay_trang' && (
                  <div className="alert alert-warning small py-2">
                    <i className="bi bi-file-earmark me-1" />
                    <b>Không có chữ trên giấy.</b> Đây là giấy trắng hoặc mặt không có chữ — đưa mặt có chữ vào camera.
                  </div>
                )}
                {(docCuoi?.loai === 'van_ban' || docCuoi?.loai === 'khac') && (
                  <div className="mb-3">
                    {docCuoi.anhPhang && (
                      <button type="button" className="tx-nut-anh d-block w-100 mb-2" title="Xem ảnh lớn" onClick={() => setXemAnh(docCuoi.anhPhang)}>
                        <img className="tx-anh-phieu" src={docCuoi.anhPhang} alt="Tờ giấy vừa chụp" />
                      </button>
                    )}
                    <label className="form-label small mb-1" htmlFor="hs-van-ban">
                      Chữ đọc được trên giấy (chép nguyên văn — sửa nếu AI chép sai)
                    </label>
                    <textarea
                      id="hs-van-ban"
                      className="form-control form-control-sm"
                      rows={4}
                      value={vanBanSua}
                      placeholder={docCuoi.loai === 'khac' ? 'AI không đọc được chữ nào trên giấy này' : ''}
                      onChange={(e) => setVanBanSua(e.target.value)}
                    />
                    <div className="d-flex flex-wrap gap-2 mt-2">
                      <button type="button" className="btn btn-sm btn-primary" disabled={dangLuuKho || !!daKho[docCuoi.maDoc]} onClick={() => luuKho(docCuoi, { vanBan: vanBanSua })}>
                        <i className="bi bi-folder-plus me-1" />
                        {daKho[docCuoi.maDoc] ? 'Đã lưu vào kho' : 'Lưu vào kho giấy tờ'}
                      </button>
                      <Link className="btn btn-sm btn-outline-secondary" to="/admin/giay-to">
                        <i className="bi bi-folder2-open me-1" />
                        Mở kho giấy tờ
                      </Link>
                    </div>
                  </div>
                )}
                {(phieu?.anhPhang || phieuSau?.anhPhang) && (
                  <div className={haiMat ? 'row g-2 mb-2' : 'mb-2'}>
                    {[
                      [phieu, phieuSau ? 'Mặt trước' : ''],
                      [phieuSau, 'Mặt sau'],
                    ]
                      .filter(([x]) => x?.anhPhang)
                      .map(([x, nhan]) => (
                        <div key={nhan || 'phieu'} className={haiMat ? 'col-6' : ''}>
                          <button type="button" className="tx-nut-anh d-block w-100" title="Xem ảnh lớn" onClick={() => setXemAnh(x.anhPhang)}>
                            <img className="tx-anh-phieu" src={x.anhPhang} alt={(nhan ? nhan + ' thẻ CCCD' : 'Tờ phiếu thông tin') + ' đã làm phẳng'} />
                          </button>
                          {nhan && <div className="small text-body-secondary text-center mt-1">{nhan}</div>}
                        </div>
                      ))}
                  </div>
                )}
                {choMat && (
                  <div className="alert alert-info small py-2">
                    <i className="bi bi-arrow-repeat me-1" />
                    {choMat === 'sau'
                      ? 'Đã đọc mặt trước thẻ CCCD — lật thẻ, đưa MẶT SAU vào camera để lấy ngày cấp.'
                      : 'Đã đọc mặt sau — đưa MẶT TRƯỚC thẻ vào camera để lấy họ tên, số CCCD, ngày sinh.'}
                  </div>
                )}
                {canhBaoPhieu.length > 0 && (
                  <div className="alert alert-warning small py-2">
                    {canhBaoPhieu.map((c) => (
                      <div key={c}>{c}</div>
                    ))}
                  </div>
                )}
                {docCuoi?.vanBanTho && (
                  <details className="small mb-2">
                    <summary>Kết quả AI trả về (nguyên văn)</summary>
                    <pre className="tx-van-ban-tho mb-0">{docCuoi.vanBanTho.replace(/^```\w*\s*|\s*```$/g, '').trim()}</pre>
                  </details>
                )}
                <div className="row g-2">
                  {[
                    ['hoTen', 'Họ và tên', 'col-12'],
                    ['soGiayTo', 'Số CCCD (bắt buộc)', 'col-sm-6'],
                    ['gioiTinh', 'Giới tính', 'col-sm-6'],
                    ['ngaySinh', 'Ngày sinh', 'col-sm-6', 'date'],
                    ['ngayCapCCCD', 'Ngày cấp CCCD', 'col-sm-6', 'date'],
                    ['diaChi', 'Địa chỉ thường trú', 'col-12'],
                    ['dienThoai', 'Điện thoại', 'col-sm-6'],
                    ['bienSo', 'Biển số xe', 'col-sm-6'],
                    ['soGPLX', 'Số GPLX', 'col-sm-6'],
                    ['hangGPLX', 'Hạng GPLX', 'col-sm-3'],
                    ['hanGPLX', 'GPLX hạn đến', 'col-sm-3', 'date'],
                    ['ghiChu', 'Ghi chú', 'col-12'],
                  ].map(([k, nhan, cot, kieu]) => (
                    <div className={cot} key={k}>
                      <label className="form-label small mb-1" htmlFor={'hs-' + k}>
                        {nhan}
                      </label>
                      <input id={'hs-' + k} type={kieu || 'text'} className="form-control form-control-sm" value={form[k]} onChange={doiForm(k)} />
                    </div>
                  ))}
                </div>
                <div className="d-flex gap-2 mt-3">
                  {phieu && (
                    <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => lamLai('phieu')}>
                      <i className="bi bi-arrow-counterclockwise me-1" />
                      Chụp lại
                    </button>
                  )}
                  {(phieu?.anhPhang || phieuSau?.anhPhang) && (
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-primary"
                      disabled={dangLuuKho || [phieu, phieuSau].every((d) => !d?.anhPhang || daKho[d.maDoc])}
                      onClick={luuKhoGiayThe}
                      title="Lưu ảnh giấy tờ vào kho ngay, chưa cần lập hồ sơ (lưu hồ sơ ở bước 5 cũng tự đưa vào kho)"
                    >
                      <i className="bi bi-folder-plus me-1" />
                      {[phieu, phieuSau].every((d) => !d?.anhPhang || daKho[d.maDoc]) ? 'Đã lưu vào kho' : 'Lưu vào kho'}
                    </button>
                  )}
                  <button type="button" className="btn btn-sm btn-primary ms-auto" onClick={() => sangBuoc('bien')}>
                    Tiếp: biển số xe
                  </button>
                </div>
              </TheNoiDung>
            )}

            {(buoc === 'bien' || buoc === 'cont') && (
              <TheNoiDung tieuDe={buoc === 'bien' ? 'Biển số đã chốt' : 'Mã container đã chốt'} icon={buoc === 'bien' ? 'bi-car-front' : 'bi-box-seam'}>
                {(buoc === 'bien' ? bien : cont) ? (
                  <>
                    <img className="tx-anh-cat mb-2" src={(buoc === 'bien' ? bien : cont).anh} alt={'Ảnh ' + (buoc === 'bien' ? 'biển số' : 'mã container')} />
                    <div className="fs-3 cs-ma">{buoc === 'bien' ? dinhDangBienSo(bien.giaTri) : cont.giaTri}</div>
                    <div className="small text-body-secondary mb-3">
                      {(buoc === 'bien' ? bien : cont).xacNhanTay
                        ? `Người trực xác nhận sau ${(buoc === 'bien' ? bien : cont).giay} giây (AI đọc ${(buoc === 'bien' ? bien : cont).soKhung} khung khớp${
                            (buoc === 'bien' ? bien : cont).doTinCay != null ? ', độ tin cậy ' + (buoc === 'bien' ? bien : cont).doTinCay.toFixed(2) : ''
                          }).`
                        : `AI tự chốt sau ${(buoc === 'bien' ? bien : cont).giay} giây, ${(buoc === 'bien' ? bien : cont).soKhung} khung đồng ý.`}
                    </div>
                    <div className="d-flex gap-2">
                      <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => lamLai(buoc)}>
                        <i className="bi bi-arrow-counterclockwise me-1" />
                        Quét lại
                      </button>
                      <button type="button" className="btn btn-sm btn-primary ms-auto" onClick={() => sangBuoc(buoc === 'bien' ? 'cont' : 'can')}>
                        {buoc === 'bien' ? 'Tiếp: mã container' : 'Tiếp: cân xe'}
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    {deXuat && deXuat.loai === (buoc === 'bien' ? 'bien-so' : 'container') ? (
                      <div className="alert alert-warning small py-2">
                        <div>
                          AI đang đọc: <span className="fs-4 fw-bold cs-ma ms-1">{buoc === 'bien' ? dinhDangBienSo(deXuat.giaTri) : deXuat.giaTri}</span>
                        </div>
                        <div className="mb-2">
                          {deXuat.soKhung} khung khớp
                          {deXuat.tc != null &&
                            (deXuat.tc < 0.5 ? (
                              <b className="text-danger"> · độ tin cậy thấp {deXuat.tc.toFixed(2)}, dễ đọc nhầm</b>
                            ) : (
                              <> · độ tin cậy {deXuat.tc.toFixed(2)}</>
                            ))}{' '}
                          — chưa đủ chắc để tự chốt. Nhìn{' '}
                          {buoc === 'bien' ? 'biển số' : 'mã container'} thật: đúng thì bấm Xác nhận; sai thì đưa lại gần, giữ thẳng, tránh lóa.
                        </div>
                        {deXuat.anh && <img className="tx-anh-cat mb-2" src={deXuat.anh} alt={'Vùng ' + (buoc === 'bien' ? 'biển số' : 'mã container') + ' AI đang đọc'} />}
                        <button type="button" className="btn btn-sm btn-warning" onClick={xacNhanDeXuat}>
                          <i className="bi bi-check2-circle me-1" />
                          Xác nhận {buoc === 'bien' ? dinhDangBienSo(deXuat.giaTri) : deXuat.giaTri}
                        </button>
                      </div>
                    ) : (
                      <p className="small text-body-secondary">Chưa chốt được. Giữ camera hướng vào {buoc === 'bien' ? 'biển số' : 'mã container'} 1–2 giây.</p>
                    )}
                    <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => sangBuoc(buoc === 'bien' ? 'cont' : 'can')}>
                      Bỏ qua bước này
                    </button>
                  </>
                )}
              </TheNoiDung>
            )}

            {buoc === 'can' && (
              <TheNoiDung tieuDe="Tiếp theo" icon="bi-arrow-right-circle">
                <p className="small text-body-secondary">Có thể bỏ trống nếu xe chưa qua trạm cân.</p>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => sangBuoc('luu')}>
                  Tiếp: lưu hồ sơ
                </button>
              </TheNoiDung>
            )}

            {buoc === 'luu' && (
              <TheNoiDung tieuDe="Lưu ý" icon="bi-shield-lock">
                <p className="small mb-0 text-body-secondary">
                  Ảnh phiếu thông tin là dữ liệu cá nhân: chỉ tài khoản Quản trị / Nhân viên xem được trong hồ sơ tài xế. Kiểm tra lại họ tên, CCCD,
                  bằng lái trước khi lưu — AI có thể đọc nhầm dấu tiếng Việt khi chữ quá nhỏ.
                </p>
              </TheNoiDung>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
