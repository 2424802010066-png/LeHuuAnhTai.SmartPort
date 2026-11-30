# -*- coding: utf-8 -*-
"""
DOC TO PHIEU THONG TIN TAI XE BANG CAMERA (23/11/2026).

1. TIM TO GIAY (moi khung camera, ~10 ms, CPU): OpenCV tim tu giac lon nhat, sang (giay trang tren nen toi hon):
   thu nho 640 px -> xam -> lam mo -> Canny + gian no -> duong vien -> xap xi da giac 4 dinh, loi, chiem >= 12% khung.
   Khong ra bang canh thi thu nguong Otsu (giay sang hon nen). Tra 4 goc (tren-trai, tren-phai, duoi-phai, duoi-trai)
   + do net (phuong sai Laplacian trong vung giay) -> giao dien chup khi giay dung yen va du net.
2. LAM PHANG: bien doi phoi canh 4 goc -> anh chu nhat (giu ti le canh), nhu may quet.
3. DOC NOI DUNG: mo hinh thi giac - ngon ngu Qwen3-VL-2B-Instruct (Alibaba, 10/2025; doc chu 32 ngon ngu trong do co
   tieng Viet) chay tren GPU cua may — du lieu ca nhan KHONG gui ra ngoai. Mo hinh doc anh va tra thang JSON cac truong
   (ho ten, ngay sinh, CCCD, dia chi, dien thoai, GPLX, bien so, so container...). Nap luc can dung lan dau (~4,3 GB VRAM).
4. KIEM TRA: may chu chuan hoa + kiem tung truong (CCCD 12 so, ngay hop le, bien so theo mau VN, so container dung
   ISO 6346, hang GPLX trong danh muc) — truong sai dinh dang bi bo (null) va ghi canh bao, khong dien bua vao ho so.
"""
import json
import os
import re
import threading
import time
from datetime import date

import cv2
import numpy as np
from PIL import Image

MO_HINH_VLM = os.environ.get("SMARTPORT_VLM", "Qwen/Qwen3-VL-2B-Instruct")
CANH_DOC = int(os.environ.get("SMARTPORT_CANH_DOC", "1400"))  # canh dai anh giay dua vao mo hinh: 1400 -> 96,8% truong dung tren bo phieu gia lap 1080p (1100 thap hon)
CANH_PHANG = 1600               # canh dai anh da lam phang luu vao ho so
TI_LE_TOI_THIEU = 0.12          # to giay phai chiem >= 12% khung hinh

TRUONG = ["hoTen", "ngaySinh", "gioiTinh", "soCCCD", "ngayCapCCCD", "diaChi", "dienThoai", "soGPLX", "hangGPLX",
          "hanGPLX", "bienSo", "soContainer", "congTy", "ghiChu"]
HANG_GPLX = {"A1", "A2", "A3", "A4", "A", "B1", "B2", "B", "C", "C1", "D", "D1", "D2", "E", "F", "FB2", "FC", "FD",
             "FE", "BE", "C1E", "CE", "D1E", "D2E", "DE"}

CAU_HOI = (
    "Ảnh là một tờ giấy thông tin / lý lịch của tài xế xe container (tiếng Việt). Hãy đọc kỹ toàn bộ chữ trên giấy "
    "rồi trả về DUY NHẤT một đối tượng JSON với đúng các khóa sau (không có thông tin thì để null, không tự bịa):\n"
    '{"hoTen": "họ và tên", "ngaySinh": "dd/mm/yyyy", "gioiTinh": "Nam hoặc Nữ", "soCCCD": "số CCCD/CMND", '
    '"ngayCapCCCD": "dd/mm/yyyy", "diaChi": "nơi thường trú / địa chỉ", "dienThoai": "số điện thoại", '
    '"soGPLX": "số giấy phép lái xe", "hangGPLX": "hạng GPLX, ví dụ C hoặc FC", "hanGPLX": "ngày hết hạn GPLX dd/mm/yyyy", '
    '"bienSo": "biển số xe", "soContainer": "số container", "congTy": "công ty / đơn vị vận tải", '
    '"ghiChu": "thông tin quan trọng khác nếu có", '
    '"loaiGiayTo": "phieu | cccd_mat_truoc | cccd_mat_sau | gplx | khac"}\n'
    "loaiGiayTo: phieu = tờ phiếu / lý lịch; cccd_mat_truoc = mặt có ảnh chân dung, số định danh, họ tên của thẻ Căn cước; "
    "cccd_mat_sau = mặt có dòng mã máy (IDVNM…), đặc điểm nhân dạng, vân tay hoặc ngày cấp; gplx = giấy phép lái xe.\n"
    "Nếu ảnh là thẻ Căn cước / Căn cước công dân thay cho tờ phiếu: diaChi CHỈ lấy dòng “Nơi thường trú” (hoặc “Nơi cư "
    "trú”), KHÔNG lấy “Quê quán” hay “Nơi đăng ký khai sinh”; ngayCapCCCD chỉ điền khi trên ảnh có ngày ghi sau chữ “Ngày, "
    "tháng, năm” hoặc “Ngày, tháng, năm cấp” (in ở mặt sau thẻ, cạnh chữ ký và con dấu), KHÔNG lấy ngày sinh hay ngày “Có "
    "giá trị đến” / ngày hết hạn.\n"
    "Giữ nguyên dấu tiếng Việt và chữ số như trên giấy. Chỉ trả JSON, không giải thích."
)


