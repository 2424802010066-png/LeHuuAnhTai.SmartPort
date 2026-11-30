using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;
using System.Linq;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using SmartPort.Api.Dtos;
using SmartPort.Api.HaTang;
using SmartPort.Models;

namespace SmartPort.Api.Controllers.TaiXeDoiSoat
{
    /// <summary>
    /// Tài liệu trong hồ sơ tài xế (23/11/2026): ảnh tờ phiếu thông tin tài xế chụp bằng camera (đã làm phẳng) + các trường
    /// AI đọc được, ảnh biển số xe / mã container do camera AI chốt, thông tin cân xe (lấy từ phiếu cân hoặc nhập tay).
    /// Trang hồ sơ còn hiện lịch sử phiếu cân và lượt qua cổng của các biển số tài xế từng lái.
    /// Đây là DỮ LIỆU CÁ NHÂN — chỉ Admin/Nhân viên đã đăng nhập.
    /// </summary>
    [Route("api/ho-so-tai-xe")]
    [Authorize(Roles = "Admin,NhanVien")]
    public class TaiLieuTaiXeController : ApiGocController
    {
        /// <summary>Ảnh data URL tối đa ~3 MB ký tự (ảnh JPEG đã nén ở trình duyệt / dịch vụ AI)</summary>
        private const int ANH_TOI_DA = 3_000_000;
        private const int NOI_DUNG_TOI_DA = 20_000;
        /// <summary>Moi tai xe toi da 100 tai lieu (chan 1 may tram loi gui lap vo han anh 2 MB)</summary>
        private const int TAI_LIEU_TOI_DA = 100;
        private static readonly string[] LOAI = { TaiLieuTaiXe.PhieuThongTin, TaiLieuTaiXe.BienSo, TaiLieuTaiXe.Container, TaiLieuTaiXe.CanXe };

        private readonly AppDb db;

        public TaiLieuTaiXeController(AppDb db)
        {
            this.db = db;
        }

