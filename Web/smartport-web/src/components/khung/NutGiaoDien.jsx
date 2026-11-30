import { useState } from 'react'
import { flushSync } from 'react-dom'

const KHOA = 'sp-theme'

// eslint-disable-next-line react-refresh/only-export-components
export function apDungGiaoDien(ten) {
  document.documentElement.setAttribute('data-bs-theme', ten)
  try {
    localStorage.setItem(KHOA, ten)
  } catch {
    /* bo qua */
  }
}

/**
 * Doi giao dien co hieu ung: giao dien moi LAN RA theo vong tron tu chinh nut vua bam (View Transitions API).
 * Trinh duyet chua ho tro, hoac he dieu hanh bat "giam chuyen dong" -> doi ngay nhu truoc.
 */
function doiCoHieuUng(suKien, doi) {
  const giam = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  if (!document.startViewTransition || giam) {
    doi()
    return
  }
  const kt = suKien.currentTarget.getBoundingClientRect()
  // bam bang ban phim: clientX/Y = 0 -> lay tam nut
  const x = suKien.clientX || kt.left + kt.width / 2
  const y = suKien.clientY || kt.top + kt.height / 2
  const r = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y))
  const chuyen = document.startViewTransition(() => flushSync(doi))
  chuyen.ready
    .then(() => {
      document.documentElement.animate(
        { clipPath: ['circle(0px at ' + x + 'px ' + y + 'px)', 'circle(' + r + 'px at ' + x + 'px ' + y + 'px)'] },
        { duration: 480, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', pseudoElement: '::view-transition-new(root)' },
      )
    })
    .catch(() => {})
}

/** Nut doi giao dien sang / toi (Bootstrap 5.3 data-bs-theme). Lua chon duoc nho trong trinh duyet. */
export default function NutGiaoDien() {
  const [toi, setToi] = useState(() => document.documentElement.getAttribute('data-bs-theme') === 'dark')
  return (
    <button
      type="button"
      className="sp-nut-tron me-2"
      title={toi ? 'Chuyển giao diện sáng' : 'Chuyển giao diện tối'}
      aria-label="Đổi giao diện sáng/tối"
      onClick={(e) =>
        doiCoHieuUng(e, () => {
          apDungGiaoDien(toi ? 'light' : 'dark')
          setToi(!toi)
        })
      }
    >
      <i className={'bi ' + (toi ? 'bi-sun-fill' : 'bi-moon-stars-fill')} />
    </button>
  )
}
