# -*- coding: utf-8 -*-
"""
DANH GIA CAMERA TRUC TIEP (23/11/2026) — do he thong doc bien so / ma container tu LUONG KHUNG camera, qua dung duong
that: giao dien -> API gateway (JWT) -> dich vu AI POST /api/ai-thi-giac/camera/khung -> phien camera (camera_truc_tiep.py).

CHUOI CAMERA GIA LAP: moi anh that cua tap (khung camera cong bai xe / anh cua container) -> N khung 1280x720 nhu webcam:
  - tien lai gan: canh anh trong khung tang dan 55% -> 100% (bien / ma nho -> to dan), troi nhe nhu tay cam rung;
  - moi khung ngau nhien: xoay +-2 do, nhoe chuyen dong (35%), mat net (20%), sang / tuong phan +-15%, nhieu cam bien,
    nen JPEG chat luong 60-85 (nhu trinh duyet gui len); 10% khung "hong" (nhoe manh, nhu xe vua lao qua).
  - nhip gui giong giao dien: khung sau gui khi khung truoc co ket qua, toi da 5 khung / giay -> thoi gian t cua khung
    = tong max(do tre, 0,2 s) cac khung truoc (do tre THAT do duoc qua gateway).
Nhan dung: bien so = nhan DA RA (ra_nhan_bien_so.py, bo cac bien bi loai); container = nhan cua bo du lieu.

Buoc 1 (goi he thong that, ton GPU):  python danh_gia_camera.py chay <val|test> <bien-so|container> [so_chuoi]
   -> runs/camera/<tap>_<loai>.json: tung khung (ket qua doc khung + phien) + ket qua chot cua MAY CHU.
Buoc 2 (phat lai, khong GPU):          python danh_gia_camera.py chinh   -> luoi tham so chot tren VAL
                                       python danh_gia_camera.py bao_cao -> bang so lieu VAL + TEST voi tham so dang dung
Tham so chot CHI chon tren VAL; TEST chi doc ket qua.
"""
import base64
import concurrent.futures
import io
import itertools
import json
import math
import os
import random
import statistics
import sys
import time
import urllib.error
import urllib.request

import cv2
import numpy as np
from PIL import Image, ImageEnhance, ImageFilter

GOC = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, GOC)
import camera_truc_tiep as ctt  # noqa: E402

RA = os.path.join(GOC, "runs", "camera")
CONG = os.environ.get("SMARTPORT_GATEWAY", "http://127.0.0.1:5100")
BIMAT = os.path.join(os.path.dirname(GOC), "MicroServices", ".bimat", "tai-khoan-kiem-thu.json")
NGUON = r"C:\Users\ASUS\Downloads\SmartPort_DuLieuThat"
W, H = 1280, 720
SO_KHUNG = 10
NHIP_TOI_THIEU = 0.2          # giay giua 2 khung (<= 5 khung / giay)


# ------------------------------------------------------------------ du lieu
def tap_bien_so(tap):
    import danh_gia_bien_so as dg
    import ra_nhan_bien_so as rn
    ra = []
    for d in dg.lay_tap("e2e", tap):
        nhan = rn.nhan_sach(d["id"], d["nhan"], "test" if tap == "test" else "val2")
        if nhan:
            ra.append(dict(id=d["id"], duong=d["duong"], nhan=nhan))
    return ra


def tap_container(tap):
    if tap == "test":
        ds = json.load(open(os.path.join(NGUON, "danh_sach_container.json"), encoding="utf-8"))
        thu = os.path.join(NGUON, "container_lbf4616", "train_images", "images")
        return [dict(id=d["id"], duong=os.path.join(thu, d["id"]), nhan=d["nhan"]) for d in ds]
    import doc_ma_container as dmc
    theo_anh = {}
    for d in dmc.cat_that("val"):
        # chi o cat chua TRON ma (ma ngang / ma doc, 4 chu + 7 so); o so_huu / seri / ma_loai chi la 1 phan ma
        if d["lop"] in ("ma_ngang", "ma_doc") and len(d["chuoi"]) == 11 and d["chuoi"][:4].isalpha() and d["chuoi"][4:].isdigit():
            theo_anh.setdefault(d["anh"], set()).add(d["chuoi"])
    # anh co 1 ma duy nhat (vai anh chup 2 container -> bo, khong biet camera "nen" doc ma nao)
    return [dict(id=os.path.basename(a), duong=a, nhan=next(iter(m))) for a, m in sorted(theo_anh.items()) if len(m) == 1]


