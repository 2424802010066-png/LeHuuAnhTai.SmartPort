/* =====================================================================
   SmartPort PWA — service worker (ban React) — OFFLINE-FIRST cho tram cong

   Quy tac (ung dung dieu hanh cang: KHONG BAO GIO tra so lieu cu thay so that):
     1. /api/*, /suc-khoe, /dich-vu/*, /swagger, /Uploads/* -> KHONG cache, khong dong vao.
                             Du lieu dung khi mat mang do UNG DUNG tu giu trong IndexedDB (hop thu di luot xe,
                             ban sao lenh / eDO co ghi ro "ban sao luc HH:mm") — xem src/ngoaiTuyen.
     2. Dieu huong (mo trang) -> MANG TRUOC, cho toi da 4 giay; mat mang / qua gio / may chu 5xx
                             -> index.html DA CACHE cua dung ban build nay (SPA tu dinh tuyen -> man chot cong
                             /admin/gate/baove mo lai duoc khi mat Wi-Fi, ke ca sau khi tai lai / khoi dong lai may).
                             Chua tung cai vo -> /offline.html.
     3. /assets/* (Vite, ten co ma bam, noi dung khong doi) -> cache truoc. TOAN BO vo ung dung (index.html + moi chunk,
                             CSS, font) duoc cai SAN luc install: danh sach do vite.config.js sinh luc build (BAN_DUNG).
     4. /Content/, /Scripts/ (anh, thu vien AI, mo hinh) -> stale-while-revalidate vao cache 'smartport-react-tinh'
                             (giu qua cac lan cap nhat giao dien).
     5. Activate -> CHI xoa cache do CHINH SW nay tao (tien to 'smartport-react-', 'smartport-v1' cua ban MVC cu),
                             giu lai 1 vo cu cho tab con mo ban cu. KHONG BAO GIO xoa 'sp-models-v1' (mo hinh AI 10-50 MB
                             do src/khu/ai-thi-giac/ortThiGiac.js, an-ninh/anNinhAi.js, kiem-dem/chung/yolo.js tu quan ly):
                             mat cache nay la cong mat AI doc bien khi mat mang.
     6. Cap nhat AN TOAN -> ban moi KHONG tu chiem quyen (khong skipWaiting): cho nguoi dung bam "Tai lai de cap nhat"
                             (postMessage KICH_HOAT) hoac dong het tab. Tab dang mo khong bi tron vo moi + chunk cu.
                             Ngoai le: thay SW doi cu (cache 'smartport-react-v1', khong co vo offline) -> thay ngay.
   ===================================================================== */

