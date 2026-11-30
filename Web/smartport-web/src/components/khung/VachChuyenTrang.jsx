import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'

/**
 * Vach cam chay ngang dinh man hinh moi khi DOI MAN HINH (bam menu, bam lien ket) — bao cho nguoi dung biet
 * thao tac da duoc nhan, ke ca khi man hinh moi tai nhanh. Lan mo trang dau tien khong chay.
 * Kieu + chuyen dong o src/hieu-ung.css (.sp-vach-chuyen); he dieu hanh bat "giam chuyen dong" thi an.
 */
export default function VachChuyenTrang() {
  const { pathname } = useLocation()
  const [luot, setLuot] = useState(0)
  const truoc = useRef(pathname)

  useEffect(() => {
    if (truoc.current === pathname) return
    truoc.current = pathname
    setLuot((n) => n + 1)
  }, [pathname])

  if (!luot) return null
  return <div key={luot} className="sp-vach-chuyen" aria-hidden="true" />
}
