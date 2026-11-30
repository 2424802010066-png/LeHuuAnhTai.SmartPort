/**
 * PHAN HOI THAO TAC: song lan tu diem cham khi bam nut / muc menu (22/11/2026).
 *
 * Mot bo lang nghe DUY NHAT o document (uy quyen su kien) -> 88 man hinh khong phai sua tung nut.
 * Song duoc ve trong mot phan tu position: fixed gan vao <body>, dat dung vi tri + bo goc cua nut:
 *   - KHONG chen gi vao trong nut (cay DOM do React quan ly giu nguyen, khong vuong :last-child / flex gap),
 *   - KHONG phai doi position / overflow cua nut (huy hieu so thong bao nam ngoai mep nut van hien du).
 * Mau song = mau chu cua chinh phan tu (nut dac chu trang -> song trang, nut vien xanh -> song xanh);
 * vung nao muon mau rieng thi dat bien CSS --sp-song-mau (menu trai: cam container).
 * Nguoi dung bat "giam chuyen dong" cua he dieu hanh -> khong ve song.
 */
const CHON =
  '.btn, .sp-menu .nav-link, .sp-nhom-menu-dau, .sp-nut-tron, .dropdown-item, .page-link, ' +
  '.list-group-item-action, .nav-tabs .nav-link, .nav-pills .nav-link, .sp-tim-hang, [data-song], ' +
  // website cong khai
  '.ck-nut-chinh, .ck-nut-vao, .ck-nut-kinh, .ck-goi-y, .ck-hd-hoi button, .ck-cc'
const LOAI = '.btn-close, .btn-link, :disabled, .disabled, [aria-disabled="true"], [data-khong-song]'

import { cangNhoDangBat, laNutCang, veCangNho } from './cangNho'

let giamChuyenDong = false

function mauSong(kieu) {
  const rieng = kieu.getPropertyValue('--sp-song-mau').trim()
  return rieng || 'color-mix(in srgb, ' + kieu.color + ' 26%, transparent)'
}

function veSong(el, x, y) {
  const kt = el.getBoundingClientRect()
  if (kt.width < 8 || kt.height < 8) return
  const kieu = getComputedStyle(el)
  // ban kinh = khoang cach tu diem cham toi goc xa nhat -> song vua phu kin phan tu
  const r = Math.hypot(Math.max(x - kt.left, kt.right - x), Math.max(y - kt.top, kt.bottom - y))
  const vung = document.createElement('span')
  vung.className = 'sp-song-vung'
  vung.setAttribute('aria-hidden', 'true')
  vung.style.cssText =
    'left:' + kt.left + 'px;top:' + kt.top + 'px;width:' + kt.width + 'px;height:' + kt.height + 'px;border-radius:' + kieu.borderRadius
  const song = document.createElement('span')
  song.className = 'sp-song'
  song.style.cssText =
    'left:' + (x - kt.left - r) + 'px;top:' + (y - kt.top - r) + 'px;width:' + 2 * r + 'px;height:' + 2 * r + 'px;background:' + mauSong(kieu)
  vung.appendChild(song)
  document.body.appendChild(vung)
  const don = () => vung.remove()
  song.addEventListener('animationend', don, { once: true })
  setTimeout(don, 900) // phong khi animationend khong ban (tab bi an giua chung)
}

function phanTuBamDuoc(dich) {
  const el = dich?.closest?.(CHON)
  return el && !el.matches(LOAI) ? el : null
}

export function batHieuUng() {
  if (typeof window === 'undefined' || window.__spHieuUng) return
  window.__spHieuUng = true
  const giam = window.matchMedia?.('(prefers-reduced-motion: reduce)')
  giamChuyenDong = !!giam?.matches
  giam?.addEventListener?.('change', (e) => {
    giamChuyenDong = e.matches
  })

  document.addEventListener(
    'pointerdown',
    (e) => {
      if (giamChuyenDong || (e.pointerType === 'mouse' && e.button !== 0)) return
      const el = phanTuBamDuoc(e.target)
      if (el) veSong(el, e.clientX, e.clientY)
      // tia nuoc bien + bong cang nho (chi tren NUT, xem cangNho.js)
      const nut = e.target?.closest?.('.btn, .sp-nut-tron, .ck-nut-chinh, .ck-nut-vao, .ck-nut-kinh, .ck-cc, [data-cang]')
      if (laNutCang(nut) && cangNhoDangBat()) veCangNho(e.clientX, e.clientY)
    },
    { passive: true },
  )

  // Ban phim (Enter / dau cach tren nut dang co tieu diem): song lan tu giua nut
  document.addEventListener('keydown', (e) => {
    if (giamChuyenDong || e.repeat || (e.key !== 'Enter' && e.key !== ' ')) return
    const el = phanTuBamDuoc(document.activeElement)
    if (!el) return
    const kt = el.getBoundingClientRect()
    veSong(el, kt.left + kt.width / 2, kt.top + kt.height / 2)
    if (laNutCang(el) && cangNhoDangBat()) veCangNho(kt.left + kt.width / 2, kt.top + kt.height / 2)
  })
}
