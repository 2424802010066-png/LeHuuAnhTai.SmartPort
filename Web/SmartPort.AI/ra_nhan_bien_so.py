# -*- coding: utf-8 -*-
"""
RA NHAN TAP TEST BIEN SO (22-23/11/2026).

VI SAO: khi xem cac bien ma may doc "sai", phan lon la NHAN SAI chu khong phai may sai (vi du anh ghi ro
"51F-069.48" nhung nhan la 51F06998). Do tren nhan sai thi khong biet may yeu that o dau.

CACH RA (bao thu, co minh chung):
  - Chi xem 113 bien (theo khung goc) ma bo doc cu (2 mo hinh) HOAC bo doc moi (3 chung cu) doc KHAC nhan.
    Bien may doc trung nhan thi khong xem (nhan sai ma may cung sai y het la rat hiem).
  - Chi SUA nhan khi anh doc duoc ro rang bang mat; moi bien dinh sua deu duoc xem lai lan 2 tren anh phong to.
    Anh mo / bi choi / con phan van -> GIU NGUYEN nhan goc (may van bi tinh la sai) — thiet cho may, khong loi cho may.
  - Nhan chac chan sai (thieu han 1 chu so) nhung anh khong doc ra gia tri dung -> LOAI khoi phep do (khong tinh cho ai).
  - Anh minh chung: runs/phan_loai_kytu/ra_nhan/to_01..06.png (113 bien) va phong_to_1..4.png (anh phong to).
  - KHONG chinh tham so nao tren tap TEST. Viec ra nhan chi doi NHAN, khong doi mo hinh.

LUU Y KHI BAO CAO: so "tren nhan da ra" la so sau khi da nhin cac ca sai cua TEST de sua nhan -> phai neu ro,
va luon bao kem so "tren nhan goc".

RA THEM CHU CAI SERI H / M / N (23/11/2026): may doc "M" thanh "H" ngay ca tren TRAIN -> xem TAT CA 272 bien (train,
val, test) co H/M/N o vi tri seri (runs/phan_loai_kytu/ra_nhan/hmn_01..06.png + hmn_phong_to_1..2.png). Ket qua: bo du
lieu goc gan nham M thanh H (6 bien TRAIN, 1 bien VAL, 5 bien TEST) va N thanh M (3 bien TRAIN) -> SUA_TRAIN / SUA_VAL
duoi day. Ban sua TRAIN dung de bo phan loai ky tu hoc lai tren nhan sach (phan_loai_ky_tu.doc_nhan).

Chay: python ra_nhan_bien_so.py            -> bang truoc/sau cho bo doc cu va bo doc moi + cac loi con lai
"""
import json
import os
import sys

import numpy as np

import danh_gia_bien_so as dg

GOC = os.path.dirname(os.path.abspath(__file__))

