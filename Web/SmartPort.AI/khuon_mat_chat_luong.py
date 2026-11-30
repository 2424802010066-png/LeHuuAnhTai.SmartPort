"""
==============  CHẤM CHẤT LƯỢNG ẢNH KHUÔN MẶT (FIQA rút gọn)  ==============
Vì sao cần: sai số nhận diện KHÔNG chủ yếu đến từ model, mà đến từ ảnh đầu
vào tệ — mặt quá nhỏ, mờ, ngược sáng, nghiêng quá nhiều. Chặn sớm những
khung hình như vậy (và HƯỚNG DẪN người dùng sửa) làm tăng độ chính xác thực
tế hơn hẳn việc đổi sang model to hơn.

Bộ chỉ số bám theo các thành phần chất lượng của ISO/IEC 29794-5 mà có thể
tính bằng công thức đóng (không cần thêm model — một model FIQA riêng sẽ
tốn 100-400ms/khung trên CPU, không đáng):

  1. IOD — khoảng cách 2 mắt tính bằng PIXEL ảnh gốc. Đây mới là thước đo
     đúng cho "mặt đủ lớn chưa" (tỉ lệ mặt/khung vô nghĩa vì phụ thuộc độ
     phân giải camera). ISO/IEC 39794-5 khuyến nghị >= 90px cho ảnh chân
     dung chuẩn; >= 32px là sàn an toàn cho đăng nhập.
  2. Độ nét — phương sai Laplacian đo TRÊN ẢNH ĐÃ CĂN CHỈNH 112x112, chuẩn
     hóa theo độ tương phản. Đo trên ảnh gốc sẽ phụ thuộc kích thước mặt và
     độ sáng, nên cùng một ngưỡng không dùng được cho 2 webcam khác nhau.
  3. Độ sáng / tương phản — cũng đo trên ảnh đã căn chỉnh.
  4. Góc đầu (yaw/pitch/roll) ước lượng từ 5 điểm mốc SCRFD.
  5. Độ lớn vector ArcFace (MagFace) + độ đồng thuận ảnh lật (FaceQAN) —
     2 tín hiệu "mức dễ nhận ra" lấy miễn phí từ chính model nhận diện.
  6. det_score của bộ phát hiện mặt.

Trả về: điểm 0..100, danh sách vấn đề, và MỘT câu gợi ý tiếng Việt để hiển
thị ngay cho người dùng ("Hãy lại gần camera hơn", "Ảnh bị mờ"...).
"""
import cv2
import numpy as np

# SmartPort (23/11/2026): chep tu du an FaceAuth cung tac gia. Khong dung goi insightface nua —
# khuon_mat.py tu cai norm_crop (giong het insightface.utils.face_align) va gan vao bien face_align duoi day.
face_align = None

# ---- Ngưỡng (tinh chỉnh cho webcam laptop phổ thông) ----
MIN_IOD = 32.0              # px — sàn cho ĐĂNG NHẬP
GOOD_IOD = 68.0             # px — từ đây là thoải mái
MIN_IOD_ENROLL = 55.0       # px — sàn cho ĐĂNG KÝ (mẫu phải tốt hơn ảnh quét)
# Ngưỡng độ nét ĐO THỰC NGHIỆM trên ảnh căn chỉnh 112px (thang ~0..2000):
#   mặt nét 1849 · làm mờ 15x15 -> 1136 · mờ 31x31 -> 493 · mờ 51x51 -> 226
MIN_SHARP = 380.0
GOOD_SHARP = 1300.0
MIN_BRIGHT, MAX_BRIGHT = 45.0, 225.0
MAX_YAW = 32.0              # độ — quay ngang quá mức này thì mất nét đặc trưng
# CẢNH BÁO: pitch ước lượng từ 5 điểm mốc là chỉ số THÔ NHẤT trong ba góc
# (phụ thuộc tỉ lệ mặt từng người: mũi cao/thấp, mặt dài/ngắn). Đo thực tế
# thấy mặt bình thường có thể ra tới ~38 độ. Vì vậy pitch chỉ dùng làm tín
# hiệu THAM KHẢO (trừ điểm nhẹ), KHÔNG chặn cứng như yaw/roll.
MAX_PITCH = 45.0            # độ — ngửa/cúi (ngưỡng nới, chỉ cảnh báo)
MAX_ROLL = 28.0             # độ — nghiêng đầu (dễ sửa nhất)
MIN_DOI_XUNG = 0.60         # cosine ảnh gốc vs ảnh lật — dưới mức này là ảnh khó


def _clip01(v):
    return float(max(0.0, min(1.0, v)))


