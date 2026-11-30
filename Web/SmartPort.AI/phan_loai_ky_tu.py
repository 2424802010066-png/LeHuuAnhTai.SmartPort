# -*- coding: utf-8 -*-
"""
BO PHAN LOAI KY TU BIEN SO — CHUNG CU THU 3 cho bo doc bien so (22/11/2026).
Bo doc cu (cai_tien_bien_so.py) gop khung ky tu cua YOLO26 + RF-DETR roi quy hoach dong theo mau bien VN: TEST 91,2%,
2/3 so loi la NHAM 1 KY TU (5-9, 3-9, 8-4, H-M...) va thua khung (oc vit, vien bien). Ca hai mo hinh do deu phan lop ky tu
tren anh bien thu ve 320 px. Tep nay them mot mang CNN nho CHI lam 1 viec: nhin rieng TUNG O ky tu (cat tu anh bien goc,
phong len 48x32) va tra phan bo 36 ky tu + 1 lop NEN (khong phai ky tu). Ket qua duoc GOP vao quy hoach dong:
    q'(c)  ~ q(c) x r(c)^g_pl                      (r = phan bo ky tu cua bo phan loai)
    logit p_co' = logit p_co + b_nen x log((1 - r_nen) / r_nen)
g_pl, b_nen chinh tren tap VAL; TEST do 1 lan.

Du lieu hoc: o ky tu cua tap TRAIN (nhan khung co san cua bo du lieu bien so) + cac VI TRI ma YOLO26 / RF-DETR gom duoc
tren TRAIN (trung nhan -> ky tu, khong trung nhan nao -> NEN) + khung ngau nhien khong phai ky tu.

BAN 23/11/2026 — RA NHAN + GIAI MA v2 (xem ra_nhan_bien_so.py):
  - Bo du lieu goc co nhan sai: ~4% bien cua TEST sai ro rang (thieu so, nham so), va chu cai seri M bi gan thanh H,
    N thanh M ngay trong TRAIN -> ca 2 bo tim ky tu lan bo phan loai deu hoc lech "M -> H". Sua nhan (doc_nhan dung ban
    sua) roi huan luyen lai bo phan loai: do chinh xac ky tu VAL 99,14 -> 99,55%; chu H/M/N tren kiem dinh sach 15/20 -> 20/20.
  - Giai ma (cai_tien_bien_so.py): san cho mau hiem (bien 2 chu cai "LD" cua TRAIN 0/5 -> 5/5), chia dong theo ky tu chac
    (het loi tron 2 dong thanh 1 tren khung camera), them dinh dang bien vuong o to.
  - So lieu: moi lan bao deu kem CA HAI: tren nhan goc va tren nhan da ra.

Chay:  python phan_loai_ky_tu.py chuan_bi     # cat o ky tu TRAIN/VAL + bo dem VAL/TEST (anh bien da cat + khung)
       python phan_loai_ky_tu.py chuan_bi_e2e # them o ky tu cat tu KHUNG CAMERA cua tap huan luyen + val2 + tr2
       python phan_loai_ky_tu.py train        # huan luyen (~12 phut tren GPU)
       python phan_loai_ky_tu.py chinh        # bang so sanh cac cau hinh tren du lieu PHAT TRIEN (khong phai TEST)
       python phan_loai_ky_tu.py test         # do TEST 1 lan voi CAU_HINH_CHOT (hoac: test '<json cau hinh>')
"""
import csv
import itertools
import json
import math
import os
import pickle
import random
import sys
import time

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F
from PIL import Image

import cai_tien_bien_so as ct
import danh_gia_bien_so as dg
import ra_nhan_bien_so as rn

GOC = os.path.dirname(os.path.abspath(__file__))
RA = os.path.join(GOC, "runs", "phan_loai_kytu")
TEP_MO_HINH = os.path.join(RA, "tot_nhat.pt")
TEP_MAU = os.path.join(RA, "o_ky_tu.pkl")
TEP_BO_DEM = os.path.join(RA, "bo_dem_bien_so.pkl")
TEP_CAU_HINH = os.path.join(RA, "cau_hinh_bien_so.json")     # cau hinh + nguong da chot (dich_vu_ai.py doc luc khoi dong)
KT = dg.KT
NEN = len(KT)                      # lop 36 = nen (khong phai ky tu)
SO_LOP = NEN + 1
THIET_BI = "cuda" if torch.cuda.is_available() else "cpu"
CAO_LUU, RONG_LUU = 64, 44         # o luu kem ngu canh (khung no 35% moi phia)
NO_LUU = 0.35
CAO, RONG = 48, 32                 # dau vao mang (khung no 15% moi phia)
NO_VAO = 0.15
TI_LE_GIUA = (1 + 2 * NO_VAO) / (1 + 2 * NO_LUU)


