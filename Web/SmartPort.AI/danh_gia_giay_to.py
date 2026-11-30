# -*- coding: utf-8 -*-
"""
DANH GIA DOC TO PHIEU THONG TIN TAI XE QUA CAMERA (23/11/2026) — doc_giay_to.py.

Sinh to phieu GIA LAP (du lieu ngau nhien nhung dung dinh dang that: ho ten tieng Viet, CCCD 12 so, GPLX, bien so VN,
so container dung ISO 6346), 3 kieu trinh bay (phieu co nhan, bang 2 cot, so yeu ly lich), roi gia lap ANH CAMERA:
dat tren mat ban, nghieng phoi canh, anh sang khong deu, nhoe, nhieu, nen JPEG nhu webcam 1280x720.
Cham: (1) tim dung to giay (4 goc lech < 3% duong cheo), (2) tung truong doc dung sau chuan hoa.

Chay: python danh_gia_giay_to.py [so_mau] [tim]    (tim = chi do buoc tim to giay, khong nap mo hinh)
"""
import io
import json
import os
import random
import sys
import time

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

GOC = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, GOC)
import doc_giay_to as dgt  # noqa: E402

RA = os.path.join(GOC, "runs", "giay_to")
FONT = {"thuong": ["arial.ttf", "times.ttf", "tahoma.ttf", "segoeui.ttf"], "dam": ["arialbd.ttf", "timesbd.ttf", "tahomabd.ttf", "segoeuib.ttf"]}
HO = ["Nguyễn", "Trần", "Lê", "Phạm", "Hoàng", "Huỳnh", "Phan", "Vũ", "Võ", "Đặng", "Bùi", "Đỗ", "Hồ", "Ngô", "Dương", "Lý"]
DEM = ["Văn", "Thị", "Hữu", "Đức", "Minh", "Thanh", "Quốc", "Ngọc", "Anh", "Công", "Trọng", "Xuân"]
TEN = ["Hùng", "Dũng", "Tuấn", "Nam", "Long", "Phúc", "Tài", "Khoa", "Hải", "Sơn", "Bình", "Cường", "Thắng", "Hiếu", "Lâm", "Nhân"]
DUONG = ["Nguyễn Văn Linh", "Lê Văn Việt", "Phạm Văn Đồng", "Võ Văn Kiệt", "Điện Biên Phủ", "Nguyễn Thị Định", "Lê Lợi"]
PHUONG = ["Tân Phong", "Hiệp Phú", "Cát Lái", "Thạnh Mỹ Lợi", "Phú Hữu", "Bình Thọ", "An Phú"]
TINH = ["TP. Hồ Chí Minh", "Bình Dương", "Đồng Nai", "Long An", "Bà Rịa - Vũng Tàu"]
CONG_TY = ["Công ty TNHH Vận tải Biển Xanh", "Công ty CP Logistics Sao Mai", "HTX Vận tải Container Cát Lái",
           "Công ty TNHH Giao nhận Phương Nam", "Công ty CP Vận tải Tân Cảng"]
CHU_CONT = ["MSCU", "MAEU", "CMDU", "EGLV", "HLCU", "ONEY", "TGHU", "TCNU"]


def _so_kiem_tra(ma10):
    v, bang = 10, {}
    for ch in "ABCDEFGHIJKLMNOPQRSTUVWXYZ":
        if v % 11 == 0:
            v += 1
        bang[ch] = v
        v += 1
    return str(sum((int(c) if c.isdigit() else bang[c]) * (2 ** i) for i, c in enumerate(ma10)) % 11 % 10)


