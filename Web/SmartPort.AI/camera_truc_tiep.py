# -*- coding: utf-8 -*-
"""
CAMERA TRUC TIEP (23/11/2026) — doc bien so xe + ma container tu LUONG KHUNG cua camera (webcam / camera dien thoai /
camera IP qua trinh duyet). Giao dien gui lien tuc 3-5 khung/giay toi POST /api/ai-thi-giac/camera/khung; may chu giu
1 PHIEN cho moi camera va chot ket qua khi du chung cu, thuong trong 1-2 giay.

Khac video tai len (nhan_dien_video.py: xu ly xong ca tep roi moi bao): o day ket qua CHOT NGAY khi du dieu kien, roi
khoa lai — cong / nguoi gac khong phai cho xe di khoi khung hinh.

Moi khung chay dung 2 bo doc anh cua dich_vu_ai (bien so: YOLO26 + RF-DETR + bo phan loai ky tu, giai ma theo mau bien
VN; container: YOLO26 tim vung ma + CRNN + rang buoc ISO 6346). Lop nay chi lo phan THOI GIAN:
  1. GOM THEO DOI TUONG: ket qua cac khung gan nhau cua cung 1 xe / 1 container (chuoi sai khac <= 2 ky tu hoac khung
     bien trung vi tri) gom thanh 1 doi tuong (dung lai ndv.sai_khac, ndv.iou).
  2. GOP CHUNG CU: moi khung bo 1 phieu trong so = do tin cay; ngoai phieu theo CHUOI con gop THEO TUNG KY TU giua cac
     khung cung khuon (cung do dai, cung vi tri chu / so): khung A doc sai ky tu 3, khung B sai ky tu 7 -> chuoi gop van
     dung du khong khung nao dung het. Chuoi gop chi dung khi hop le (mau bien VN / so kiem tra ISO 6346).
  3. CHOT: doi tuong duoc chot khi chuoi thang co >= dong_y khung dong y, chiem >= ty_le tong trong so va co >= chac
     khung doc "chac chan" (bien qua nguong tin cay / ma dung ISO du tin cay). Da chot thi gia tri KHOA (giao dien khong
     nhay chu); khung ve sau van ghi lai de doi chieu.
Tham so chot chon tren chuoi camera gia lap tu tap VAL, do 1 lan tren TEST — xem danh_gia_camera.py.
Lop nay khong goi mo hinh, khong dung GPU -> danh_gia_camera.py phat lai duoc ket qua tung khung voi tham so khac.
"""
import re

import nhan_dien_video as ndv

# Tham so chot — chon tren tap VAL bang danh_gia_camera.py (xem ghi chu o cuoi tep do)
# Luat "dong thuan manh" (dong_thuan / ty_le_dong_thuan / tc_dong_thuan, xem DoiTuongCamera.danh_gia) da thu 01/12/2026
# va KHONG BAT: khung "doan" (chua vuot nguong tin cay) trong du lieu camera ghi lai dung rat it — bien so tc 0,83-0,86
# chi dung ~75%, duoi 0,7 dung 0-30%; container doan du so kiem tra ISO hop le chi dung ~58%. Anh DUNG YEN truoc camera
# (bien tren man hinh dien thoai) cho cac khung gan nhu y het nen "N khung dong y" chi la 1 lan doc lap lai -> thu that:
# bien 59D231916 lam mo bi chot nham 59P231916 (tin cay 0,15). Thay vao do giao dien hien ngay chuoi dang doc + do tin cay
# va cho nguoi truc bam "Xac nhan" khi nhin thay khop (LapHoSoCamera.jsx); tu chot van chi khi co khung chac chan.
CHOT = {
    "bien-so": dict(dong_y=2, ty_le=0.6, chac=1),
    "container": dict(dong_y=2, ty_le=0.6, chac=1),
}
GOP_KY_TU = True                 # gop phieu theo tung ky tu giua cac khung cung khuon
KHUNG_GOP_TOI_THIEU = 3          # so khung cung khuon toi thieu truoc khi dung chuoi gop
KHOANG_NOI = dict(ndv.KHOANG_NOI)  # giay mat dau -> doi tuong moi (bien 2,5 s; container 4 s)
GIU_DOI_TUONG = 12               # so doi tuong gan nhat giu trong phien (lich su hien tren giao dien)
_BIEN_VN = re.compile(r"\d{2}[A-Z][A-Z0-9]?\d{3,6}")


def khuon(chuoi):
    """'59M121704' -> 'DDLDDDDDD' (chu / so theo vi tri)"""
    return "".join("D" if c.isdigit() else "L" for c in chuoi)


def hop_le(loai, chuoi):
    if not chuoi:
        return False
    if loai == "bien-so":
        return bool(_BIEN_VN.fullmatch(chuoi))
    return len(chuoi) == 11 and chuoi[:4].isalpha() and chuoi[4:].isdigit() and _dung_6346(chuoi)