        /// <summary>
        /// Toàn bộ tài liệu của một tài xế (mới nhất trước) + phiếu cân và lượt qua cổng gần nhất của các biển số tài xế
        /// từng lái (biển số trong hồ sơ + biển số camera đã chụp).
        /// </summary>
        [HttpGet("{id:int}/tai-lieu")]
        [ProducesResponseType(typeof(TaiLieuHoSoDto), StatusCodes.Status200OK)]
        [ProducesResponseType(typeof(ThongBaoDto), StatusCodes.Status404NotFound)]
        public ActionResult<TaiLieuHoSoDto> DanhSach(int id)
        {
            var tx = db.TaiXes.Find(id);
            if (tx == null) return KhongThay("Không tìm thấy hồ sơ tài xế #" + id + ".");

            // KHONG doc cot anh (moi anh toi ~2 MB): trang ho so tai tung anh qua GET tai-lieu/{maTL}/anh khi can hien
            var taiLieu = db.TaiLieuTaiXes.Where(t => t.MaTX == id).OrderByDescending(t => t.NgayTao).ThenByDescending(t => t.MaTL)
                .Take(TAI_LIEU_TOI_DA)
                .Select(t => new TaiLieuTaiXeDto
                {
                    MaTL = t.MaTL,
                    Loai = t.Loai,
                    GiaTri = t.GiaTri,
                    CoAnh = t.AnhBase64 != null,
                    NoiDung = t.NoiDung,
                    CanTongKg = t.CanTongKg,
                    CanBiKg = t.CanBiKg,
                    CanHangKg = t.CanHangKg,
                    SoPhieuCan = t.SoPhieuCan,
                    NguoiTao = t.NguoiTao,
                    NgayTao = t.NgayTao
                }).ToList();

            // Bien so cua tai xe: trong ho so + camera da chot. So sanh bo dau ngan cach ("51C-638.72" = "51C63872")
            var bienSo = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            if (!string.IsNullOrWhiteSpace(tx.BienSo)) bienSo.Add(BoNganCach(tx.BienSo));
            foreach (var t in taiLieu.Where(t => t.Loai == TaiLieuTaiXe.BienSo && !string.IsNullOrWhiteSpace(t.GiaTri)))
                bienSo.Add(BoNganCach(t.GiaTri));
            var soCont = taiLieu.Where(t => t.Loai == TaiLieuTaiXe.Container && !string.IsNullOrWhiteSpace(t.GiaTri))
                .Select(t => t.GiaTri.Trim().ToUpperInvariant()).Distinct().ToList();

            var dsBien = bienSo.ToList();
            var phieuCan = dsBien.Count == 0 && soCont.Count == 0
                ? new List<PhieuCanTaiXeDto>()
                : db.PhieuCans
                    .Where(p => dsBien.Contains(p.BienSoXe.Replace("-", "").Replace(".", "").Replace(" ", ""))
                                || (p.SoCont != null && soCont.Contains(p.SoCont)))
                    .OrderByDescending(p => p.Luc2 ?? p.Luc1).Take(10).ToList()
                    .Select(p => new PhieuCanTaiXeDto
                    {
                        MaPC = p.MaPC,
                        SoPhieu = p.SoPhieu,
                        BienSoXe = p.BienSoXe,
                        SoCont = p.SoCont,
                        CanLan1 = p.CanLan1,
                        CanLan2 = p.CanLan2,
                        KhoiLuongHang = p.KhoiLuongHang,
                        Luc1 = p.Luc1,
                        Luc2 = p.Luc2
                    }).ToList();

            var luotXe = dsBien.Count == 0
                ? new List<LuotXeTaiXeDto>()
                : db.XeRaVaos.Where(x => x.MaTX == id || dsBien.Contains(x.BienSo.Replace("-", "").Replace(".", "").Replace(" ", "")))
                    .OrderByDescending(x => x.ThoiGian).Take(10).ToList()
                    .Select(x => new LuotXeTaiXeDto { MaXV = x.MaXV, BienSo = x.BienSo, AnhXe = x.AnhXe, ThoiGian = x.ThoiGian, SoCont = x.SoCont })
                    .ToList();

            return new TaiLieuHoSoDto
            {
                MaTX = id,
                TaiLieu = taiLieu,
                PhieuCan = phieuCan,
                LuotXe = luotXe
            };
        }

        /// <summary>Ảnh của một tài liệu (JPEG / PNG / WebP) — trang hồ sơ tải từng ảnh bằng fetch có token.</summary>
        [HttpGet("tai-lieu/{maTL:int}/anh")]
        [ProducesResponseType(StatusCodes.Status200OK)]
        [ProducesResponseType(typeof(ThongBaoDto), StatusCodes.Status404NotFound)]
        public IActionResult Anh(int maTL)
        {
            var anh = db.TaiLieuTaiXes.Where(t => t.MaTL == maTL).Select(t => t.AnhBase64).FirstOrDefault();
            var tach = TachDataUrl(anh);
            if (tach == null) return KhongThay("Tài liệu #" + maTL + " không có ảnh.");
            // du lieu ca nhan: cho phep trinh duyet giu tam (private), khong cho proxy / CDN luu
            Response.Headers["Cache-Control"] = "private, max-age=600";
            return File(tach.Value.Byte, tach.Value.Loai);
        }