def ho_so_ngau_nhien(r):
    ns = (r.randint(1965, 2000), r.randint(1, 12), r.randint(1, 28))
    nc = (r.randint(2016, 2024), r.randint(1, 12), r.randint(1, 28))
    han = (r.randint(2026, 2034), r.randint(1, 12), r.randint(1, 28))
    gt = r.choice(["Nam", "Nam", "Nam", "Nữ"])
    ten = "%s %s %s" % (r.choice(HO), "Thị" if gt == "Nữ" else r.choice([d for d in DEM if d != "Thị"]), r.choice(TEN))
    tinh = r.choice(["51", "61", "60", "72", "62"])
    bien_hien = "%sC-%03d.%02d" % (tinh, r.randint(100, 999), r.randint(0, 99))
    ma10 = r.choice(CHU_CONT) + "%06d" % r.randint(0, 999999)
    return dict(
        hoTen=ten, gioiTinh=gt,
        ngaySinh="%02d/%02d/%04d" % (ns[2], ns[1], ns[0]), ngaySinhIso="%04d-%02d-%02d" % ns,
        soCCCD="0" + "".join(str(r.randint(0, 9)) for _ in range(11)),
        ngayCapCCCD="%02d/%02d/%04d" % (nc[2], nc[1], nc[0]), ngayCapCCCDIso="%04d-%02d-%02d" % nc,
        diaChi="Số %d đường %s, phường %s, %s" % (r.randint(1, 299), r.choice(DUONG), r.choice(PHUONG), r.choice(TINH)),
        dienThoai="09%d%07d" % (r.randint(0, 9), r.randint(0, 9999999)),
        soGPLX="".join(str(r.randint(0, 9)) for _ in range(12)), hangGPLX=r.choice(["C", "FC", "C", "FC", "D"]),
        hanGPLX="%02d/%02d/%04d" % (han[2], han[1], han[0]), hanGPLXIso="%04d-%02d-%02d" % han,
        bienSoHien=bien_hien, bienSo=bien_hien.replace("-", "").replace(".", ""),
        soContainer=ma10 + _so_kiem_tra(ma10), congTy=r.choice(CONG_TY))


def ve_phieu(hs, kieu, r):
    """to A4 (1240 x 1754 px ~ 150 dpi) kieu 0 phieu co nhan / 1 bang 2 cot / 2 so yeu ly lich"""
    W, H = 1240, 1754
    im = Image.new("RGB", (W, H), (250, 250, 247))
    d = ImageDraw.Draw(im)
    k = r.randrange(len(FONT["thuong"]))
    f = lambda co, dam=False: ImageFont.truetype(FONT["dam" if dam else "thuong"][k], co)  # noqa: E731
    tieu_de = ["PHIẾU THÔNG TIN TÀI XẾ", "THÔNG TIN TÀI XẾ VÀ PHƯƠNG TIỆN", "SƠ YẾU LÝ LỊCH TÀI XẾ"][kieu]
    d.text((W / 2, 110), "CẢNG QUỐC TẾ SMARTPORT", font=f(30, True), fill=(20, 40, 80), anchor="mm")
    d.text((W / 2, 190), tieu_de, font=f(46, True), fill=(10, 10, 10), anchor="mm")
    dong = [("Họ và tên", hs["hoTen"]), ("Giới tính", hs["gioiTinh"]), ("Ngày sinh", hs["ngaySinh"]),
            ("Số CCCD", hs["soCCCD"]), ("Ngày cấp", hs["ngayCapCCCD"]), ("Nơi thường trú", hs["diaChi"]),
            ("Số điện thoại", hs["dienThoai"]), ("Số GPLX", hs["soGPLX"]), ("Hạng GPLX", hs["hangGPLX"]),
            ("GPLX có giá trị đến", hs["hanGPLX"]), ("Biển số xe", hs["bienSoHien"]), ("Số container", hs["soContainer"]),
            ("Đơn vị vận tải", hs["congTy"])]
    y = 300
    if kieu == 1:                                     # bang 2 cot co ke
        x0, x1, x2 = 90, 470, W - 90
        for nhan, gt in dong:
            d.rectangle([x0, y, x2, y + 86], outline=(60, 60, 60), width=2)
            d.line([x1, y, x1, y + 86], fill=(60, 60, 60), width=2)
            d.text((x0 + 18, y + 43), nhan, font=f(30, True), fill=(20, 20, 20), anchor="lm")
            co = 30 if len(gt) < 40 else 24
            d.text((x1 + 18, y + 43), gt, font=f(co), fill=(10, 10, 10), anchor="lm")
            y += 86
    else:
        for nhan, gt in dong:
            nhan_in = (nhan.upper() if kieu == 2 else nhan) + ":"
            d.text((110, y), nhan_in, font=f(31, True), fill=(20, 20, 20))
            w_nhan = d.textlength(nhan_in, font=f(31, True))
            co = 31 if len(gt) < 42 else 26
            d.text((110 + w_nhan + 22, y + (31 - co) * 0.7), gt, font=f(co), fill=(15, 15, 30))
            d.line([110 + w_nhan + 14, y + 40, W - 110, y + 40], fill=(170, 170, 170), width=1)
            y += 92
    d.text((W - 160, y + 80), "Người khai", font=f(30, True), fill=(20, 20, 20), anchor="mm")
    d.text((W - 160, y + 190), hs["hoTen"].split()[-1], font=f(36), fill=(30, 50, 150), anchor="mm")
    return im


