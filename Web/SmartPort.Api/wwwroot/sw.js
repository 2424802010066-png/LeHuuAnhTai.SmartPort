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

var BAN_DUNG = {"phienBan":"5f0fa19f04f0","taiTruoc":["/index.html","/assets/AgentDieuPhoi-COwxA2bc.js","/assets/AgentTuDong-DuJTpbh8.js","/assets/AiBai-DZQ6NYvp.js","/assets/AiCong-Na1OxpZt.js","/assets/AiContLanh-CfNwimIL.js","/assets/AiGianLan-Bts4Y_vR.js","/assets/AiLab-84MDPX3v.js","/assets/AiMayChu-Bt8zU0lm.js","/assets/AiPhanBen-DFnbNtK2.js","/assets/AnhWebsite-HP9aBM2_.js","/assets/AppDiDong-DFznpszT.js","/assets/BangKeLuuBai-DAGHaVqL.js","/assets/BaoCaoThongKe-D8A3DLuL.js","/assets/BaoLoi-DqVKgNpP.js","/assets/BaoSuCoKhach-D6gbhM95.js","/assets/BenCang-D1scyV4d.js","/assets/BienLai-BsRGghOP.js","/assets/CaiDatKhuonMat-W_2FwgQ4.js","/assets/CameraAi-BKxO73jd.js","/assets/CameraIp-BjlrcW5F.js","/assets/CangXanh-DNeDBs0g.js","/assets/CanhBaoNguyHiem-T9C5QbNI.js","/assets/ChiTietDon-Bl6XDJ8s.js","/assets/ChiTietDon-DjqnzJmp.js","/assets/ChiTietTaiXe-iSh99leg.js","/assets/ChiTietThanhToan-CY5EFSj9.js","/assets/ChiTietTinTuc-Czrn6b-l.js","/assets/ChonPhuongThuc-DdD8bZ5S.js","/assets/ChotBaoVe-C6lk58kA.js","/assets/ChuyenTau-B8vBoATP.js","/assets/CongTaiXe-CFtzIDA5.js","/assets/CongThongMinh-tpMEH95K.js","/assets/ContainerLanh-CmNJY7Rr.js","/assets/DangKy-IhtP8fqs.js","/assets/DangNhap-DSMQb8n9.js","/assets/DangNhapNgoai-HDdK4Akx.js","/assets/DangNhapNhanh-C-E25TM0.js","/assets/DangXuat-ZSMJDGmk.js","/assets/DanhSachContainer-BKZMUuGx.js","/assets/DanhSachTaiXe-B0vfNvX4.js","/assets/DatDichVu-BPzWahgK.js","/assets/DauTrangKhach-C3KTibD2.js","/assets/DichVu-DGqDiQaa.js","/assets/DichVuGia-DiPdMSUt.js","/assets/DoManhMatKhau-BwmBMfnV.js","/assets/DoiChieuContainer-Bhj-f-Ro.js","/assets/DoiSoatCong-DtFCYAyY.js","/assets/DoiSoatThanhToan-Mz76-IJI.js","/assets/DonCuaToi-BfPplHHh.js","/assets/DonDatDichVu-D7HpWaGK.js","/assets/DongSuKien-D19ugt82.js","/assets/Edi-7Fqr71Xn.js","/assets/Edo-fUL3LwtO.js","/assets/Eor-D2BLpUs3.js","/assets/FormContainer-BqqWOCbj.js","/assets/FormLenh-BMEXNHEZ.js","/assets/GanttBen-DTZ655hl.js","/assets/GiaTriAi-CYkM5xZp.js","/assets/GiamSatMicroservices-DDXzoV_S.js","/assets/GiamSatTaiXe-D4UVm0UU.js","/assets/GioiThieu-raaJ8TLS.js","/assets/HaiQuan-B9ViqI41.js","/assets/HangChoAo-CukIMjOC.js","/assets/HangCuaToi-QGbYSUbV.js","/assets/HangNguyHiem-BTVzRKkg.js","/assets/HangTau-Br-465Yo.js","/assets/HoSo-RbLTauIH.js","/assets/HoSoContainer-CrNRe4gI.js","/assets/HoSoKhachHang--Ei5HUTo.js","/assets/HoSoXe-KR9tqP50.js","/assets/HoaDonIn-x6tnF_0c.js","/assets/HoaDonInKhach-CU_U4Fec.js","/assets/HocMay-DlZJt8qN.js","/assets/HopThuLienHe-BBde5e6j.js","/assets/InEor-Do63MWmz.js","/assets/InLenh-DI5BBVOL.js","/assets/InPhieuCan-CoeVahLP.js","/assets/KeHoachXepDo-p7DvKa8e.js","/assets/KhachHang-l7MUxA1P.js","/assets/KhoChungTu-4lzqBWT7.js","/assets/KhoGiayTo-DpsdNQeZ.js","/assets/KhoMedia-CvHElK5e.js","/assets/KhongTimThay-CCmcQ29R.js","/assets/KiemDemAi-D5zXEIWR.js","/assets/LapHoSoCamera-CrdY5Rv6.js","/assets/LenhGiaoNhan-iPPo5tgH.js","/assets/LichHenCong-Rszgyoz5.js","/assets/LichSuThanhToan-CIOkZZYG.js","/assets/LichTau-BAu53aoy.js","/assets/LienHe-Ct6NUHZq.js","/assets/MaQrVietQr-DzQsZp29.js","/assets/NhanCoparn-Abj63WtW.js","/assets/NhanLoaiBanTin-BVrcj2kz.js","/assets/NhanTrangThai-B3-LMxtN.js","/assets/NhatKyCong-Bv6UZ04m.js","/assets/NhatKyHoatDong-o1Wa0iwX.js","/assets/NhatKyNhanDien-CHdV6p1X.js","/assets/PhiCong-DEVkZrmM.js","/assets/PhieuEir-D6CfsVYw.js","/assets/PhieuTay-D4YmGmmN.js","/assets/PhieuThuLuuBai-BaM0g6qZ.js","/assets/PhongAnNinh-CS36QVdO.js","/assets/QuanLySuCo-UzHcDVTW.js","/assets/QuanLyTaiKhoan-DrYvAZZw.js","/assets/QuenMatKhau-CRdPSL1V.js","/assets/QuetGiayTo-rLrKLxhl.js","/assets/QuyTrinhVanHanh-CTfeZ5v0.js","/assets/SafePose-CmqM2xBJ.js","/assets/SoDem-Cu9FNu7N.js","/assets/SoDoBai-5SKkcrEI.js","/assets/SoPhieuLuuBai-DdhxCdy-.js","/assets/TaiHoaDon-DG2zXoZQ.js","/assets/TaiLieuTichHop-6VB8ObpA.js","/assets/TauBien-BkOYzW9V.js","/assets/TheChiSo-BKiHgStp.js","/assets/TheXe-3U1iRd7E.js","/assets/ThietBiBai-Co07AZ4R.js","/assets/ThongKeLuuLuong-BFXOXqUg.js","/assets/TichHop-DXqXO44x.js","/assets/TinTuc-BM7Hgxh9.js","/assets/TinTuc-CAEqbeW0.js","/assets/TinhTrangCong-DIj38F4g.js","/assets/TonRong-Bm2QREA3.js","/assets/TongKetCa-DyvVtZxg.js","/assets/TongQuan-QVTGCsww.js","/assets/TraCuuContainer-CTPdkVZ0.js","/assets/TraCuuContainer-CjwPu-Dn.js","/assets/TramCamera-BaBNoO_q.js","/assets/TramCan-DVQDohCs.js","/assets/TrangChu-iL69-5qo.js","/assets/TrangLoi--2Hqgbu-.js","/assets/TrangThanhToan-BW6hqaBB.js","/assets/TrungTamAi-Iyr_pE-F.js","/assets/Truong-BVE45Vv5.js","/assets/UocTinhChiPhi-CDosIjY4.js","/assets/VanHanhHeThong-BDl4Oxoh.js","/assets/XemAnhLon-B70vIh28.js","/assets/XemBanTin-B9JgMktl.js","/assets/ai-thi-giac-C743JOlb.css","/assets/ai-van-hanh-BJCFF6bD.js","/assets/ai-van-hanh-DmAKDfZ5.css","/assets/an-ninh-DbTGVQN6.css","/assets/barlow-condensed-latin-600-normal-DepVgxBB.woff2","/assets/barlow-condensed-latin-700-normal-v1xN8_Wq.woff2","/assets/barlow-condensed-latin-ext-600-normal-18ESti3H.woff2","/assets/barlow-condensed-latin-ext-700-normal-CwuXbfVR.woff2","/assets/barlow-condensed-vietnamese-600-normal-A5AYRdjN.woff2","/assets/barlow-condensed-vietnamese-700-normal-DYeBwlKR.woff2","/assets/barlow-latin-400-normal-qiz4-Cze.woff2","/assets/barlow-latin-500-normal-BPAOfeC8.woff2","/assets/barlow-latin-600-normal-DILqtrty.woff2","/assets/barlow-latin-700-normal-A9pxMQ4z.woff2","/assets/barlow-latin-ext-400-normal-HxX4XjxC.woff2","/assets/barlow-latin-ext-500-normal-DOaysfXq.woff2","/assets/barlow-latin-ext-600-normal-B8NK_A3D.woff2","/assets/barlow-latin-ext-700-normal-BLuWmldJ.woff2","/assets/barlow-vietnamese-400-normal-Dpl4UHAZ.woff2","/assets/barlow-vietnamese-500-normal-zTViEIzf.woff2","/assets/barlow-vietnamese-600-normal-DcjprdFV.woff2","/assets/barlow-vietnamese-700-normal-D6euyNzi.woff2","/assets/bootstrap-icons-mSm7cUeB.woff2","/assets/camGiay-RmyoAegV.js","/assets/cang-so-jBFPLoZt.css","/assets/chung-8yEbW0aL.js","/assets/chung-BHOR_4hi.css","/assets/chung-Cqyw2bl_.js","/assets/chung-m2kyW1Y0.js","/assets/client-B9lktsA3.js","/assets/cong-0gIh34VE.css","/assets/container-COomWDyW.js","/assets/container-CnUuqwdt.css","/assets/dangKyBieuDo-224hOGWo.js","/assets/dich-vu-khach-BFhJsziY.css","/assets/dieu-hanh-C06l2KxS.css","/assets/dinhDang-BQvZN7Hn.js","/assets/dungChung-CITZ_RTl.js","/assets/dungChung-D70UU4wN.js","/assets/dungChung-DDImN3Kw.js","/assets/edi-depot-CFPiVdGQ.css","/assets/he-thong-CgUNyFdQ.css","/assets/index-BqNcRBAg.js","/assets/index-D1opQkee.css","/assets/jsx-runtime-D3jfb0Ew.js","/assets/khach-hang-DVxPBYa6.css","/assets/kiem-dem-C-DL5Sjs.css","/assets/kiem-dem-YFqfFnQ6.js","/assets/kinh-doanh-CII4gHLu.css","/assets/kinh-doanh-CUaOJDRf.js","/assets/maQr-BuTvOod-.js","/assets/ocrContainer-DSD_QlAR.js","/assets/ortThiGiac-C2l2cYky.js","/assets/su-co-BWhGmfSU.js","/assets/su-co-BoyGyDk_.css","/assets/tai-chinh-DIcKjIDm.css","/assets/tai-xe-Dn5ZK9SR.css","/assets/tau-ben-CGxc2qu7.css","/assets/ui-EnaXs4pf.js","/assets/useBieuMau-C99vDJAz.js","/assets/useBoLoc-mMJ8Vpxb.js","/assets/useTuChuyenCong-CciSyC8c.js","/assets/useWebcam-CprMQPBM.js"]} // @@SP_BAN_DUNG@@ (sinh lúc build)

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
