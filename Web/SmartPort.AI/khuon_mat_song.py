"""
====================  LIVENESS DETECTION (CHỐNG GIẢ MẠO)  ====================
Mục tiêu: phân biệt NGƯỜI THẬT trước camera với ẢNH IN / ẢNH TRÊN MÀN HÌNH
điện thoại giơ lên trước webcam (presentation attack).

Chiến lược 2 tầng:

TẦNG 1 — Heuristic phân tích ảnh (luôn chạy, không cần model):
  * Độ nét (phương sai Laplacian): ảnh chụp lại màn hình thường bị mờ/moire.
  * Texture tần số cao (so khớp mẫu moiré): màn hình phát lại tạo sọc lưới.
  * Độ bão hoà màu & dải sáng: ảnh in thường "bệt" màu, dải sáng hẹp.
  * Kích thước khuôn mặt so với khung hình: mặt quá nhỏ khó tin cậy.
  Mỗi tiêu chí cho điểm [0..1], lấy trung bình có trọng số.

TẦNG 2 — (Tuỳ chọn, nếu tải model) MiniFASNet của InsightFace/Silent-Face:
  Nếu bạn tải model ONNX silent-face đặt vào backend/models/, code sẽ tự
  ưu tiên dùng model; nếu không có thì dùng heuristic Tầng 1.

LƯU Ý TRUNG THỰC: heuristic KHÔNG chống được mọi kiểu tấn công (video phát
lại chất lượng cao, mặt nạ 3D...). Sản phẩm thương mại cần model liveness
chuyên dụng + thử thách chủ động (nháy mắt, quay đầu theo lệnh).
"""
import os

import cv2
import numpy as np

# Đường dẫn model liveness chuyên dụng (tuỳ chọn)
# SmartPort (23/11/2026): chep tu du an FaceAuth cung tac gia; mo hinh dat trong trong_so/khuon_mat/
_MODEL_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "trong_so", "khuon_mat", "liveness.onnx")
_onnx_session = None


def _try_load_onnx():
    """Nạp model liveness ONNX nếu người dùng đã tải về (không bắt buộc)."""
    global _onnx_session
    if _onnx_session is not None:
        return _onnx_session
    if os.path.isfile(_MODEL_PATH):
        try:
            import onnxruntime as ort
            _onnx_session = ort.InferenceSession(
                _MODEL_PATH, providers=["CPUExecutionProvider"]
            )
        except Exception:
            _onnx_session = None
    return _onnx_session


# ---------------------- TẦNG 1: HEURISTIC ----------------------
def _score_sharpness(gray: np.ndarray) -> float:
    """
    Phương sai Laplacian. NỚI cho webcam laptop (thường mờ nhẹ):
      <10: cực mờ -> 0 ; >=60: đủ nét -> 1
    """
    v = cv2.Laplacian(gray, cv2.CV_64F).var()
    return float(np.clip((v - 10.0) / 50.0, 0.0, 1.0))


def _score_moire(gray: np.ndarray) -> float:
    """
    Phát hiện vân moiré của màn hình bằng phổ tần số (FFT).
    Trả điểm CAO nếu KHÔNG thấy moiré (tức là "sạch").
    LƯU Ý: frame webcam gửi lên đã nén JPEG nên cũng sinh năng lượng
    tần số cao — vì vậy chỉ PHẠT khi ratio cao RÕ RỆT (>= 0.9),
    tránh nhầm người thật thành màn hình.
    """
    small = cv2.resize(gray, (256, 256))
    f = np.fft.fftshift(np.fft.fft2(small.astype(np.float32)))
    mag = np.log1p(np.abs(f))
    h, w = mag.shape
    cy, cx = h // 2, w // 2
    # Vùng tần số cao = toàn phổ trừ hình tròn bán kính 40 quanh tâm
    yy, xx = np.ogrid[:h, :w]
    high_mask = ((yy - cy) ** 2 + (xx - cx) ** 2) > 40 ** 2
    high_energy = mag[high_mask].mean()
    low_energy = mag[~high_mask].mean() + 1e-6
    ratio = high_energy / low_energy          # màn hình phát lại -> ratio cao
    #  ratio <=0.72 sạch -> 1 ; >=0.90 nghi ngờ rõ -> 0
    return float(np.clip((0.90 - ratio) / 0.18, 0.0, 1.0))


def _score_color(img_bgr: np.ndarray) -> float:
    """Ảnh in/đen trắng có độ bão hoà thấp bất thường."""
    hsv = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2HSV)
    sat_mean = hsv[:, :, 1].mean()            # 0..255
    #  <15: gần như xám (ảnh in) -> 0 ; >=45 -> 1
    return float(np.clip((sat_mean - 15.0) / 30.0, 0.0, 1.0))


def _score_face_size(face_bbox, img_shape) -> float:
    """Mặt phải đủ lớn (>=12% chiều cao khung hình) mới đáng tin."""
    x1, y1, x2, y2 = face_bbox
    face_h = y2 - y1
    ratio = face_h / img_shape[0]
    return float(np.clip((ratio - 0.08) / 0.10, 0.0, 1.0))