# ------------------------------------------------------------------ chuoi camera gia lap
def _nhoe_chuyen_dong(a, dai, goc):
    k = np.zeros((dai, dai), np.float32)
    k[dai // 2, :] = 1.0
    m = cv2.getRotationMatrix2D((dai / 2 - 0.5, dai / 2 - 0.5), goc, 1.0)
    k = cv2.warpAffine(k, m, (dai, dai))
    k /= max(k.sum(), 1e-6)
    return cv2.filter2D(a, -1, k)


def chuoi_camera(duong, hat_giong, n=SO_KHUNG):
    """anh that -> n khung JPEG 1280x720 (bytes) gia lap camera khi xe / container tien lai"""
    rng = random.Random(hat_giong)
    goc_anh = Image.open(duong).convert("RGB")
    vua = min(W / goc_anh.width, H / goc_anh.height)
    nen = goc_anh.resize((W, H)).filter(ImageFilter.GaussianBlur(28))
    nen = ImageEnhance.Brightness(nen).enhance(0.55)
    pha = rng.uniform(0, 6.28)
    ra = []
    for k in range(n):
        s = 0.55 + 0.45 * k / max(1, n - 1)
        ti = vua * s
        im = goc_anh.resize((max(1, round(goc_anh.width * ti)), max(1, round(goc_anh.height * ti))), Image.BILINEAR)
        khung = nen.copy()
        dx = int(0.05 * W * math.sin(pha + k * 0.55)) + rng.randint(-6, 6)
        dy = int(0.04 * H * math.cos(pha + k * 0.45)) + rng.randint(-5, 5)
        khung.paste(im, ((W - im.width) // 2 + dx, (H - im.height) // 2 + dy))
        khung = khung.rotate(rng.uniform(-2.0, 2.0), resample=Image.BILINEAR)
        a = np.asarray(khung)
        hong = rng.random() < 0.10
        if hong or rng.random() < 0.35:
            dai = rng.randint(15, 25) if hong else rng.randint(3, 9)
            a = _nhoe_chuyen_dong(a, dai, rng.uniform(-30, 30))
        if rng.random() < 0.20:
            a = cv2.GaussianBlur(a, (0, 0), rng.uniform(0.6, 1.6))
        a = a.astype(np.float32) * rng.uniform(0.85, 1.15) + rng.uniform(-18, 18)
        tb = a.mean()
        a = (a - tb) * rng.uniform(0.85, 1.15) + tb
        a = a + np.random.default_rng(hat_giong * 31 + k).normal(0, rng.uniform(0, 5), a.shape)
        a = np.clip(a, 0, 255).astype(np.uint8)
        buf = io.BytesIO()
        Image.fromarray(a).save(buf, "JPEG", quality=rng.randint(60, 85))
        ra.append(buf.getvalue())
    return ra


# ------------------------------------------------------------------ goi he thong that
def dang_nhap():
    d = json.load(open(BIMAT, encoding="utf-8"))
    rq = urllib.request.Request(CONG + "/api/auth/dang-nhap", data=json.dumps(
        {"tenDangNhap": d["tenDangNhap"], "matKhau": d["matKhau"]}).encode(), headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(rq, timeout=60) as r:
        p = json.loads(r.read().decode("utf-8"))
    return p.get("token") or p.get("accessToken")


THU_LAI = [0]                 # so lan phai thu lai (ghi vao bao cao: he thong co rot ket noi duoi tai khong)


def goi(token, phuong_thuc, duong, du_lieu=None):
    """giong giao dien: loi tam thoi (502 / 503 / 429 / dut ket noi) -> nghi roi gui lai, toi da 4 lan"""
    for lan in range(5):
        rq = urllib.request.Request(CONG + duong, method=phuong_thuc, data=json.dumps(du_lieu).encode() if du_lieu else None,
                                    headers={"Content-Type": "application/json", "Authorization": "Bearer " + token})
        try:
            with urllib.request.urlopen(rq, timeout=120) as r:
                return json.loads(r.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            if e.code not in (429, 502, 503) or lan == 4:
                # kem noi dung loi cua may chu (truoc chi thay "HTTP Error 400: Bad Request")
                raise RuntimeError("HTTP %d %s: %s" % (e.code, duong, e.read().decode("utf-8", "replace")[:300])) from None
        except (urllib.error.URLError, ConnectionError, TimeoutError):
            if lan == 4:
                raise
        THU_LAI[0] += 1
        time.sleep(0.5 * (lan + 1))


def chay_mot_chuoi(token, loai, muc, hat_giong):
    khung_jpeg = chuoi_camera(muc["duong"], hat_giong)
    phien = "danhgia-%s-%d-%d" % (loai, hat_giong, int(time.time() * 1000) % 10_000_000)
    t, ban_ghi = 0.0, []
    for i, b in enumerate(khung_jpeg):
        t0 = time.perf_counter()
        kq = goi(token, "POST", "/api/ai-thi-giac/camera/khung",
                 dict(phien=phien, loai=loai, t=round(t, 3), anh="data:image/jpeg;base64," + base64.b64encode(b).decode()))
        tre = time.perf_counter() - t0
        ban_ghi.append(dict(i=i, t=round(t, 3), tre=round(tre, 3), msMayChu=kq.get("ms"), khung=kq.get("khung") or {},
                            vuaChot=kq.get("vuaChot") or [],
                            chot=[dict(ma=o["ma"], loai=o["loai"], giaTri=o["giaTri"], tChot=o.get("tChot"))
                                  for o in kq.get("doiTuong") or [] if o.get("daChot")]))
        t += max(tre, NHIP_TOI_THIEU)
    try:
        goi(token, "DELETE", "/api/ai-thi-giac/camera/" + phien)
    except Exception:  # noqa: BLE001
        pass
    return dict(id=muc["id"], nhan=muc["nhan"], khung=ban_ghi)


def chay(tap, loai, so_chuoi=None, luong=3):
    ds = tap_bien_so(tap) if loai == "bien-so" else tap_container(tap)
    if so_chuoi:
        ds = random.Random(7).sample(ds, min(so_chuoi, len(ds)))
    token = dang_nhap()
    os.makedirs(RA, exist_ok=True)
    t0 = time.time()
    ket = [None] * len(ds)
    with concurrent.futures.ThreadPoolExecutor(luong) as ex:
        tuong_lai = {ex.submit(chay_mot_chuoi, token, loai, m, 1000 + i): i for i, m in enumerate(ds)}
        for k, f in enumerate(concurrent.futures.as_completed(tuong_lai)):
            i = tuong_lai[f]
            try:
                ket[i] = f.result()
            except Exception as e:  # noqa: BLE001  1 chuoi loi -> ghi lai, KHONG dung ca luot do (truoc: chet o chuoi 225/350)
                ket[i] = dict(id=ds[i]["id"], nhan=ds[i]["nhan"], khung=[], loi=str(e)[:400])
                print("  LOI chuoi %d (%s): %s" % (i, ds[i]["id"], str(e)[:300]), flush=True)
            if (k + 1) % 25 == 0:
                print("  %d/%d chuoi, %.0f s" % (k + 1, len(ds), time.time() - t0), flush=True)
    tep = os.path.join(RA, "%s_%s.json" % (tap, loai))
    json.dump(dict(tap=tap, loai=loai, soKhung=SO_KHUNG, chuoi=ket), open(tep, "w", encoding="utf-8"), ensure_ascii=False)
    print("xong %d chuoi trong %.0f s, thu lai %d lan -> %s" % (len(ket), time.time() - t0, THU_LAI[0], tep), flush=True)
    print(json.dumps(cham(ket, loai, tu_may_chu=True), ensure_ascii=False), flush=True)
    if loai == "container":
        r, bo = cham_iso([c for c in ket if c], loai, tu_may_chu=True)
        print("CHI NHAN DUNG ISO 6346 (bo %d nhan sai so kiem tra):" % bo, json.dumps(r, ensure_ascii=False), flush=True)


# ------------------------------------------------------------------ cham diem (tu ket qua may chu hoac phat lai)
def phat_lai(chuoi, loai, chot, gop=ctt.GOP_KY_TU, khung_gop=None):
    """chay lai PhienCamera tren ket qua doc TUNG KHUNG da ghi (khong goi mo hinh) voi tham so chot khac"""
    cu = ctt.KHUNG_GOP_TOI_THIEU
    if khung_gop is not None:
        ctt.KHUNG_GOP_TOI_THIEU = khung_gop
    try:
        p = ctt.PhienCamera(chot={loai: chot, ("container" if loai == "bien-so" else "bien-so"): chot}, gop_ky_tu=gop)
        ra = []
        for k in chuoi["khung"]:
            kh = k["khung"]
            kb = kc = None
            if loai == "bien-so":
                b = kh.get("bien")
                kb = dict(bienSo=b["giaTri"] if b and b.get("chac") else None,
                          bienSoDoan=b["giaTri"] if b and not b.get("chac") else None,
                          doTinCay=b.get("doTinCay") if b else None, hop=b.get("hop") if b else None) if b else {}
            else:
                c = kh.get("cont")
                kc = dict(soCont=c.get("giaTri"), doTinCay=c.get("doTinCay"),
                          vung=[dict(v, conf=1.0) for v in c.get("vung") or []]) if c else {}
            _, vua = p.them_khung(k["t"], kb, kc, ctt_nguong_cont())
            for d in p.ds[loai]:
                if d.ma in vua:
                    ra.append(dict(giaTri=d.chot[0], tChot=d.chot[1], i=k["i"]))
        return ra
    finally:
        ctt.KHUNG_GOP_TOI_THIEU = cu


def ctt_nguong_cont():
    import nhan_dien_video as ndv
    return ndv.NGUONG_CHAC_CONT


def nhan_da_ra(loai, id_, nhan):
    """nhan da ra cho bien so (ra_nhan_bien_so.py): ap moi bang sua (TEST / VAL / TRAIN) — tap camera VAL cu co ca bien
    thuoc tap huan luyen. Moi bang chi sua khi nhan goc KHOP ghi chep nen ap chung an toan. None = bien bi loai."""
    if loai != "bien-so":
        return nhan
    import ra_nhan_bien_so as rn
    for tap in ("test", "val2", "tr2"):
        moi = rn.nhan_sach(id_, nhan, tap)
        if moi is None or moi != nhan:
            return moi
    return nhan


def cham(ds, loai, tu_may_chu=False, chot=None, gop=ctt.GOP_KY_TU, khung_gop=None):
    """-> tong hop: dung / nham / khong chot, thoi gian chot, so sanh 1 khung"""
    ds = [dict(c, nhan=nhan_da_ra(loai, c["id"], c["nhan"])) for c in ds]
    so_loi = sum(1 for c in ds if c.get("loi"))
    ds = [c for c in ds if c["nhan"] and not c.get("loi")]   # chuoi may chu bao loi: dem rieng, khong tinh dung / nham
    dung = nham = khong = 0
    tg, khung_chot, nham_ds = [], [], []
    mot_khung = 0
    for c in ds:
        if tu_may_chu:
            chot_ds = []
            for k in c["khung"]:
                for o in k["chot"]:
                    if o["loai"] == loai and o["ma"] in k["vuaChot"]:
                        chot_ds.append(dict(giaTri=o["giaTri"], tChot=o["tChot"], i=k["i"]))
        else:
            chot_ds = phat_lai(c, loai, chot, gop, khung_gop)
        # 1 khung (khong gop): khung dau tien doc ra chuoi "chac" — nhu chup 1 anh
        for k in c["khung"]:
            v = (k["khung"].get("bien") or {}) if loai == "bien-so" else (k["khung"].get("cont") or {})
            if v.get("chac") and v.get("giaTri"):
                mot_khung += v["giaTri"] == c["nhan"]
                break
        if not chot_ds:
            khong += 1
            continue
        dau = chot_ds[0]
        if dau["giaTri"] == c["nhan"]:
            dung += 1
            tg.append(dau["tChot"])
            khung_chot.append(dau["i"] + 1)
        else:
            nham += 1
            nham_ds.append((c["id"], c["nhan"], dau["giaTri"], dau["i"] + 1))
    n = len(ds)
    return dict(n=n, dung=dung, ti_le_dung=round(100 * dung / n, 2), nham=nham, ti_le_nham=round(100 * nham / n, 2),
                khong_chot=khong, ti_le_khong_chot=round(100 * khong / n, 2),
                giay_chot_trung_vi=round(statistics.median(tg), 2) if tg else None,
                giay_chot_p90=round(sorted(tg)[int(0.9 * (len(tg) - 1))], 2) if tg else None,
                khung_chot_trung_vi=statistics.median(khung_chot) if khung_chot else None,
                mot_khung_dung=mot_khung, ti_le_mot_khung_dung=round(100 * mot_khung / n, 2), chuoi_loi=so_loi,
                vi_du_nham=nham_ds[:12])


def cham_iso(ds, loai, **kw):
    """Container: chi cham tren nhan DUNG so kiem tra ISO 6346 (nhan sai so kiem tra khong the la ma that — VAL 23/11:
    ca 9/9 ca 'nham' deu la nhan go sai, xem anh la ro). Quy tac dat truoc khi do TEST, ap nhu nhau cho moi tap.
    Tra (ket qua, so nhan bi loai)."""
    if loai != "container":
        return cham(ds, loai, **kw), 0
    hop = [c for c in ds if ctt.hop_le("container", c["nhan"])]
    return cham(hop, loai, **kw), len(ds) - len(hop)


def _doc(tap, loai):
    p = os.path.join(RA, "%s_%s.json" % (tap, loai))
    return json.load(open(p, encoding="utf-8"))["chuoi"] if os.path.exists(p) else None


def chinh():
    """luoi tham so chot tren VAL: uu tien it nham, roi nhieu dung, roi nhanh"""
    for loai in ("bien-so", "container"):
        ds = _doc("val", loai)
        if not ds:
            continue
        bang = []
        for dong_y, ty_le, chac, gop, kg in itertools.product((1, 2, 3), (0.5, 0.6, 0.7), (0, 1, 2), (False, True), (3, 4)):
            if not gop and kg == 4:
                continue
            ch = dict(dong_y=dong_y, ty_le=ty_le, chac=chac)
            r = cham(ds, loai, chot=ch, gop=gop, khung_gop=kg)
            bang.append((ch, gop, kg, r))
        bang.sort(key=lambda x: (x[3]["nham"], -x[3]["dung"], x[3]["giay_chot_trung_vi"] or 99))
        print("=====", loai, "VAL", len(ds), "chuoi")
        for ch, gop, kg, r in bang[:12]:
            print("  %s gop=%s(%d) | dung %d (%.1f%%) nham %d khong chot %d | %.2f s (p90 %.2f) | 1 khung %.1f%%" % (
                ch, gop, kg, r["dung"], r["ti_le_dung"], r["nham"], r["khong_chot"], r["giay_chot_trung_vi"] or -1,
                r["giay_chot_p90"] or -1, r["ti_le_mot_khung_dung"]))


def bao_cao():
    ra = {}
    for tap in ("val", "test"):
        for loai in ("bien-so", "container"):
            ds = _doc(tap, loai)
            if ds:
                ra["%s %s" % (tap, loai)] = dict(may_chu=cham(ds, loai, tu_may_chu=True),
                                                  phat_lai=cham(ds, loai, chot=ctt.CHOT[loai]))
                r = ra["%s %s" % (tap, loai)]["may_chu"]
                print("%-14s %d chuoi | dung %.2f%% nham %.2f%% khong chot %.2f%% | chot sau %.2f s (p90 %.2f), khung thu %s | "
                      "1 khung: %.2f%%" % (tap + " " + loai, r["n"], r["ti_le_dung"], r["ti_le_nham"], r["ti_le_khong_chot"],
                                           r["giay_chot_trung_vi"] or -1, r["giay_chot_p90"] or -1, r["khung_chot_trung_vi"],
                                           r["ti_le_mot_khung_dung"]))
                if r["vi_du_nham"]:
                    print("    nham:", r["vi_du_nham"][:8])
    json.dump(ra, open(os.path.join(RA, "bao_cao.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    a = sys.argv[1:]
    if a and a[0] == "chay":
        chay(a[1], a[2], int(a[3]) if len(a) > 3 else None)
    elif a and a[0] == "chinh":
        chinh()
    elif a and a[0] == "bao_cao":
        bao_cao()
    elif a and a[0] == "mau":
        # luu vai khung gia lap de xem bang mat: python danh_gia_camera.py mau <duong anh>
        os.makedirs(RA, exist_ok=True)
        for i, b in enumerate(chuoi_camera(a[1], 1)):
            open(os.path.join(RA, "mau_%02d.jpg" % i), "wb").write(b)
        print("da luu", RA)
    else:
        print(__doc__)
