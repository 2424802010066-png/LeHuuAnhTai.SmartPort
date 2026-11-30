import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { duongDanAnh } from '../../api/client'
import { useApi } from '../../api/useApi'
import BaoLoi from '../../components/BaoLoi'
import DangTai from '../../components/DangTai'
import NhanTrangThai from '../../components/ui/NhanTrangThai'
import { dinhDangNgay, dinhDangTien } from '../../utils/dinhDang'
import SoDem from './SoDem'

const ANH_HERO = '/Content/img/smartport-cinematic-hero.jpg'

const MA_GOI_Y = ['MSCU2201417', 'MSCU2299876', 'MAEU3305891']

const ICON_NHOM = {
  'Bốc xếp': 'bi-boxes',
  'Lưu bãi': 'bi-stack',
  'Kho bãi': 'bi-archive',
  'Vận chuyển': 'bi-truck',
}

// Cong cu khach dung ngay tren website (bam duoc) va nang luc AI dang chay trong he thong dieu hanh (chi gioi thieu)
const CONG_CU = [
  { icon: 'bi-robot', ten: 'PortBot', mo: 'Hỏi trạng thái container, lịch tàu, biểu phí bằng tiếng Việt, mọi lúc.', chat: true, nut: 'Trò chuyện ngay' },
  { icon: 'bi-calculator', ten: 'Ước tính chi phí', mo: 'Khai loại container và số ngày lưu bãi, nhận tổng phí và cách tiết kiệm.', duong: '/cost', nut: 'Mở công cụ' },
  { icon: 'bi-upc-scan', ten: 'Đọc số container từ ảnh', mo: 'Chụp cửa container, hệ thống đọc mã ISO 6346 rồi tra cứu luôn.', duong: '/tracking', nut: 'Thử tra cứu' },
]

const VAN_HANH = [
  { icon: 'bi-graph-up-arrow', ten: 'Dự báo sản lượng', mo: 'Mạng nơ-ron dự báo lượng TEU ba tháng tới để chuẩn bị bãi và nhân lực.' },
  { icon: 'bi-bounding-box', ten: 'Phân bổ cầu bến', mo: 'Chấm điểm từng bến theo chiều dài tàu, mớn nước và lịch trống.' },
  { icon: 'bi-camera-video', ten: 'Camera AI tại cổng', mo: 'Đọc biển số xe và mã container, cảnh báo người đi vào làn xe.' },
]

const NANG_LUC = [
  { so: 214, sau: '+', nhan: 'Chuyến tàu mỗi quý' },
  { so: 2500, sau: '+', nhan: 'Lượt xe container mỗi ngày' },
  { so: 99, sau: ',2%', nhan: 'Booking xử lý đúng hạn' },
  { chu: '24/7', nhan: 'Cổng và bãi hoạt động, kể cả lễ Tết' },
]

// khoa anh trong duLieu.anh (may chu) — chon anh dung voi chu thich
const ANH_THUC_TE = [
  { k: 'g4', c: 'Tàu mẹ vào luồng cập cảng' },
  { k: 'gal2', c: 'Cẩu STS làm hàng tại cầu bến' },
  { k: 'hero', c: 'Bãi container nhìn từ trên cao' },
  { k: 'g5', c: 'Kho CFS đóng rút hàng' },
  { k: 'g2', c: 'Đội khai thác ca đêm' },
  { k: 'gal6', c: 'Xe đầu kéo nhận container' },
]