# khung goc -> (nhan goc trong bo du lieu, nhan dung doc tu anh, ghi chu)
SUA = {
    "CarLongPlate197.jpg": ("51F06998", "51F06948", "anh ro 51F-069.48"),
    "CarLongPlate491.jpg": ("51F04225", "51F04275", "anh ro 51F-042.75"),
    "CarLongPlate766.jpg": ("51G2181", "51G25181", "nhan thieu 1 so; anh ro 51G-251.81"),
    "CarLongPlate814.jpg": ("51F55881", "51F59881", "anh ro 51F-598.81"),
    "CarLongPlate874.jpg": ("51F1555", "51F15585", "nhan thieu 1 so; anh ro 51F-155.85"),
    "xemay1.jpg": ("55E121500", "59E121500", "anh ro 59-E1 215.00"),
    "xemay114.jpg": ("59H153561", "59M153561", "anh ro 59-M1 (chu M, khong phai H)"),
    "xemay1189.jpg": ("59T12219", "59T122189", "nhan thieu 1 so; anh ro 59-T1 221.89"),
    "xemay1266.jpg": ("59V155321", "59V155320", "anh ro 553.20"),
    "xemay1290.jpg": ("54L53913", "54L59913", "anh ro 54-L5 9913"),
    "xemay1318.jpg": ("54Z32177", "54Z32172", "anh ro 54-Z3 2172"),
    "xemay1342.jpg": ("59V256589", "59V246589", "anh ro 59-V2 465.89"),
    "xemay1349.jpg": ("59X149553", "59X149573", "anh ro 495.73"),
    "xemay137.jpg": ("60B801015", "60B801075", "anh ro 010.75"),
    "xemay1432.jpg": ("59L211547", "59L211347", "anh ro 113.47"),
    "xemay186.jpg": ("60F110494", "60F140494", "anh ro 404.94"),
    "xemay1949.jpg": ("50Y38211", "54Y38211", "anh nho nhung so 4 ho dau ro (khong phai 0)"),
    "xemay2031.jpg": ("86H7991", "86H79591", "nhan thieu 1 so; anh ro 86-H7 9591"),
    "xemay2052.jpg": ("55F114927", "85F114927", "anh ro 85-F1"),
    "xemay2093.jpg": ("51V44549", "51V44579", "anh ro 51-V4 4579"),
    "xemay2156.jpg": ("09K107320", "49K107320", "anh ro 49-K1"),
    "xemay219.jpg": ("59H197582", "59M197582", "anh ro 59-M1 (chu M)"),
    "xemay2207.jpg": ("59H103519", "59M103519", "anh ro 59-M1 (chu M)"),
    "xemay2279.jpg": ("59S244712", "59S244717", "anh ro 447.17"),
    "xemay2312.jpg": ("59NZ43756", "59N243756", "nhan go nham Z thay cho so 2; anh ro 59-N2 437.56"),
    "xemay2371.jpg": ("57Z73400", "54Z73400", "anh ro 54-Z7"),
    "xemay348.jpg": ("59H272061", "59N272061", "anh ro 59-N2 (chu N)"),
    "xemay432.jpg": ("59H121704", "59M121704", "anh ro 59-M1 (chu M)"),
    "xemay464.jpg": ("49H71975", "49M71975", "anh ro 49-M7 (chu M)"),
    "xemay564.jpg": ("59N173958", "59N173948", "anh ro 739.48"),
    "xemay620.jpg": ("59L156722", "59L156720", "anh ro 567.20"),
    "xemay669.jpg": ("52F73880", "52F73840", "anh ro 52-F7 3840"),
    "xemay976.jpg": ("52Z8327", "52Z87327", "nhan thieu 1 so; dong duoi co 4 so 7327"),
}

# khung goc -> (nhan goc, ly do loai): nhan chac chan sai nhung anh khong cho biet gia tri dung
LOAI = {
    "xemay1957.jpg": ("60B33534", "dong duoi co 5 so (3?5.34) nhung nhan chi co 4; anh 41x34 khong doc chac so thu 2"),
    "xemay2489.jpg": ("59C15610", "dong duoi co 5 so (5?6.10) nhung nhan chi co 4; so thu 2 bi choi sang che"),
    "xemay653.jpg": ("59C13631", "dong duoi co 5 so (?36.31) nhung nhan chi co 4; so dau bi choi sang che"),
    "xemay98.jpg": ("59C15610", "dong duoi co 5 so (5?6.10) nhung nhan chi co 4; so thu 2 bi choi sang che"),
}
# PHAT HIEN SAU KHI DA DO TEST (23/11/2026) — CO Y KHONG dua vao bang tren de so lieu da bao khong bi sua sau khi do:
# xem lai 26 bien ma bo doc ban 23/11 con doc khac nhan (runs/phan_loai_kytu/ra_nhan/loi_con_lai_ban_cuoi.png) thay them
# 2 nhan chac chan sai nhung anh khong doc ra gia tri dung (dang ra thuoc LOAI):
#   xemay128.jpg  "48F1856"  — bien xe may ma dong tren chi co 3 ky tu, ky tu thu 4 bi choi sang che
#   xemay286.jpg  "59C25920" — dong duoi co 5 so (?59.2?) nhung nhan chi co 4
# Neu dua vao: bo doc ban 23/11 dat 737/749 = 98,40% o ca hai che do (hien bao 737/750 = 98,27%).