        /// <summary>Phiếu cân gần nhất của một biển số / số container — bước "cân xe" khi lập hồ sơ bằng camera.</summary>
        [HttpGet("phieu-can-gan-nhat")]
        [ProducesResponseType(typeof(PhieuCanTaiXeDto), StatusCodes.Status200OK)]
        public ActionResult<PhieuCanTaiXeDto> PhieuCanGanNhat([FromQuery] string bienSo, [FromQuery] string soCont)
        {
            var bs = BoNganCach((bienSo ?? "").Trim().ToUpperInvariant());
            var sc = (soCont ?? "").Trim().ToUpperInvariant();
            if (bs.Length == 0 && sc.Length == 0) return Loi("Cần biển số hoặc số container.");
            var p = db.PhieuCans
                .Where(x => (bs.Length > 0 && x.BienSoXe.Replace("-", "").Replace(".", "").Replace(" ", "") == bs)
                            || (sc.Length > 0 && x.SoCont == sc))
                .OrderByDescending(x => x.Luc2 ?? x.Luc1).FirstOrDefault();
            if (p == null) return Ok(new PhieuCanTaiXeDto { Co = false });
            return new PhieuCanTaiXeDto
            {
                Co = true,
                MaPC = p.MaPC,
                SoPhieu = p.SoPhieu,
                BienSoXe = p.BienSoXe,
                SoCont = p.SoCont,
                CanLan1 = p.CanLan1,
                CanLan2 = p.CanLan2,
                KhoiLuongHang = p.KhoiLuongHang,
                Luc1 = p.Luc1,
                Luc2 = p.Luc2
            };
        }

        /// <summary>Thêm một tài liệu vào hồ sơ tài xế (ảnh phiếu thông tin, ảnh biển số, ảnh mã container, cân xe).</summary>
        [HttpPost("{id:int}/tai-lieu")]
        [ProducesResponseType(typeof(ThaoTacDto), StatusCodes.Status200OK)]
        [ProducesResponseType(typeof(ThongBaoDto), StatusCodes.Status400BadRequest)]
        [ProducesResponseType(typeof(ThongBaoDto), StatusCodes.Status404NotFound)]
        public IActionResult Them(int id, [FromBody] ThemTaiLieuTaiXeDto yc)
        {
            if (yc == null) return Loi("Thiếu dữ liệu tài liệu.");
            var tx = db.TaiXes.Find(id);
            if (tx == null) return KhongThay("Không tìm thấy hồ sơ tài xế #" + id + ".");
            var loai = (yc.Loai ?? "").Trim();
            if (!LOAI.Contains(loai)) return Loi("Loại tài liệu phải là PhieuThongTin, BienSo, Container hoặc CanXe.");

            var anh = string.IsNullOrWhiteSpace(yc.Anh) ? null : yc.Anh.Trim();
            if (anh != null)
            {
                if (!(anh.StartsWith("data:image/jpeg;base64,") || anh.StartsWith("data:image/png;base64,") || anh.StartsWith("data:image/webp;base64,")))
                    return Loi("Ảnh phải là data URL JPEG / PNG / WebP.");
                if (anh.Length > ANH_TOI_DA) return Loi("Ảnh quá lớn (tối đa khoảng 2 MB) — thu nhỏ ảnh rồi gửi lại.");
                var tach = TachDataUrl(anh);
                if (tach == null) return Loi("Ảnh không phải base64 hợp lệ.");
                // nhan "image/png" nhung noi dung khong phai anh -> tu choi (kiem chu ky dau tep)
                if (!DungChuKy(tach.Value.Byte, tach.Value.Loai)) return Loi("Nội dung không đúng định dạng ảnh đã khai báo.");
            }
            if (loai != TaiLieuTaiXe.CanXe && anh == null) return Loi("Tài liệu này cần ảnh chụp.");
            if (yc.NoiDung != null && yc.NoiDung.Length > NOI_DUNG_TOI_DA) return Loi("Nội dung quá dài.");
            if (db.TaiLieuTaiXes.Count(t => t.MaTX == id) >= TAI_LIEU_TOI_DA)
                return Loi("Hồ sơ đã có " + TAI_LIEU_TOI_DA + " tài liệu — xóa bớt tài liệu cũ rồi thêm.");

            var giaTri = string.IsNullOrWhiteSpace(yc.GiaTri) ? null : yc.GiaTri.Trim().ToUpperInvariant();
            if (giaTri != null && giaTri.Length > 30) return Loi("Giá trị quá dài (tối đa 30 ký tự).");
            if (loai == TaiLieuTaiXe.CanXe)
            {
                if (yc.CanTongKg == null && yc.CanHangKg == null && yc.CanBiKg == null) return Loi("Nhập ít nhất một khối lượng cân (kg).");
                foreach (var kg in new[] { yc.CanTongKg, yc.CanBiKg, yc.CanHangKg })
                    if (kg != null && (kg < 0 || kg > 200_000)) return Loi("Khối lượng cân phải trong khoảng 0 – 200.000 kg.");
            }

            var tl = new TaiLieuTaiXe
            {
                MaTX = id,
                Loai = loai,
                GiaTri = giaTri,
                AnhBase64 = anh,
                NoiDung = yc.NoiDung,
                CanTongKg = yc.CanTongKg,
                CanBiKg = yc.CanBiKg,
                CanHangKg = yc.CanHangKg,
                SoPhieuCan = string.IsNullOrWhiteSpace(yc.SoPhieuCan) ? null : yc.SoPhieuCan.Trim(),
                NguoiTao = NguoiDung,
                NgayTao = DateTime.Now
            };
            db.TaiLieuTaiXes.Add(tl);
            // camera chot bien so moi cho tai xe chua co bien so -> dien luon vao ho so
            if (loai == TaiLieuTaiXe.BienSo && giaTri != null && string.IsNullOrWhiteSpace(tx.BienSo)) tx.BienSo = giaTri;
            db.SaveChanges();

            GhiNhatKy("Thêm " + TenLoai(loai) + " vào hồ sơ tài xế " + tx.HoTen + " (" + tx.SoGiayTo + ")");
            var dto = SangDto(tl);
            dto.Anh = null;                 // khong gui lai anh vua tai len
            return XongViec("Đã lưu " + TenLoai(loai) + " vào hồ sơ " + tx.HoTen + ".", tl.MaTL, dto);
        }