# ------------------------------------------------------------------ cat o
def cat_o(img, hop, no=NO_LUU):
    """img PIL, hop (x1,y1,x2,y2) -> mang uint8 CAO_LUU x RONG_LUU x 3 (khung no `no` moi phia, dem bien bang lap mep)"""
    x1, y1, x2, y2 = [float(v) for v in hop[:4]]
    w, h = max(1.0, x2 - x1), max(1.0, y2 - y1)
    a = np.asarray(img)
    X1, Y1, X2, Y2 = x1 - no * w, y1 - no * h, x2 + no * w, y2 + no * h
    xs = np.clip(np.linspace(X1, X2, RONG_LUU), 0, a.shape[1] - 1)
    ys = np.clip(np.linspace(Y1, Y2, CAO_LUU), 0, a.shape[0] - 1)
    x0, y0 = np.floor(xs).astype(int), np.floor(ys).astype(int)
    xb, yb = np.minimum(x0 + 1, a.shape[1] - 1), np.minimum(y0 + 1, a.shape[0] - 1)
    fx, fy = (xs - x0)[None, :, None], (ys - y0)[:, None, None]
    a = a.astype(np.float32)
    tren = a[y0][:, x0] * (1 - fx) + a[y0][:, xb] * fx
    duoi = a[yb][:, x0] * (1 - fx) + a[yb][:, xb] * fx
    return np.clip(tren * (1 - fy) + duoi * fy + 0.5, 0, 255).astype(np.uint8)


def doc_nhan(duong_anh, kich_thuoc):
    """nhan YOLO canh anh -> mang N x 5 (x1,y1,x2,y2,lop) pixel"""
    tep = os.path.splitext(duong_anh)[0] + ".txt"
    W, H = kich_thuoc
    ra = []
    if os.path.exists(tep):
        for d in open(tep, encoding="utf-8").read().split("\n"):
            p = d.split()
            if len(p) == 5 and int(p[0]) < NEN:
                cx, cy, w, h = [float(v) for v in p[1:]]
                ra.append([(cx - w / 2) * W, (cy - h / 2) * H, (cx + w / 2) * W, (cy + h / 2) * H, int(p[0])])
    # nhan da ra (23/11/2026): bo du lieu goc gan nham M->H, N->M o mot so bien — xem ra_nhan_bien_so.py
    return rn.sua_khung_ky_tu(duong_anh, np.array(ra, dtype=float).reshape(-1, 5))[0]


def _iou_max(hop, nhan):
    if not len(nhan):
        return 0.0, -1
    v = [dg.iou(hop, n) for n in nhan]
    k = int(np.argmax(v))
    return float(v[k]), k


def _tai_bo_tim_ky_tu():
    return dg.PhatHien("yolo_kytu", imgsz=320, nguong=0.05), dg.PhatHien("rfdetr_kytu", imgsz=320, nguong=0.05)


def chuan_bi():
    os.makedirs(RA, exist_ok=True)
    random.seed(7)
    ky_y, ky_r = _tai_bo_tim_ky_tu()
    mau, bo_dem = {}, {}
    for tap in ("train", "val"):
        o, lop, nguon = [], [], []
        ds = [a for a in open(os.path.join(dg.DL, "ky_tu", "yolo", tap + ".txt"), encoding="utf-8").read().split("\n") if a]
        t0 = time.time()
        for duong in ds:
            img = Image.open(duong).convert("RGB")
            nhan = doc_nhan(duong, img.size)
            if not len(nhan):
                continue
            dets = [ky_y(img), ky_r(img)]
            if tap == "train":
                bo_dem[("train", "cat", os.path.basename(duong))] = dict(duong=duong, dets=dets)
            for n in nhan:                                        # khung nhan
                o.append(cat_o(img, n)); lop.append(int(n[4])); nguon.append(0)
            for v in ct.vi_tri(dets, CO_SO):                      # VI TRI sau khi gom khung 2 mo hinh = dung thu bo
                i, k = _iou_max(v["hop"], nhan)                   # phan loai se nhin thay luc chay that
                if i >= 0.55:
                    o.append(cat_o(img, v["hop"])); lop.append(int(nhan[k][4])); nguon.append(1)
                elif i < 0.3:
                    o.append(cat_o(img, v["hop"])); lop.append(NEN); nguon.append(2)
            wn, hn = np.median(nhan[:, 2] - nhan[:, 0]), np.median(nhan[:, 3] - nhan[:, 1])
            them = 0
            for _ in range(40):                                   # khung ngau nhien khong phai ky tu
                if them >= 3:
                    break
                w, h = wn * random.uniform(0.6, 1.4), hn * random.uniform(0.6, 1.3)
                x, y = random.uniform(-0.3 * w, img.width - 0.7 * w), random.uniform(-0.3 * h, img.height - 0.7 * h)
                hop = (x, y, x + w, y + h)
                if _iou_max(hop, nhan)[0] < 0.3:
                    o.append(cat_o(img, hop)); lop.append(NEN); nguon.append(3)
                    them += 1
        mau[tap] = dict(o=np.stack(o), lop=np.array(lop), nguon=np.array(nguon))
        print(tap, len(ds), "anh ->", len(lop), "o | nen", int((np.array(lop) == NEN).sum()), "| %.0fs" % (time.time() - t0),
              flush=True)
    pickle.dump(mau, open(TEP_MAU, "wb"))

    # bo dem VAL / TEST: anh bien DA CAT + khung 2 mo hinh (giong cai_tien_bien_so.chuan_bi nhung giu ca anh)
    bien = dg.PhatHien("yolo_bien", imgsz=640, nguong=0.25)
    for tap in ("val", "test"):
        for che_do in ("cat", "e2e"):
            t0 = time.time()
            ds = dg.lay_tap(che_do, tap)
            for d in ds:
                img = Image.open(d["duong"]).convert("RGB")
                if che_do == "e2e":
                    hb = bien(img)
                    if not len(hb):
                        bo_dem[(tap, che_do, d["id"])] = dict(d=d, dets=None, anh=None)
                        continue
                    img = dg.cat_bien(img, hb[np.argmax(hb[:, 4])], 0.1)
                bo_dem[(tap, che_do, d["id"])] = dict(d=d, dets=[ky_y(img), ky_r(img)], anh=np.asarray(img))
            print(tap, che_do, len(ds), "anh %.0fs" % (time.time() - t0), flush=True)
    pickle.dump(bo_dem, open(TEP_BO_DEM, "wb"))


