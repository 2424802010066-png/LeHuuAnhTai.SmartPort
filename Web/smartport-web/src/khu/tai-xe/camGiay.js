// Ham dung chung cho cac man chup giay to bang camera (ChupBangLai, ChupGiayTo) — 01/12/2026

export const cho = (ms) => new Promise((ok) => setTimeout(ok, ms))

/** do lech lon nhat giua 2 bo 4 goc to giay, chia duong cheo khung (de biet giay dang dung yen) */
export const lechGoc = (g1, g2, cheo) => Math.max(...g1.map((p, i) => Math.hypot(p[0] - g2[i][0], p[1] - g2[i][1]))) / cheo

/** chup khung hien tai cua video, canh dai <= canhDai -> { ti, anh: data URL JPEG } */
export function chupKhung(video, canhDai, chatLuong = 0.88) {
  const ti = Math.min(1, canhDai / Math.max(video.videoWidth, video.videoHeight))
  const c = document.createElement('canvas')
  c.width = Math.round(video.videoWidth * ti)
  c.height = Math.round(video.videoHeight * ti)
  c.getContext('2d').drawImage(video, 0, 0, c.width, c.height)
  return { ti, anh: c.toDataURL('image/jpeg', chatLuong) }
}

/** tep anh -> data URL JPEG, canh dai <= canhDai (anh dien thoai 4000 px -> 2400 px: du net, gui nhanh) */
export async function anhTuTep(tep, canhDai = 2400) {
  const bm = await createImageBitmap(tep)
  const ti = Math.min(1, canhDai / Math.max(bm.width, bm.height))
  const c = document.createElement('canvas')
  c.width = Math.round(bm.width * ti)
  c.height = Math.round(bm.height * ti)
  c.getContext('2d').drawImage(bm, 0, 0, c.width, c.height)
  bm.close?.()
  return c.toDataURL('image/jpeg', 0.92)
}

/** ve tu giac to giay (toa do anh goc rong x cao) len canvas phu tren video (video hien du khung, giu ti le) */
export function veTuGiac(canvas, video, r, xanh) {
  if (!canvas || !video) return
  const w = video.clientWidth
  const h = video.clientHeight
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w
    canvas.height = h
  }
  const g = canvas.getContext('2d')
  g.clearRect(0, 0, w, h)
  if (!r?.co || !r.rong) return
  const ti = Math.min(w / r.rong, h / r.cao)
  const doi = (x, y) => [(w - r.rong * ti) / 2 + x * ti, (h - r.cao * ti) / 2 + y * ti]
  g.lineWidth = 4
  g.strokeStyle = xanh ? '#22c55e' : '#f59e0b'
  g.fillStyle = xanh ? 'rgba(34,197,94,0.12)' : 'rgba(245,158,11,0.10)'
  g.beginPath()
  r.goc.forEach(([x, y], i) => (i ? g.lineTo(...doi(x, y)) : g.moveTo(...doi(x, y))))
  g.closePath()
  g.fill()
  g.stroke()
}