def _dung_6346(ma):
    v, bang = 10, {}
    for ch in "ABCDEFGHIJKLMNOPQRSTUVWXYZ":
        if v % 11 == 0:
            v += 1
        bang[ch] = v
        v += 1
    tong = sum((int(c) if c.isdigit() else bang[c]) * (2 ** i) for i, c in enumerate(ma[:10]))
    return tong % 11 % 10 == int(ma[10])


class DoiTuongCamera:
    """1 xe (bien so) hoac 1 container xuat hien lien tuc truoc camera"""

    def __init__(self, ma, loai, t):
        self.ma, self.loai = ma, loai
        self.t_dau = self.t_cuoi = t
        self.phieu = {}               # chuoi -> [tong trong so, so khung, so khung chac]
        self.hop_cuoi = None
        self.chot = None              # (gia tri, t luc chot, so khung luc chot, cach) — khoa sau khi chot
        self.so_khung = 0

    def them(self, t, chuoi, tc, chac, hop):
        p = self.phieu.setdefault(chuoi, [0.0, 0, 0])
        p[0] += max(float(tc), 0.01)
        p[1] += 1
        p[2] += int(bool(chac))
        self.so_khung += 1
        self.t_cuoi = t
        if hop is not None:
            self.hop_cuoi = hop

    def thang(self):
        return max(self.phieu, key=lambda c: (self.phieu[c][0], self.phieu[c][1]))

    def gop_ky_tu(self):
        """chuoi gop theo tung vi tri giua cac chuoi cung khuon voi chuoi thang (trong so = tong do tin cay).
        Tra (chuoi gop, trong so cac chuoi cung khuon) hoac (None, 0) khi khong hop le / trung chuoi thang."""
        c = self.thang()
        k = khuon(c)
        cung = [(s, p) for s, p in self.phieu.items() if len(s) == len(c) and khuon(s) == k]
        # can >= 2 chuoi khac nhau VA >= KHUNG_GOP_TOI_THIEU khung: 2 khung moi khung sai 1 cho -> gop = tung dong xu
        if len(cung) < 2 or sum(p[1] for _, p in cung) < KHUNG_GOP_TOI_THIEU:
            return None, 0.0
        gop = []
        for i in range(len(c)):
            diem = {}
            for s, p in cung:
                diem[s[i]] = diem.get(s[i], 0.0) + p[0]
            gop.append(max(diem, key=lambda ky: diem[ky]))
        g = "".join(gop)
        if g == c or not hop_le(self.loai, g):
            return None, 0.0
        return g, sum(p[0] for _, p in cung)

    def danh_gia(self, ch, gop_ky_tu=GOP_KY_TU):
        """(gia tri de xuat, du dieu kien chot?, chi so) theo tham so chot ch"""
        c = self.thang()
        tong = sum(p[0] for p in self.phieu.values())
        w, n, chac = self.phieu[c]
        cach = "phieu"
        if gop_ky_tu:
            g, w_cung = self.gop_ky_tu()
            if g is not None:
                # chuoi gop: dong y = so khung cung khuon (moi khung gop it nhat 1 ky tu vao), chac = khung chac cung khuon
                cung = [p for s, p in self.phieu.items() if len(s) == len(c) and khuon(s) == khuon(c)]
                c, w, n, chac, cach = g, w_cung, sum(p[1] for p in cung), sum(p[2] for p in cung), "gop-ky-tu"
        ty = w / tong if tong > 0 else 0.0
        du = n >= ch["dong_y"] and ty >= ch["ty_le"] and chac >= ch["chac"] and hop_le(self.loai, c)
        if not du and ch.get("dong_thuan"):
            # DONG THUAN MANH (01/12/2026): chua khung nao vuot nguong tin cay (bien tren man hinh dien thoai, loa, o xa...)
            # nhung >= dong_thuan khung doc ra DUNG CUNG 1 CHUOI hop le, chiem >= ty_le_dong_thuan tong phieu -> chot.
            # Chi dung chuoi thang NGUYEN VAN (khong dung chuoi gop ky tu). Do tren VAL / TEST: xem danh_gia_camera.py.
            c0 = self.thang()
            w0, n0, chac0 = self.phieu[c0]
            # + do tin cay TRUNG BINH cua cac khung do >= tc_dong_thuan: anh DUNG YEN truoc camera (bien tren man hinh dien
            # thoai) cho cac khung gan nhu y het -> "4 khung dong y" chi la 1 lan doc lap lai; doc mo (vd 59P thay 59D,
            # tin cay 0,15) khong duoc chot nham (do 01/12/2026)
            if (n0 >= ch["dong_thuan"] and tong > 0 and w0 / tong >= ch["ty_le_dong_thuan"]
                    and w0 / n0 >= ch.get("tc_dong_thuan", 0.0) and hop_le(self.loai, c0)):
                c, n, chac, ty, du, cach = c0, n0, chac0, w0 / tong, True, "dong-thuan"
        return c, du, dict(soKhungDongY=n, tyLePhieu=round(ty, 3), soKhungChac=chac, cach=cach)

    def cap_nhat_chot(self, t, ch, gop_ky_tu=GOP_KY_TU):
        if self.chot is not None:
            return False
        c, du, cs = self.danh_gia(ch, gop_ky_tu)
        if du:
            self.chot = (c, t, self.so_khung, cs["cach"])
            return True
        return False

    def ket_qua(self, t_hien_tai, ch):
        c, _, cs = self.danh_gia(ch)
        ra = dict(ma=self.ma, loai=self.loai, giaTri=self.chot[0] if self.chot else c, daChot=self.chot is not None,
                  dangThay=t_hien_tai - self.t_cuoi <= 1.0, soKhung=self.so_khung,
                  batDau=round(self.t_dau, 2), ketThuc=round(self.t_cuoi, 2), **cs,
                  phieu=[dict(giaTri=k, soKhung=v[1], trongSo=round(v[0], 3))
                         for k, v in sorted(self.phieu.items(), key=lambda kv: -kv[1][0])[:3]])
        if self.chot:
            ra.update(giayDenKhiChot=round(self.chot[1] - self.t_dau, 2), khungDenKhiChot=self.chot[2], cachChot=self.chot[3],
                      tChot=round(self.chot[1], 2))
            if c != self.chot[0]:
                ra["sauChotDocKhac"] = c          # chi de doi chieu: chung cu ve sau nghieng ve chuoi khac
        return ra


