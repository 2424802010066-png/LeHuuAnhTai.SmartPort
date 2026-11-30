/**
 * HIEU UNG "CANG NHO" KHI BAM NUT (23/11/2026)
 *
 * Bam mot nut -> tia nuoc bien phun len tu diem cham, keo theo MOT BONG NUOC tron noi len; trong bong la mot
 * cang tau nho xiu: ngon hai dang nhap nhay, can cau dang ha container, tau cho hang lac lu tren song, khoi
 * ong khoi bay, chim hai au luot qua. Khoang 1,4 giay bong vo thanh giot nuoc roi bien mat.
 *
 * Nguyen tac de khong lam phien nguoi van hanh:
 *  - chi ve tren NUT (.btn, nut tron...), khong ve khi bam muc menu / tab / phan trang (cac cho do da co song lan);
 *  - bong cang toi da 1 cai moi 0,9 giay (bam lien tuc chi con tia nuoc), toi da 4 cum giot cung luc;
 *  - moi thu nam trong 1 lop position: fixed o <body>, pointer-events: none -> khong chan cu bam tiep theo,
 *    khong dung vao cay DOM cua React;
 *  - he dieu hanh bat "giam chuyen dong" -> khong ve; nguoi dung tat duoc bang nut giot nuoc tren thanh tren cung
 *    (luu trong trinh duyet, khoa sp-cang-nho).
 */
const KHOA = 'sp-cang-nho'
export const CHON_NUT_CANG = '.btn, .sp-nut-tron, .ck-nut-chinh, .ck-nut-vao, .ck-nut-kinh, .ck-cc, [data-cang]'
const LOAI_CANG = '.btn-close, .btn-link, :disabled, .disabled, [aria-disabled="true"], [data-khong-cang]'

const KICH_THUOC = 96 // duong kinh bong nuoc (px)
const GIAN_CACH_BONG = 900 // ms
let lanBongCuoi = 0
let soCumGiot = 0
let dem = 0

export function cangNhoDangBat() {
  try {
    return localStorage.getItem(KHOA) !== 'tat'
  } catch {
    return true
  }
}

export function datCangNho(bat) {
  try {
    localStorage.setItem(KHOA, bat ? 'bat' : 'tat')
  } catch {
    /* che do rieng tu: chi doi trong phien nay */
  }
  window.dispatchEvent(new CustomEvent('sp-cang-nho', { detail: bat }))
}

export function laNutCang(el) {
  return !!el && el.matches(CHON_NUT_CANG) && !el.matches(LOAI_CANG)
}

const ngauNhien = (a, b) => a + Math.random() * (b - a)

function lop(ten, css) {
  const d = document.createElement('div')
  d.className = ten
  d.setAttribute('aria-hidden', 'true')
  if (css) d.style.cssText = css
  return d
}

function goSau(el, ms) {
  const xoa = () => el.remove()
  setTimeout(xoa, ms)
}

/** cum giot nuoc ban ra tu (x, y); huong = -1: phun len, 1: phun xuong */
function phunGiot(x, y, huong, so = 12, toa = 1) {
  if (soCumGiot >= 4) return
  soCumGiot++
  const cum = lop('sp-cn-cum', 'left:' + x + 'px;top:' + y + 'px')
  const vong = lop('sp-cn-vong')
  cum.appendChild(vong)
  for (let i = 0; i < so; i++) {
    const g = document.createElement('i')
    const kt = ngauNhien(4, 9)
    g.className = 'sp-cn-giot'
    g.style.cssText =
      'width:' + kt + 'px;height:' + kt * 1.25 + 'px;' +
      '--dx:' + ngauNhien(-38, 38) * toa + 'px;' +
      '--dy:' + huong * ngauNhien(40, 104) * toa + 'px;' +
      '--tg:' + ngauNhien(0.62, 0.92) + 's;' +
      '--tre:' + ngauNhien(0, 0.08) + 's'
    cum.appendChild(g)
  }
  document.body.appendChild(cum)
  setTimeout(() => {
    cum.remove()
    soCumGiot--
  }, 1100)
}

