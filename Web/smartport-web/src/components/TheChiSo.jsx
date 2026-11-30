import { useLayoutEffect, useRef, useState } from 'react'

/**
 * So tren the chi so CHAY toi gia tri moi (22/11/2026): khi du lieu ve hoac doi, con so dem tu gia tri dang hien toi gia
 * tri moi trong ~0,5 s — nguoi dieu hanh thay ngay o nao vua thay doi. Chi chay khi `so` la MOT con so (16, "1.234",
 * "95%", "202,2 tr"); chuoi khac ("…", "3 · 5") hien nguyen van. Ket thuc luon hien DUNG `so` goc (khong lam tron lai).
 * He dieu hanh bat "giam chuyen dong" -> hien thang gia tri.
 */
const MAU_SO = /^(\D*)(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d+))?(\D*)$/

function tachSo(so) {
  if (typeof so === 'number' && Number.isFinite(so)) {
    const le = Number.isInteger(so) ? '' : String(so).split('.')[1] || ''
    return { giaTri: so, thapPhan: Math.min(le.length, 3), kieuSo: true }
  }
  if (typeof so !== 'string') return null
  const m = MAU_SO.exec(so.trim())
  if (!m) return null
  const [, dau, nguyen, le = '', duoi] = m
  return { giaTri: Number(nguyen.replace(/\./g, '') + (le ? '.' + le : '')), thapPhan: le.length, dau, duoi, nhom: nguyen.includes('.') }
}

function dinhDang(v, t) {
  const tron = t.thapPhan ? v.toFixed(t.thapPhan) : String(Math.round(v))
  if (t.kieuSo) return tron
  let [nguyen, le] = tron.split('.')
  if (t.nhom) nguyen = nguyen.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  return t.dau + nguyen + (le ? ',' + le : '') + t.duoi
}

function useSoChay(so) {
  const [hien, setHien] = useState(null) // null = hien nguyen van `so`
  const dangHien = useRef(null) // gia tri so dang hien tren man hinh

  useLayoutEffect(() => {
    const t = tachSo(so)
    const giam = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (!t || giam) {
      dangHien.current = t ? t.giaTri : null
      setHien(null)
      return undefined
    }
    const tu = dangHien.current ?? 0
    if (tu === t.giaTri) {
      setHien(null)
      return undefined
    }
    setHien(dinhDang(tu, t)) // truoc khi ve khung dau: khong nhay gia tri moi roi moi dem
    const batDau = performance.now()
    let khung = requestAnimationFrame(function buoc(luc) {
      const p = Math.min(1, (luc - batDau) / 520)
      const v = tu + (t.giaTri - tu) * (1 - Math.pow(1 - p, 3))
      dangHien.current = v
      if (p < 1) {
        setHien(dinhDang(v, t))
        khung = requestAnimationFrame(buoc)
      } else {
        dangHien.current = t.giaTri
        setHien(null)
      }
    })
    return () => cancelAnimationFrame(khung)
  }, [so])

  return hien ?? so
}

export default function TheChiSo({ icon, mau = 'xanh', so, nhan, nho }) {
  const soHien = useSoChay(so)
  return (
    <div className="sp-chi-so">
      <div className={'sp-chi-so-icon ' + mau}>
        <i className={'bi ' + icon} />
      </div>
      <div className="min-w-0">
        <div className={'sp-chi-so-so' + (nho ? ' nho' : '')}>{soHien}</div>
        <div className="sp-chi-so-nhan">{nhan}</div>
      </div>
    </div>
  )
}
