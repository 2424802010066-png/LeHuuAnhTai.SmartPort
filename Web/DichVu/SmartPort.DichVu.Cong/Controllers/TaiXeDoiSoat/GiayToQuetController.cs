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
    /// Kho giấy tờ đã quét (01/12/2026): mọi tờ giấy chụp bằng camera ở màn "Lập hồ sơ tài xế bằng camera" — phiếu thông tin,
    /// hai mặt thẻ CCCD, giấy phép lái xe, văn bản / chữ viết tay, giấy khác — kèm ảnh, loại giấy AI nhận ra, chữ đọc được
    /// và các trường. Có thể gắn vào hồ sơ tài xế (MaTX) hoặc lưu riêng. Đây là DỮ LIỆU CÁ NHÂN — chỉ Admin/Nhân viên.
    /// </summary>
    [Route("api/giay-to-quet")]
    [Authorize(Roles = "Admin,NhanVien")]
    public class GiayToQuetController : ApiGocController
    {
        private const int ANH_TOI_DA = 3_000_000;
        private const int VAN_BAN_TOI_DA = 20_000;
        private const int CO_TRANG = 30;

        private readonly AppDb db;

        public GiayToQuetController(AppDb db)
        {
            this.db = db;
        }

        /// <summary>Danh sách giấy tờ (mới nhất trước, 30 dòng / trang, KHÔNG kèm ảnh), lọc theo loại, hồ sơ, tìm trong tiêu đề + chữ.</summary>
        [HttpGet]
        [ProducesResponseType(typeof(DanhSachGiayToQuetDto), StatusCodes.Status200OK)]
        public ActionResult<DanhSachGiayToQuetDto> DanhSach([FromQuery] string loai, [FromQuery] string q, [FromQuery] int? maTX,
            [FromQuery] string soCont, [FromQuery] int trang = 1)
        {
            var ds = db.GiayToQuets.AsQueryable();
            var demTheoLoai = ds.GroupBy(g => g.Loai).Select(g => new { g.Key, SoLuong = g.Count() }).ToList()
                .ToDictionary(x => x.Key, x => x.SoLuong);
            if (!string.IsNullOrWhiteSpace(loai)) ds = ds.Where(g => g.Loai == loai.Trim());
            if (maTX != null) ds = ds.Where(g => g.MaTX == maTX);
            var sc = ChuanCont(soCont);
            if (sc != null) ds = ds.Where(g => g.SoCont == sc);
            var tu = (q ?? "").Trim();
            if (tu.Length > 0)
            {
                // tim ca so container / bien so (bo dau ngan cach: "51C63872" tim ra "51C-638.72")
                var tuGon = BoNganCach(tu);
                ds = ds.Where(g => (g.TieuDe != null && g.TieuDe.Contains(tu)) || (g.VanBan != null && g.VanBan.Contains(tu))
                                   || (g.SoCont != null && g.SoCont.Contains(tuGon))
                                   || (g.BienSo != null && g.BienSo.Replace("-", "").Replace(".", "").Replace(" ", "").Contains(tuGon)));
            }
            var tong = ds.Count();
            var soTrang = Math.Max(1, (tong + CO_TRANG - 1) / CO_TRANG);
            trang = Math.Clamp(trang, 1, soTrang);
            var dong = ds.OrderByDescending(g => g.NgayTao).ThenByDescending(g => g.MaGT)
                .Skip((trang - 1) * CO_TRANG).Take(CO_TRANG)
                .Select(g => new { g.MaGT, g.Loai, g.TieuDe, TrichDoan = g.VanBan == null ? null : g.VanBan.Substring(0, Math.Min(g.VanBan.Length, 160)), g.MaTX, g.SoCont, g.BienSo, g.NguoiTao, g.NgayTao })
                .ToList();
            var maTXs = dong.Where(d => d.MaTX != null).Select(d => d.MaTX.Value).Distinct().ToList();
            var tenTX = maTXs.Count == 0 ? new Dictionary<int, string>()
                : db.TaiXes.Where(t => maTXs.Contains(t.MaTX)).Select(t => new { t.MaTX, t.HoTen }).ToDictionary(t => t.MaTX, t => t.HoTen);
            return new DanhSachGiayToQuetDto
            {
                Tong = tong,
                Trang = trang,
                SoTrang = soTrang,
                DemTheoLoai = demTheoLoai,
                Ds = dong.Select(d => new GiayToQuetDto
                {
                    MaGT = d.MaGT,
                    Loai = d.Loai,
                    TenLoai = TenLoai(d.Loai),
                    TieuDe = d.TieuDe,
                    VanBan = d.TrichDoan,
                    MaTX = d.MaTX,
                    TenTaiXe = d.MaTX != null && tenTX.TryGetValue(d.MaTX.Value, out var ten) ? ten : null,
                    SoCont = d.SoCont,
                    BienSo = d.BienSo,
                    NguoiTao = d.NguoiTao,
                    NgayTao = d.NgayTao
                }).ToList()
            };
        }

        /// <summary>
        /// Gợi ý hồ sơ tài xế cho một tờ giấy vừa chụp, từ các số AI đọc được trên giấy: số CCCD (chắc nhất) → số container
        /// (container đã chụp trong hồ sơ, hoặc lượt xe qua cổng chở container đó) → biển số. Không thấy: co = false.
        /// </summary>
        [HttpGet("goi-y-tai-xe")]
        [ProducesResponseType(typeof(GoiYTaiXeDto), StatusCodes.Status200OK)]
        public ActionResult<GoiYTaiXeDto> GoiYTaiXe([FromQuery] string soCCCD, [FromQuery] string soCont, [FromQuery] string bienSo)
        {
            GoiYTaiXeDto Tra(int? maTX, string vi)
            {
                if (maTX == null) return null;
                var t = db.TaiXes.Where(x => x.MaTX == maTX).Select(x => new { x.MaTX, x.HoTen, x.SoGiayTo }).FirstOrDefault();
                return t == null ? null : new GoiYTaiXeDto { Co = true, MaTX = t.MaTX, HoTen = t.HoTen, SoGiayTo = t.SoGiayTo, Vi = vi };
            }

            var cccd = new string((soCCCD ?? "").Where(char.IsDigit).ToArray());
            if (cccd.Length >= 9)
            {
                var kq = Tra(db.TaiXes.Where(t => t.SoGiayTo == cccd).Select(t => (int?)t.MaTX).FirstOrDefault(), "khớp số CCCD " + cccd + " trên giấy");
                if (kq != null) return kq;
            }

            var sc = ChuanCont(soCont);
            if (sc != null && sc.Length <= 15)
            {
                var kq = Tra(db.TaiLieuTaiXes.Where(x => x.Loai == "Container" && x.GiaTri == sc)
                        .OrderByDescending(x => x.NgayTao).Select(x => (int?)x.MaTX).FirstOrDefault(),
                    "đã chụp container " + sc + " trong hồ sơ");
                if (kq != null) return kq;
                var luot = db.XeRaVaos.Where(x => x.SoCont == sc).OrderByDescending(x => x.ThoiGian)
                    .Select(x => new { x.MaTX, x.BienSo, x.ThoiGian }).FirstOrDefault();
                if (luot != null)
                {
                    var vi = "xe " + luot.BienSo + " chở container " + sc + " qua cổng lúc " + luot.ThoiGian.ToString("HH:mm dd/MM/yyyy");
                    kq = Tra(luot.MaTX, vi) ?? TheoBien(luot.BienSo, vi);
                    if (kq != null) return kq;
                }
            }

            return TheoBien(bienSo, null) ?? new GoiYTaiXeDto { Co = false };

            GoiYTaiXeDto TheoBien(string bs, string vi)
            {
                var sach = BoNganCach(bs);
                if (sach.Length < 6) return null;
                var maTX = db.TaiXes.Where(t => t.BienSo != null && t.BienSo.Replace("-", "").Replace(".", "").Replace(" ", "") == sach)
                    .OrderByDescending(t => t.LanVaoCuoi ?? t.NgayTao).Select(t => (int?)t.MaTX).FirstOrDefault();
                return Tra(maTX, vi ?? "tài xế lái biển số " + bs.Trim().ToUpperInvariant());
            }
        }

        /// <summary>Chi tiết một tờ giấy: chữ đọc được, các trường (JSON), hồ sơ gắn kèm (ảnh tải riêng qua /anh).</summary>
        [HttpGet("{id:int}")]
        [ProducesResponseType(typeof(GiayToQuetDto), StatusCodes.Status200OK)]
        [ProducesResponseType(typeof(ThongBaoDto), StatusCodes.Status404NotFound)]
        public ActionResult<GiayToQuetDto> ChiTiet(int id)
        {
            var g = db.GiayToQuets.Where(x => x.MaGT == id)
                .Select(x => new { x.MaGT, x.Loai, x.TieuDe, x.VanBan, x.NoiDung, x.MaTX, x.SoCont, x.BienSo, x.NguoiTao, x.NgayTao }).FirstOrDefault();
            if (g == null) return KhongThay("Không tìm thấy giấy tờ #" + id + ".");
            return new GiayToQuetDto
            {
                MaGT = g.MaGT,
                Loai = g.Loai,
                TenLoai = TenLoai(g.Loai),
                TieuDe = g.TieuDe,
                VanBan = g.VanBan,
                NoiDung = g.NoiDung,
                MaTX = g.MaTX,
                TenTaiXe = g.MaTX == null ? null : db.TaiXes.Where(t => t.MaTX == g.MaTX).Select(t => t.HoTen).FirstOrDefault(),
                SoCont = g.SoCont,
                BienSo = g.BienSo,
                NguoiTao = g.NguoiTao,
                NgayTao = g.NgayTao
            };
        }

        /// <summary>Ảnh của một tờ giấy (JPEG / PNG / WebP) — giao diện tải bằng fetch có token.</summary>
        [HttpGet("{id:int}/anh")]
        [ProducesResponseType(StatusCodes.Status200OK)]
        [ProducesResponseType(typeof(ThongBaoDto), StatusCodes.Status404NotFound)]
        public IActionResult Anh(int id)
        {
            var tach = TaiLieuTaiXeController.TachDataUrl(db.GiayToQuets.Where(g => g.MaGT == id).Select(g => g.AnhBase64).FirstOrDefault());
            if (tach == null) return KhongThay("Giấy tờ #" + id + " không có ảnh.");
            Response.Headers["Cache-Control"] = "private, max-age=600";   // du lieu ca nhan: khong cho proxy / CDN luu
            return File(tach.Value.Byte, tach.Value.Loai);
        }

        /// <summary>Lưu một tờ giấy đã quét vào kho (ảnh bắt buộc; gắn hồ sơ tài xế nếu có MaTX).</summary>
        [HttpPost]
        [ProducesResponseType(typeof(ThaoTacDto), StatusCodes.Status200OK)]
        [ProducesResponseType(typeof(ThongBaoDto), StatusCodes.Status400BadRequest)]
        public IActionResult Them([FromBody] ThemGiayToQuetDto yc)
        {
            if (yc == null) return Loi("Thiếu dữ liệu giấy tờ.");
            var loai = (yc.Loai ?? "").Trim();
            if (!GiayToQuet.TenLoai.ContainsKey(loai))
                return Loi("Loại giấy tờ phải là một trong: " + string.Join(", ", GiayToQuet.TenLoai.Keys) + ".");
            var anh = (yc.Anh ?? "").Trim();
            if (!(anh.StartsWith("data:image/jpeg;base64,") || anh.StartsWith("data:image/png;base64,") || anh.StartsWith("data:image/webp;base64,")))
                return Loi("Cần ảnh tờ giấy (data URL JPEG / PNG / WebP).");
            if (anh.Length > ANH_TOI_DA) return Loi("Ảnh quá lớn (tối đa khoảng 2 MB) — thu nhỏ ảnh rồi gửi lại.");
            var tach = TaiLieuTaiXeController.TachDataUrl(anh);
            if (tach == null) return Loi("Ảnh không phải base64 hợp lệ.");
            if (!TaiLieuTaiXeController.DungChuKy(tach.Value.Byte, tach.Value.Loai)) return Loi("Nội dung không đúng định dạng ảnh đã khai báo.");
            var loiChu = KiemChu(yc.TieuDe, yc.VanBan, yc.NoiDung);
            if (loiChu != null) return Loi(loiChu);
            if (yc.MaTX != null && !db.TaiXes.Any(t => t.MaTX == yc.MaTX)) return Loi("Không tìm thấy hồ sơ tài xế #" + yc.MaTX + ".");
            var loiXe = KiemXe(yc.SoCont, yc.BienSo);
            if (loiXe != null) return Loi(loiXe);

            var g = new GiayToQuet
            {
                Loai = loai,
                TieuDe = Gon(yc.TieuDe),
                VanBan = string.IsNullOrWhiteSpace(yc.VanBan) ? null : yc.VanBan.Trim(),
                NoiDung = yc.NoiDung,
                AnhBase64 = anh,
                MaTX = yc.MaTX,
                SoCont = ChuanCont(yc.SoCont),
                BienSo = Gon(yc.BienSo)?.ToUpperInvariant(),
                NguoiTao = NguoiDung,
                NgayTao = DateTime.Now
            };
            db.GiayToQuets.Add(g);
            db.SaveChanges();
            GhiNhatKy("Lưu " + TenLoai(loai).ToLower() + " #" + g.MaGT + " vào kho giấy tờ" + (g.MaTX != null ? " (hồ sơ tài xế #" + g.MaTX + ")" : ""));
            return XongViec("Đã lưu " + TenLoai(loai).ToLower() + " vào kho giấy tờ (#" + g.MaGT + ").", g.MaGT);
        }

        /// <summary>Sửa tiêu đề, chữ đọc được (sửa lỗi AI chép sai) hoặc gắn / bỏ gắn hồ sơ tài xế.</summary>
        [HttpPut("{id:int}")]
        [ProducesResponseType(typeof(ThaoTacDto), StatusCodes.Status200OK)]
        [ProducesResponseType(typeof(ThongBaoDto), StatusCodes.Status400BadRequest)]
        [ProducesResponseType(typeof(ThongBaoDto), StatusCodes.Status404NotFound)]
        public IActionResult Sua(int id, [FromBody] SuaGiayToQuetDto yc)
        {
            if (yc == null) return Loi("Thiếu dữ liệu.");
            var g = db.GiayToQuets.Find(id);
            if (g == null) return KhongThay("Không tìm thấy giấy tờ #" + id + ".");
            var loiChu = KiemChu(yc.TieuDe, yc.VanBan, null);
            if (loiChu != null) return Loi(loiChu);
            if (yc.MaTX != null && !db.TaiXes.Any(t => t.MaTX == yc.MaTX)) return Loi("Không tìm thấy hồ sơ tài xế #" + yc.MaTX + ".");
            var loiXe = KiemXe(yc.SoCont, yc.BienSo);
            if (loiXe != null) return Loi(loiXe);
            // null = giu nguyen (man Lap ho so chi gui tieu de / chu / ho so), "" = xoa
            if (yc.SoCont != null) g.SoCont = ChuanCont(yc.SoCont);
            if (yc.BienSo != null) g.BienSo = Gon(yc.BienSo)?.ToUpperInvariant();
            g.TieuDe = Gon(yc.TieuDe);
            g.VanBan = string.IsNullOrWhiteSpace(yc.VanBan) ? null : yc.VanBan.Trim();
            g.MaTX = yc.MaTX;
            db.SaveChanges();
            GhiNhatKy("Sửa giấy tờ #" + id + " trong kho giấy tờ");
            return XongViec("Đã lưu thay đổi.", id);
        }

        /// <summary>Xóa một tờ giấy khỏi kho.</summary>
        [HttpDelete("{id:int}")]
        [ProducesResponseType(typeof(ThaoTacDto), StatusCodes.Status200OK)]
        [ProducesResponseType(typeof(ThongBaoDto), StatusCodes.Status404NotFound)]
        public IActionResult Xoa(int id)
        {
            var g = db.GiayToQuets.Find(id);
            if (g == null) return KhongThay("Không tìm thấy giấy tờ #" + id + ".");
            db.GiayToQuets.Remove(g);
            db.SaveChanges();
            GhiNhatKy("Xóa " + TenLoai(g.Loai).ToLower() + " #" + id + " khỏi kho giấy tờ");
            return XongViec("Đã xóa giấy tờ.", id);
        }

        private static string TenLoai(string loai) => GiayToQuet.TenLoai.TryGetValue(loai ?? "", out var t) ? t : loai;

        private static string Gon(string s) => string.IsNullOrWhiteSpace(s) ? null : s.Trim();

        private static string BoNganCach(string s) => (s ?? "").Replace("-", "").Replace(".", "").Replace(" ", "").ToUpperInvariant();

        /// <summary>" mscu 220141-7 " -> "MSCU2201417"; trong -> null</summary>
        private static string ChuanCont(string s)
        {
            var c = BoNganCach(s);
            return c.Length == 0 ? null : c;
        }

        private static string KiemXe(string soCont, string bienSo)
        {
            var c = ChuanCont(soCont);
            if (c != null && (c.Length > 15 || !System.Text.RegularExpressions.Regex.IsMatch(c, "^[A-Z0-9]+$")))
                return "Số container chỉ gồm chữ và số, tối đa 15 ký tự (ví dụ MSCU2201417).";
            if (bienSo != null && bienSo.Trim().Length > 20) return "Biển số tối đa 20 ký tự.";
            return null;
        }

        private static string KiemChu(string tieuDe, string vanBan, string noiDung)
        {
            if (tieuDe != null && tieuDe.Trim().Length > 150) return "Tiêu đề tối đa 150 ký tự.";
            if (vanBan != null && vanBan.Length > VAN_BAN_TOI_DA) return "Chữ đọc được quá dài (tối đa 20.000 ký tự).";
            if (noiDung != null && noiDung.Length > VAN_BAN_TOI_DA) return "Nội dung quá dài.";
            return null;
        }
    }

    // =====================================================================
    // DTO
    // =====================================================================

    public class ThemGiayToQuetDto
    {
        /// <summary>phieu / cccd_mat_truoc / cccd_mat_sau / gplx / van_ban / khac</summary>
        [Required] public string Loai { get; set; }
        /// <summary>data:image/jpeg;base64,... (bắt buộc)</summary>
        [Required] public string Anh { get; set; }
        public string TieuDe { get; set; }
        /// <summary>Chữ đọc được (chép nguyên văn)</summary>
        public string VanBan { get; set; }
        /// <summary>JSON tùy ý: trường AI đọc được, cảnh báo, mô hình...</summary>
        public string NoiDung { get; set; }
        /// <summary>Hồ sơ tài xế gắn kèm (null = lưu riêng)</summary>
        public int? MaTX { get; set; }
        /// <summary>Container tờ giấy đi kèm</summary>
        public string SoCont { get; set; }
        /// <summary>Biển số xe tờ giấy đi kèm</summary>
        public string BienSo { get; set; }
    }

    public class SuaGiayToQuetDto
    {
        public string TieuDe { get; set; }
        public string VanBan { get; set; }
        public int? MaTX { get; set; }
        public string SoCont { get; set; }
        public string BienSo { get; set; }
    }

    public class GiayToQuetDto
    {
        public int MaGT { get; set; }
        public string Loai { get; set; }
        public string TenLoai { get; set; }
        public string TieuDe { get; set; }
        /// <summary>Danh sách: 160 ký tự đầu; chi tiết: toàn bộ</summary>
        public string VanBan { get; set; }
        /// <summary>Chỉ có ở chi tiết</summary>
        public string NoiDung { get; set; }
        public int? MaTX { get; set; }
        public string TenTaiXe { get; set; }
        public string SoCont { get; set; }
        public string BienSo { get; set; }
        public string NguoiTao { get; set; }
        public DateTime NgayTao { get; set; }
    }

    public class GoiYTaiXeDto
    {
        public bool Co { get; set; }
        public int MaTX { get; set; }
        public string HoTen { get; set; }
        public string SoGiayTo { get; set; }
        /// <summary>Vì sao gợi ý hồ sơ này (khớp CCCD / container / biển số)</summary>
        public string Vi { get; set; }
    }

    public class DanhSachGiayToQuetDto
    {
        public int Tong { get; set; }
        public int Trang { get; set; }
        public int SoTrang { get; set; }
        public Dictionary<string, int> DemTheoLoai { get; set; }
        public List<GiayToQuetDto> Ds { get; set; }
    }
}
