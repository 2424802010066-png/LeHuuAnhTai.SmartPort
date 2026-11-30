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

var BAN_DUNG = {"phienBan":"603081293643","taiTruoc":["/index.html","/assets/AgentDieuPhoi-x8xrEgr4.js","/assets/AgentTuDong-CHSnfqLg.js","/assets/AiBai-CGruRqEl.js","/assets/AiCong-ZwhsRHCR.js","/assets/AiContLanh-DBIm-UCU.js","/assets/AiGianLan-D_L2ipfR.js","/assets/AiLab-oANhJtqf.js","/assets/AiMayChu-LAM4SLpj.js","/assets/AiPhanBen-T0sL9CHB.js","/assets/AnhWebsite-DHDBkXHy.js","/assets/AppDiDong-teE7qMGs.js","/assets/BangKeLuuBai-mO4gf1_X.js","/assets/BaoCaoThongKe-CWmu1jB5.js","/assets/BaoLoi-BUZcFWPv.js","/assets/BaoSuCoKhach-BUDWpmHR.js","/assets/BenCang-Dt_zVWqT.js","/assets/BienLai-DbaoZ3RY.js","/assets/CaiDatKhuonMat-D0kzBdK_.js","/assets/CameraAi-D6bZRaV1.js","/assets/CameraIp-CI9ujWFe.js","/assets/CangXanh-DHSt7OEL.js","/assets/CanhBaoNguyHiem-DAWiyoe0.js","/assets/ChiTietDon-BuXvkvZg.js","/assets/ChiTietDon-C8ApnEPk.js","/assets/ChiTietTaiXe-CAYX-N4C.js","/assets/ChiTietThanhToan-C_k_5RyH.js","/assets/ChiTietTinTuc-CN-85i_4.js","/assets/ChonPhuongThuc-67ebvui8.js","/assets/ChotBaoVe-BLpVgvv8.js","/assets/ChuyenTau-1sa1dog4.js","/assets/CongTaiXe-BVCk0IgR.js","/assets/CongThongMinh-BqSgWyPg.js","/assets/ContainerLanh-D8T5rDwL.js","/assets/DangKy-CUv4_btE.js","/assets/DangNhap-CnmVnvWU.js","/assets/DangNhapNgoai-B-6e8G5f.js","/assets/DangNhapNhanh-DYdTNHFc.js","/assets/DangXuat-DA3Skb4t.js","/assets/DanhSachContainer-B0XE874I.js","/assets/DanhSachTaiXe-BOOqQlkY.js","/assets/DatDichVu-BrT-cbiE.js","/assets/DauTrangKhach-C_ih4H6D.js","/assets/DichVu-RNX7CNOg.js","/assets/DichVuGia-LXgJsYm0.js","/assets/DoManhMatKhau-tLFkW3fp.js","/assets/DoiChieuContainer-MKcpHLol.js","/assets/DoiSoatCong-bmb5Vp3M.js","/assets/DoiSoatThanhToan-Db8fFJyT.js","/assets/DonCuaToi-DLqEjily.js","/assets/DonDatDichVu-DX96rq67.js","/assets/DongSuKien-DXG_NWFW.js","/assets/Edi-CU4x4KQP.js","/assets/Edo-BRpWCV8k.js","/assets/Eor-LHA2nCLF.js","/assets/FormContainer-CNTd9cGZ.js","/assets/FormLenh-D2ZHNjzp.js","/assets/GanttBen-BBWgTS01.js","/assets/GiaTriAi-BNQD-QWR.js","/assets/GiamSatMicroservices-DNHzwgGu.js","/assets/GiamSatTaiXe-DJBU1Ehd.js","/assets/GioiThieu-apqRFYNb.js","/assets/HaiQuan-DfAloNZC.js","/assets/HangChoAo-p-KpPHXe.js","/assets/HangCuaToi-BMFC7qLl.js","/assets/HangNguyHiem-BgoXTL53.js","/assets/HangTau-1JxhTteO.js","/assets/HoSo-Bua1R8td.js","/assets/HoSoContainer-B5jsoyvE.js","/assets/HoSoKhachHang-D1BMVUIw.js","/assets/HoSoXe-CB79wPEs.js","/assets/HoaDonIn-Hh-WZPnF.js","/assets/HoaDonInKhach-GPBWlvQg.js","/assets/HocMay-BpyHt26G.js","/assets/HopThuLienHe-BbjS0L72.js","/assets/InEor-BZdbIrdY.js","/assets/InLenh-Deq89uQ-.js","/assets/InPhieuCan-KmhpVRb-.js","/assets/KeHoachXepDo-BD994hFi.js","/assets/KhachHang-xFzoyeQ-.js","/assets/KhoChungTu-BRSzdlQB.js","/assets/KhoMedia-C0vp1CLZ.js","/assets/KhongTimThay-CbuC__Nt.js","/assets/KiemDemAi-BK4R6t-N.js","/assets/LapHoSoCamera-grHqAtCE.js","/assets/LenhGiaoNhan-BKSsqMC8.js","/assets/LichHenCong-t-SIKRG-.js","/assets/LichSuThanhToan-BCBeLZNR.js","/assets/LichTau-BjY1DZN8.js","/assets/LienHe-Cph5lfsk.js","/assets/MaQrVietQr-C2KXvlod.js","/assets/NhanCoparn-Bt4H2436.js","/assets/NhanLoaiBanTin-pWrBXj4Y.js","/assets/NhanTrangThai-D-sNN2nS.js","/assets/NhatKyCong-DLTcXSIv.js","/assets/NhatKyHoatDong-BUEM96Rq.js","/assets/NhatKyNhanDien-C3dHaENB.js","/assets/PhiCong-DeoqDAuC.js","/assets/PhieuEir-WoRRdYym.js","/assets/PhieuTay-BX57lRLO.js","/assets/PhieuThuLuuBai-DQ6is93F.js","/assets/PhongAnNinh-BrmkDgNs.js","/assets/QuanLySuCo-CNf2galS.js","/assets/QuanLyTaiKhoan-CqPi5IYi.js","/assets/QuenMatKhau-ByWQxR48.js","/assets/QuetGiayTo-BikY3F5h.js","/assets/QuyTrinhVanHanh-B9rizuUF.js","/assets/SafePose-Cre4hz-D.js","/assets/SoDem-BnZoFRwU.js","/assets/SoDoBai-DMN5ICo-.js","/assets/SoPhieuLuuBai-CtsXkp3V.js","/assets/TaiHoaDon-hyGdh0W7.js","/assets/TaiLieuTichHop-BZt2kwjB.js","/assets/TauBien-Bki3eX6O.js","/assets/TheChiSo-B3iwUCd8.js","/assets/TheXe-BZ0AVg_E.js","/assets/ThietBiBai-yRAPcXM-.js","/assets/ThongKeLuuLuong-DiZWQmmV.js","/assets/TichHop-DTdrtqSt.js","/assets/TinTuc-BGUj-vct.js","/assets/TinTuc-Du-szdfm.js","/assets/TinhTrangCong-Cm_Uxt60.js","/assets/TonRong-eH-JvalN.js","/assets/TongKetCa-BEp1Hz_c.js","/assets/TongQuan-DpmwrUOu.js","/assets/TraCuuContainer-CihskdM3.js","/assets/TraCuuContainer-L7qyTxdj.js","/assets/TramCamera-CGlGuFKe.js","/assets/TramCan-D2AgTPT6.js","/assets/TrangChu-B1imsV-c.js","/assets/TrangLoi-DVS8slM-.js","/assets/TrangThanhToan-D8RzBOBY.js","/assets/TrungTamAi-BnPC0dH9.js","/assets/Truong-DWlRGxum.js","/assets/UocTinhChiPhi-DXMQa_cP.js","/assets/VanHanhHeThong-uALikbKW.js","/assets/XemAnhLon-C47KPM_j.js","/assets/XemBanTin-KZbSVER8.js","/assets/ai-thi-giac-C743JOlb.css","/assets/ai-van-hanh-DmAKDfZ5.css","/assets/ai-van-hanh-hBdbIsUf.js","/assets/an-ninh-DbTGVQN6.css","/assets/barlow-condensed-latin-600-normal-DepVgxBB.woff2","/assets/barlow-condensed-latin-700-normal-v1xN8_Wq.woff2","/assets/barlow-condensed-latin-ext-600-normal-18ESti3H.woff2","/assets/barlow-condensed-latin-ext-700-normal-CwuXbfVR.woff2","/assets/barlow-condensed-vietnamese-600-normal-A5AYRdjN.woff2","/assets/barlow-condensed-vietnamese-700-normal-DYeBwlKR.woff2","/assets/barlow-latin-400-normal-qiz4-Cze.woff2","/assets/barlow-latin-500-normal-BPAOfeC8.woff2","/assets/barlow-latin-600-normal-DILqtrty.woff2","/assets/barlow-latin-700-normal-A9pxMQ4z.woff2","/assets/barlow-latin-ext-400-normal-HxX4XjxC.woff2","/assets/barlow-latin-ext-500-normal-DOaysfXq.woff2","/assets/barlow-latin-ext-600-normal-B8NK_A3D.woff2","/assets/barlow-latin-ext-700-normal-BLuWmldJ.woff2","/assets/barlow-vietnamese-400-normal-Dpl4UHAZ.woff2","/assets/barlow-vietnamese-500-normal-zTViEIzf.woff2","/assets/barlow-vietnamese-600-normal-DcjprdFV.woff2","/assets/barlow-vietnamese-700-normal-D6euyNzi.woff2","/assets/bootstrap-icons-mSm7cUeB.woff2","/assets/cang-so-jBFPLoZt.css","/assets/chung-8yEbW0aL.js","/assets/chung-BHOR_4hi.css","/assets/chung-CVZgjjgz.js","/assets/chung-DcKyukH6.js","/assets/client-B9lktsA3.js","/assets/cong-0gIh34VE.css","/assets/container-BeLIznLE.js","/assets/container-CnUuqwdt.css","/assets/dangKyBieuDo-ByuRCQQT.js","/assets/dich-vu-khach-BFhJsziY.css","/assets/dieu-hanh-C06l2KxS.css","/assets/dinhDang-DqcdN4Fl.js","/assets/dungChung-CDSxsm8e.js","/assets/dungChung-DM3shKHm.js","/assets/dungChung-DREA-oJJ.js","/assets/edi-depot-CFPiVdGQ.css","/assets/he-thong-CgUNyFdQ.css","/assets/index-20zjhCgW.js","/assets/index-D1opQkee.css","/assets/jsx-runtime-Dk72oS4N.js","/assets/khach-hang-DVxPBYa6.css","/assets/kiem-dem-C-DL5Sjs.css","/assets/kiem-dem-CE0zRfK_.js","/assets/kinh-doanh-Bl_GDsiw.js","/assets/kinh-doanh-CII4gHLu.css","/assets/maQr-BuTvOod-.js","/assets/ocrContainer-Us8ttgrf.js","/assets/ortThiGiac-CKKa3ut1.js","/assets/su-co-BoyGyDk_.css","/assets/su-co-vTaSZ7d7.js","/assets/tai-chinh-DIcKjIDm.css","/assets/tai-xe-BfnOtvJh.css","/assets/tau-ben-CGxc2qu7.css","/assets/ui-DYEuLyo1.js","/assets/useBieuMau-C7Tue_5o.js","/assets/useBoLoc-jCb9yXPW.js","/assets/useTuChuyenCong-DwE8SVcy.js","/assets/useWebcam-DE1A5f5J.js"]} // @@SP_BAN_DUNG@@ (sinh lúc build)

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