def anh_camera(phieu, r, W=1920, Hh=1080):
    """dat to phieu len mat ban, nghieng phoi canh, anh sang khong deu, nhoe, nhieu, JPEG -> (anh RGB, 4 goc that)"""
    nen = np.zeros((Hh, W, 3), np.float32)
    mau = np.array(r.choice([(92, 70, 52), (60, 62, 68), (120, 95, 70), (40, 45, 55)]), np.float32)
    nen[:] = mau
    nen += np.random.default_rng(r.randint(0, 10 ** 6)).normal(0, 6, nen.shape)
    p = np.asarray(phieu).astype(np.float32)
    h0, w0 = p.shape[:2]
    cao = r.uniform(0.80, 0.97) * Hh                    # to giay chiem gan het chieu cao khung (cam gan camera)
    rong = cao * w0 / h0
    cx, cy = W / 2 + r.uniform(-140, 140), Hh / 2 + r.uniform(-15, 15)
    goc = np.array([[cx - rong / 2, cy - cao / 2], [cx + rong / 2, cy - cao / 2], [cx + rong / 2, cy + cao / 2],
                    [cx - rong / 2, cy + cao / 2]], np.float32)
    goc += np.array([[r.uniform(-1, 1) * 0.05 * rong, r.uniform(-1, 1) * 0.04 * cao] for _ in range(4)], np.float32)
    a = r.uniform(-8, 8) * np.pi / 180
    tam = goc.mean(0)
    goc = (goc - tam) @ np.array([[np.cos(a), -np.sin(a)], [np.sin(a), np.cos(a)]], np.float32).T + tam
    m = cv2.getPerspectiveTransform(np.array([[0, 0], [w0, 0], [w0, h0], [0, h0]], np.float32), goc)
    giay = cv2.warpPerspective(p, m, (W, Hh))
    mat_na = cv2.warpPerspective(np.ones((h0, w0), np.float32), m, (W, Hh))[..., None]
    anh = nen * (1 - mat_na) + giay * mat_na
    yy, xx = np.mgrid[0:Hh, 0:W].astype(np.float32)          # anh sang khong deu (den ban chieu xien)
    anh *= (0.75 + 0.35 * np.clip(1 - np.hypot(xx - r.uniform(0, W), yy - r.uniform(0, Hh)) / (1.3 * W), 0, 1))[..., None]
    anh = np.clip(anh, 0, 255).astype(np.uint8)
    if r.random() < 0.5:
        anh = cv2.GaussianBlur(anh, (0, 0), r.uniform(0.4, 1.1))
    anh = np.clip(anh.astype(np.float32) + np.random.default_rng(r.randint(0, 10 ** 6)).normal(0, r.uniform(1, 4), anh.shape), 0, 255).astype(np.uint8)
    buf = io.BytesIO()
    Image.fromarray(anh).save(buf, "JPEG", quality=r.randint(70, 88))
    return np.asarray(Image.open(io.BytesIO(buf.getvalue())).convert("RGB")), goc