def _goc_khung(ten):
    return dg.goc_khung(os.path.basename(ten))


def _doc_ds(tep):
    return [a for a in open(tep, encoding="utf-8").read().split("\n") if a]


def chuan_bi_e2e():
    """Du lieu DUNG MIEN anh camera (22/11/2026): bo phan loai hoc tren anh bien cat san (to, net) doan sai chu cai tren
    bien that chi rong 40-110 px. Lay khung camera cua tap huan luyen bo tim bien -> tim bien -> cat -> 2 mo hinh ky tu ->
    GAN NHAN BANG CHUOI DA BIET cua bien do (so vi tri chac chan o moi dong phai dung bang so ky tu cua nhan).
    Tach bach du lieu: bo moi khung co anh cat nam trong tap VAL / TEST cua bo anh cat (khung TEST camera von nam o
    danh sach rieng). Khung co anh cat thuoc VAL -> tap 'val2' (kiem dinh SACH cho mien camera: khong mo hinh ky tu nao
    da thay bien do)."""
    nhan = [x for x in csv.DictReader(open(os.path.join(dg.NGUON, "nhan_bien_so.csv"), encoding="utf-8")) if x["dang_VN"] == "True"]
    theo_goc = {}
    for x in nhan:
        theo_goc.setdefault(dg.goc_khung(x["file"]), set()).add((x["bien_so"], x["so_dong"]))
    goc_val = {_goc_khung(a) for a in _doc_ds(os.path.join(dg.DL, "ky_tu", "yolo", "val.txt"))}
    goc_test = {_goc_khung(a) for a in _doc_ds(os.path.join(dg.DL, "ky_tu", "yolo", "test.txt"))}
    khung = _doc_ds(os.path.join(dg.DL, "bien_det", "yolo", "train.txt")) + _doc_ds(os.path.join(dg.DL, "bien_det", "yolo", "val.txt"))
    test_e2e = {d["id"] for d in dg.lay_tap("e2e", "test")}
    ky_y, ky_r = _tai_bo_tim_ky_tu()
    bien = dg.PhatHien("yolo_bien", imgsz=640, nguong=0.25)
    bo_dem = pickle.load(open(TEP_BO_DEM, "rb"))
    bo_dem = {k: v for k, v in bo_dem.items() if k[0] not in ("val2", "tr2")}
    o, lop = [], []
    dem = dict(train=0, train_khop=0, val2=0, bo=0)
    t0 = time.time()
    for duong in khung:
        ten = os.path.basename(duong)
        v = theo_goc.get(ten)
        if not v or len(v) != 1 or ten in test_e2e or ten in goc_test:
            dem["bo"] += 1
            continue
        bs, so_dong = next(iter(v))
        img = Image.open(duong).convert("RGB")
        hb = bien(img)
        la_val = ten in goc_val
        d = dict(id=ten, duong=duong, nhan=bs, nhom="oto_1_dong" if so_dong == "1" else "xe_may_2_dong")
        if not len(hb):
            if la_val:
                bo_dem[("val2", "e2e", ten)] = dict(d=d, dets=None, anh=None)
                dem["val2"] += 1
            continue
        cat = dg.cat_bien(img, hb[np.argmax(hb[:, 4])], 0.1)
        dets = [ky_y(cat), ky_r(cat)]
        if la_val:
            bo_dem[("val2", "e2e", ten)] = dict(d=d, dets=dets, anh=np.asarray(cat))
            dem["val2"] += 1
            continue
        dem["train"] += 1
        # "tr2" = khung camera cua bien thuoc tap huan luyen: bo tim ky tu CHUA thay anh camera nay (chi thay anh cat san)
        # -> dung de xem loi GIAI MA tren mien camera (tron dong, roi ky tu); KHONG phai kiem dinh sach cho bo phan loai
        bo_dem[("tr2", "e2e", ten)] = dict(d=d, dets=dets, anh=np.asarray(cat))
        bs = rn.nhan_sach(ten, bs, "tr2")                         # nhan da ra (M/H/N...) cho o ky tu huan luyen
        bo_vi_tri = rn.BO_KY_TU_TRAIN[ten][1] if ten in rn.BO_KY_TU_TRAIN and rn.BO_KY_TU_TRAIN[ten][0] == bs else -1
        vt = ct.vi_tri(dets, CO_SO)
        dong = ct.chia_dong(vt)
        can = [bs[:4], bs[4:]] if so_dong == "2" else [bs]
        if len(dong) != len(can):
            continue
        chac = [[x for x in dg_ if x["p_co"] >= 0.5] for dg_ in dong]
        if any(len(c) != len(s) for c, s in zip(chac, can)):
            continue                                              # so khung chac chan khac so ky tu -> khong gan nhan duoc
        dem["train_khop"] += 1
        giu = [x for c in chac for x in c]
        for i, (x, ky) in enumerate(zip(giu, "".join(can))):
            if i != bo_vi_tri:                                    # chu cai khong chac la gi -> khong dua vao huan luyen
                o.append(cat_o(cat, x["hop"])); lop.append(KT.index(ky))
        for x in vt:                                              # khung thua (p_co thap), khong de len ky tu nao -> NEN
            if x["p_co"] < 0.5 and all(dg.iou(x["hop"], g["hop"]) < 0.1 for g in giu):
                o.append(cat_o(cat, x["hop"])); lop.append(NEN)
    mau = pickle.load(open(TEP_MAU, "rb"))
    mau["train_e2e"] = dict(o=np.stack(o), lop=np.array(lop))
    pickle.dump(mau, open(TEP_MAU, "wb"))
    pickle.dump(bo_dem, open(TEP_BO_DEM, "wb"))
    print("khung camera:", dem, "-> o ky tu mien camera:", len(lop), "| nen", int((np.array(lop) == NEN).sum()),
          "| %.0fs" % (time.time() - t0), flush=True)