def heuristic_liveness(img_bgr: np.ndarray, face_bbox) -> float:
    """Tổng hợp điểm heuristic [0..1] (có trọng số)."""
    gray = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2GRAY)

    # Cắt vùng mặt (nới rộng 20%) để chấm điểm tập trung vào chủ thể
    x1, y1, x2, y2 = [int(v) for v in face_bbox]
    pad_x, pad_y = int((x2 - x1) * 0.2), int((y2 - y1) * 0.2)
    x1, y1 = max(0, x1 - pad_x), max(0, y1 - pad_y)
    x2, y2 = min(img_bgr.shape[1], x2 + pad_x), min(img_bgr.shape[0], y2 + pad_y)
    crop = img_bgr[y1:y2, x1:x2]
    crop_gray = gray[y1:y2, x1:x2]
    if crop.size == 0:
        return 0.0

    s_sharp = _score_sharpness(crop_gray)
    s_moire = _score_moire(crop_gray)
    s_color = _score_color(crop)
    s_size = _score_face_size(face_bbox, img_bgr.shape)

    # Trọng số CÂN BẰNG CHO WEBCAM: màu da tự nhiên + kích thước mặt là
    # tín hiệu ổn định nhất; moiré/độ nét dễ nhiễu bởi JPEG nên giảm vai trò.
    score = 0.20 * s_moire + 0.25 * s_sharp + 0.30 * s_color + 0.25 * s_size
    return float(score)


# ---------------------- TẦNG 2: MODEL MiniFASNet ----------------------
def _crop_vuong(img_bgr: np.ndarray, bbox, ti_le: float) -> np.ndarray:
    """
    Cắt vùng VUÔNG quanh tâm mặt với hệ số mở rộng cho trước.

    QUAN TRỌNG: khi khung cắt tràn ra ngoài mép ảnh, ta ĐỆM ĐEN cho đủ vuông
    thay vì cắt cụt. Bản cũ cắt cụt -> khi người đứng lệch về mép trái/phải,
    model nhận ảnh mặt bị KÉO MÉO (vd tỉ lệ 1.35:1) và chấm oan thành "giả".
    """
    h, w = img_bgr.shape[:2]
    x1, y1, x2, y2 = [int(v) for v in bbox]
    cx, cy = (x1 + x2) // 2, (y1 + y2) // 2
    nua = max(1, int(max(x2 - x1, y2 - y1) * ti_le / 2))

    xa, ya, xb, yb = cx - nua, cy - nua, cx + nua, cy + nua
    khung = np.zeros((yb - ya, xb - xa, 3), dtype=img_bgr.dtype)   # nền đen
    sx1, sy1 = max(0, xa), max(0, ya)
    sx2, sy2 = min(w, xb), min(h, yb)
    if sx2 <= sx1 or sy2 <= sy1:
        raise ValueError("crop rong")
    khung[sy1 - ya:sy2 - ya, sx1 - xa:sx2 - xa] = img_bgr[sy1:sy2, sx1:sx2]
    return khung


def _model_prob_real(sess, img_bgr: np.ndarray, bbox) -> float:
    """
    Chạy model AntiSpoofing_bin_1.5_128 (Silent-Face / MiniFASNet) ở NHIỀU
    TỈ LỆ CẮT rồi lấy trung bình xác suất:
      * 1.5x — đúng tỉ lệ model được huấn luyện, nhìn kỹ kết cấu da
      * 2.2x — nhìn rộng hơn, thấy được VIỀN của vật tấn công (mép ảnh in,
               khung điện thoại) — tín hiệu mà crop hẹp không bao giờ thấy
    Đầu ra: softmax 2 lớp, lớp 0 = NGƯỜI THẬT (đã kiểm chứng thực nghiệm).
    """
    inp_name = sess.get_inputs()[0].name
    diem = []
    for ti_le in (1.5, 2.2):
        try:
            crop = _crop_vuong(img_bgr, bbox, ti_le)
        except ValueError:
            continue
        x = cv2.resize(crop, (128, 128)).transpose(2, 0, 1)[None].astype(np.float32) / 255.0
        out = sess.run(None, {inp_name: x})[0]
        e = np.exp(out - out.max())
        probs = (e / e.sum()).flatten()
        diem.append(float(probs[0]))
    if not diem:
        raise ValueError("crop rong")
    return float(np.mean(diem))


# ---------------------- API CHÍNH ----------------------
def check_liveness_detail(img_bgr: np.ndarray, face) -> dict:
    """
    Trả về dict {final, model, heuristic} — điểm liveness [0..1].

    KẾT HỢP 2 TẦNG (ensemble) thay vì tin 1 nguồn duy nhất:
      * model MiniFASNet: rất giỏi bắt ảnh phát lại THẬT, nhưng dễ chấm
        oan webcam mờ/nhiễu thành "giả".
      * heuristic: thân thiện webcam, bắt được ảnh in đen trắng/màu bệt.
    final = 0.6 * model + 0.4 * heuristic — cân bằng bảo mật & tiện dụng.
    Nếu không có model -> dùng heuristic thuần.
    """
    heur = heuristic_liveness(img_bgr, face.bbox)
    sess = _try_load_onnx()
    if sess is None:
        return {"final": heur, "model": None, "heuristic": heur}
    try:
        mreal = _model_prob_real(sess, img_bgr, face.bbox)
    except Exception:
        return {"final": heur, "model": None, "heuristic": heur}
    final = 0.6 * mreal + 0.4 * heur
    return {"final": float(final), "model": float(mreal), "heuristic": float(heur)}


def check_liveness(img_bgr: np.ndarray, face) -> float:
    """Giu tuong thich cu: chi tra diem cuoi cung."""
    return check_liveness_detail(img_bgr, face)["final"]