def uoc_luong_goc(kps):
    """
    Ước lượng góc đầu từ 5 điểm mốc SCRFD
    (thứ tự: mắt trái, mắt phải, mũi, khóe miệng trái, khóe miệng phải).

    - roll : góc nghiêng của đường nối 2 mắt (chính xác về mặt hình học)
    - yaw  : độ lệch của MŨI so với trung điểm 2 mắt, ĐÃ KHỬ ẢNH HƯỞNG CỦA
             ROLL, chuẩn hóa theo khoảng cách 2 mắt. Chính diện -> ~0.
    - pitch: vị trí MŨI giữa đường mắt và đường miệng. Chính diện ~0.52.
    Trả (yaw_deg, pitch_deg, roll_deg).
    """
    kps = np.asarray(kps, dtype=np.float32)
    if kps.shape[0] < 5:
        return 0.0, 0.0, 0.0
    mat_t, mat_p, mui, mieng_t, mieng_p = kps[0], kps[1], kps[2], kps[3], kps[4]

    giua_mat = (mat_t + mat_p) / 2.0
    giua_mieng = (mieng_t + mieng_p) / 2.0
    kc_mat = float(np.linalg.norm(mat_p - mat_t)) + 1e-6

    dx, dy = float(mat_p[0] - mat_t[0]), float(mat_p[1] - mat_t[1])
    roll = float(np.degrees(np.arctan2(dy, dx)))

    goc = np.radians(roll)
    ex, ey = float(mui[0] - giua_mat[0]), float(mui[1] - giua_mat[1])
    ngang = ex * np.cos(-goc) - ey * np.sin(-goc)
    ti_le = ngang / kc_mat
    yaw = float(np.degrees(np.arcsin(np.clip(2.0 * ti_le, -1.0, 1.0))))

    cao = float(np.linalg.norm(giua_mieng - giua_mat)) + 1e-6
    doc = (float(mui[1] - giua_mat[1]) * np.cos(-goc) + ex * np.sin(-goc)) / cao
    pitch = float((doc - 0.52) * 100.0)
    return yaw, pitch, roll


def _anh_can_chinh(img_bgr, face):
    """Cắt + căn chỉnh khuôn mặt về 112x112 chuẩn ArcFace (dùng 5 điểm mốc)."""
    kps = getattr(face, "kps", None)
    if face_align is not None and kps is not None:
        try:
            return face_align.norm_crop(img_bgr, landmark=np.asarray(kps, dtype=np.float32), image_size=112)
        except Exception:
            pass
    # Dự phòng: cắt bbox rồi resize
    h, w = img_bgr.shape[:2]
    x1, y1, x2, y2 = [int(v) for v in face.bbox]
    x1, y1 = max(0, x1), max(0, y1)
    x2, y2 = min(w, x2), min(h, y2)
    crop = img_bgr[y1:y2, x1:x2]
    if crop.size == 0:
        crop = img_bgr
    return cv2.resize(crop, (112, 112))