# ------------------------------------------------------------------ mo hinh
def _khoi(vao, ra):
    return nn.Sequential(nn.Conv2d(vao, ra, 3, 1, 1, bias=False), nn.BatchNorm2d(ra), nn.SiLU(),
                         nn.Conv2d(ra, ra, 3, 1, 1, bias=False), nn.BatchNorm2d(ra), nn.SiLU())


class PhanLoai(nn.Module):
    def __init__(self, so_lop=SO_LOP):
        super().__init__()
        self.cnn = nn.Sequential(_khoi(3, 48), nn.MaxPool2d(2),          # 24 x 16
                                 _khoi(48, 96), nn.MaxPool2d(2),         # 12 x 8
                                 _khoi(96, 160), nn.MaxPool2d(2),        # 6 x 4
                                 _khoi(160, 224))
        self.fc = nn.Sequential(nn.Dropout(0.25), nn.Linear(224, so_lop))

    def forward(self, x):
        return self.fc(self.cnn(x).mean((2, 3)))


def _bien_doi(x, tang_cuong):
    """x: B x 3 x CAO_LUU x RONG_LUU (0..1) -> B x 3 x CAO x RONG da chuan hoa; tang_cuong: xe dich / co gian / xoay / sang."""
    B = x.shape[0]
    dev = x.device
    if tang_cuong:
        s = TI_LE_GIUA * torch.empty(B, 2, device=dev).uniform_(0.88, 1.14)
        t = torch.empty(B, 2, device=dev).uniform_(-0.07, 0.07)
        goc = torch.empty(B, device=dev).uniform_(-0.12, 0.12)
    else:
        s = torch.full((B, 2), TI_LE_GIUA, device=dev)
        t = torch.zeros(B, 2, device=dev)
        goc = torch.zeros(B, device=dev)
    c, sn = torch.cos(goc), torch.sin(goc)
    theta = torch.stack([torch.stack([s[:, 0] * c, -s[:, 1] * sn, t[:, 0]], 1),
                         torch.stack([s[:, 0] * sn, s[:, 1] * c, t[:, 1]], 1)], 1)
    luoi = F.affine_grid(theta, (B, 3, CAO, RONG), align_corners=False)
    y = F.grid_sample(x, luoi, mode="bilinear", padding_mode="border", align_corners=False)
    if tang_cuong:
        k = torch.rand(B, device=dev)
        # gia lap bien that rat nho (ca bien chi rong 40-110 px): thu nho con 1/2, 1/3, 1/4 roi phong lai
        for lo, hi, ti_le in ((0.40, 0.65, 0.5), (0.65, 0.85, 0.34), (0.85, 1.0, 0.25)):
            chon = (k >= lo) & (k < hi)
            if chon.any():
                nho = F.interpolate(y[chon], scale_factor=ti_le, mode="bilinear", align_corners=False, antialias=True)
                y[chon] = F.interpolate(nho, size=(CAO, RONG), mode="bilinear", align_corners=False)
        tb = y.mean((1, 2, 3), keepdim=True)
        y = (y - tb) * torch.empty(B, 1, 1, 1, device=dev).uniform_(0.6, 1.4) + tb + torch.empty(B, 1, 1, 1, device=dev).uniform_(-0.15, 0.15)
        y = y + torch.randn_like(y) * torch.empty(B, 1, 1, 1, device=dev).uniform_(0.0, 0.04)
        dao = torch.rand(B, device=dev) < 0.08                                           # bien nen toi chu sang
        y = torch.where(dao[:, None, None, None], 1 - y, y)
    return (y.clamp(0, 1) - 0.5) / 0.5