def so_khop(hs, tr):
    """so tung truong doc duoc voi dap an -> dict truong -> True/False"""
    rut = lambda s: " ".join((s or "").lower().replace(",", " ").split())  # noqa: E731
    return {
        "hoTen": rut(tr.get("hoTen")) == rut(hs["hoTen"]),
        "gioiTinh": tr.get("gioiTinh") == hs["gioiTinh"],
        "ngaySinh": tr.get("ngaySinh") == hs["ngaySinhIso"],
        "soCCCD": tr.get("soCCCD") == hs["soCCCD"],
        "ngayCapCCCD": tr.get("ngayCapCCCD") == hs["ngayCapCCCDIso"],
        "diaChi": rut(tr.get("diaChi")) == rut(hs["diaChi"]),
        "dienThoai": tr.get("dienThoai") == hs["dienThoai"],
        "soGPLX": tr.get("soGPLX") == hs["soGPLX"],
        "hangGPLX": tr.get("hangGPLX") == hs["hangGPLX"],
        "hanGPLX": tr.get("hanGPLX") == hs["hanGPLXIso"],
        "bienSo": tr.get("bienSo") == hs["bienSo"],
        "soContainer": tr.get("soContainer") == hs["soContainer"],
        "congTy": rut(tr.get("congTy")) == rut(hs["congTy"]),
    }


def chay(n=24, chi_tim=False):
    os.makedirs(RA, exist_ok=True)
    bo = None if chi_tim else dgt.BoDocVlm()
    tong = {}
    tim_dung, ms_tim, ms_doc, ket = 0, [], [], []
    for i in range(n):
        r = random.Random(500 + i)
        hs = ho_so_ngau_nhien(r)
        kieu = i % 3
        anh, goc_that = anh_camera(ve_phieu(hs, kieu, r), r)
        t0 = time.perf_counter()
        tg = dgt.tim_giay(anh)
        ms_tim.append((time.perf_counter() - t0) * 1000)
        lech = None
        if tg["co"]:
            lech = float(np.max(np.linalg.norm(np.array(tg["goc"]) - dgt._sap_goc(goc_that), axis=1))) / np.hypot(*anh.shape[:2])
            tim_dung += int(lech < 0.03)
        muc = dict(i=i, kieu=kieu, timThay=bool(tg["co"]), lech=round(float(lech), 4) if lech is not None else None)
        if i < 6:
            Image.fromarray(anh).save(os.path.join(RA, "camera_%02d.jpg" % i))
        if not chi_tim:
            phang = dgt.lam_phang(anh, tg["goc"]) if tg["co"] else anh
            if i < 6:
                Image.fromarray(phang).save(os.path.join(RA, "phang_%02d.jpg" % i))
            chu, ms = bo.doc(Image.fromarray(phang))
            ms_doc.append(ms)
            tr, canh_bao = dgt.chuan_hoa(dgt._json_trong(chu))
            kh = so_khop(hs, tr)
            for k, v in kh.items():
                tong[k] = tong.get(k, 0) + int(v)
            muc.update(dung=sum(kh.values()), sai=[k for k, v in kh.items() if not v], canhBao=canh_bao, ms=round(ms),
                       docSai={k: (tr.get(k), hs.get(k + "Iso", hs.get(k))) for k, v in kh.items() if not v})
        ket.append(muc)
        print(json.dumps(muc, ensure_ascii=False)[:400], flush=True)
    bao = dict(n=n, timDungGiay=int(tim_dung), msTimTrungVi=round(float(np.median(ms_tim)), 1))
    if not chi_tim:
        so_truong = len(tong)
        bao.update(tiLeTruongDung=round(100 * sum(tong.values()) / (n * so_truong), 2),
                   theoTruong={k: "%d/%d" % (v, n) for k, v in tong.items()},
                   phieuDungHet=sum(1 for m in ket if m.get("dung") == so_truong),
                   msDocTrungVi=round(float(np.median(ms_doc))))
    print("TONG KET:", json.dumps(bao, ensure_ascii=False), flush=True)
    json.dump(dict(bao=bao, chiTiet=ket), open(os.path.join(RA, "ket_qua.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    a = sys.argv[1:]
    chay(int(a[0]) if a and a[0].isdigit() else 24, chi_tim="tim" in a)