# Doc MAT SAU the Can cuoc / CCCD (01/12/2026): ngay cap chi in o mat sau -> giao dien doc mat truoc xong thi nhac lat the
# va gui mat sau voi mat="sau". Chi lay 3 truong cua mat sau; so CCCD trong dong ma may dung de doi chieu voi mat truoc.
CAU_HOI_MAT_SAU = (
    "Ảnh là MẶT SAU của thẻ Căn cước / Căn cước công dân Việt Nam. Trả về DUY NHẤT một đối tượng JSON:\n"
    '{"ngayCapCCCD": "dd/mm/yyyy", "diaChi": "nơi cư trú", "soCCCD": "12 chữ số"}\n'
    "ngayCapCCCD là ngày ghi sau chữ “Ngày, tháng, năm” hoặc “Ngày, tháng, năm cấp” (cạnh chữ ký và con dấu), KHÔNG lấy "
    "ngày hết hạn. diaChi chỉ điền khi thẻ có dòng “Nơi cư trú”, không có thì null. soCCCD là dãy 12 chữ số liền nhau trong "
    "dòng mã máy bắt đầu bằng IDVNM, đọc không rõ thì null. Không có thông tin thì để null, không tự bịa. Chỉ trả JSON."
)
LOAI_GIAY = ("phieu", "cccd_mat_truoc", "cccd_mat_sau", "gplx", "khac")
# Doc GIAY PHEP LAI XE (01/12/2026): trang Quet giay to tai xe chup bang lai bang camera / anh tai len, gui mat="gplx"
CAU_HOI_GPLX = (
    "Ảnh là GIẤY PHÉP LÁI XE Việt Nam (mặt có ảnh chân dung). Đọc thật kỹ từng chữ số rồi trả về DUY NHẤT JSON:\n"
    '{"soGPLX": "số giấy phép sau chữ Số / No.", "hoTen": "họ và tên", "ngaySinh": "dd/mm/yyyy", '
    '"hangGPLX": "hạng, ví dụ B2, C, FC, B, C1, CE", "hanGPLX": "dd/mm/yyyy", "ngayCap": "dd/mm/yyyy", '
    '"noiCuTru": "nơi cư trú"}\n'
    "hanGPLX là ngày ghi sau chữ “Có giá trị đến” / “Date of expiry”; nếu ghi “Không thời hạn” thì để null. ngayCap là "
    "ngày cấp ghi cạnh nơi cấp (ví dụ “TP. Hồ Chí Minh, ngày … tháng … năm …”). Không có thông tin thì để null, không tự "
    "bịa. Chỉ trả JSON."
)
TEN_LOAI = {"phieu": "Phiếu thông tin tài xế", "cccd_mat_truoc": "Thẻ CCCD – mặt trước", "cccd_mat_sau": "Thẻ CCCD – mặt sau",
            "gplx": "Giấy phép lái xe", "giay_trang": "Giấy trắng – không có chữ", "van_ban": "Văn bản / chữ viết tay",
            "khac": "Không nhận ra loại giấy tờ"}
# Doc lai rieng 3 truong khi so CCCD lech nam sinh / gioi tinh (mo hinh doc nham 1 chu so)
CAU_HOI_SO_CCCD = (
    "Ảnh là thẻ Căn cước / Căn cước công dân Việt Nam. Đọc THẬT KỸ từng chữ số rồi trả về DUY NHẤT JSON:\n"
    '{"soCCCD": "đúng 12 chữ số sau chữ Số / No.", "ngaySinh": "dd/mm/yyyy", "gioiTinh": "Nam hoặc Nữ"}\n'
    "Không đọc được thì để null, không tự bịa. Chỉ trả JSON."
)
# duoi muc nay coi la giay trang / khong co chu. Do 01/12/2026: giay trang, tuong trang = 0 net; phieu, the >= 100;
# 1 dong chu viet tay ngan: "Hà" 3, "Xin chào thầy" 7, "Lê Hữu Anh Tài" 16 -> nguong 2 de khong bo sot chu viet tay
KY_TU_TOI_THIEU = 2
CAU_HOI_CHEP = (
    "Chép lại NGUYÊN VĂN toàn bộ chữ có trên tờ giấy trong ảnh (chữ in hoặc chữ viết tay), giữ đúng dấu tiếng Việt, "
    "chữ hoa / thường, chữ số và xuống dòng như trên giấy. Không đoán chữ không có. Nếu không có chữ nào thì trả về "
    "đúng: KHÔNG CÓ CHỮ. Chỉ trả văn bản chép được, không giải thích."
)
KHONG_CO_CHU = "KHÔNG CÓ CHỮ"