def huan_luyen(so_vong=32, hat_giong=42):
    random.seed(hat_giong); np.random.seed(hat_giong); torch.manual_seed(hat_giong)
    mau = pickle.load(open(TEP_MAU, "rb"))
    o_tr, lop_tr = [mau["train"]["o"]], [mau["train"]["lop"]]
    if "train_e2e" in mau:                                        # o ky tu cat tu khung camera that (chuan_bi_e2e)
        o_tr.append(mau["train_e2e"]["o"]); lop_tr.append(mau["train_e2e"]["lop"])
        print("them o ky tu mien camera:", len(mau["train_e2e"]["lop"]), flush=True)
    xt = torch.from_numpy(np.concatenate(o_tr)).permute(0, 3, 1, 2).contiguous()
    yt = torch.from_numpy(np.concatenate(lop_tr)).long()
    xv = torch.from_numpy(mau["val"]["o"]).permute(0, 3, 1, 2).contiguous().to(THIET_BI).float() / 255
    yv = torch.from_numpy(mau["val"]["lop"]).long().to(THIET_BI)
    dem = torch.bincount(yt, minlength=SO_LOP).float()
    w_lop = (dem.clamp(min=1).mean() / dem.clamp(min=1)).sqrt().clamp(0.5, 3.0).to(THIET_BI)   # lop hiem nang hon (can bac hai)
    print("o train", len(yt), "| val", len(yv), "| it nhat/lop", int(dem.min()), "nhieu nhat", int(dem.max()), flush=True)
    m = PhanLoai().to(THIET_BI).to(memory_format=torch.channels_last)
    lo = 256
    so_buoc = so_vong * math.ceil(len(yt) / lo)
    opt = torch.optim.AdamW(m.parameters(), lr=1e-3, weight_decay=5e-4)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, max_lr=2e-3, total_steps=so_buoc, pct_start=0.1)
    tot = -1.0
    for v in range(so_vong):
        m.train()
        hv = torch.randperm(len(yt))
        t0, tong = time.time(), 0.0
        for i in range(0, len(yt), lo):
            idx = hv[i:i + lo]
            x = _bien_doi(xt[idx].to(THIET_BI).float() / 255, True).to(memory_format=torch.channels_last)
            y = yt[idx].to(THIET_BI)
            loss = F.cross_entropy(m(x), y, weight=w_lop, label_smoothing=0.05)
            opt.zero_grad(); loss.backward(); opt.step(); sched.step()
            tong += loss.item() * len(idx)
        m.eval()
        with torch.no_grad():
            pr = m(_bien_doi(xv, False)).argmax(1)
        acc = (pr == yv).float().mean().item()
        kt = yv < NEN
        acc_kt = (pr[kt] == yv[kt]).float().mean().item()
        acc_nen = ((pr == NEN) == (yv == NEN)).float().mean().item()
        if (v + 1) % 5 == 0 or v == so_vong - 1 or acc > tot:
            print("VONG %2d/%d loss %.4f | val dung %.4f (ky tu %.4f, co/khong %.4f) | %.0fs" % (
                v + 1, so_vong, tong / len(yt), acc, acc_kt, acc_nen, time.time() - t0), flush=True)
        if acc > tot:
            tot = acc
            torch.save(m.state_dict(), TEP_MO_HINH)
    print("XONG, val tot nhat %.4f -> %s" % (tot, TEP_MO_HINH), flush=True)


# ------------------------------------------------------------------ suy luan + gop chung cu
_MO_HINH = [None]


def tai_mo_hinh(duong=None):
    if _MO_HINH[0] is None:
        m = PhanLoai().to(THIET_BI)
        m.load_state_dict(torch.load(duong or TEP_MO_HINH, map_location=THIET_BI))
        _MO_HINH[0] = m.eval()
    return _MO_HINH[0]


@torch.no_grad()
def phan_bo(anh, cac_hop, m=None):
    """anh: PIL / mang HxWx3 cua BIEN DA CAT; cac_hop: list khung ky tu -> mang N x 37 (36 ky tu + nen)"""
    if not len(cac_hop):
        return np.zeros((0, SO_LOP))
    m = m or tai_mo_hinh()
    x = torch.from_numpy(np.stack([cat_o(anh, h) for h in cac_hop])).permute(0, 3, 1, 2).to(THIET_BI).float() / 255
    # RF-DETR bat TF32 toan cuc trong dich vu; lop tuyen tinh cuoi tinh o FP32 day du de ket qua trong dich vu
    # trung khop voi luc chon tham so / do TEST (chay rieng, khong co RF-DETR)
    tf32 = torch.backends.cuda.matmul.allow_tf32
    torch.backends.cuda.matmul.allow_tf32 = False
    try:
        return m(_bien_doi(x, False)).softmax(1).float().cpu().numpy()
    finally:
        torch.backends.cuda.matmul.allow_tf32 = tf32