# ---- tap KIEM DINH (VAL anh cat + val2 = khung camera cua cung bien): dung de chinh tham so nen cung phai sach
SUA_VAL = {
    "xemay1270.jpg": ("59Y173221", "59Y173281", "anh ro 732.81"),
    "xemay350.jpg": ("51H22212", "51H25512", "anh ro 51-H2 5512"),
    "xemay2412.jpg": ("16G111649", "76G111649", "so dau co gach ngang tren (7), ca anh cat lan anh camera"),
    "CarLongPlate571.jpg": ("11F07973", "51F07973", "anh ro 51F-079.73"),
    "xemay2357.jpg": ("59K167891", "59C161891", "anh ro 59-C1 618.91"),
    "xemay1588.jpg": ("59H152576", "59M152576", "anh ro 59-M1 (chu M) — nhan sai AN: may cung doc H"),
    # phat hien 23/11/2026 SAU khi do camera VAL (xem tung bien bi tinh "nham"): 4/5 loi la nhan sai, may doc dung.
    # Ca 4 chi la tap chinh tham so (VAL), khong dung bien nao cua TEST.
    "xemay1891.jpg": ("55S114883", "59S114883", "anh ro 59-S1 148.83"),
    "xemay20.jpg": ("51F84779", "51FB4779", "anh ro 51-FB 4779 (chu B, khong phai so 8)"),
    "xemay1972.jpg": ("62L122766", "62L122767", "anh ro 62-L1 227.67"),
    "xemay2369.jpg": ("71H15511", "71H15518", "anh ro 71-H1 5518"),
}
LOAI_VAL = {
    "xemay298.jpg": ("59X20354", "dong duoi co 5 so (03?.54) nhung nhan chi co 4; so thu 3 bi choi sang che"),
}

# ---- tap HUAN LUYEN: chi sua nhung bien da xem anh phong to (chu yeu chu cai seri H/M/N)
SUA_TRAIN = {
    "xemay18.jpg": ("37H107918", "37M107918", "anh ro 37-M1"),
    "xemay1918.jpg": ("37H107918", "37M107918", "anh ro 37-M1"),
    "xemay364.jpg": ("62H136169", "62M136169", "anh ro 62-M1"),
    "xemay529.jpg": ("59H160077", "59M160077", "anh ro 59-M1"),
    "xemay377.jpg": ("59H121704", "59M121704", "anh ro 59-M1"),
    "xemay2111.jpg": ("59H121704", "59M121704", "anh ro 59-M1"),
    "xemay961.jpg": ("67M120886", "67N120886", "anh ro 67-N1"),
    "xemay1680.jpg": ("79M125990", "79N125990", "anh ro 79-N1"),
    "xemay1646.jpg": ("79M22094", "79N22094", "anh ro 79-N2"),
    "xemay580.jpg": ("63HH1295", "63H31295", "nhan go nham H thay cho so 3; anh ro 63-H3"),
    "xemay2385.jpg": ("59H177791", "59H167791", "anh ro 677.91"),
}
# khung ky tu KHONG dua vao huan luyen bo phan loai vi khong chac chu gi: khung goc -> (nhan goc, vi tri ky tu trong chuoi)
BO_KY_TU_TRAIN = {
    "xemay1484.jpg": ("47M76992", 2),      # trong giong N hon M nhung khong chac
    "xemay1967.jpg": ("59H170791", 2),     # anh hong nhoe, H hay M deu co the
    "xemay2407.jpg": ("62H27327", 2),      # choi sang che chu cai
}

BANG = {"test": (SUA, LOAI), "val": (SUA_VAL, LOAI_VAL), "val2": (SUA_VAL, LOAI_VAL), "train": (SUA_TRAIN, {}),
        "tr2": (SUA_TRAIN, {})}


def nhan_sach(goc, nhan, tap):
    """nhan da ra cua 1 bien thuoc tap `tap` (None = bien bi loai khoi phep do); nhan goc phai khop ghi chep moi sua"""
    sua, loai = BANG[tap]
    if goc in loai and loai[goc][0] == nhan:
        return None
    if goc in sua and sua[goc][0] == nhan:
        return sua[goc][1]
    return nhan


def thu_tu_doc(khung):
    """chi so cac khung ky tu (N x >=4: x1,y1,x2,y2) theo thu tu doc: tach 1/2 dong theo khoang trong lon nhat cua tam y"""
    if not len(khung):
        return []
    cy = (khung[:, 1] + khung[:, 3]) / 2
    cx = (khung[:, 0] + khung[:, 2]) / 2
    h = float(np.median(khung[:, 3] - khung[:, 1]))
    thu = np.argsort(cy)
    d = np.diff(cy[thu])
    if len(d) and d.max() > 0.5 * h:
        k = int(d.argmax()) + 1
        nhom = [thu[:k], thu[k:]]
    else:
        nhom = [thu]
    return [int(i) for g in nhom for i in g[np.argsort(cx[g])]]