        /// <summary>Xóa một tài liệu khỏi hồ sơ tài xế.</summary>
        [HttpDelete("tai-lieu/{maTL:int}")]
        [ProducesResponseType(typeof(ThaoTacDto), StatusCodes.Status200OK)]
        [ProducesResponseType(typeof(ThongBaoDto), StatusCodes.Status404NotFound)]
        public IActionResult Xoa(int maTL)
        {
            var tl = db.TaiLieuTaiXes.Find(maTL);
            if (tl == null) return KhongThay("Không tìm thấy tài liệu #" + maTL + ".");
            db.TaiLieuTaiXes.Remove(tl);
            db.SaveChanges();
            GhiNhatKy("Xóa " + TenLoai(tl.Loai) + " #" + maTL + " khỏi hồ sơ tài xế #" + tl.MaTX);
            return XongViec("Đã xóa tài liệu.", maTL);
        }

        private static string TenLoai(string loai) => loai switch
        {
            TaiLieuTaiXe.PhieuThongTin => "phiếu thông tin",
            TaiLieuTaiXe.BienSo => "ảnh biển số",
            TaiLieuTaiXe.Container => "ảnh mã container",
            TaiLieuTaiXe.CanXe => "thông tin cân xe",
            _ => "tài liệu"
        };

        private static TaiLieuTaiXeDto SangDto(TaiLieuTaiXe t) => new TaiLieuTaiXeDto
        {
            MaTL = t.MaTL,
            Loai = t.Loai,
            GiaTri = t.GiaTri,
            Anh = t.AnhBase64,
            CoAnh = t.AnhBase64 != null,
            NoiDung = t.NoiDung,
            CanTongKg = t.CanTongKg,
            CanBiKg = t.CanBiKg,
            CanHangKg = t.CanHangKg,
            SoPhieuCan = t.SoPhieuCan,
            NguoiTao = t.NguoiTao,
            NgayTao = t.NgayTao
        };

        /// <summary>"data:image/jpeg;base64,...." -> (byte, kieu MIME); null neu khong phai data URL anh base64 hop le</summary>
        internal static (byte[] Byte, string Loai)? TachDataUrl(string anh)
        {
            if (string.IsNullOrEmpty(anh) || !anh.StartsWith("data:image/")) return null;
            var phay = anh.IndexOf(',');
            var dau = phay > 0 ? anh.Substring(5, phay - 5) : "";
            if (!dau.EndsWith(";base64")) return null;
            var loai = dau.Substring(0, dau.Length - ";base64".Length);
            if (loai != "image/jpeg" && loai != "image/png" && loai != "image/webp") return null;
            try
            {
                return (Convert.FromBase64String(anh.Substring(phay + 1)), loai);
            }
            catch (FormatException)
            {
                return null;
            }
        }