var BAN_DUNG = {"phienBan":"f33e4e370287","taiTruoc":["/index.html","/assets/AgentDieuPhoi-CuczFN83.js","/assets/AgentTuDong-CJeiw6V-.js","/assets/AiBai-BkJXT8ag.js","/assets/AiCong-B28OA44D.js","/assets/AiContLanh-Kl4-9HXF.js","/assets/AiGianLan-Ba_m1QE1.js","/assets/AiLab-DPV_QOlw.js","/assets/AiMayChu-Y9RZ5gMJ.js","/assets/AiPhanBen-DaYbkVGk.js","/assets/AnhWebsite-b8oN0mGo.js","/assets/AppDiDong-C5WXeWkG.js","/assets/BangKeLuuBai-DkUCDnh7.js","/assets/BaoCaoThongKe-C37JsLzY.js","/assets/BaoLoi-BUZcFWPv.js","/assets/BaoSuCoKhach-C2tV-w3m.js","/assets/BenCang-CjG43Yvf.js","/assets/BienLai-DM0PdGkd.js","/assets/CaiDatKhuonMat-BVuZeImj.js","/assets/CameraAi-DrtnwwTQ.js","/assets/CameraIp-Bw_KMLw1.js","/assets/CangXanh-L5bCD16Z.js","/assets/CanhBaoNguyHiem-D7Myzh9i.js","/assets/ChiTietDon-BhWcQwhd.js","/assets/ChiTietDon-ySwqzX5L.js","/assets/ChiTietTaiXe-kO_y9dUk.js","/assets/ChiTietThanhToan-DwxSMg7u.js","/assets/ChiTietTinTuc-C0AR9DXi.js","/assets/ChonPhuongThuc-CAp3z5C1.js","/assets/ChotBaoVe-CnKL-IHM.js","/assets/ChuyenTau-D199xJpI.js","/assets/CongTaiXe-B-a8t-Yv.js","/assets/CongThongMinh-CASi41Eh.js","/assets/ContainerLanh-CiUmQXWc.js","/assets/DangKy-Cww9wjhC.js","/assets/DangNhap-84comoGr.js","/assets/DangNhapNgoai-WrJrleWY.js","/assets/DangNhapNhanh-C7Bfd5aH.js","/assets/DangXuat-ldMvrfWQ.js","/assets/DanhSachContainer-BLlja-7Z.js","/assets/DanhSachTaiXe-B3JMXBdk.js","/assets/DatDichVu-CwlOz7sM.js","/assets/DauTrangKhach-BCBkVW_r.js","/assets/DichVu-DdAesmQn.js","/assets/DichVuGia-CE4Euacl.js","/assets/DoManhMatKhau-tLFkW3fp.js","/assets/DoiChieuContainer-COoZCxZa.js","/assets/DoiSoatCong-DRCY-YRV.js","/assets/DoiSoatThanhToan-axdT3XhC.js","/assets/DonCuaToi-DayGQYdr.js","/assets/DonDatDichVu-QZM8AWPu.js","/assets/DongSuKien-Dn5oAGRN.js","/assets/Edi-jba_7qJV.js","/assets/Edo-CLmnXvha.js","/assets/Eor-DEdZQW12.js","/assets/FormContainer-C6qPmtCc.js","/assets/FormLenh-DtTH87sO.js","/assets/GanttBen-CWldbLbi.js","/assets/GiaTriAi-Dkfj68ao.js","/assets/GiamSatMicroservices-BzkU3xEP.js","/assets/GiamSatTaiXe-BISaTMLS.js","/assets/GioiThieu-Brmvvgzy.js","/assets/HaiQuan-BKeECbj3.js","/assets/HangChoAo-B0FU65MM.js","/assets/HangCuaToi-VUZHi8KR.js","/assets/HangNguyHiem-CtBwqomB.js","/assets/HangTau-CgEEhmDa.js","/assets/HoSo-C6OOYZNo.js","/assets/HoSoContainer-DgoYfMz_.js","/assets/HoSoKhachHang-B8Q2X-r0.js","/assets/HoSoXe-CQdLofOL.js","/assets/HoaDonIn-DvSuVPbR.js","/assets/HoaDonInKhach-CO3DUCgk.js","/assets/HocMay-BRd6ftRB.js","/assets/HopThuLienHe-CVx_xXED.js","/assets/InEor-CYXOu3XH.js","/assets/InLenh-Cc8_z6xx.js","/assets/InPhieuCan-CbNz7SxT.js","/assets/KeHoachXepDo-CteYjL3P.js","/assets/KhachHang-CAQ-Wb0m.js","/assets/KhoChungTu-BAyCUtis.js","/assets/KhoMedia-CE8L1CYC.js","/assets/KhongTimThay-D5sRSGMS.js","/assets/KiemDemAi-BBu1P_7c.js","/assets/LapHoSoCamera-NDlZ9Igx.js","/assets/LenhGiaoNhan-DjXp8axW.js","/assets/LichHenCong-Dgb-XzoT.js","/assets/LichSuThanhToan-BKAgpNed.js","/assets/LichTau-CskG26Yn.js","/assets/LienHe-BbzwJEO6.js","/assets/MaQrVietQr-C2KXvlod.js","/assets/NhanCoparn-BWwzeB19.js","/assets/NhanLoaiBanTin-pWrBXj4Y.js","/assets/NhanTrangThai-D-sNN2nS.js","/assets/NhatKyCong-CMsNzLm0.js","/assets/NhatKyHoatDong-yu_iqSWj.js","/assets/NhatKyNhanDien-Cy2b7xRl.js","/assets/PhiCong-qduXvNmL.js","/assets/PhieuEir-B64GheFg.js","/assets/PhieuTay-KsZFEELF.js","/assets/PhieuThuLuuBai-BD40xnw6.js","/assets/PhongAnNinh-BkD_awmU.js","/assets/QuanLySuCo-DvxTI178.js","/assets/QuanLyTaiKhoan-D3URynFr.js","/assets/QuenMatKhau-D_Owvp-w.js","/assets/QuetGiayTo-DieJ7OYg.js","/assets/QuyTrinhVanHanh-lam4JpNd.js","/assets/SafePose-DMiUKtzp.js","/assets/SoDem-BnZoFRwU.js","/assets/SoDoBai-C0pTmzdi.js","/assets/SoPhieuLuuBai-BQA6CJbL.js","/assets/TaiHoaDon-XWkfn3UP.js","/assets/TaiLieuTichHop-BoJvWfR6.js","/assets/TauBien-oLQhprEj.js","/assets/TheChiSo-B3iwUCd8.js","/assets/TheXe-CAhgzktO.js","/assets/ThietBiBai-y4rSTmxR.js","/assets/ThongKeLuuLuong-DVMKx502.js","/assets/TichHop-BxSX1FrE.js","/assets/TinTuc-BPA7ytMR.js","/assets/TinTuc-BtLc1JJm.js","/assets/TinhTrangCong-CIISNaC0.js","/assets/TonRong-DCMwmX8p.js","/assets/TongKetCa-Dk-4lRL7.js","/assets/TongQuan-DdDqAR5z.js","/assets/TraCuuContainer-CWuocCW3.js","/assets/TraCuuContainer-HZcwcgUj.js","/assets/TramCamera-BU8oAaYT.js","/assets/TramCan-C9lGubbr.js","/assets/TrangChu-Ce8p9tvj.js","/assets/TrangLoi-BCrkMNiy.js","/assets/TrangThanhToan-Drz6mp-t.js","/assets/TrungTamAi-BEO0Kajl.js","/assets/Truong-DWlRGxum.js","/assets/UocTinhChiPhi-BpK9Y0VH.js","/assets/VanHanhHeThong-DU5ovBdc.js","/assets/XemAnhLon-C4ZKm4H_.js","/assets/XemBanTin-CreIW4HS.js","/assets/ai-thi-giac-C743JOlb.css","/assets/ai-van-hanh-DmAKDfZ5.css","/assets/ai-van-hanh-hBdbIsUf.js","/assets/an-ninh-DbTGVQN6.css","/assets/barlow-condensed-latin-600-normal-DepVgxBB.woff2","/assets/barlow-condensed-latin-700-normal-v1xN8_Wq.woff2","/assets/barlow-condensed-latin-ext-600-normal-18ESti3H.woff2","/assets/barlow-condensed-latin-ext-700-normal-CwuXbfVR.woff2","/assets/barlow-condensed-vietnamese-600-normal-A5AYRdjN.woff2","/assets/barlow-condensed-vietnamese-700-normal-DYeBwlKR.woff2","/assets/barlow-latin-400-normal-qiz4-Cze.woff2","/assets/barlow-latin-500-normal-BPAOfeC8.woff2","/assets/barlow-latin-600-normal-DILqtrty.woff2","/assets/barlow-latin-700-normal-A9pxMQ4z.woff2","/assets/barlow-latin-ext-400-normal-HxX4XjxC.woff2","/assets/barlow-latin-ext-500-normal-DOaysfXq.woff2","/assets/barlow-latin-ext-600-normal-B8NK_A3D.woff2","/assets/barlow-latin-ext-700-normal-BLuWmldJ.woff2","/assets/barlow-vietnamese-400-normal-Dpl4UHAZ.woff2","/assets/barlow-vietnamese-500-normal-zTViEIzf.woff2","/assets/barlow-vietnamese-600-normal-DcjprdFV.woff2","/assets/barlow-vietnamese-700-normal-D6euyNzi.woff2","/assets/bootstrap-icons-mSm7cUeB.woff2","/assets/cang-so-jBFPLoZt.css","/assets/chung-8yEbW0aL.js","/assets/chung-BCjzrVkL.js","/assets/chung-BHOR_4hi.css","/assets/chung-DDXyp1A3.js","/assets/client-B9lktsA3.js","/assets/cong-0gIh34VE.css","/assets/container-1IHmWyZM.js","/assets/container-CnUuqwdt.css","/assets/dangKyBieuDo-ByuRCQQT.js","/assets/dich-vu-khach-BFhJsziY.css","/assets/dieu-hanh-C06l2KxS.css","/assets/dinhDang-DqcdN4Fl.js","/assets/dungChung-BYGtDFxG.js","/assets/dungChung-CDSxsm8e.js","/assets/dungChung-DTGMR5wK.js","/assets/edi-depot-CFPiVdGQ.css","/assets/he-thong-CgUNyFdQ.css","/assets/index-D1opQkee.css","/assets/index-_Ia8vFcY.js","/assets/jsx-runtime-Dk72oS4N.js","/assets/khach-hang-DVxPBYa6.css","/assets/kiem-dem-C-DL5Sjs.css","/assets/kiem-dem-e5AKKTAr.js","/assets/kinh-doanh-CII4gHLu.css","/assets/kinh-doanh-Ck6KkgjG.js","/assets/maQr-BuTvOod-.js","/assets/ocrContainer-Bq88Buge.js","/assets/ortThiGiac-Fuo8vFwb.js","/assets/su-co-B8JFEpNW.js","/assets/su-co-BoyGyDk_.css","/assets/tai-chinh-DIcKjIDm.css","/assets/tai-xe-BfnOtvJh.css","/assets/tau-ben-CGxc2qu7.css","/assets/ui-bQCmX-cE.js","/assets/useBieuMau-C7Tue_5o.js","/assets/useBoLoc-DrcMP_p5.js","/assets/useTuChuyenCong-97jlWddm.js","/assets/useWebcam-DE1A5f5J.js"]} // @@SP_BAN_DUNG@@ (sinh lúc build)

