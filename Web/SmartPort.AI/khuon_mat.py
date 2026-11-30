# -*- coding: utf-8 -*-
"""
KHUON MAT CHO DANG NHAP (23/11/2026) — chay NGAY TRONG dich vu AI thi giac, thay dich vu FastAPI rieng o cong 8000
(du an FaceAuth) ma truoc day phai bat tay bang 4-chay-ai-cho-smartport.bat -> quen bat la dang nhap khuon mat "chet".

Giu NGUYEN hop dong API cu de C# (SmartPort.Core/AppServices/FaceApiService.cs) khong phai sua:
    GET  <FaceApiUrl>/api/health
    POST <FaceApiUrl>/api/extract   (header X-Api-Key)  {image, tta, dang_ky}
         -> {ok, status, message, embedding[512], liveness, liveness_model, det_score, so_mat, chat_luong{...}, kps}
FaceApiUrl moi = http://localhost:8100/khuon-mat (appsettings.chung.json).

Mo hinh: bo buffalo_l cua InsightFace — SCRFD-10GF (det_10g.onnx) phat hien mat + 5 diem moc, ArcFace ResNet-50
WebFace600K (w600k_r50.onnx) rut vector 512 chieu; MiniFASNet (liveness.onnx) chong anh in / man hinh.
KHONG dung goi insightface (khong cai duoc tu PyPI tren mang nha) — tu cai lai dung tung buoc cua no:
  * SCRFD: anh -> dat vao goc trai tren khung vuong 640 (giu ti le), chuan hoa (x - 127.5) / 128, BGR->RGB,
    giai ma 3 tang stride 8/16/32 x 2 anchor, NMS 0.4;
  * can chinh: bien doi dong dang (Umeyama, giong skimage SimilarityTransform) 5 diem moc -> mau ArcFace 112x112;
  * ArcFace: (x - 127.5) / 127.5, BGR->RGB, chuan hoa L2.
=> vector GIONG HET ban insightface (da do: cosine >= 0.9999 tren cung anh) nen mau khuon mat da dang ky van dung duoc.
"""
import io
import os
import threading
import time

import cv2
import numpy as np

import khuon_mat_chat_luong as kmcl
import khuon_mat_song as kms

THU_MUC = os.environ.get("SMARTPORT_KHUON_MAT",
                         os.path.join(os.path.dirname(os.path.abspath(__file__)), "trong_so", "khuon_mat"))
API_KEY = os.environ.get("FACE_API_KEY", "smartport-face-2026")
NGUONG_PHAT_HIEN = 0.5
NGUONG_NMS = 0.4
MAU_ARCFACE = np.array([[38.2946, 51.6963], [73.5318, 51.5014], [56.0252, 71.7366],
                        [41.5493, 92.3655], [70.7299, 92.2041]], dtype=np.float32)


class Mat:
    """1 khuon mat: hop, 5 diem moc, diem phat hien (+ vector sau khi rut) — thay insightface.app.common.Face"""

    def __init__(self, bbox, kps, det_score):
        self.bbox = np.asarray(bbox, dtype=np.float32)
        self.kps = None if kps is None else np.asarray(kps, dtype=np.float32)
        self.det_score = float(det_score)
        self.embedding = None
        self.normed_embedding = None
        self.dolon_vector = 0.0
        self.doi_xung = None


# ------------------------------------------------------------------ can chinh (giong insightface.utils.face_align)
def _umeyama(src, dst):
    """bien doi dong dang toi uu binh phuong toi thieu (Umeyama 1991) — cung cong thuc skimage._umeyama"""
    n, dim = src.shape
    ms, md = src.mean(0), dst.mean(0)
    sd, dd = src - ms, dst - md
    a = dd.T @ sd / n
    d = np.ones((dim,), dtype=np.float64)
    if np.linalg.det(a) < 0:
        d[dim - 1] = -1
    t = np.eye(dim + 1, dtype=np.float64)
    u, s, v = np.linalg.svd(a)
    hang = np.linalg.matrix_rank(a)
    if hang == 0:
        return np.full_like(t, np.nan)
    if hang == dim - 1:
        if np.linalg.det(u) * np.linalg.det(v) > 0:
            t[:dim, :dim] = u @ v
        else:
            luu = d[dim - 1]
            d[dim - 1] = -1
            t[:dim, :dim] = u @ np.diag(d) @ v
            d[dim - 1] = luu
    else:
        t[:dim, :dim] = u @ np.diag(d) @ v
    ti = 1.0 / sd.var(axis=0).sum() * (s @ d)
    t[:dim, dim] = md - ti * (t[:dim, :dim] @ ms.T)
    t[:dim, :dim] *= ti
    return t