        internal static bool DungChuKy(byte[] b, string loai) => loai switch
        {
            "image/jpeg" => b.Length > 3 && b[0] == 0xFF && b[1] == 0xD8 && b[2] == 0xFF,
            "image/png" => b.Length > 8 && b[0] == 0x89 && b[1] == 0x50 && b[2] == 0x4E && b[3] == 0x47,
            "image/webp" => b.Length > 12 && b[0] == (byte)'R' && b[1] == (byte)'I' && b[2] == (byte)'F' && b[3] == (byte)'F'
                            && b[8] == (byte)'W' && b[9] == (byte)'E' && b[10] == (byte)'B' && b[11] == (byte)'P',
            _ => false
        };

        private static string BoNganCach(string bienSo) => (bienSo ?? "").Replace("-", "").Replace(".", "").Replace(" ", "").ToUpperInvariant();
    }

    // =====================================================================
    // DTO
    // =====================================================================

    public class ThemTaiLieuTaiXeDto
    {
        /// <summary>PhieuThongTin / BienSo / Container / CanXe</summary>
        [Required] public string Loai { get; set; }
        /// <summary>Biển số / số container / số phiếu cân</summary>
        public string GiaTri { get; set; }
        /// <summary>data:image/jpeg;base64,... (bắt buộc trừ CanXe)</summary>
        public string Anh { get; set; }
        /// <summary>JSON tùy ý: trường AI đọc được, độ tin cậy...</summary>
        public string NoiDung { get; set; }
        public decimal? CanTongKg { get; set; }
        public decimal? CanBiKg { get; set; }
        public decimal? CanHangKg { get; set; }
        public string SoPhieuCan { get; set; }
    }

    public class TaiLieuTaiXeDto
    {
        public int MaTL { get; set; }
        public string Loai { get; set; }
        public string GiaTri { get; set; }
        /// <summary>Chỉ có khi vừa thêm (danh sách hồ sơ KHÔNG kèm ảnh — tải qua GET tai-lieu/{maTL}/anh)</summary>
        public string Anh { get; set; }
        public bool CoAnh { get; set; }
        public string NoiDung { get; set; }
        public decimal? CanTongKg { get; set; }
        public decimal? CanBiKg { get; set; }
        public decimal? CanHangKg { get; set; }
        public string SoPhieuCan { get; set; }
        public string NguoiTao { get; set; }
        public DateTime NgayTao { get; set; }
    }

    public class PhieuCanTaiXeDto
    {
        /// <summary>false = chưa có phiếu cân nào (chỉ dùng ở phieu-can-gan-nhat)</summary>
        public bool Co { get; set; } = true;
        public int MaPC { get; set; }
        public string SoPhieu { get; set; }
        public string BienSoXe { get; set; }
        public string SoCont { get; set; }
        public decimal CanLan1 { get; set; }
        public decimal? CanLan2 { get; set; }
        public decimal? KhoiLuongHang { get; set; }
        public DateTime Luc1 { get; set; }
        public DateTime? Luc2 { get; set; }
    }

    public class LuotXeTaiXeDto
    {
        public int MaXV { get; set; }
        public string BienSo { get; set; }
        public string AnhXe { get; set; }
        public string SoCont { get; set; }
        public DateTime ThoiGian { get; set; }
    }

    public class TaiLieuHoSoDto
    {
        public int MaTX { get; set; }
        public List<TaiLieuTaiXeDto> TaiLieu { get; set; }
        public List<PhieuCanTaiXeDto> PhieuCan { get; set; }
        public List<LuotXeTaiXeDto> LuotXe { get; set; }
    }
}
