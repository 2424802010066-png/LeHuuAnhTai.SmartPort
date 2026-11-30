using System;
using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace SmartPort.Models
{
    /// <summary>
    /// TAI LIEU HO SO TAI XE (23/11/2026): anh to phieu thong tin tai xe chup bang camera + cac truong AI doc duoc,
    /// anh bien so xe / ma container do camera AI chot, va thong tin can xe. Moi dong gan vao 1 TaiXe (MaTX).
    /// Bang tao boi Database/Add_TaiLieuTaiXe.sql (thuoc dich vu cong trong dich-vu.json).
    /// </summary>
    [Table("TaiLieuTaiXe")]
    public class TaiLieuTaiXe
    {
        public const string PhieuThongTin = "PhieuThongTin";
        public const string BienSo = "BienSo";
        public const string Container = "Container";
        public const string CanXe = "CanXe";

        [Key] public int MaTL { get; set; }

        public int MaTX { get; set; }

        /// <summary>PhieuThongTin / BienSo / Container / CanXe</summary>
        [Required, StringLength(20)]
        public string Loai { get; set; }

        /// <summary>Bien so / so container / so phieu can</summary>
        [StringLength(30)]
        public string GiaTri { get; set; }

        /// <summary>data:image/jpeg;base64,... (null voi CanXe nhap tay)</summary>
        public string AnhBase64 { get; set; }

        /// <summary>JSON: truong AI doc tu phieu, do tin cay, cach doc</summary>
        public string NoiDung { get; set; }

        [Column(TypeName = "decimal(10,1)")] public decimal? CanTongKg { get; set; }
        [Column(TypeName = "decimal(10,1)")] public decimal? CanBiKg { get; set; }
        [Column(TypeName = "decimal(10,1)")] public decimal? CanHangKg { get; set; }

        [StringLength(20)]
        public string SoPhieuCan { get; set; }

        [StringLength(50)]
        public string NguoiTao { get; set; }

        public DateTime NgayTao { get; set; }
    }
}
