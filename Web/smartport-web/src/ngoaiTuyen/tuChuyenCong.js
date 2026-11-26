// =====================================================================
// TU CHUYEN MAN HINH: CONG (camera AI, /admin/gate) <-> CHOT BAO VE (ghi tay, chay khi mat mang, /admin/gate/baove)
//   - Dang o man Cong ma mat ket noi may chu -> dem nguoc GIAY_DEM_NGUOC giay roi chuyen sang chot bao ve,
//     ghi CO "tu chuyen" vao sessionStorage cua tab. Dang luu / dang phan tich anh / dang cho "Thu lai - Van cho qua"
//     -> CHO xong roi moi chuyen (khong lam mat quyet dinh cua bao ve).
//   - Dang o chot bao ve DO TU CHUYEN (co CO) ma co mang lai -> doi tram gui het luot ghi tam (toi da CHO_GUI_TOI_DA_MS),
//     doi bao ve lam xong luot dang nhap do, roi dem nguoc ve lai man Cong. Bao ve TU MO chot bao ve (khong co CO)
//     -> khong bao gio tu ve.
// "Mat ket noi" lay tu nhip /suc-khoe cua tram (nhipSucKhoe.js: 2 lan hong lien tiep moi tinh) -> khong nhay man vi rot
// 1 goi tin. Luot ghi tam do tram tu gui o MOI man hinh (thanh trang thai trong BoCuc cung nghe tram) -> roi chot bao ve
// khi con luot cho gui khong lam mat luot nao.
// Thuan JS (luu tru chen vao) -> kiem thu bang node kiem-thu/ngoai-tuyen.mjs.
// =====================================================================

export const DUONG_CONG = '/admin/gate'
export const DUONG_CHOT_BAO_VE = '/admin/gate/baove'
export const KHOA_CO_TU_CHUYEN = 'smartport.cong.tuChuyenBaoVe'
export const GIAY_DEM_NGUOC = 5
export const CHO_GUI_TOI_DA_MS = 15000
export const CO_HET_HAN_MS = 12 * 3600 * 1000 // co qua 1 ca lam viec -> coi nhu bao ve tu mo chot

/** Nhip /suc-khoe da xac nhan KHONG toi duoc may chu (null = dang kiem lan dau: chua tinh la mat) */
export const matKetNoi = (mang) => mang?.coMang === false

/** Toi duoc gateway (dich vu Cong co the dang ngung — man Cong van ghi tam duoc nhu chot bao ve) */
export const toiDuocMayChu = (mang) => mang?.coMang === true

export function ghiCoTuChuyen(luuTru, luc = Date.now()) {
  try {
    luuTru?.setItem(KHOA_CO_TU_CHUYEN, String(luc))
  } catch {
    /* trinh duyet chan sessionStorage: chi mat tu ve, khong anh huong ghi luot */
  }
}

export function coCoTuChuyen(luuTru, bayGio = Date.now()) {
  try {
    const luc = Number(luuTru?.getItem(KHOA_CO_TU_CHUYEN))
    if (!luc) return false
    if (bayGio - luc > CO_HET_HAN_MS || luc > bayGio + 60000) {
      luuTru.removeItem(KHOA_CO_TU_CHUYEN)
      return false
    }
    return true
  } catch {
    return false
  }
}

export function xoaCoTuChuyen(luuTru) {
  try {
    luuTru?.removeItem(KHOA_CO_TU_CHUYEN)
  } catch {
    /* bo qua */
  }
}

/**
 * Man Cong: 'khong' (con mang / bao ve bam "O lai") · 'cho' (mat mang nhung dang thao tac do) · 'chuyen' (dem nguoc roi chuyen).
 */
export function quyetDinhSangBaoVe({ mang, dangThaoTac = false, boQua = false }) {
  if (boQua || !matKetNoi(mang)) return 'khong'
  return dangThaoTac ? 'cho' : 'chuyen'
}

/**
 * Man chot bao ve: 'khong' (khong phai tu chuyen / chua co mang) · 'cho-thao-tac' (dang nhap bien so / dang ghi /
 * dang cho quyet dinh cho qua) · 'cho-gui' (con luot ghi tam dang gui, chua qua choGuiToiDa ke tu luc co mang) · 've'.
 */
export function quyetDinhVeCong({ mang, coCo, dangThaoTac = false, coMangTuLuc = null, bayGio = Date.now(), choGuiToiDa = CHO_GUI_TOI_DA_MS }) {
  if (!coCo || !toiDuocMayChu(mang)) return 'khong'
  if (dangThaoTac) return 'cho-thao-tac'
  const conGui = (mang.soCho || 0) + (mang.soDangGui || 0) > 0 || !!mang.dangDongBo
  if (conGui && (coMangTuLuc == null || bayGio - coMangTuLuc < choGuiToiDa)) return 'cho-gui'
  return 've'
}