class PhienCamera:
    """trang thai 1 camera: 2 bo gom (bien so, container) + bo dem khung"""

    def __init__(self, chot=None, gop_ky_tu=GOP_KY_TU):
        self.chot = chot or CHOT
        self.gop_ky_tu = gop_ky_tu
        self.ds = {"bien-so": [], "container": []}
        self.dem = {"bien-so": 0, "container": 0}
        self.so_khung = 0
        self.t_cuoi = None

    def _gom(self, loai, t, chuoi, tc, chac, hop):
        ung_vien = []
        for d in self.ds[loai]:
            if t - d.t_cuoi > KHOANG_NOI[loai]:
                continue
            k = min(ndv.sai_khac(chuoi, c) for c in d.phieu)
            cung_cho = hop is not None and d.hop_cuoi is not None and ndv.iou(hop, d.hop_cuoi) >= 0.3
            if k <= 2 or cung_cho:
                ung_vien.append((k, -d.t_cuoi, d))
        if ung_vien:
            d = min(ung_vien, key=lambda x: (x[0], x[1]))[2]
        else:
            self.dem[loai] += 1
            d = DoiTuongCamera(("B" if loai == "bien-so" else "C") + str(self.dem[loai]), loai, t)
            self.ds[loai].append(d)
            del self.ds[loai][:-GIU_DOI_TUONG]
        d.them(t, chuoi, tc, chac, hop)
        return d

    def them_khung(self, t, kb, kc, nguong_chac_cont):
        """kb / kc: ket qua bo doc anh bien so / container cua khung (None neu khong doc loai do).
        Tra (ban ghi khung, danh sach doi tuong vua chot trong khung nay)."""
        self.so_khung += 1
        self.t_cuoi = t
        khung, vua_chot = {}, []
        if kb is not None:
            chuoi = kb.get("bienSo") or kb.get("bienSoDoan")
            chac = bool(kb.get("bienSo"))
            if kb.get("hop"):
                khung["bien"] = dict(hop=kb["hop"], giaTri=chuoi, chac=chac, doTinCay=kb.get("doTinCay"))
            if chuoi:
                d = self._gom("bien-so", t, chuoi, kb.get("doTinCay") or 0.0, chac, kb.get("hop"))
                if d.cap_nhat_chot(t, self.chot["bien-so"], self.gop_ky_tu):
                    vua_chot.append(d.ma)
        if kc is not None:
            vung = [v for v in (kc.get("vung") or []) if v.get("conf") is not None]
            tc = float(kc.get("doTinCay") or 0.0)
            chac = bool(kc.get("soCont")) and tc >= nguong_chac_cont
            if vung:
                khung["cont"] = dict(vung=[dict(lop=v["lop"], hop=v["hop"]) for v in vung], giaTri=kc.get("soCont"),
                                     chac=chac, doTinCay=kc.get("doTinCay"))
            if kc.get("soCont") and vung:
                hop = [min(v["hop"][0] for v in vung), min(v["hop"][1] for v in vung),
                       max(v["hop"][2] for v in vung), max(v["hop"][3] for v in vung)]
                d = self._gom("container", t, kc["soCont"], tc, chac, hop)
                if d.cap_nhat_chot(t, self.chot["container"], self.gop_ky_tu):
                    vua_chot.append(d.ma)
        return khung, vua_chot

    def doi_tuong(self, t):
        """doi tuong dang theo doi + da chot (moi nhat truoc). Bo doi tuong chua chot chi thay 1 khung da qua lau (nhieu)."""
        ra = []
        for loai in ("bien-so", "container"):
            for d in self.ds[loai]:
                if d.chot is None and d.so_khung < 2 and t - d.t_cuoi > 1.0:
                    continue
                ra.append(d.ket_qua(t, self.chot[loai]))
        return sorted(ra, key=lambda r: (not r["dangThay"], -r["ketThuc"]))