def dem_net_chu(img_rgb):
    """So 'net giong ky tu' tren anh: nguong thich nghi (Gauss, khoi 25, C 15) tren anh xam <= 1000 px, bo vien 3%,
    mo 2x2 bo nhieu; dem thanh phan lien thong cao 6-60 px, dien tich >= 12 px."""
    h, w = img_rgb.shape[:2]
    ti = min(1.0, 1000.0 / max(h, w))
    g = cv2.cvtColor(cv2.resize(img_rgb, (max(8, round(w * ti)), max(8, round(h * ti))), interpolation=cv2.INTER_AREA),
                     cv2.COLOR_RGB2GRAY)
    b = int(min(g.shape) * 0.03)
    g = g[b:g.shape[0] - b, b:g.shape[1] - b]
    nn = cv2.adaptiveThreshold(cv2.GaussianBlur(g, (3, 3), 0), 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY_INV,
                               25, 15)
    nn = cv2.morphologyEx(nn, cv2.MORPH_OPEN, np.ones((2, 2), np.uint8))
    _, _, tk, _ = cv2.connectedComponentsWithStats(nn, 8)
    cao, dt = tk[1:, cv2.CC_STAT_HEIGHT], tk[1:, cv2.CC_STAT_AREA]
    return int(((cao >= 6) & (cao <= 60) & (dt >= 12)).sum())


