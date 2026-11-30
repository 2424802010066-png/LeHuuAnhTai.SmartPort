using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace SmartPort.Models
{
    /// <summary>
    /// KHO GIAY TO DA QUET (01/12/2026): moi to giay chup bang camera (phieu thong tin, 2 mat the CCCD, GPLX, van ban /
    /// chu viet tay, giay khac) kem anh, loai giay AI nhan ra, chu doc duoc va cac truong. MaTX gan vao ho so tai xe
    /// (NULL = luu rieng). Bang tao boi Database/Add_GiayToQuet.sql (thuoc dich vu cong trong dich-vu.json).
    /// </summary>
    [Table("GiayToQuet")]
    public class GiayToQuet
    {
        /// <summary>Ma loai giay (trung ma dich vu AI tra ve) -> ten hien thi</summary>
        public static readonly IReadOnlyDictionary<string, string> TenLoai = new Dictionary<string, string>
        {
            ["phieu"] = "Phiếu thông tin tài xế",
            ["cccd_mat_truoc"] = "Thẻ CCCD – mặt trước",
            ["cccd_mat_sau"] = "Thẻ CCCD – mặt sau",
            ["gplx"] = "Giấy phép lái xe",
            ["van_ban"] = "Văn bản / chữ viết tay",
            ["khac"] = "Giấy tờ khác",
        };

        [Key] public int MaGT { get; set; }

        /// <summary>phieu / cccd_mat_truoc / cccd_mat_sau / gplx / van_ban / khac</summary>
        [Required, StringLength(20)]
        public string Loai { get; set; }

        /// <summary>Ho ten tren giay / dong dau cua van ban</summary>
        [StringLength(150)]
        public string TieuDe { get; set; }

        /// <summary>Chu doc duoc (chep nguyen van, nhan vien sua duoc)</summary>
        public string VanBan { get; set; }

        /// <summary>JSON: truong AI doc, canh bao, mo hinh, thoi gian doc</summary>
        public string NoiDung { get; set; }

        /// <summary>data:image/jpeg;base64,...</summary>
        [Required]
        public string AnhBase64 { get; set; }

        /// <summary>TaiXe.MaTX — NULL = luu rieng trong kho</summary>
        public int? MaTX { get; set; }

        /// <summary>Container to giay di kem (vd MSCU2201417)</summary>
        [StringLength(15)]
        public string SoCont { get; set; }

        /// <summary>Bien so xe to giay di kem (vd 51C-638.72)</summary>
        [StringLength(20)]
        public string BienSo { get; set; }

        [StringLength(50)]
        public string NguoiTao { get; set; }

        public DateTime NgayTao { get; set; }
    }
}