var TIEN_TO = 'smartport-react-'
var CACHE_VO = TIEN_TO + 'vo-' + BAN_DUNG.phienBan
var CACHE_TINH = TIEN_TO + 'tinh'
var CACHE_DOI_CU = 'smartport-react-v1' // SW truoc nang cap (xoa het cache khac, khong cache index.html)
var CACHE_MVC_CU = 'smartport-v1'
var VO = '/index.html'
var TRANG_OFFLINE = '/offline.html'
var PHU = [TRANG_OFFLINE, '/favicon.svg', '/manifest.webmanifest', '/Content/img/app-icons/icon-192.png']
var CHO_DIEU_HUONG_MS = 4000

function yeuCau(u) {
  return new Request(u, { cache: 'reload' }) // bo qua bo dem HTTP: lay dung ban tren may chu luc cai
}

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE_VO).then(function (c) {
      // Phu: thieu file nao bo qua file do
      var phu = Promise.all(
        PHU.map(function (u) {
          return c.add(yeuCau(u)).catch(function () {})
        }),
      )
      // Bat buoc: index.html + moi chunk cua ban build nay — hong 1 file thi cai dat THAT BAI, SW cu van chay voi vo cu
      // (khong bao gio co vo "nua cu nua moi" -> trang trang khi mat mang)
      var batBuoc = BAN_DUNG.taiTruoc.length
        ? c.addAll(BAN_DUNG.taiTruoc.map(yeuCau))
        : c.add(yeuCau(VO)).catch(function () {})
      return Promise.all([phu, batBuoc])
        .then(function () {
          return caches.has(CACHE_DOI_CU)
        })
        .then(function (laSwDoiCu) {
          // SW doi cu khong giu duoc vo offline -> thay ngay; con lai cho nguoi dung bam cap nhat
          if (laSwDoiCu) return self.skipWaiting()
        })
    }),
  )
})

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches
      .keys()
      .then(function (ks) {
        // caches.keys() tra theo thu tu tao -> phan tu cuoi trong cac vo cu la vo gan nhat
        var voCu = ks.filter(function (k) {
          return k.indexOf(TIEN_TO + 'vo-') === 0 && k !== CACHE_VO
        })
        var giuLai = voCu.length ? voCu[voCu.length - 1] : null
        return Promise.all(
          ks.map(function (k) {
            if (k === CACHE_VO || k === CACHE_TINH || k === giuLai) return null
            // CHI xoa cache cua SmartPort SW. 'sp-models-v1' (mo hinh AI) va moi cache khac: GIU NGUYEN.
            if (k.indexOf(TIEN_TO) === 0 || k === CACHE_MVC_CU) return caches.delete(k)
            return null
          }),
        )
      })
      .then(function () {
        return self.clients.claim()
      }),
  )
})