def sua_khung_ky_tu(ten_tep, khung, kt=dg.KT):
    """Ap ban sua nhan cap BIEN (SUA_TRAIN / SUA_VAL) xuong tung KHUNG ky tu cua anh cat `ten_tep` (N x 5, cot 4 = lop).
    Chi sua khi day lop theo thu tu doc dung bang nhan goc da ghi va 2 chuoi cung do dai. Tra (khung moi, so khung doi)."""
    goc = dg.goc_khung(os.path.basename(ten_tep))
    if not len(khung):
        return khung, 0
    thu = thu_tu_doc(khung)
    chuoi = "".join(kt[int(khung[i, 4])] for i in thu)
    doi = 0
    for bang in (SUA_TRAIN, SUA_VAL):
        if goc in bang and bang[goc][0] == chuoi and len(bang[goc][1]) == len(chuoi):
            khung = khung.copy()
            for i, c in zip(thu, bang[goc][1]):
                if kt[int(khung[i, 4])] != c:
                    khung[i, 4] = kt.index(c)
                    doi += 1
    if goc in BO_KY_TU_TRAIN and BO_KY_TU_TRAIN[goc][0] == chuoi:
        khung = np.delete(khung, thu[BO_KY_TU_TRAIN[goc][1]], axis=0)
        doi += 1
    return khung, doi


def goc_cua(id_, che_do):
    return dg.goc_khung(id_) if che_do == "cat" else id_


def ap_dung(kq, che_do, tap="test"):
    """kq: list dict(id, nhan, ...) cua 1 che do ('cat' | 'e2e') -> (list da sua nhan + bo cac bien bi loai, so sua, so loai).
    Chi sua khi nhan goc khop voi ghi chep (cung 1 khung co the mang nhan khac o bo du lieu khac -> giu nguyen)."""
    ra, so_sua, so_loai = [], 0, 0
    for r in kq:
        moi = nhan_sach(goc_cua(r["id"], che_do), r["nhan"], tap)
        if moi is None:
            so_loai += 1
            continue
        if moi != r["nhan"]:
            r = dict(r, nhan=moi, nhan_goc=r["nhan"])
            so_sua += 1
        ra.append(r)
    return ra, so_sua, so_loai


def tom_tat(kq):
    dung = sum(r["doc"] == r["nhan"] for r in kq)
    return dict(n=len(kq), dung=dung, ti_le=round(100.0 * dung / max(1, len(kq)), 2))


def _doc(tep):
    return json.load(open(tep, encoding="utf-8"))["chi_tiet"]


BO_DOC = {
    "cu (YOLO26 + RF-DETR)": os.path.join(GOC, "runs", "danh_gia", "bien_so_gop_%s_test.json"),
    "moi (3 chung cu)": os.path.join(GOC, "runs", "phan_loai_kytu", "bien_so_3_chung_cu_%s_test.json"),
}


def chinh():
    sys.stdout.reconfigure(encoding="utf-8")
    ra = {}
    for ten, mau in BO_DOC.items():
        if len(sys.argv) > 1 and sys.argv[1] not in ten:
            continue
        for che_do in ("cat", "e2e"):
            if not os.path.exists(mau % che_do):
                continue
            kq = _doc(mau % che_do)
            goc = tom_tat(kq)
            kq2, so_sua, so_loai = ap_dung(kq, che_do)
            sau = tom_tat(kq2)
            ra["%s | %s" % (ten, che_do)] = dict(nhan_goc=goc, nhan_da_ra=sau, so_nhan_sua=so_sua, so_bien_loai=so_loai)
            print("%-24s %-4s | nhan goc %d/%d = %.2f%% | nhan da ra %d/%d = %.2f%% (sua %d nhan, loai %d bien)" % (
                ten, che_do, goc["dung"], goc["n"], goc["ti_le"], sau["dung"], sau["n"], sau["ti_le"], so_sua, so_loai))
            if "-v" in sys.argv:
                for r in kq2:
                    if r["doc"] != r["nhan"]:
                        print("      con sai: %-26s nhan %-10s doc %-10s" % (r["id"][:26], r["nhan"], r["doc"]))
    tep = os.path.join(GOC, "runs", "phan_loai_kytu", "ra_nhan", "ket_qua_ra_nhan.json")
    if os.path.isdir(os.path.dirname(tep)) and len(sys.argv) == 1:
        json.dump(dict(so_nhan_sua=len(SUA), so_bien_loai=len(LOAI), ket_qua=ra), open(tep, "w", encoding="utf-8"),
                  ensure_ascii=False, indent=1)


if __name__ == "__main__":
    chinh()