def norm_crop(img, landmark, image_size=112):
    """anh + 5 diem moc -> mat da can chinh image_size x image_size (mau ArcFace)"""
    ti = float(image_size) / 112.0
    dst = MAU_ARCFACE * ti
    m = _umeyama(np.asarray(landmark, dtype=np.float64), dst.astype(np.float64))[0:2, :]
    return cv2.warpAffine(img, m, (image_size, image_size), borderValue=0.0)


class _CanChinh:
    norm_crop = staticmethod(norm_crop)


kmcl.face_align = _CanChinh  # cham chat luong do net / sang tren anh da can chinh nhu ban goc
kms._MODEL_PATH = os.path.join(THU_MUC, "liveness.onnx")


# ------------------------------------------------------------------ mo hinh ONNX
def _phien(ten):
    import onnxruntime as ort
    duong = os.path.join(THU_MUC, ten)
    if not os.path.isfile(duong):
        raise FileNotFoundError("thieu mo hinh khuon mat %s" % duong)
    tc = ort.SessionOptions()
    tc.log_severity_level = 3
    # onnxruntime-gpu 1.30 trong venv can CUDA 13 (cublasLt64_13.dll) ma may chi co CUDA 12.8 di kem torch -> mac dinh
    # chay CPU (nhu ban FaceAuth cu; ~40-120 ms / khung). May co CUDA 13: dat SMARTPORT_KHUON_MAT_GPU=1.
    nguon = ["CPUExecutionProvider"]
    if os.environ.get("SMARTPORT_KHUON_MAT_GPU") == "1" and "CUDAExecutionProvider" in ort.get_available_providers():
        nguon.insert(0, "CUDAExecutionProvider")
    tc.intra_op_num_threads = int(os.environ.get("SMARTPORT_KHUON_MAT_LUONG", "4"))
    return ort.InferenceSession(duong, tc, providers=nguon)