self.addEventListener('message', function (e) {
  var d = (e && e.data) || {}
  if (d.loai === 'KICH_HOAT') self.skipWaiting()
  else if (d.loai === 'PHIEN_BAN' && e.source) e.source.postMessage({ loai: 'PHIEN_BAN', phienBan: BAN_DUNG.phienBan })
})

function khongDongVao(p) {
  var t = p.toLowerCase()
  return t.indexOf('/api/') === 0 || t === '/suc-khoe' || t.indexOf('/dich-vu/') === 0 || t.indexOf('/swagger') === 0 || t.indexOf('/uploads/') === 0
}

function laTinh(p) {
  return p.indexOf('/Content/') === 0 || p.indexOf('/Scripts/') === 0 || p === '/favicon.svg' || p === '/manifest.webmanifest' || p === TRANG_OFFLINE
}

/** index.html cua ban nay; khong co (vua cap nhat) -> vo nao con giu */
function voDaLuu() {
  return caches
    .open(CACHE_VO)
    .then(function (c) {
      return c.match(VO)
    })
    .then(function (r) {
      return r || caches.match(VO)
    })
    .catch(function () {
      return null
    })
}

function trangDuPhong() {
  return caches.match(TRANG_OFFLINE).then(function (r) {
    return r || new Response('Mất kết nối mạng.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
  })
}

function dieuHuong(req) {
  return new Promise(function (traVe) {
    var daTra = false
    var hen = null
    function tra(r) {
      if (daTra || !r) return
      daTra = true
      if (hen) clearTimeout(hen)
      traVe(r)
    }
    // Wi-Fi con bat nhung may chu khong toi duoc: fetch co the treo ca chuc giay -> sau 4 giay tra vo da luu
    hen = setTimeout(function () {
      voDaLuu().then(tra)
    }, CHO_DIEU_HUONG_MS)
    fetch(req).then(
      function (res) {
        if (res.status >= 500)
          return voDaLuu().then(function (r) {
            tra(r || res)
          })
        tra(res)
      },
      function () {
        voDaLuu()
          .then(function (r) {
            return r || trangDuPhong()
          })
          .then(tra)
      },
    )
  })
}

function cacheTruoc(req) {
  return caches.match(req).then(function (hit) {
    if (hit) return hit
    return fetch(req).then(function (res) {
      if (res && res.status === 200 && res.type === 'basic') {
        var ban = res.clone()
        caches
          .open(CACHE_VO)
          .then(function (c) {
            return c.put(req, ban)
          })
          .catch(function () {})
      }
      return res
    })
  })
}

function moiNen(req) {
  return caches.match(req).then(function (hit) {
    var moi = fetch(req)
      .then(function (res) {
        if (res && res.status === 200 && res.type === 'basic') {
          var ban = res.clone()
          caches
            .open(CACHE_TINH)
            .then(function (c) {
              return c.put(req, ban)
            })
            .catch(function () {})
        }
        return res
      })
      .catch(function () {
        return hit || Response.error()
      })
    return hit || moi
  })
}

self.addEventListener('fetch', function (e) {
  var req = e.request
  if (req.method !== 'GET') return

  var url = new URL(req.url)
  if (url.origin !== self.location.origin) return // CDN, anh ngoai: de trinh duyet tu lo

  var p = url.pathname
  // 1) API / suc khoe / file tai len: khong bao gio dong vao
  if (khongDongVao(p)) return

  // 2) Mo trang: mang truoc, mat mang -> vo da cai san
  if (req.mode === 'navigate') {
    e.respondWith(dieuHuong(req))
    return
  }

  // 3) Chunk Vite: cache truoc
  if (p.indexOf('/assets/') === 0) {
    e.respondWith(cacheTruoc(req))
    return
  }

  // 4) Tai nguyen tinh khac (bo yeu cau Range — video tua: de trinh duyet tu lo)
  if (!laTinh(p) || (req.headers && req.headers.has && req.headers.has('range'))) return
  e.respondWith(moiNen(req))
})