def kiem_tra_so_cccd(so, ngay_sinh, gioi_tinh):
    """So dinh danh 12 so: 3 so ma tinh (001-096), 1 so the ky + gioi tinh (0/1 = 1900, 2/3 = 2000, 4/5 = 2100...;
    chan = Nam, le = Nu), 2 so cuoi nam sinh. Tra danh sach canh bao (rong = khop)."""
    if not so or not re.fullmatch(r"\d{12}", so):
        return []
    cb = []
    if not 1 <= int(so[:3]) <= 96:
        cb.append("3 số đầu CCCD (%s) không phải mã tỉnh hợp lệ (001–096)." % so[:3])
    m = int(so[3])
    if ngay_sinh:
        nam_so = 1900 + 100 * (m // 2) + int(so[4:6])
        if nam_so != int(ngay_sinh[:4]):
            cb.append("Số CCCD ứng với năm sinh %d nhưng ngày sinh đọc được là năm %s." % (nam_so, ngay_sinh[:4]))
    if gioi_tinh in ("Nam", "Nữ") and ("Nam" if m % 2 == 0 else "Nữ") != gioi_tinh:
        cb.append("Chữ số thứ 4 của số CCCD ứng với giới tính %s nhưng giới tính đọc được là %s."
                  % ("Nam" if m % 2 == 0 else "Nữ", gioi_tinh))
    return cb


# ------------------------------------------------------------------ 1. tim to giay
def _sap_goc(p):
    """4 diem -> thu tu tren-trai, tren-phai, duoi-phai, duoi-trai"""
    p = np.asarray(p, dtype=np.float32).reshape(4, 2)
    tong, hieu = p.sum(1), np.diff(p, axis=1).ravel()
    return np.array([p[np.argmin(tong)], p[np.argmin(hieu)], p[np.argmax(tong)], p[np.argmax(hieu)]], dtype=np.float32)


def _tu_giac(vien, dien_tich_khung):
    tot = None
    for c in sorted(vien, key=cv2.contourArea, reverse=True)[:8]:
        dt = cv2.contourArea(c)
        if dt < TI_LE_TOI_THIEU * dien_tich_khung:
            break
        chu_vi = cv2.arcLength(c, True)
        for he_so in (0.02, 0.03, 0.045):
            xx = cv2.approxPolyDP(c, he_so * chu_vi, True)
            if len(xx) == 4 and cv2.isContourConvex(xx):
                tot = (xx.reshape(4, 2), dt)
                break
        if tot:
            break
    return tot


def tim_giay(img_rgb):
    """img_rgb: mang HxWx3 uint8. Tra dict(co, goc [[x,y]x4] theo anh goc, tiLe, doNet, sang) hoac co=False"""
    h, w = img_rgb.shape[:2]
    ti = min(1.0, 640.0 / max(h, w))
    nho = cv2.resize(img_rgb, (round(w * ti), round(h * ti)), interpolation=cv2.INTER_AREA) if ti < 1 else img_rgb
    xam = cv2.cvtColor(nho, cv2.COLOR_RGB2GRAY)
    mo = cv2.GaussianBlur(xam, (5, 5), 0)
    dt_khung = nho.shape[0] * nho.shape[1]
    # 2 cach, lay tu giac LON NHAT: (a) theo canh — mep giay cho bi toi / mo co the dut, khi do duong ke BANG ben trong to
    # giay thanh duong vien ngoai cung va bi bat nham (do 23/11: 4/24 anh kieu bang); (b) theo do sang (Otsu): giay sang
    # hon mat ban -> ca to giay (ke ca bang ben trong) la 1 vung.
    canh = cv2.Canny(mo, 40, 120)
    canh = cv2.dilate(canh, np.ones((3, 3), np.uint8), iterations=2)
    vien, _ = cv2.findContours(canh, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    _, nhi_phan = cv2.threshold(mo, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    nhi_phan = cv2.morphologyEx(nhi_phan, cv2.MORPH_CLOSE, np.ones((7, 7), np.uint8))
    vien2, _ = cv2.findContours(nhi_phan, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    ung_vien = [k for k in (_tu_giac(vien, dt_khung), _tu_giac(vien2, dt_khung)) if k is not None]
    ket = max(ung_vien, key=lambda k: k[1]) if ung_vien else None
    if ket is None:
        return dict(co=False, rong=w, cao=h)
    goc = _sap_goc(ket[0]) / ti
    # do net + do sang trong vung giay (tren anh nho, nhanh)
    mat_na = np.zeros(xam.shape, np.uint8)
    cv2.fillConvexPoly(mat_na, (goc * ti).astype(np.int32), 255)
    lap = cv2.Laplacian(xam, cv2.CV_64F)
    do_net = float(lap[mat_na > 0].var())
    sang = float(xam[mat_na > 0].mean())
    return dict(co=True, goc=[[round(float(x), 1), round(float(y), 1)] for x, y in goc], tiLe=round(ket[1] / dt_khung, 3),
                doNet=round(do_net, 1), sang=round(sang, 1), rong=w, cao=h)


# ------------------------------------------------------------------ 2. lam phang
def lam_phang(img_rgb, goc, canh_dai=CANH_PHANG):
    g = _sap_goc(goc)
    rong = max(np.linalg.norm(g[1] - g[0]), np.linalg.norm(g[2] - g[3]))
    cao = max(np.linalg.norm(g[3] - g[0]), np.linalg.norm(g[2] - g[1]))
    ti = canh_dai / max(rong, cao)
    W, H = max(8, int(round(rong * ti))), max(8, int(round(cao * ti)))
    m = cv2.getPerspectiveTransform(g, np.array([[0, 0], [W - 1, 0], [W - 1, H - 1], [0, H - 1]], dtype=np.float32))
    return cv2.warpPerspective(img_rgb, m, (W, H), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)


# ------------------------------------------------------------------ 3. mo hinh doc
class BoDocVlm:
    """Qwen3-VL nap luc dung lan dau; 1 luong doc 1 luc (khoa rieng — khong chan bo doc bien so / container)"""

    def __init__(self, ten=MO_HINH_VLM):
        self.ten = ten
        self.khoa = threading.Lock()
        self.mo_hinh = self.xu_ly = None
        self.loi = None

    def nap(self):
        if self.mo_hinh is not None:
            return
        import torch
        from transformers import AutoProcessor, Qwen3VLForConditionalGeneration
        t0 = time.time()
        self.xu_ly = AutoProcessor.from_pretrained(self.ten)
        self.mo_hinh = Qwen3VLForConditionalGeneration.from_pretrained(
            self.ten, dtype=torch.bfloat16, device_map="cuda" if torch.cuda.is_available() else "cpu").eval()
        print("  da nap %s trong %.0f s" % (self.ten, time.time() - t0), flush=True)

    def doc(self, anh_pil, toi_da_token=420, cau_hoi=None):
        import torch
        with self.khoa:
            self.nap()
            ti = min(1.0, CANH_DOC / max(anh_pil.size))
            if ti < 1:
                anh_pil = anh_pil.resize((round(anh_pil.width * ti), round(anh_pil.height * ti)), Image.LANCZOS)
            tin = [{"role": "user", "content": [{"type": "image", "image": anh_pil}, {"type": "text", "text": cau_hoi or CAU_HOI}]}]
            vao = self.xu_ly.apply_chat_template(tin, tokenize=True, add_generation_prompt=True, return_dict=True,
                                                 return_tensors="pt").to(self.mo_hinh.device)
            t0 = time.perf_counter()
            with torch.inference_mode():
                ra = self.mo_hinh.generate(**vao, max_new_tokens=toi_da_token, do_sample=False)
            chu = self.xu_ly.batch_decode(ra[:, vao["input_ids"].shape[1]:], skip_special_tokens=True)[0]
            return chu, (time.perf_counter() - t0) * 1000


# ------------------------------------------------------------------ 4. kiem tra / chuan hoa truong
def _json_trong(chu):
    """lay doi tuong JSON dau tien trong cau tra loi (mo hinh doi khi boc ```json ... ```)"""
    m = re.search(r"\{.*\}", chu, flags=re.S)
    if not m:
        return {}
    try:
        d = json.loads(m.group(0))
        return d if isinstance(d, dict) else {}
    except json.JSONDecodeError:
        # thu sua loi hay gap: dau phay thua truoc }
        try:
            return json.loads(re.sub(r",\s*}", "}", m.group(0)))
        except json.JSONDecodeError:
            return {}


def _ngay(s):
    """'05/03/1985' / '5-3-1985' / '1985-03-05' -> '1985-03-05' (hop le) hoac None"""
    if not s:
        return None
    s = str(s).strip()
    m = re.fullmatch(r"(\d{1,2})[/\-. ](\d{1,2})[/\-. ](\d{4})", s)
    if m:
        d, mo, y = int(m.group(1)), int(m.group(2)), int(m.group(3))
    else:
        m = re.fullmatch(r"(\d{4})[/\-.](\d{1,2})[/\-.](\d{1,2})", s)
        if not m:
            return None
        y, mo, d = int(m.group(1)), int(m.group(2)), int(m.group(3))
    try:
        return date(y, mo, d).isoformat() if 1900 <= y <= 2100 else None
    except ValueError:
        return None


def _dung_6346(ma):
    v, bang = 10, {}
    for ch in "ABCDEFGHIJKLMNOPQRSTUVWXYZ":
        if v % 11 == 0:
            v += 1
        bang[ch] = v
        v += 1
    return sum((int(c) if c.isdigit() else bang[c]) * (2 ** i) for i, c in enumerate(ma[:10])) % 11 % 10 == int(ma[10])


def chuan_hoa(tho):
    """dict tho cua mo hinh -> (truong da kiem, canh bao). Truong sai dinh dang -> None + canh bao."""
    ra, canh_bao = {}, []
    g = lambda k: (str(tho.get(k)).strip() if tho.get(k) not in (None, "", "null") else None)  # noqa: E731
    ra["hoTen"] = re.sub(r"\s+", " ", g("hoTen")).title() if g("hoTen") else None
    for k, ten in (("ngaySinh", "ngày sinh"), ("ngayCapCCCD", "ngày cấp CCCD"), ("hanGPLX", "hạn GPLX")):
        v = g(k)
        ra[k] = _ngay(v)
        if v and not ra[k]:
            canh_bao.append("Không hiểu %s \"%s\" — bỏ trống." % (ten, v))
    gt = (g("gioiTinh") or "").lower()
    ra["gioiTinh"] = "Nam" if gt.startswith("nam") else "Nữ" if gt.startswith("n") else None
    so = re.sub(r"\D", "", g("soCCCD") or "")
    ra["soCCCD"] = so if len(so) in (9, 12) else None
    if g("soCCCD") and not ra["soCCCD"]:
        canh_bao.append("Số CCCD \"%s\" không đủ 12 (hoặc 9) chữ số — bỏ trống." % g("soCCCD"))
    ra["diaChi"] = g("diaChi")
    dt = re.sub(r"[^\d+]", "", g("dienThoai") or "")
    dt = "0" + dt[3:] if dt.startswith("+84") else dt
    ra["dienThoai"] = dt if re.fullmatch(r"0\d{9,10}", dt) else None
    if g("dienThoai") and not ra["dienThoai"]:
        canh_bao.append("Số điện thoại \"%s\" không hợp lệ — bỏ trống." % g("dienThoai"))
    gplx = re.sub(r"\s", "", g("soGPLX") or "")
    ra["soGPLX"] = gplx if re.fullmatch(r"[0-9A-Z]{6,15}", gplx.upper()) else None
    hang = re.sub(r"[\s.\-]", "", (g("hangGPLX") or "").upper())
    ra["hangGPLX"] = hang if hang in HANG_GPLX else None
    if hang and not ra["hangGPLX"]:
        canh_bao.append("Hạng GPLX \"%s\" không có trong danh mục — bỏ trống." % hang)
    bs = re.sub(r"[\s.\-]", "", (g("bienSo") or "").upper())
    ra["bienSo"] = bs if re.fullmatch(r"\d{2}[A-Z]{1,2}\d{4,6}", bs) else None
    if bs and not ra["bienSo"]:
        canh_bao.append("Biển số \"%s\" không đúng mẫu biển VN — bỏ trống." % g("bienSo"))
    sc = re.sub(r"[\s\-]", "", (g("soContainer") or "").upper())
    ra["soContainer"] = sc if re.fullmatch(r"[A-Z]{4}\d{7}", sc) and _dung_6346(sc) else None
    if sc and not ra["soContainer"]:
        canh_bao.append("Số container \"%s\" sai số kiểm tra ISO 6346 — bỏ trống." % g("soContainer"))
    ra["congTy"] = g("congTy")
    ra["ghiChu"] = g("ghiChu")
    hom_nay = date.today().isoformat()
    if ra["ngaySinh"] and ra["ngaySinh"] > hom_nay:
        canh_bao.append("Ngày sinh ở tương lai — bỏ trống.")
        ra["ngaySinh"] = None
    # Kiem tra cheo cac ngay (ngay ISO so sanh duoc nhu chuoi). Hay gap khi dua THE CCCD thay cho to phieu: mat truoc the
    # khong in ngay cap nen mo hinh lay nham ngay khac (do 01/12/2026: ngay cap 01/07/2001 < ngay sinh 01/07/2006).
    if ra["ngayCapCCCD"] and (ra["ngayCapCCCD"] > hom_nay or (ra["ngaySinh"] and ra["ngayCapCCCD"] <= ra["ngaySinh"])):
        canh_bao.append("Ngày cấp CCCD \"%s\" không hợp lý (%s) — bỏ trống; ngày cấp in ở mặt sau thẻ."
                        % (g("ngayCapCCCD"), "ở tương lai" if ra["ngayCapCCCD"] > hom_nay else "không sau ngày sinh"))
        ra["ngayCapCCCD"] = None
    if ra["hanGPLX"] and ra["ngaySinh"] and ra["hanGPLX"] <= ra["ngaySinh"]:
        canh_bao.append("Hạn GPLX \"%s\" không sau ngày sinh — bỏ trống." % g("hanGPLX"))
        ra["hanGPLX"] = None
    return ra, canh_bao


# chu chi co o MAT SAU the CCCD / Can cuoc (dong ma may, co quan cap, dac diem nhan dang)
DAU_HIEU_MAT_SAU = ("idvnm", "trật tự xã hội", "quản lý hành chính", "nhân dạng", "cục cảnh sát", "vân tay")


def phan_loai(tho, truong):
    """Loai giay: uu tien DAU HIEU trong noi dung doc duoc, nhan loaiGiayTo cua mo hinh chi de tham khao (do 01/12/2026:
    mo hinh 2B gan "phieu" cho mat truoc the CCCD). Mat sau: co chu dac trung mat sau. Mat truoc: co ho ten + so CCCD +
    ngay sinh ma khong co thong tin rieng cua to phieu (dien thoai, bien so, GPLX, cong ty, container)."""
    l = str(tho.get("loaiGiayTo") or "").strip().lower().replace(" ", "_")
    chu = " ".join(str(v) for v in tho.values() if isinstance(v, str)).lower()
    if any(k in chu for k in DAU_HIEU_MAT_SAU) or "mat_sau" in l or "mặt_sau" in l:
        return "cccd_mat_sau"
    if truong.get("hoTen") and truong.get("soCCCD") and truong.get("ngaySinh") and not any(
            truong.get(k) for k in ("dienThoai", "bienSo", "soGPLX", "congTy", "soContainer")):
        return "cccd_mat_truoc"
    if "gplx" in l or "lái_xe" in l or (truong.get("soGPLX") and (truong.get("hangGPLX") or truong.get("hanGPLX")) and not any(
            truong.get(k) for k in ("dienThoai", "bienSo", "congTy", "soContainer"))):
        return "gplx"
    for k in LOAI_GIAY:
        if k in l:
            return k
    if "cccd" in l or "căn_cước" in l or "can_cuoc" in l:
        return "cccd_mat_truoc"
    return "phieu"


def so_tu_ma_may(so, so_truoc=None):
    """Mo hinh hay chep ca dong ma may mat sau: IDVNM + 9 so the + 1 so kiem tra + 12 so dinh danh (+ so kiem tra).
    -> lay 12 so dinh danh; co so cua mat truoc nam trong chuoi thi lay dung so do."""
    d = re.sub(r"\D", "", str(so or ""))
    if len(d) <= 12:
        return d
    if so_truoc and so_truoc in d:
        return so_truoc
    return d[10:22] if len(d) >= 22 else d[-12:]


def bo_dau(s):
    """'Lê Hữu Anh Tài' -> 'le huu anh tai' (so khop ho ten giua cac giay to, khong phan biet dau / hoa thuong)"""
    import unicodedata
    s = unicodedata.normalize("NFD", str(s or "")).replace("đ", "d").replace("Đ", "D")
    return " ".join("".join(c for c in s if unicodedata.category(c) != "Mn").lower().split())


def chuan_hoa_gplx(tho, ho_ten_cccd=None):
    """Bang lai: so, hang, han, ho ten, ngay sinh, noi cu tru + canh bao (het han, so khong dung the PET, khac ten CCCD)."""
    tam = {"soGPLX": tho.get("soGPLX"), "hangGPLX": tho.get("hangGPLX"), "hanGPLX": tho.get("hanGPLX"),
           "hoTen": tho.get("hoTen"), "ngaySinh": tho.get("ngaySinh"), "diaChi": tho.get("noiCuTru")}
    ra, canh_bao = chuan_hoa(tam)
    ra = {k: ra.get(k) for k in ("soGPLX", "hangGPLX", "hanGPLX", "hoTen", "ngaySinh", "diaChi")}
    ngay_cap = _ngay(tho.get("ngayCap"))
    if ngay_cap and ra["hanGPLX"] and ra["hanGPLX"] <= ngay_cap:
        canh_bao.append("Hạn GPLX không sau ngày cấp — bỏ trống hạn, kiểm tra lại.")
        ra["hanGPLX"] = None
    if ra["soGPLX"] and not re.fullmatch(r"\d{12}", ra["soGPLX"]):
        canh_bao.append("Số GPLX \"%s\" không phải 12 chữ số như bằng lái thẻ PET — kiểm tra lại (bằng giấy cũ có thể khác)."
                        % ra["soGPLX"])
    if ra["hanGPLX"] and ra["hanGPLX"] < date.today().isoformat():
        canh_bao.append("BẰNG LÁI ĐÃ HẾT HẠN từ %s." % "/".join(reversed(ra["hanGPLX"].split("-"))))
    if ho_ten_cccd and ra["hoTen"] and bo_dau(ho_ten_cccd) != bo_dau(ra["hoTen"]):
        canh_bao.append("Họ tên trên bằng lái (%s) khác họ tên trên CCCD (%s) — kiểm tra có đúng người không." % (ra["hoTen"], ho_ten_cccd))
    return ra, canh_bao


def chuan_hoa_mat_sau(tho, ngay_sinh=None, so_cccd_truoc=None):
    """Mat sau the: chi ngay cap, noi cu tru, so CCCD (doi chieu). ngay_sinh / so_cccd_truoc lay tu mat truoc da doc."""
    truoc = re.sub(r"\D", "", str(so_cccd_truoc or ""))
    tam = {"ngayCapCCCD": tho.get("ngayCapCCCD"), "diaChi": tho.get("diaChi"),
           "soCCCD": so_tu_ma_may(tho.get("soCCCD"), truoc) or None, "ngaySinh": ngay_sinh}
    ra, canh_bao = chuan_hoa(tam)
    ra = {k: ra.get(k) for k in ("ngayCapCCCD", "diaChi", "soCCCD")}
    if ra["soCCCD"] and truoc and ra["soCCCD"] != truoc:
        canh_bao.append("Số CCCD ở mặt sau (%s) khác mặt trước (%s) — kiểm tra lại có đúng cùng một thẻ không."
                        % (ra["soCCCD"], truoc))
    if not ra["ngayCapCCCD"]:
        canh_bao.append("Chưa đọc được ngày cấp ở mặt sau — chụp lại rõ hơn hoặc nhập tay.")
    return ra, canh_bao


# ================================================================================================================
# GIAY BAT KY (01/12/2026) — to giay tai xe dua (giay gioi thieu, phieu giao nhan, bien ban, giay to xe...) hoac giay
# van phong chup kem container / xe. Doc 1 lan bang CAU_HOI_CHEP (chep nguyen van) roi:
#   - tieu de = dong IN HOA dau tien co tu chi loai giay (PHIEU / GIAY / BIEN BAN / HOA DON / LENH...), bo quoc hieu,
#     ten cong ty -> ten loai giay hien cho nhan vien ("Phieu giao nhan container").
#   - loai: nhan ra the CCCD (2 mat) / GPLX / phieu thong tin tai xe tu chu -> man goi doc them cac truong.
#   - so container (dung so kiem tra ISO 6346), bien so VN, so CCCD lay bang bieu thuc chinh quy tu chu da chep:
#     KHONG hoi mo hinh dien truong (mo hinh 2B hay dien bia khi giay khong dung mau phieu).
# ================================================================================================================
TU_LOAI_GIAY = ("PHIEU", "GIAY", "BIEN BAN", "BIEN NHAN", "HOA DON", "LENH", "HOP DONG", "DON XIN", "DON DE NGHI",
                "VAN DON", "TO KHAI", "BANG KE", "CHUNG NHAN", "CHUNG TU", "THE ", "CAN CUOC", "BAO CAO", "THONG BAO",
                "XAC NHAN", "BILL", "DELIVERY", "INVOICE", "PACKING", "EIR", "BOOKING", "CONTAINER")
DONG_BO_QUA = ("CONG HOA", "DOC LAP", "SOCIALIST", "INDEPENDENCE", "CONG TY", "TONG CONG TY", "CHI NHANH", "SO:", "SO ",
               "MAU THU", "MAU SO")


def _hoa(d):
    chu = [c for c in d if c.isalpha()]
    return len(chu) >= 4 and sum(c.isupper() for c in chu) / len(chu) >= 0.8


def tieu_de_giay(van_ban):
    """dong tieu de cua to giay (IN HOA, co tu chi loai giay) hoac None"""
    dong = [d.strip(" \t:*#_-|") for d in str(van_ban or "").splitlines()]
    dong = [d for d in dong if d][:12]
    for uu_tien in (True, False):
        for d in dong:
            k = bo_dau(d).upper()
            if not _hoa(d) or any(k.startswith(b) for b in DONG_BO_QUA):
                continue
            if not uu_tien or any(t in k + " " for t in TU_LOAI_GIAY):
                return d[:150]
    return None


def ten_tu_tieu_de(tieu_de):
    """'PHIẾU GIAO NHẬN CONTAINER' -> 'Phiếu giao nhận container' (giu nguyen tu viet tat / ma: EIR, VN778812)"""
    if not tieu_de:
        return None
    tu = []
    for i, w in enumerate(tieu_de.split()):
        giu = len(w) <= 4 and w.isupper() and not any(c in "ÀÁẠẢÃÂẦẤẬẨẪĂẰẮẶẲẴÈÉẸẺẼÊỀẾỆỂỄÌÍỊỈĨÒÓỌỎÕÔỒỐỘỔỖƠỜỚỢỞỠÙÚỤỦŨƯỪỨỰỬỮỲÝỴỶỸĐ" for c in w) \
            and bo_dau(w).upper() not in ("PHIEU", "GIAY", "DON", "THE", "LENH", "SO", "XE", "HANG", "NHAN", "GIAO", "BAN")
        giu = giu or any(c.isdigit() for c in w)
        tu.append(w if giu else (w.capitalize() if i == 0 else w.lower()))
    return " ".join(tu)


def loai_tu_chu(van_ban):
    """the CCCD / GPLX / phieu thong tin tai xe nhan tu chu da chep; giay khac -> None"""
    k = bo_dau(van_ban).upper()
    if "GIAY PHEP LAI XE" in k or "DRIVER'S LICENSE" in k or "DRIVER S LICENSE" in k or "DRIVING LICENSE" in k:
        return "gplx"
    if "CAN CUOC" in k or "IDENTITY CARD" in k or "IDVNM" in k:
        if "IDVNM" in k or "DAC DIEM NHAN DANG" in k or "NGON TRO" in k or "NOI CU TRU" in k and "HO VA TEN" not in k:
            return "cccd_mat_sau"
        return "cccd_mat_truoc"
    if "THONG TIN TAI XE" in k or "LY LICH TAI XE" in k:
        return "phieu"
    return None


_GIA_TRI_6346 = {}
_v = 10
for _c in "ABCDEFGHIJKLMNOPQRSTUVWXYZ":
    if _v % 11 == 0:
        _v += 1
    _GIA_TRI_6346[_c] = _v
    _v += 1


def dung_6346(ma):
    """so container dung chuan ISO 6346: 3 chu chu hang + U/J/Z + 6 so + 1 so kiem tra"""
    if not re.fullmatch(r"[A-Z]{3}[UJZ]\d{7}", ma or ""):
        return False
    s = sum((_GIA_TRI_6346[c] if c.isalpha() else int(c)) * 2 ** i for i, c in enumerate(ma[:10]))
    return s % 11 % 10 == int(ma[10])


def so_lieu_tu_chu(van_ban):
    """-> ({soContainer, bienSo, soCCCD}, canh_bao) lay tu chu da chep bang bieu thuc chinh quy"""
    u = str(van_ban or "").upper()
    ra, canh_bao = {}, []
    cont = ["".join(m) for m in re.findall(r"\b([A-Z]{3}[UJZ])[\s.]?(\d{6})[\s.-]?(\d)\b", u)]
    if cont:
        dung = [c for c in cont if dung_6346(c)]
        ra["soContainer"] = (dung or cont)[0]
        if not dung:
            canh_bao.append("Số container %s đọc được sai số kiểm tra ISO 6346 — nhìn lại giấy, có thể AI đọc nhầm 1 chữ số."
                            % cont[0])
    bien = re.search(r"\b(\d{2})\s?-?\s?([A-Z]{1,2}\d?)\s?[-.\s]?\s?(\d{3})[.\s]?(\d{2})\b", u)
    if bien:
        ra["bienSo"] = "%s%s-%s.%s" % bien.groups()
    else:
        bien = re.search(r"\b(\d{2})\s?-?\s?([A-Z]{1,2})\s?-?\s?(\d{4})\b", u)
        if bien:
            ra["bienSo"] = "%s%s-%s" % bien.groups()
    cccd = re.search(r"(?<!\d)(0\d{11})(?!\d)", re.sub(r"(?<=\d)[ .](?=\d)", "", u))
    if cccd:
        ra["soCCCD"] = cccd.group(1)
    return ra, canh_bao