class BoKhuonMat:
    """Nap 1 lan (lazy, an toan da luong). Phat hien + rut vector chay tuan tu (khoa)."""

    def __init__(self):
        self._khoa = threading.RLock()  # nap() giu khoa roi chay thu phat_hien() -> phai cho vao lai
        self.det = None
        self.rec = None
        self.loi = None
        self.thiet_bi = None

    def nap(self):
        if self.det is not None:
            return self
        with self._khoa:
            if self.det is None:
                det = _phien("det_10g.onnx")
                rec = _phien("w600k_r50.onnx")
                self.det_vao = det.get_inputs()[0].name
                self.det_ra = [o.name for o in det.get_outputs()]
                self.det_lo = len(det.get_outputs()[0].shape) == 3
                self.rec_vao = rec.get_inputs()[0].name
                self.thiet_bi = "GPU" if "CUDAExecutionProvider" in det.get_providers() else "CPU"
                self.rec, self.det = rec, det
                # chay khoi dong 1 lan cho CUDA cap phat xong (lan quet dau tien khong cham)
                self.phat_hien(np.zeros((480, 640, 3), np.uint8), (640, 640))
                self._vector(np.zeros((112, 112, 3), np.uint8))
        return self

    # ---- SCRFD
    def phat_hien(self, img, kich_thuoc=(640, 640)):
        """-> (hop [N,5] = x1,y1,x2,y2,diem ; diem moc [N,5,2]) theo toa do anh vao"""
        rong, cao = kich_thuoc
        ti_anh = float(img.shape[0]) / img.shape[1]
        if ti_anh > float(cao) / rong:
            moi_c = cao
            moi_r = int(moi_c / ti_anh)
        else:
            moi_r = rong
            moi_c = int(moi_r * ti_anh)
        ti = float(moi_c) / img.shape[0]
        khung = np.zeros((cao, rong, 3), dtype=np.uint8)
        khung[:moi_c, :moi_r, :] = cv2.resize(img, (moi_r, moi_c))
        blob = cv2.dnn.blobFromImage(khung, 1.0 / 128.0, (rong, cao), (127.5, 127.5, 127.5), swapRB=True)
        with self._khoa:
            ra = self.det.run(self.det_ra, {self.det_vao: blob})
        diem_ds, hop_ds, moc_ds = [], [], []
        for i, buoc in enumerate((8, 16, 32)):
            diem = ra[i][0] if self.det_lo else ra[i]
            hop = (ra[i + 3][0] if self.det_lo else ra[i + 3]) * buoc
            moc = (ra[i + 6][0] if self.det_lo else ra[i + 6]) * buoc
            h, w = cao // buoc, rong // buoc
            tam = (np.stack(np.mgrid[:h, :w][::-1], axis=-1).astype(np.float32) * buoc).reshape((-1, 2))
            tam = np.stack([tam] * 2, axis=1).reshape((-1, 2))
            giu = np.where(diem.reshape(-1) >= NGUONG_PHAT_HIEN)[0]
            if len(giu) == 0:
                continue
            t = tam[giu]
            hh = hop[giu]
            hop_ds.append(np.stack([t[:, 0] - hh[:, 0], t[:, 1] - hh[:, 1], t[:, 0] + hh[:, 2], t[:, 1] + hh[:, 3]], -1))
            mm = moc[giu]
            moc_ds.append(np.stack([np.stack([t[:, 0] + mm[:, 2 * k], t[:, 1] + mm[:, 2 * k + 1]], -1) for k in range(5)], 1))
            diem_ds.append(diem.reshape(-1)[giu])
        if not diem_ds:
            return np.zeros((0, 5), np.float32), np.zeros((0, 5, 2), np.float32)
        diem = np.concatenate(diem_ds)
        thu_tu = diem.argsort()[::-1]
        hop = np.concatenate(hop_ds)[thu_tu] / ti
        moc = np.concatenate(moc_ds)[thu_tu] / ti
        truoc = np.hstack([hop, diem[thu_tu, None]]).astype(np.float32)
        giu = self._nms(truoc)
        return truoc[giu], moc[giu]

    @staticmethod
    def _nms(d):
        x1, y1, x2, y2, s = d[:, 0], d[:, 1], d[:, 2], d[:, 3], d[:, 4]
        dt = (x2 - x1 + 1) * (y2 - y1 + 1)
        thu_tu = s.argsort()[::-1]
        giu = []
        while thu_tu.size > 0:
            i = thu_tu[0]
            giu.append(i)
            xx1 = np.maximum(x1[i], x1[thu_tu[1:]])
            yy1 = np.maximum(y1[i], y1[thu_tu[1:]])
            xx2 = np.minimum(x2[i], x2[thu_tu[1:]])
            yy2 = np.minimum(y2[i], y2[thu_tu[1:]])
            giao = np.maximum(0.0, xx2 - xx1 + 1) * np.maximum(0.0, yy2 - yy1 + 1)
            iou = giao / (dt[i] + dt[thu_tu[1:]] - giao)
            thu_tu = thu_tu[np.where(iou <= NGUONG_NMS)[0] + 1]
        return giu

    # ---- ArcFace
    def _vector(self, mat112):
        blob = cv2.dnn.blobFromImages([mat112], 1.0 / 127.5, (112, 112), (127.5, 127.5, 127.5), swapRB=True)
        with self._khoa:
            return self.rec.run(None, {self.rec_vao: blob})[0].flatten().astype(np.float32)

    def rut_vector(self, img, mat):
        v = self._vector(norm_crop(img, mat.kps, 112))
        mat.embedding = v
        mat.normed_embedding = v / max(float(np.linalg.norm(v)), 1e-12)
        return mat

    def tim_mat(self, img):
        """3 nac nhanh truoc ky sau (nhu ban FaceAuth): 384 -> 640 -> phong 2x + 640 cho mat rat nho"""
        for ti_le, kt in ((1.0, (384, 384)), (1.0, (640, 640)), (2.0, (640, 640))):
            if ti_le > 1.0 and max(img.shape[:2]) > 1200:
                continue
            anh = img if ti_le == 1.0 else cv2.resize(img, None, fx=ti_le, fy=ti_le, interpolation=cv2.INTER_CUBIC)
            hop, moc = self.phat_hien(anh, kt)
            if len(hop):
                return [Mat(hop[i, :4] / ti_le, moc[i] / ti_le, hop[i, 4]) for i in range(len(hop))]
        return []


BO = BoKhuonMat()


ANH_TOI_DA_BYTE = 8_000_000      # anh khuon mat gui len (JPEG webcam ~50-300 KB)
ANH_TOI_DA_CANH = 4096
ANH_TOI_DA_DIEM = 16_000_000