def cham_chat_luong(img_bgr, face, khi_dang_ky=False):
    """
    Trả dict: {score 0..100, sharpness, brightness, contrast, face_px, iod,
               yaw, pitch, roll, det_score, do_lon_vector, doi_xung,
               issues[], hint}
    """
    x1, y1, x2, y2 = [float(v) for v in face.bbox]
    face_px = max(1.0, x2 - x1)
    det = float(getattr(face, "det_score", 0.0) or 0.0)
    kps = getattr(face, "kps", None)

    # --- IOD: khoảng cách 2 mắt tính bằng pixel ảnh GỐC ---
    if kps is not None and len(kps) >= 2:
        k = np.asarray(kps, dtype=np.float32)
        iod = float(np.linalg.norm(k[1] - k[0]))
    else:
        iod = face_px * 0.38          # ước lượng thô khi thiếu điểm mốc

    # --- Đo nét/sáng TRÊN ẢNH ĐÃ CĂN CHỈNH (bất biến với kích thước mặt) ---
    aimg = _anh_can_chinh(img_bgr, face)
    xam = cv2.cvtColor(aimg, cv2.COLOR_BGR2GRAY).astype(np.float32)
    xam = cv2.GaussianBlur(xam, (3, 3), 0)      # khử nhiễu khối JPEG giả làm "nét"
    roi = xam[18:104, 14:98]                    # chỉ lấy vùng mặt, bỏ tóc/nền
    if roi.size == 0:
        roi = xam
    sharp = float(cv2.Laplacian(roi, cv2.CV_32F, ksize=3).var())
    bright = float(roi.mean())
    contrast = float(roi.std())

    yaw, pitch, roll = uoc_luong_goc(kps) if kps is not None else (0.0, 0.0, 0.0)
    do_lon = float(getattr(face, "dolon_vector", 0.0) or 0.0)
    doi_xung = getattr(face, "doi_xung", None)

    # ---- Điểm thành phần [0..1] ----
    d_size = _clip01((iod - (MIN_IOD - 4.0)) / (GOOD_IOD - MIN_IOD + 4.0))
    d_sharp = _clip01((sharp - MIN_SHARP) / (GOOD_SHARP - MIN_SHARP))
    if bright < MIN_BRIGHT or bright > MAX_BRIGHT:
        d_bright = 0.0
    elif 85.0 <= bright <= 190.0:
        d_bright = 1.0
    else:
        d_bright = _clip01(1.0 - abs(bright - 137.0) / 92.0)
    d_pose = _clip01(1.0 - (abs(yaw) / MAX_YAW) * 0.60
                         - (abs(pitch) / MAX_PITCH) * 0.18      # pitch: tín hiệu thô -> nhẹ
                         - (abs(roll) / MAX_ROLL) * 0.22)
    d_det = _clip01((det - 0.45) / 0.35)
    # Độ đồng thuận ảnh lật (FaceQAN) — chỉ có khi bật TTA
    d_sym = _clip01((doi_xung - 0.45) / 0.40) if doi_xung is not None else None

    if d_sym is None:
        score = 100.0 * (0.26 * d_size + 0.24 * d_sharp + 0.15 * d_bright
                         + 0.25 * d_pose + 0.10 * d_det)
    else:
        score = 100.0 * (0.22 * d_size + 0.20 * d_sharp + 0.12 * d_bright
                         + 0.21 * d_pose + 0.08 * d_det + 0.17 * d_sym)

    # ---- Vấn đề cụ thể + gợi ý tiếng Việt (ưu tiên lỗi nặng nhất) ----
    # TRẦN ĐIỂM: một lỗi NẶNG phải kéo tụt điểm tổng, không được để các chỉ số
    # khác "gánh" hộ. VD mặt chỉ 11px mà ảnh nét + đủ sáng vẫn phải bị chặn.
    nguong_iod = MIN_IOD_ENROLL if khi_dang_ky else MIN_IOD
    tran = 100.0
    issues, hints = [], []
    if iod < nguong_iod:
        issues.append("face_small")
        hints.append("Hãy lại gần camera hơn — khuôn mặt đang quá nhỏ để nhận diện chính xác")
        # càng nhỏ càng bị hạ nặng: đúng ngưỡng ~40 điểm, một nửa ngưỡng ~20 điểm
        tran = min(tran, 40.0 * (iod / nguong_iod))
    if face_px > img_bgr.shape[1] * 0.92:
        issues.append("too_close")
        hints.append("Mặt sát ống kính quá — hãy lùi lại một chút")
    if sharp < MIN_SHARP:
        issues.append("blurry"); hints.append("Ảnh bị mờ — giữ yên đầu và lau ống kính camera")
        tran = min(tran, 38.0)
    if bright < MIN_BRIGHT:
        issues.append("dark"); hints.append("Thiếu sáng — hãy ngồi nơi sáng hơn hoặc bật đèn")
        tran = min(tran, 38.0)
    elif bright > MAX_BRIGHT:
        issues.append("bright"); hints.append("Quá chói/ngược sáng — đừng ngồi quay lưng ra cửa sổ")
        tran = min(tran, 38.0)
    if abs(yaw) > MAX_YAW:
        issues.append("yaw"); hints.append("Đang quay mặt quá nhiều — hãy nhìn thẳng vào camera")
        tran = min(tran, 40.0)
    if abs(pitch) > MAX_PITCH:
        issues.append("pitch"); hints.append("Đầu đang ngửa/cúi quá — giữ mặt ngang tầm camera")
        tran = min(tran, 55.0)          # chỉ hạ nhẹ (ước lượng pitch không đủ tin cậy để chặn)
    if abs(roll) > MAX_ROLL:
        issues.append("roll"); hints.append("Đầu đang nghiêng — hãy giữ thẳng đầu")
        tran = min(tran, 45.0)
    if det < 0.55:
        issues.append("low_det"); hints.append("Khuôn mặt chưa rõ — đưa mặt vào giữa khung hình")
        tran = min(tran, 40.0)
    if doi_xung is not None and doi_xung < MIN_DOI_XUNG:
        issues.append("low_sym"); hints.append("Khuôn mặt bị che một phần hoặc góc khó — hãy nhìn thẳng, bỏ khẩu trang/kính râm")
        tran = min(tran, 38.0)

    score = min(score, tran)

    return {
        "score": round(float(score), 1),
        "sharpness": round(sharp, 1),
        "brightness": round(bright, 1),
        "contrast": round(contrast, 1),
        "face_px": round(face_px, 1),
        "iod": round(iod, 1),
        "yaw": round(yaw, 1),
        "pitch": round(pitch, 1),
        "roll": round(roll, 1),
        "det_score": round(det, 3),
        "do_lon_vector": round(do_lon, 2),
        "doi_xung": (round(float(doi_xung), 3) if doi_xung is not None else None),
        "issues": issues,
        "hint": hints[0] if hints else "Chất lượng ảnh tốt",
    }
