const boSo = new Intl.NumberFormat('vi-VN')

export function dinhDangSo(v, le = 0) {
  if (v == null || Number.isNaN(Number(v))) return '—'
  return new Intl.NumberFormat('vi-VN', { minimumFractionDigits: le, maximumFractionDigits: le }).format(v)
}

export const dinhDangTien = (v) => (v == null ? '—' : boSo.format(Math.round(v)) + ' đ')

export function tienGon(v) {
  if (v == null) return '—'
  const a = Math.abs(v)
  if (a >= 1e9) return dinhDangSo(v / 1e9, 1) + ' tỷ'
  if (a >= 1e6) return dinhDangSo(v / 1e6, 1) + ' tr'
  return boSo.format(Math.round(v))
}

export const dinhDangNgay = (v) => (v ? new Date(v).toLocaleDateString('vi-VN') : '—')

/** "19:17 17/09" — gon cho bang danh sach */
export function gioNgayNgan(v) {
  if (!v) return '—'
  const d = new Date(v)
  const hai = (n) => String(n).padStart(2, '0')
  return `${hai(d.getHours())}:${hai(d.getMinutes())} ${hai(d.getDate())}/${hai(d.getMonth() + 1)}`
}

export const dinhDangNgayGio = (v) =>
  v
    ? new Date(v).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' })
    : '—'

const hai = (n) => String(n).padStart(2, '0')

/** Gia tri cho <input type="date">: "2026-09-17" (theo gio may, khong lech mui gio nhu toISOString) */
export function ngayInput(v) {
  if (!v) return ''
  const d = new Date(v)
  return Number.isNaN(d.getTime()) ? '' : `${d.getFullYear()}-${hai(d.getMonth() + 1)}-${hai(d.getDate())}`
}

/** Gia tri cho <input type="datetime-local">: "2026-09-17T08:30" */
export function ngayGioInput(v) {
  if (!v) return ''
  const d = new Date(v)
  return Number.isNaN(d.getTime()) ? '' : `${ngayInput(d)}T${hai(d.getHours())}:${hai(d.getMinutes())}`
}

/** "3 phút trước", "2 giờ trước", "hôm qua" — cho cot thoi gian gan day */
export function thoiGianTruoc(v) {
  if (!v) return '—'
  const giay = Math.round((Date.now() - new Date(v).getTime()) / 1000)
  if (giay < 45) return 'vừa xong'
  if (giay < 3600) return Math.round(giay / 60) + ' phút trước'
  if (giay < 86400) return Math.round(giay / 3600) + ' giờ trước'
  if (giay < 172800) return 'hôm qua'
  return dinhDangNgay(v)
}

/**
 * Bien so VN dang chuan hoa ("84B136217", "51C63872", "60LD00584") -> dang in tren bien:
 * xe may (seri chu + so, 5 so) "84-B1 362.17"; o to 5 so "51C-638.72", 4 so "51C-1234", seri 2 chu "60LD-005.84".
 * Chuoi 8 ky tu kieu "59F16711" mac dinh la o to (xe qua cong cang da so la xe tai, dau keo). Khong khop mau -> giu nguyen.
 * Chi de HIEN THI: may chu so sanh bien so sau khi bo dau "-", "." va khoang trang nen luu dang nao cung khop.
 */
export function dinhDangBienSo(v) {
  const s = String(v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')
  let m = /^(\d{2})([A-Z])(\d)(\d{5})$/.exec(s)
  if (m) return `${m[1]}-${m[2]}${m[3]} ${m[4].slice(0, 3)}.${m[4].slice(3)}`
  m = /^(\d{2})([A-Z]{1,2})(\d{4,5})$/.exec(s)
  if (m) return `${m[1]}${m[2]}-${m[3].length === 5 ? m[3].slice(0, 3) + '.' + m[3].slice(3) : m[3]}`
  return v ?? ''
}