def giai_ma_anh(chuoi):
    """base64 / data URL -> anh BGR; None neu hong, qua lon, hoac khai bao kich thuoc qua lon (bom giai nen: PNG vai KB
    tu xung 50000x50000 -> imdecode cap phat hang GB, lam sap ca dich vu AI). Doc KICH THUOC tu phan dau tep bang PIL
    (khong giai ma diem anh) truoc khi giai ma that."""
    import base64
    from PIL import Image
    try:
        if not isinstance(chuoi, str) or len(chuoi) > ANH_TOI_DA_BYTE * 4 // 3 + 200:
            return None
        if "," in chuoi[:100]:
            chuoi = chuoi.split(",", 1)[1]
        raw = base64.b64decode(chuoi)
        w, h = Image.open(io.BytesIO(raw)).size
        if max(w, h) > ANH_TOI_DA_CANH or w * h > ANH_TOI_DA_DIEM:
            return None
        return cv2.imdecode(np.frombuffer(raw, np.uint8), cv2.IMREAD_COLOR)
    except Exception:  # noqa: BLE001
        return None


def rut_trich(img_bgr, tta=True):
    """-> (vector 512 chuan hoa L2, mat lon nhat, so mat) — y het extract_embedding cua FaceAuth"""
    BO.nap()
    mats = BO.tim_mat(img_bgr)
    if not mats:
        return None, None, 0
    mat = max(mats, key=lambda f: (f.bbox[2] - f.bbox[0]) * (f.bbox[3] - f.bbox[1]))
    BO.rut_vector(img_bgr, mat)
    mat.dolon_vector = float(np.linalg.norm(mat.embedding))
    emb = mat.normed_embedding.astype(np.float32)
    if tta:
        # lat ngang CHINH khuon mat nay (doi trai/phai cac diem moc) -> vector on dinh hon + diem doi xung (FaceQAN)
        w = img_bgr.shape[1]
        kp = mat.kps.copy()
        kp[:, 0] = w - kp[:, 0]
        lat = Mat([w - mat.bbox[2], mat.bbox[1], w - mat.bbox[0], mat.bbox[3]], kp[[1, 0, 2, 4, 3]], mat.det_score)
        BO.rut_vector(cv2.flip(img_bgr, 1), lat)
        mat.doi_xung = float(np.dot(emb, lat.normed_embedding))
        tong = emb + lat.normed_embedding
        if np.linalg.norm(tong) > 1e-6:
            emb = (tong / np.linalg.norm(tong)).astype(np.float32)
    return emb, mat, len(mats)


def suc_khoe():
    return {"ok": BO.det is not None or BO.loi is None, "service": "face-ai", "noi": "dich vu AI thi giac SmartPort",
            "model": "SCRFD-10GF + ArcFace R50 WebFace600K (buffalo_l) + MiniFASNet", "thietBi": BO.thiet_bi,
            "version": "3.0.0", "tinh_nang": ["TTA lat ngang", "cham chat luong FIQA", "uoc luong goc dau", "dem so mat"]}


def trich(yc):
    """POST /api/extract cua ban FaceAuth — dau vao / dau ra giu nguyen"""
    t0 = time.perf_counter()
    img = giai_ma_anh(yc.get("image") or "")
    if img is None:
        return dict(ok=False, status="bad_image", message="Ảnh không hợp lệ.")
    emb, mat, so_mat = rut_trich(img, tta=bool(yc.get("tta", True)))
    if emb is None:
        return dict(ok=False, status="no_face", message="Không tìm thấy khuôn mặt trong ảnh.", so_mat=0)
    lv = kms.check_liveness_detail(img, mat)
    cl = kmcl.cham_chat_luong(img, mat, khi_dang_ky=bool(yc.get("dang_ky", False)))
    return dict(
        ok=True, status="success", message="",
        embedding=[round(float(v), 6) for v in emb.tolist()],
        liveness=round(float(lv["final"]), 3),
        liveness_model=round(float(lv["model"]), 3) if lv.get("model") is not None else None,
        det_score=round(float(mat.det_score), 3), so_mat=int(so_mat),
        chat_luong={k: (float(v) if isinstance(v, (np.floating, np.integer)) else v) for k, v in cl.items()},
        kps=[[round(float(p[0]), 1), round(float(p[1]), 1)] for p in mat.kps],
        ms=round((time.perf_counter() - t0) * 1000, 1))