function svgCang(n) {
  const id = 'spcn' + n
  return (
    '<svg viewBox="0 0 96 96" width="' + KICH_THUOC + '" height="' + KICH_THUOC + '" xmlns="http://www.w3.org/2000/svg">' +
    '<defs>' +
    '<clipPath id="' + id + 'k"><circle cx="48" cy="48" r="45"/></clipPath>' +
    '<linearGradient id="' + id + 't" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#bae6fd"/><stop offset="1" stop-color="#f0f9ff"/></linearGradient>' +
    '<linearGradient id="' + id + 'b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#38bdf8"/><stop offset="1" stop-color="#0369a1"/></linearGradient>' +
    '</defs>' +
    '<g clip-path="url(#' + id + 'k)">' +
    '<rect width="96" height="96" fill="url(#' + id + 't)"/>' +
    '<circle cx="74" cy="22" r="6" fill="#fde68a"/>' +
    // chim hai au
    '<path class="sp-cn-chim" d="M50 20q2.5-2.5 5 0q2.5-2.5 5 0" fill="none" stroke="#334155" stroke-width="1.3" stroke-linecap="round"/>' +
    // ngon hai dang ben trai
    '<g>' +
    '<path d="M13 62 L15 38 L21 38 L23 62 Z" fill="#f8fafc" stroke="#94a3b8" stroke-width=".6"/>' +
    '<path d="M14.2 48 L21.8 48 L22.3 54 L13.7 54 Z M14.8 41 L21.2 41 L21.5 44 L14.5 44 Z" fill="#ef4444"/>' +
    '<rect class="sp-cn-den" x="15.5" y="32.5" width="5" height="5.5" rx="1" fill="#facc15"/>' +
    '<path d="M14 33 L18 28.5 L22 33 Z" fill="#b91c1c"/>' +
    '<rect x="11" y="61" width="14" height="3" rx="1" fill="#64748b"/>' +
    '</g>' +
    // cau tau + chong container ben phai
    '<rect x="56" y="57" width="44" height="7" fill="#64748b"/>' +
    '<rect x="56" y="57" width="44" height="1.6" fill="#94a3b8"/>' +
    '<rect x="82" y="49" width="13" height="8" rx=".8" fill="#f97316"/><rect x="82" y="41" width="13" height="8" rx=".8" fill="#14b8a6"/>' +
    '<rect x="69" y="49" width="13" height="8" rx=".8" fill="#1d4ed8"/>' +
    '<path d="M84 51v4M87 51v4M90 51v4M93 51v4M84 43v4M87 43v4M90 43v4M93 43v4M71 51v4M74 51v4M77 51v4M80 51v4" stroke="rgba(255,255,255,.45)" stroke-width=".7"/>' +
    // can cau giang
    '<path d="M64 57 L66 27 M78 57 L76 27" stroke="#f59e0b" stroke-width="2.2" stroke-linecap="round"/>' +
    '<rect x="44" y="24.5" width="40" height="3.2" rx="1" fill="#f59e0b"/>' +
    '<rect x="78" y="20" width="6" height="5" rx="1" fill="#475569"/>' +
    '<g class="sp-cn-mam">' +
    '<line x1="51" y1="27.5" x2="51" y2="39" stroke="#334155" stroke-width=".8"/>' +
    '<rect x="45.5" y="39" width="11" height="6.5" rx=".8" fill="#ef4444"/>' +
    '<path d="M48 40.5v3.5M51 40.5v3.5M54 40.5v3.5" stroke="rgba(255,255,255,.45)" stroke-width=".7"/>' +
    '</g>' +
    // tau cho hang
    '<g class="sp-cn-tau">' +
    '<circle class="sp-cn-khoi" cx="44.5" cy="44" r="2.2" fill="#e2e8f0"/>' +
    '<circle class="sp-cn-khoi k2" cx="44.5" cy="44" r="2.2" fill="#e2e8f0"/>' +
    '<rect x="43" y="45" width="3.4" height="5" rx=".6" fill="#f97316"/>' +
    '<rect x="39" y="49.5" width="9" height="10" rx="1.6" fill="#f8fafc" stroke="#cbd5e1" stroke-width=".5"/>' +
    '<circle cx="43.5" cy="53.5" r="1.6" fill="#38bdf8" stroke="#1e3a8a" stroke-width=".6"/>' +
    '<rect x="24" y="53.5" width="7" height="6" rx=".6" fill="#f97316"/><rect x="31.4" y="53.5" width="7" height="6" rx=".6" fill="#14b8a6"/>' +
    '<rect x="27.6" y="48" width="7" height="5.5" rx=".6" fill="#facc15"/>' +
    '<path d="M18 59.5 H52 L48.5 67 Q35 70.5 22 67 Z" fill="#1e3a8a"/>' +
    '<path d="M20.2 64 H50.4 L48.5 67 Q35 70.5 22 67 Z" fill="#dc2626"/>' +
    '<circle cx="24" cy="62" r=".9" fill="#f8fafc"/><circle cx="28" cy="62" r=".9" fill="#f8fafc"/>' +
    '</g>' +
    // song bien 2 lop (duong dai hon khung de truot ngang)
    '<path class="sp-cn-song1" d="M-24 64 q6-4 12 0t12 0t12 0t12 0t12 0t12 0t12 0t12 0t12 0t12 0 V96 H-24 Z" fill="url(#' + id + 'b)"/>' +
    '<path class="sp-cn-song2" d="M-24 72 q6-3.5 12 0t12 0t12 0t12 0t12 0t12 0t12 0t12 0t12 0t12 0 V96 H-24 Z" fill="#0284c7" opacity=".85"/>' +
    '<path class="sp-cn-song1" d="M-24 64 q6-4 12 0t12 0t12 0t12 0t12 0t12 0t12 0t12 0t12 0t12 0" fill="none" stroke="#f0f9ff" stroke-width="1.2" opacity=".8"/>' +
    '</g>' +
    // vien bong nuoc + vet bong lang
    '<circle cx="48" cy="48" r="45" fill="none" stroke="rgba(255,255,255,.95)" stroke-width="2.6"/>' +
    '<circle cx="48" cy="48" r="47" fill="none" stroke="rgba(14,165,233,.45)" stroke-width="1.6"/>' +
    '<ellipse cx="30" cy="22" rx="13" ry="5.5" transform="rotate(-32 30 22)" fill="rgba(255,255,255,.55)"/>' +
    '<circle cx="18" cy="35" r="2.2" fill="rgba(255,255,255,.6)"/>' +
    '</svg>'
  )
}