def gop_phan_loai(vt, r, g_pl, b_nen, kep=0.98):
    """Gop phan bo cua bo phan loai vao cac vi tri ky tu (sua tai cho q, p_co). g_pl = 0 va b_nen = 0 -> giu nguyen.
    kep: p_co sau khi gop duoc kep trong [1 - kep, kep] (co them chung cu thi cho phep chac chan hon muc 0.98 cu)."""
    for v, rv in zip(vt, r):
        if g_pl > 0:
            rc = rv[:NEN] / max(float(rv[:NEN].sum()), 1e-6)
            lq = np.log(v["q"]) + g_pl * np.log(rc + 1e-4)
            q = np.exp(lq - lq.max())
            v["q"] = q / q.sum()
        if b_nen > 0:
            rn = float(np.clip(rv[NEN], 1e-4, 1 - 1e-4))
            z = math.log(v["p_co"] / (1 - v["p_co"])) + b_nen * math.log((1 - rn) / rn)
            v["p_co"] = float(np.clip(1 / (1 + math.exp(-z)), 1 - kep, kep))
    return vt


def giai_ma(dets, ch, anh=None, r=None):
    """Nhu cai_tien_bien_so.giai_ma_tin_cay, them chung cu cua bo phan loai khi ch co g_pl / b_nen > 0.
    anh: bien da cat (de phan loai) hoac r: phan bo da tinh san cho cac vi tri. Tra (chuoi, diem, tin_cay)."""
    vt = ct.vi_tri(dets, ch)
    if vt and (ch.get("g_pl", 0) > 0 or ch.get("b_nen", 0) > 0):
        if r is None:
            r = phan_bo(anh, [v["hop"] for v in vt])
        gop_phan_loai(vt, r, ch.get("g_pl", 0), ch.get("b_nen", 0), ch.get("kep", 0.98))
    return ct.giai_ma_vt(vt, ch)


# ------------------------------------------------------------------ chinh tren VAL / do TEST
def _tinh_r(bd, ch, cac_tap):
    """phan bo cua bo phan loai cho moi anh trong bo dem (tinh 1 lan — vi tri khong doi theo g_pl, b_nen, lam)"""
    m = tai_mo_hinh()
    ra = {}
    for k, b in bd.items():
        if k[0] in cac_tap and b["dets"] is not None:
            anh = b["anh"] if b.get("anh") is not None else np.asarray(Image.open(b["duong"]).convert("RGB"))
            vt = ct.vi_tri(b["dets"], ch)
            ra[k] = phan_bo(anh, [v["hop"] for v in vt], m)
    return ra


def cham(bd, rs, tap, che_do, ch):
    kq = []
    for k, b in bd.items():
        if k[0] != tap or k[1] != che_do:
            continue
        d = b["d"]
        if b["dets"] is None:
            doc, tc = "", 0.0
        else:
            doc, _, tc = giai_ma(b["dets"], ch, r=rs.get(k))
        kq.append(dict(id=d["id"], nhom=d["nhom"], nhan=d["nhan"], doc=doc, tin_cay=round(tc, 4)))
    dung = sum(r["doc"] == r["nhan"] for r in kq)
    return dict(n=len(kq), dung=dung, ti_le=round(100 * dung / max(1, len(kq)), 2)), kq


def cham_sach(bd, rs, tap, che_do, ch):
    """nhu cham() nhung tinh tren NHAN DA RA (ra_nhan_bien_so.py): sua nhan sai ro rang, bo bien khong xac dinh duoc"""
    _, kq = cham(bd, rs, tap, che_do, ch)
    kq, _, _ = rn.ap_dung(kq, che_do, tap)
    dung = sum(r["doc"] == r["nhan"] for r in kq)
    return dict(n=len(kq), dung=dung, ti_le=round(100 * dung / max(1, len(kq)), 2)), kq


CO_SO = dict(w_rf=1.5, nguong=0.05, p_min=0.1, lam=1.0, chuan_hoa=False, p_kieu="noisy_or")   # cau hinh dang chay


def _train_la_tap(bd):
    """tap TRAIN (anh bien cat, dang VN) de xem tham so MAU (lam, san) — khung tren TRAIN qua 'dep', chi dung cho mau"""
    nhan = {x["file"]: x for x in csv.DictReader(open(os.path.join(dg.NGUON, "nhan_bien_so.csv"), encoding="utf-8"))
            if x["dang_VN"] == "True"}
    for k, b in bd.items():
        if k[0] == "train" and "d" not in b:
            x = nhan.get(k[2])
            b["d"] = dict(id=k[2], nhan=x["bien_so"], nhom="oto_1_dong" if x["so_dong"] == "1" else "xe_may_2_dong") if x else None
    return {k: b for k, b in bd.items() if k[0] != "train" or b.get("d")}


# Cau hinh CHOT 23/11/2026, chon tren du lieu phat trien bang chinh() (khong dung TEST):
#   g_pl 4, b_nen 0     : giu nhu ban 22/11 (g_pl 2-6 va b_nen 0-1 chi lech 1-2 bien, trong muc nhieu)
#   san_mau 0.1         : khong co thi 9 bien "LD" (5 TRAIN + 4 camera) bi cat mat 1 chu; 0.05 con sot 1 bien, 0.2 nhu 0.1
#   p_chac_dong 0.5     : khong co thi 4-6 khung camera bi doc tron 2 dong; 0.3 / 0.7 cho ket qua y het
#   mau_hop_le, san_la  : khong doi bien nao cua bo du lieu (khong co bien vuong); tren 215 anh bien vuong GHEP tu bien dai
#                         (thu rieng): khong co -> 71% dung, san_la 0.05 -> 97% (phan con lai la nhan TRAIN sai)
# Da thu va BO vi khong giup tren du lieu phat trien: hieu chinh p_co (mu 1.5-3), noi kep p_co, thu ca hai cach chia
# dong, uy thac rieng nhom chu H/M/N cho bo phan loai (sau khi hoc lai tren nhan sach thi khong con can).
CAU_HINH_CHOT = dict(CO_SO, g_pl=4.0, b_nen=0.0, san_mau=0.1, mau_hop_le=True, san_la=0.05, p_chac_dong=0.5)
TAP_PHAT_TRIEN = (("train", "cat"), ("val", "cat"), ("val2", "e2e"), ("tr2", "e2e"))


