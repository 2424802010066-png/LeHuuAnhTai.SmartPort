import { useEffect, useState } from 'react'
import { cangNhoDangBat, datCangNho, veCangNho } from '../../utils/cangNho'

/** Nut bat / tat hieu ung "cang nho" (tia nuoc + bong cang tau) khi bam nut. Lua chon luu trong trinh duyet. */
export default function NutCangNho({ lop = 'me-2' }) {
  const [bat, setBat] = useState(cangNhoDangBat)
  useEffect(() => {
    const nghe = (e) => setBat(!!e.detail)
    window.addEventListener('sp-cang-nho', nghe)
    return () => window.removeEventListener('sp-cang-nho', nghe)
  }, [])
  return (
    <button
      type="button"
      className={'sp-nut-tron ' + lop}
      data-khong-cang
      aria-pressed={bat}
      title={bat ? 'Tắt hiệu ứng cảng nhỏ khi bấm nút' : 'Bật hiệu ứng cảng nhỏ khi bấm nút'}
      aria-label="Hiệu ứng cảng nhỏ khi bấm nút"
      onClick={(e) => {
        const moi = !bat
        datCangNho(moi)
        setBat(moi)
        if (moi) {
          const kt = e.currentTarget.getBoundingClientRect()
          veCangNho(kt.left + kt.width / 2, kt.top + kt.height / 2)
        }
      }}
    >
      <i className={'bi ' + (bat ? 'bi-water' : 'bi-droplet')} />
    </button>
  )
}
