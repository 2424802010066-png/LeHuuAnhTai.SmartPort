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
    '"ghiChu": "thông tin quan trọng khác nếu có"}\n'
    "Nếu ảnh là thẻ Căn cước / Căn cước công dân thay cho tờ phiếu: diaChi CHỈ lấy dòng “Nơi thường trú” (hoặc “Nơi cư "
    "trú”), KHÔNG lấy “Quê quán” hay “Nơi đăng ký khai sinh”; ngayCapCCCD chỉ điền khi trên ảnh có chữ “Ngày, tháng, năm "
    "cấp” hoặc “Ngày cấp” (in ở mặt sau thẻ), KHÔNG lấy ngày sinh hay ngày “Có giá trị đến”.\n"
    "Giữ nguyên dấu tiếng Việt và chữ số như trên giấy. Chỉ trả JSON, không giải thích."
)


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

    def doc(self, anh_pil, toi_da_token=420):
        import torch
        with self.khoa:
            self.nap()
            ti = min(1.0, CANH_DOC / max(anh_pil.size))
            if ti < 1:
                anh_pil = anh_pil.resize((round(anh_pil.width * ti), round(anh_pil.height * ti)), Image.LANCZOS)
            tin = [{"role": "user", "content": [{"type": "image", "image": anh_pil}, {"type": "text", "text": CAU_HOI}]}]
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