const HOI_DAP = [
  {
    hoi: 'Làm sao biết container của tôi đang ở đâu?',
    dap: 'Nhập số container (4 chữ cái và 7 chữ số, ví dụ MSCU2201417) vào ô tra cứu ở đầu trang. Hệ thống hiện trạng thái, vị trí trong bãi, hành trình và phí lưu bãi ước tính theo thời gian thực.',
  },
  {
    hoi: 'Phí lưu bãi tính thế nào, có được miễn phí không?',
    dap: 'Miễn phí 5 ngày đầu. Từ ngày thứ 6 tính 60.000 đ/ngày với container 20 feet và 95.000 đ/ngày với container 40 feet. Container lạnh tính thêm phí cắm điện 250.000 đ/ngày ngay từ ngày đầu.',
  },
  {
    hoi: 'Đặt dịch vụ trực tuyến như thế nào?',
    dap: 'Đăng ký tài khoản doanh nghiệp (miễn phí), đăng nhập, chọn Đặt dịch vụ và nhập số lượng; hệ thống tự tính tiền trước khi bạn gửi yêu cầu. Bộ phận khai thác duyệt trong giờ hành chính, hóa đơn tải về dạng Excel hoặc PDF ngay trên web.',
  },
  {
    hoi: 'Cảng có làm việc cuối tuần và ban đêm không?',
    dap: 'Cổng cảng, bãi container và cầu bến hoạt động 24/7, kể cả lễ Tết. Văn phòng thương vụ làm việc từ 7h30 đến 17h00, thứ Hai đến thứ Bảy.',
  },
  {
    hoi: 'Cần chứng từ gì để lấy hàng nhập ra khỏi cảng?',
    dap: 'Lệnh giao hàng (D/O) của hãng tàu, tờ khai hải quan đã thông quan, giấy giới thiệu và CCCD của tài xế. Xe vào cổng được nhận diện tự động, thời gian xử lý trung bình dưới 5 phút.',
  },
]

// ISO 6346: 3 chu ma chu so huu + 1 chu loai thiet bi + 6 so se-ri + 1 so kiem tra
const DO_DAI_MA = [3, 1, 6, 1]
const NHAN_MA = ['Chủ sở hữu', 'Loại', 'Số sê-ri', 'Số kiểm tra']
const LOAI_THIET_BI = { U: 'Container hàng', J: 'Thiết bị gắn rời', Z: 'Rơ-moóc, khung xe' }

function tachMa(ma) {
  let viTri = 0
  return DO_DAI_MA.map((dai) => {
    const phan = ma.slice(viTri, viTri + dai)
    viTri += dai
    return { co: phan, thieu: dai - phan.length }
  })
}

const hai = (n) => String(n).padStart(2, '0')

/** '2026-07-25T04:00:00' -> { gio: '04:00', ngay: '25/07' } */
function gioNgay(chuoi) {
  const d = chuoi ? new Date(chuoi) : null
  if (!d || Number.isNaN(d.getTime())) return null
  return { gio: hai(d.getHours()) + ':' + hai(d.getMinutes()), ngay: hai(d.getDate()) + '/' + hai(d.getMonth() + 1) }
}

/** Dong tin tu may chu bat dau bang bieu tuong tron mau (xanh = dang lam hang, vang = du kien) -> cham mau + chu */
function tachDongTin(t) {
  const m = /^\s*(\p{Extended_Pictographic}️?)\s*/u.exec(t)
  if (!m) return { lop: 'ck-cham-trung', chu: t }
  const lop = m[1].startsWith('🟢') ? '' : m[1].startsWith('🟡') || m[1].startsWith('🟠') ? 'ck-cham-cho' : 'ck-cham-trung'
  return { lop, chu: t.slice(m[0].length) }
}

function ThoiDiem({ chuoi }) {
  const g = gioNgay(chuoi)
  if (!g) return <span className="text-body-secondary">—</span>
  return (
    <span className="ck-gio-ngay">
      <b>{g.gio}</b>
      <span>{g.ngay}</span>
    </span>
  )
}

function moPortBot() {
  window.dispatchEvent(new Event('smartport:portbot'))
}