/** ve tia nuoc + (neu du gian cach) bong cang nho tai diem cham (x, y) */
export function veCangNho(x, y) {
  if (typeof document === 'undefined') return
  const bayGio = performance.now()
  const coBong = bayGio - lanBongCuoi >= GIAN_CACH_BONG
  const nuaKt = KICH_THUOC / 2
  // bong noi PHIA TREN diem cham; sat mep tren man hinh thi noi phia duoi
  const duoi = y - 14 - KICH_THUOC < 8
  phunGiot(x, y, duoi ? 1 : -1, coBong ? 12 : 8)
  if (!coBong) return
  lanBongCuoi = bayGio
  const cx = Math.min(Math.max(x, nuaKt + 8), window.innerWidth - nuaKt - 8)
  const top = duoi ? y + 16 : y - 14 - KICH_THUOC
  const bong = lop('sp-cn-bong' + (duoi ? ' duoi' : ''), 'left:' + (cx - nuaKt) + 'px;top:' + top + 'px')
  bong.innerHTML = svgCang(++dem)
  document.body.appendChild(bong)
  // bong vo: giot nuoc toa ra tu tam bong
  setTimeout(() => {
    if (bong.isConnected) phunGiot(cx, top + nuaKt, -1, 10, 0.75)
  }, 1280)
  goSau(bong, 1500)
}