def chinh():
    """Bang so sanh cau hinh tren du lieu PHAT TRIEN, NHAN DA RA (khong dung TEST):
      val   = VAL anh cat (99 bien) va val2 = khung camera cua chinh cac bien do: kiem dinh SACH — khong mo hinh ky tu
              nao da thay cac bien nay
      train = TRAIN anh cat (1024)  — 2 bo tim ky tu + bo phan loai da hoc tren chinh anh nay: chi de xem phan GIAI MA
      tr2   = khung camera cua bien TRAIN (1024) — bo tim ky tu chua thay anh camera; bo phan loai thi da thay
    Moi dong: so bien doc dung, so bien seri 2 chu cai dung, so bien co chu seri H/M/N doc dung chu do."""
    bd = _train_la_tap(pickle.load(open(TEP_BO_DEM, "rb")))
    bd = {k: b for k, b in bd.items() if k[0] in ("train", "val", "val2", "tr2")}
    rs = _tinh_r(bd, CO_SO, ("train", "val", "val2", "tr2"))
    chot = CAU_HINH_CHOT

    def bo(*khoa):
        return {k: v for k, v in chot.items() if k not in khoa}

    ds = [("2 mo hinh, khong phan loai (cu)", dict(CO_SO)), ("ban 22/11: + phan loai, giai ma cu", dict(CO_SO, g_pl=4.0, b_nen=0.0)),
          ("CHOT 23/11", chot),
          ("chot, bo san_mau", bo("san_mau")), ("chot, san_mau 0.05", dict(chot, san_mau=0.05)), ("chot, san_mau 0.2", dict(chot, san_mau=0.2)),
          ("chot, lam 0.5", dict(chot, lam=0.5)),
          ("chot, bo p_chac_dong", bo("p_chac_dong")), ("chot, p_chac_dong 0.3", dict(chot, p_chac_dong=0.3)),
          ("chot, p_chac_dong 0.7", dict(chot, p_chac_dong=0.7)),
          ("chot, bo mau_hop_le", bo("mau_hop_le", "san_la")), ("chot, san_la 0.005", dict(chot, san_la=0.005)),
          ("chot, san_la 0.1", dict(chot, san_la=0.1)),
          ("chot, g_pl 2", dict(chot, g_pl=2.0)), ("chot, g_pl 6", dict(chot, g_pl=6.0)), ("chot, g_pl 8", dict(chot, g_pl=8.0)),
          ("chot, b_nen 0.5", dict(chot, b_nen=0.5, kep=0.995)), ("chot, b_nen 1", dict(chot, b_nen=1.0, kep=0.995))]
    bang = []
    for ten, ch in ds:
        dong, tk = [], {}
        for tap, che_do in TAP_PHAT_TRIEN:
            t, kq = cham_sach(bd, rs if ch.get("g_pl") or ch.get("b_nen") else {}, tap, che_do, ch)
            hai = [r for r in kq if len(r["nhan"]) > 3 and r["nhan"][3].isalpha()]
            hmn = [r for r in kq if len(r["nhan"]) > 2 and r["nhan"][2] in "HMN"]
            tk[tap] = dict(t, hai_chu="%d/%d" % (sum(r["doc"] == r["nhan"] for r in hai), len(hai)),
                           hmn="%d/%d" % (sum(len(r["doc"]) > 2 and r["doc"][2] == r["nhan"][2] for r in hmn), len(hmn)))
            dong.append("%s %d/%d (2 chu %s, HMN %s)" % (tap, t["dung"], t["n"], tk[tap]["hai_chu"], tk[tap]["hmn"]))
        print("%-36s | %s" % (ten, " | ".join(dong)), flush=True)
        bang.append(dict(ten=ten, cau_hinh=ch, ket_qua=tk))
    json.dump(bang, open(os.path.join(RA, "chinh_val.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)


GIU_DUNG_TOI_THIEU = 0.995       # nguong tu choi: giu >= 99,5% so bien doc DUNG cua VAL (nhu chon_nguong_tin_cay_bien_so.py)


def thong_ke_nguong(kq, nguong):
    n = len(kq)
    nhan = [r for r in kq if r["doc"] and r["tin_cay"] >= nguong]
    dung = sum(r["doc"] == r["nhan"] for r in nhan)
    return dict(n=n, nguong=nguong, dung=dung, ti_le_dung=round(100 * dung / n, 2), sai_lot_qua=len(nhan) - dung,
                ti_le_sai_lot_qua=round(100 * (len(nhan) - dung) / n, 2), tu_choi=n - len(nhan),
                ti_le_tu_choi=round(100 * (n - len(nhan)) / n, 2))


def chon_nguong(bd, rs, ch):
    """nguong tin cay lon nhat ma van giu >= 99,5% bien doc dung cua val2 (khung camera, kiem dinh sach, nhan da ra)"""
    _, val = cham_sach(bd, rs, "val2", "e2e", ch)
    dung = sorted(r["tin_cay"] for r in val if r["doc"] == r["nhan"])
    nguong = round(max(0.0, dung[int((1 - GIU_DUNG_TOI_THIEU) * len(dung))] - 1e-4), 3)
    return nguong, val


def do_test(ch):
    """Do TEST 1 LAN voi cau hinh da chon tren VAL: bang diem truoc / sau + nguong tu choi moi (chon tren val2).
    Bao CA HAI so: tren NHAN GOC cua bo du lieu va tren NHAN DA RA (ra_nhan_bien_so.py — sua nhan sai ro rang, loai bien
    khong xac dinh duoc). "truoc" = bo doc 2 mo hinh (YOLO26 + RF-DETR) dang chay truoc khi co bo phan loai."""
    bd = pickle.load(open(TEP_BO_DEM, "rb"))
    rs = _tinh_r(bd, ch, ("val2", "test"))
    nguong, val = chon_nguong(bd, rs, ch)
    ra = dict(cau_hinh=ch, nguong_tin_cay=nguong)
    for che_do in ("cat", "e2e"):
        cu, kq_cu = cham(bd, {}, "test", che_do, CO_SO)
        moi, kq = cham(bd, rs, "test", che_do, ch)
        kq_ra, so_sua, so_loai = rn.ap_dung(kq, che_do)
        cu_ra, moi_ra = rn.tom_tat(rn.ap_dung(kq_cu, che_do)[0]), rn.tom_tat(kq_ra)
        bang = dg.bang_diem([dict(r, ms=None) for r in kq], "doc")
        bang_ra = dg.bang_diem([dict(r, ms=None) for r in kq_ra], "doc")
        ra[che_do] = dict(truoc=cu, sau=moi, truoc_nhan_da_ra=cu_ra, sau_nhan_da_ra=moi_ra, so_nhan_sua=so_sua, so_bien_loai=so_loai)
        print("TEST", che_do, "| NHAN GOC truoc", cu, "| sau", moi, flush=True)
        print("TEST", che_do, "| NHAN DA RA (sua %d, loai %d) truoc" % (so_sua, so_loai), cu_ra, "| sau", moi_ra, flush=True)
        print("   ", json.dumps(bang_ra, ensure_ascii=False)[:520], flush=True)
        them = {}
        if che_do == "e2e":
            them = dict(nguong=dict(nguong=nguong, cach_chon="giu >= %.1f%% bien doc dung cua val2 (nhan da ra)" % (100 * GIU_DUNG_TOI_THIEU),
                                    val=thong_ke_nguong(val, nguong), val_khong_nguong=thong_ke_nguong(val, 0.0),
                                    test_khong_nguong=thong_ke_nguong(kq, 0.0), test_co_nguong=thong_ke_nguong(kq, nguong),
                                    test_nhan_da_ra_khong_nguong=thong_ke_nguong(kq_ra, 0.0),
                                    test_nhan_da_ra_co_nguong=thong_ke_nguong(kq_ra, nguong)))
            ra["nguong"] = them["nguong"]
            print("    nguong tu choi %.3f | val2 %s" % (nguong, them["nguong"]["val"]), flush=True)
            print("    TEST co nguong (nhan da ra):", them["nguong"]["test_nhan_da_ra_co_nguong"], flush=True)
        json.dump(dict({"cau_hinh": ch, "truoc": cu, "sau": moi, "truoc_nhan_da_ra": cu_ra, "sau_nhan_da_ra": moi_ra,
                        "bang": bang, "bang_nhan_da_ra": bang_ra, "chi_tiet": kq}, **them),
                  open(os.path.join(RA, "bien_so_3_chung_cu_%s_test.json" % che_do), "w", encoding="utf-8"),
                  ensure_ascii=False, indent=1)
    # chot: dich vu AI doc tep nay luc khoi dong (thieu tep hoac thieu mo hinh -> dich vu chay bo doc 2 mo hinh nhu cu)
    json.dump(dict(cau_hinh=ch, nguong_tin_cay=nguong, ngay=time.strftime("%d/%m/%Y"), test=ra), open(TEP_CAU_HINH, "w", encoding="utf-8"),
              ensure_ascii=False, indent=1)
    print("DA CHOT ->", TEP_CAU_HINH, flush=True)
    return ra


if __name__ == "__main__":
    a = sys.argv[1:]
    if "chuan_bi" in a:
        chuan_bi()
    if "chuan_bi_e2e" in a:
        chuan_bi_e2e()
    if "train" in a:
        huan_luyen()
    if "chinh" in a:
        chinh()
    if "test" in a:
        k = a.index("test") + 1
        do_test(json.loads(a[k]) if k < len(a) else dict(CAU_HINH_CHOT))