/** Trang chu website cong khai (thay Views/Home/Index.cshtml). */
export default function TrangChu() {
  const { duLieu, loi, dangTai, taiLai } = useApi('/api/cong-khai/trang-chu', { coToken: false })
  const { duLieu: cang } = useApi('/api/cong-khai/thong-tin-lien-he', { coToken: false })
  const [soCont, setSoCont] = useState('')
  const [hoiMo, setHoiMo] = useState(0)
  const dieuHuong = useNavigate()

  const hangTheoMa = useMemo(() => {
    const ra = {}
    for (const h of duLieu?.hangTaus ?? []) if (h.maSCAC) ra[h.maSCAC.toUpperCase()] = h.tenHangTau
    return ra
  }, [duLieu])

  const nhomDichVu = useMemo(() => {
    const ra = []
    for (const d of duLieu?.dichVus ?? []) {
      const ten = d.nhomDV || 'Dịch vụ khác'
      let nhom = ra.find((n) => n.ten === ten)
      if (!nhom) ra.push((nhom = { ten, ds: [] }))
      nhom.ds.push(d)
    }
    return ra
  }, [duLieu])

  const gioCapNhat = useMemo(() => {
    const d = new Date()
    return hai(d.getHours()) + ':' + hai(d.getMinutes())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [duLieu])

  if (loi) return <BaoLoi loi={loi} thuLai={taiLai} />
  if (dangTai || !duLieu) return <DangTai chu="Đang tải trang chủ…" />

  const anh = (khoa) => duongDanAnh(duLieu.anh?.[khoa])
  const dongTin = duLieu.dongTin?.length ? duLieu.dongTin.map(tachDongTin) : []
  const phanMa = tachMa(soCont)
  const hangTau = soCont.length >= 4 ? hangTheoMa[soCont.slice(0, 4)] : null
  const [tinDau, ...tinSau] = duLieu.tinNoiBat ?? []

  const timCont = (e) => {
    e.preventDefault()
    dieuHuong(soCont ? '/tracking?so=' + encodeURIComponent(soCont) : '/tracking')
  }

  return (
    <div className="ck-trang-chu">
      {dongTin.length > 0 && (
        <div className="ck-tin-chay">
          <div className="ck-tin-nhan">
            <span className="ck-cham" /> Tại cảng lúc này
          </div>
          <div className="ck-chay">
            <div className="ck-chay-day">
              {[...dongTin, ...dongTin].map((t, i) => (
                <span key={i} aria-hidden={i >= dongTin.length || undefined}>
                  <span className={'ck-cham ' + t.lop} />
                  {t.chu}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ---------- Hero: tra cuu container ---------- */}
      <section className="ck-hero">
        <div className="ck-hero-nen" style={{ backgroundImage: 'url(' + duongDanAnh(ANH_HERO) + ')' }} />
        <div className="ck-hero-phu" />
        <div className="container">
          <div className="ck-hero-trong">
            <h1>Cảng container Cát{'\u00a0'}Lái, mở cổng 24/7</h1>
            <p className="ck-hero-dan">
              SmartPort khai thác {duLieu.soBen} cầu bến cho tàu container tuyến quốc tế. Tra cứu hành trình container, xem lịch tàu và đặt dịch vụ
              trực tuyến, không cần đến văn phòng.
            </p>

            <form className="ck-tra" onSubmit={timCont} role="search">
              <label className="ck-tra-nhan" htmlFor="ckSoCont">
                Tra cứu container
              </label>
              <div className="ck-tra-hang">
                <input
                  id="ckSoCont"
                  className="ck-tra-o"
                  placeholder="Số container, ví dụ MSCU2201417"
                  value={soCont}
                  maxLength={16}
                  autoComplete="off"
                  spellCheck={false}
                  aria-describedby="ckMaGiaiThich"
                  onChange={(e) => setSoCont(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 11))}
                />
                <button className="ck-nut-chinh" type="submit">
                  <i className="bi bi-search" />
                  Tra cứu
                </button>
              </div>

              <div className="ck-ma" aria-hidden="true">
                {phanMa.map((p, i) => (
                  <div className={'ck-ma-o' + (i === 3 ? ' ck-ma-kt' : '')} key={NHAN_MA[i]}>
                    <span className="ck-ma-ky">
                      {p.co}
                      {p.thieu > 0 && <span className="ck-trong">{'_'.repeat(p.thieu)}</span>}
                    </span>
                    <span className="ck-ma-nhan">{i === 1 && LOAI_THIET_BI[p.co] ? LOAI_THIET_BI[p.co] : NHAN_MA[i]}</span>
                  </div>
                ))}
              </div>
              <div className="ck-ma-hang" id="ckMaGiaiThich" aria-live="polite">
                {hangTau ? (
                  <>
                    Hãng tàu: <b>{hangTau}</b>
                  </>
                ) : (
                  'Số container gồm 4 chữ cái và 7 chữ số, sơn trên cửa container.'
                )}
              </div>
              <div className="ck-goi-y-hang">
                <span>Thử:</span>
                {MA_GOI_Y.map((m) => (
                  <button key={m} type="button" className="ck-goi-y" onClick={() => setSoCont(m)}>
                    {m}
                  </button>
                ))}
              </div>
            </form>

            <div className="ck-hero-nhanh">
              <Link className="ck-nut-kinh" to="/schedule">
                <i className="bi bi-calendar2-week" />
                Lịch tàu cập cảng
              </Link>
              <Link className="ck-nut-kinh" to="/cost">
                <i className="bi bi-calculator" />
                Ước tính phí
              </Link>
              <Link className="ck-nut-kinh" to="/cong">
                <i className="bi bi-broadcast" />
                Tình trạng cổng
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* ---------- So lieu khai thac ---------- */}
      <section className="container ck-van-hanh" aria-labelledby="ckVanHanh">
        <div className="ck-van-hanh-khung">
          <div className="ck-van-hanh-dau">
            <span className="ck-cham" />
            <span id="ckVanHanh">Khai thác tại cảng</span>
            <span className="ck-gio">Cập nhật lúc {gioCapNhat}</span>
          </div>
          <dl className="ck-van-hanh-luoi">
            {[
              { so: duLieu.soBen, nhan: 'Cầu bến đang khai thác' },
              { so: duLieu.tauDangCap, nhan: 'Tàu đang ở cảng' },
              { so: duLieu.contTrongBai, nhan: 'Container đang lưu bãi' },
              { so: duLieu.sanLuongNam, nhan: 'TEU thông qua từ đầu năm' },
            ].map((c) => (
              <div key={c.nhan}>
                <dt>{c.nhan}</dt>
                <dd>
                  <SoDem den={c.so} />
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* ---------- Lich tau ---------- */}
      <section className="ck-muc">
        <div className="container">
          <div className="ck-dau-phan">
            <div>
              <h2 className="ck-tieu-de">Tàu sắp cập cảng</h2>
              <p className="ck-mo-ta">Các chuyến gần nhất, xếp theo giờ dự kiến cập bến (ETA). Giờ theo múi giờ Việt Nam.</p>
            </div>
            <Link className="ck-xem-them" to="/schedule">
              Xem toàn bộ lịch tàu
            </Link>
          </div>
          <div className="ck-khung-bang">
            {duLieu.chuyenSapToi.length === 0 ? (
              <div className="ck-lich-trong">Đang cập nhật lịch trình các chuyến tàu tiếp theo.</div>
            ) : (
              <table className="ck-lich">
                <thead>
                  <tr>
                    <th scope="col">Chuyến</th>
                    <th scope="col">Tàu</th>
                    <th scope="col">Dự kiến cập</th>
                    <th scope="col">Dự kiến rời</th>
                    <th scope="col">Cầu bến</th>
                    <th scope="col">Trạng thái</th>
                  </tr>
                </thead>
                <tbody>
                  {duLieu.chuyenSapToi.map((c) => (
                    <tr key={c.maChuyen}>
                      <td>
                        <span className="ck-chuyen">{c.maChuyenHieu}</span>
                      </td>
                      <td className="ck-ten-tau">{c.tenTau ?? '—'}</td>
                      <td data-cot="Dự kiến cập">
                        <ThoiDiem chuoi={c.eta} />
                      </td>
                      <td data-cot="Dự kiến rời">
                        <ThoiDiem chuoi={c.etd} />
                      </td>
                      <td data-cot="Cầu bến">{c.tenBen ?? <span className="ck-chua-ben">Chưa phân bến</span>}</td>
                      <td data-cot="Trạng thái">
                        <NhanTrangThai giaTri={c.trangThai} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </section>

      {/* ---------- Bieu phi ---------- */}
      {nhomDichVu.length > 0 && (
        <section className="ck-muc pt-0">
          <div className="container">
            <div className="ck-dau-phan">
              <div>
                <h2 className="ck-tieu-de">Biểu phí đang áp dụng</h2>
                <p className="ck-mo-ta">
                  Đơn giá niêm yết cho các dịch vụ thường dùng. Cần tổng chi phí cho cả lô hàng, công cụ ước tính tính sẵn theo loại container
                  và số ngày lưu bãi.
                </p>
              </div>
              <div className="ck-nut-hang">
                <Link className="ck-nut-chinh" to="/cost">
                  <i className="bi bi-calculator" />
                  Ước tính chi phí
                </Link>
                <Link className="ck-nut-vao" to="/services">
                  Bảng giá đầy đủ
                </Link>
              </div>
            </div>
            <div className="ck-bieu-phi">
              {nhomDichVu.map((n) => (
                <div key={n.ten}>
                  <h3 className="ck-bp-nhom-ten">
                    <i className={'bi ' + (ICON_NHOM[n.ten] || 'bi-gear-wide-connected')} />
                    {n.ten}
                  </h3>
                  {n.ds.map((d) => (
                    <div className="ck-bp-dong" key={d.maDV}>
                      <div className="ck-bp-ten">
                        <strong>{d.tenDV}</strong>
                        <span>{d.moTa}</span>
                      </div>
                      <div className="ck-bp-gia">
                        <b>{dinhDangTien(d.donGia)}</b>
                        <span>/ {d.donViTinh}</span>
                      </div>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ---------- Tri tue nhan tao ---------- */}
      <section className="ck-dai-toi">
        <div className="container">
          <div className="row g-4 g-lg-5">
            <div className="col-lg-4">
              <h2 className="ck-tieu-de">Trí tuệ nhân tạo trong từng khâu</h2>
              <p className="ck-mo-ta">Một phần bạn dùng ngay trên website, phần còn lại chạy trong hệ thống điều hành của cảng mỗi ngày.</p>
            </div>
            <div className="col-lg-8">
              <div className="ck-cc-nhom">
                <h3 className="ck-cc-nhom-ten">Dùng ngay trên website</h3>
                <div className="ck-cc-luoi">
                  {CONG_CU.map((c) => {
                    const ruot = (
                      <>
                        <i className={'bi ' + c.icon} />
                        <b>{c.ten}</b>
                        <span>{c.mo}</span>
                        <span className="ck-cc-mo">{c.nut}</span>
                      </>
                    )
                    return c.chat ? (
                      <button type="button" className="ck-cc" onClick={moPortBot} key={c.ten}>
                        {ruot}
                      </button>
                    ) : (
                      <Link className="ck-cc" to={c.duong} key={c.ten}>
                        {ruot}
                      </Link>
                    )
                  })}
                </div>
              </div>
              <div className="ck-cc-nhom">
                <h3 className="ck-cc-nhom-ten">Đang chạy trong hệ thống điều hành</h3>
                <div className="ck-cc-luoi">
                  {VAN_HANH.map((c) => (
                    <div className="ck-cc" key={c.ten}>
                      <i className={'bi ' + c.icon} />
                      <b>{c.ten}</b>
                      <span>{c.mo}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ---------- Nang luc + anh thuc te ---------- */}
      <section className="ck-muc">
        <div className="container">
          <div className="row g-4 g-lg-5">
            <div className="col-lg-4">
              <h2 className="ck-tieu-de">Năng lực khai thác</h2>
              <p className="ck-mo-ta mb-4">Số liệu bình quân của cảng và hình ảnh chụp tại hiện trường.</p>
              <dl className="ck-so-lieu">
                {NANG_LUC.map((n) => (
                  <div key={n.nhan}>
                    <dt>{n.nhan}</dt>
                    <dd>{n.chu ?? <SoDem den={n.so} sau={n.sau} />}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <div className="col-lg-8">
              <div className="ck-kham">
                {ANH_THUC_TE.map((g) => (
                  <figure className="ck-anh" style={{ backgroundImage: 'url(' + anh(g.k) + ')' }} key={g.k} role="img" aria-label={g.c}>
                    <figcaption>{g.c}</figcaption>
                  </figure>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ---------- Hang tau ---------- */}
      {duLieu.hangTaus.length > 0 && (
        <section className="container">
          <div className="ck-hang-tau">
            <p className="ck-hang-tau-nhan">Các hãng tàu đang khai thác tuyến qua SmartPort</p>
            <ul>
              {duLieu.hangTaus.map((h) => (
                <li key={h.tenHangTau}>
                  <b>{h.tenHangTau}</b>
                  {h.maSCAC && <span>{h.maSCAC}</span>}
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {/* ---------- Tin tuc ---------- */}
      {tinDau && (
        <section className="ck-muc">
          <div className="container">
            <div className="ck-dau-phan">
              <h2 className="ck-tieu-de">Tin từ cảng</h2>
              <Link className="ck-xem-them" to="/news">
                Tất cả tin tức
              </Link>
            </div>
            <div className="row g-4 g-lg-5">
              <div className={tinSau.length ? 'col-lg-7' : 'col-12'}>
                <Link className="ck-tin-lon" to={'/news/details/' + tinDau.maTin}>
                  <div className="ck-tin-anh" style={{ backgroundImage: 'url(' + duongDanAnh(tinDau.anhUrl) + ')' }} />
                  <div className="ck-tin-lon-chu">
                    <span className="ck-tin-ngay">{dinhDangNgay(tinDau.ngayDang)}</span>
                    <h3>{tinDau.tieuDe}</h3>
                    {tinDau.tomTat && <p>{tinDau.tomTat}</p>}
                  </div>
                </Link>
              </div>
              {tinSau.length > 0 && (
                <div className="col-lg-5">
                  <div className="ck-tin-ds">
                    {tinSau.map((t) => (
                      <Link className="ck-tin-nho" to={'/news/details/' + t.maTin} key={t.maTin}>
                        <div className="ck-tin-anh" style={{ backgroundImage: 'url(' + duongDanAnh(t.anhUrl) + ')' }} />
                        <div>
                          <span className="ck-tin-ngay">{dinhDangNgay(t.ngayDang)}</span>
                          <h3>{t.tieuDe}</h3>
                          {t.tomTat && <p>{t.tomTat}</p>}
                        </div>
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* ---------- Hoi dap ---------- */}
      <section className="ck-muc pt-0" id="hoi-dap">
        <div className="container">
          <div className="row g-4 g-lg-5">
            <div className="col-lg-4">
              <h2 className="ck-tieu-de">Câu hỏi thường gặp</h2>
              <p className="ck-mo-ta">Chưa thấy điều bạn cần, hãy gọi tổng đài hoặc hỏi PortBot.</p>
              <div className="ck-ho-tro">
                <dl>
                  {cang?.hotline && (
                    <div>
                      <dt>Tổng đài</dt>
                      <dd>
                        <a href={'tel:' + cang.hotline}>{cang.hotline}</a>
                      </dd>
                    </div>
                  )}
                  <div>
                    <dt>Cổng và bãi container</dt>
                    <dd>{cang?.gioCong ?? '24/7 kể cả lễ Tết'}</dd>
                  </div>
                  <div>
                    <dt>Văn phòng thương vụ</dt>
                    <dd>{cang?.gioVanPhong ?? '7h30 – 17h00 (T2–T7)'}</dd>
                  </div>
                </dl>
                <button type="button" className="ck-nut-vao" onClick={moPortBot}>
                  <i className="bi bi-robot" />
                  Hỏi PortBot
                </button>
              </div>
            </div>
            <div className="col-lg-8">
              <div className="ck-hd">
                {HOI_DAP.map((h, i) => {
                  const mo = hoiMo === i
                  return (
                    <div className={'ck-hd-muc' + (mo ? ' ck-mo' : '')} key={h.hoi}>
                      <h3 className="ck-hd-hoi">
                        <button
                          type="button"
                          id={'ckHoi' + i}
                          aria-expanded={mo}
                          aria-controls={'ckDap' + i}
                          onClick={() => setHoiMo(mo ? -1 : i)}
                        >
                          <span>{h.hoi}</span>
                          <span className="ck-hd-dau" aria-hidden="true" />
                        </button>
                      </h3>
                      <div className="ck-hd-dap" id={'ckDap' + i} role="region" aria-labelledby={'ckHoi' + i}>
                        <div>
                          <p>{h.dap}</p>
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ---------- Mo tai khoan doanh nghiep ---------- */}
      <section className="ck-dang-ky">
        <div className="ck-dang-ky-anh" style={{ backgroundImage: 'url(' + anh('gal1') + ')' }} />
        <div className="container">
          <div className="row align-items-center g-4">
            <div className="col-lg-7">
              <h2 className="ck-tieu-de">Mở tài khoản doanh nghiệp</h2>
              <p>Đặt dịch vụ, nhận hóa đơn điện tử và theo dõi lệnh giao nhận ở một nơi. Đăng ký miễn phí, thương vụ duyệt trong giờ hành chính.</p>
              <ul className="ck-dang-ky-ds">
                <li>
                  <i className="bi bi-check2" />
                  Đặt bốc xếp, lưu bãi, đóng rút hàng trực tuyến
                </li>
                <li>
                  <i className="bi bi-check2" />
                  Hóa đơn điện tử, tải về dạng Excel hoặc PDF
                </li>
                <li>
                  <i className="bi bi-check2" />
                  Theo dõi container, lệnh giao nhận và lịch hẹn cổng
                </li>
              </ul>
            </div>
            <div className="col-lg-5">
              <div className="ck-dang-ky-nut">
                <Link className="ck-nut-chinh ck-nut-lon" to="/account/register">
                  Đăng ký tài khoản
                </Link>
                <Link className="ck-nut-kinh ck-nut-lon" to="/home/contact">
                  Liên hệ thương vụ
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
