import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  CHO_GUI_TOI_DA_MS,
  coCoTuChuyen,
  DUONG_CHOT_BAO_VE,
  DUONG_CONG,
  ghiCoTuChuyen,
  GIAY_DEM_NGUOC,
  matKetNoi,
  quyetDinhSangBaoVe,
  quyetDinhVeCong,
  toiDuocMayChu,
  xoaCoTuChuyen,
} from '../../ngoaiTuyen/tuChuyenCong.js'
import { useTrangThaiMang } from '../../ngoaiTuyen/useTrangThaiMang'

function layPhien() {
  try {
    return typeof sessionStorage !== 'undefined' ? sessionStorage : null
  } catch {
    return null
  }
}

/** Dem nguoc khi chay = true (tra so giay con lai, null khi khong chay); het gio goi khiHet dung 1 lan. */
function useDemNguoc(chay, giay, khiHet) {
  const [daQua, setDaQua] = useState(0)
  const khiHetRef = useRef(khiHet)
  useEffect(() => {
    khiHetRef.current = khiHet
  })
  useEffect(() => {
    if (!chay) return undefined
    let n = 0
    const id = setInterval(() => {
      n += 1
      setDaQua(n)
      if (n >= giay) {
        clearInterval(id)
        khiHetRef.current()
      }
    }, 1000)
    return () => {
      clearInterval(id)
      setDaQua(0)
    }
  }, [chay, giay])
  return chay ? Math.max(0, giay - daQua) : null
}

/**
 * MAN CONG: mat ket noi may chu -> dem nguoc roi chuyen sang chot bao ve (mang theo bien so dang go do).
 * dangThaoTac: dang luu / dang phan tich anh / dang cho "Thu lai - Van cho qua" -> cho xong moi chuyen.
 * Tra { trangThai: 'khong'|'cho'|'chuyen', demNguoc, chuyenNgay, oLai }.
 */
export function useTuChuyenSangBaoVe({ dangThaoTac = false, bienSo = '' } = {}) {
  const mang = useTrangThaiMang()
  const navigate = useNavigate()
  // "O lai" chi co hieu luc cho LAN mat mang nay: co mang lai roi mat tiep thi hoi lai
  const dangMat = matKetNoi(mang)
  const [lanMat, setLanMat] = useState(0)
  const [boQuaLanMat, setBoQuaLanMat] = useState(null)
  useEffect(() => {
    if (dangMat) setLanMat((n) => n + 1)
  }, [dangMat])
  const boQua = boQuaLanMat !== null && boQuaLanMat === lanMat

  const trangThai = quyetDinhSangBaoVe({ mang, dangThaoTac, boQua })
  const bienSoRef = useRef(bienSo)
  useEffect(() => {
    bienSoRef.current = bienSo
  })

  const chuyenNgay = useCallback(() => {
    ghiCoTuChuyen(layPhien())
    const bs = (bienSoRef.current || '').trim().toUpperCase()
    navigate(DUONG_CHOT_BAO_VE, { replace: true, state: { tuChuyen: true, bienSo: bs || undefined } })
  }, [navigate])

  const demNguoc = useDemNguoc(trangThai === 'chuyen', GIAY_DEM_NGUOC, chuyenNgay)
  const oLai = useCallback(() => setBoQuaLanMat(lanMat), [lanMat])
  return { trangThai, demNguoc, chuyenNgay, oLai }
}

/**
 * MAN CHOT BAO VE: chi khi vao DO TU CHUYEN (co trong sessionStorage) — co mang lai thi doi gui xong luot ghi tam
 * + bao ve lam xong luot dang do, roi dem nguoc ve lai man Cong.
 * Tra { coCo, trangThai: 'khong'|'cho-thao-tac'|'cho-gui'|'ve', demNguoc, veNgay, oLai }.
 */
export function useTuVeCong({ dangThaoTac = false } = {}) {
  const mang = useTrangThaiMang()
  const navigate = useNavigate()
  const [coCo, setCoCo] = useState(() => coCoTuChuyen(layPhien()))
  const [bayGio, setBayGio] = useState(() => Date.now())
  const [coMangTuLuc, setCoMangTuLuc] = useState(null)
  const coMang = toiDuocMayChu(mang)

  // Ghi lai luc vua co mang lai (de doi gui luot ghi tam toi da CHO_GUI_TOI_DA_MS); mat mang lai thi xoa
  useEffect(() => {
    setCoMangTuLuc(coMang ? Date.now() : null)
  }, [coMang])

  const trangThai = quyetDinhVeCong({ mang, coCo, dangThaoTac, coMangTuLuc, bayGio })

  // Dang doi gui: tu xem lai moi giay (het CHO_GUI_TOI_DA_MS thi ve du con luot — tram van gui tiep o man Cong)
  useEffect(() => {
    if (trangThai !== 'cho-gui') return undefined
    const id = setInterval(() => setBayGio(Date.now()), 1000)
    return () => clearInterval(id)
  }, [trangThai])

  const veNgay = useCallback(() => {
    xoaCoTuChuyen(layPhien())
    setCoCo(false)
    navigate(DUONG_CONG, { replace: true })
  }, [navigate])

  const oLai = useCallback(() => {
    xoaCoTuChuyen(layPhien())
    setCoCo(false)
  }, [])

  const demNguoc = useDemNguoc(trangThai === 've', GIAY_DEM_NGUOC, veNgay)
  return { coCo, trangThai, demNguoc, veNgay, oLai, choGuiToiDaGiay: Math.round(CHO_GUI_TOI_DA_MS / 1000) }
}
