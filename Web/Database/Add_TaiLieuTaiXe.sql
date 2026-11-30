-- ============================================================
-- TAI LIEU HO SO TAI XE (23/11/2026) — script idempotent, CHI DDL
--   Moi dong la 1 tai lieu gan vao ho so tai xe (TaiXe.MaTX):
--     PhieuThongTin : anh to phieu thong tin / ly lich tai xe chup bang camera (da lam phang) + cac truong AI doc duoc (JSON)
--     BienSo        : anh bien so xe do camera AI chot duoc + chuoi bien so
--     Container     : anh ma thung container do camera AI chot duoc + so container (ISO 6346)
--     CanXe         : thong tin can xe (tong / bi / hang, kg), lay tu phieu can (SoPhieuCan) hoac nhap tay
-- Anh luu dang data URL base64 nhu SuCo.AnhBase64 (anh nen JPEG <= ~2 MB, API kiem kich thuoc).
-- Day la DU LIEU CA NHAN: chi Admin / NhanVien da dang nhap doc / ghi (HoSoTaiXeController, TaiLieuTaiXeController).
-- Che do microservices: bang thuoc dich vu cong (dich-vu.json) — dung_csdl_dich_vu.py tu chay script nay cho SmartPortMS_Cong.
-- ============================================================

IF OBJECT_ID(N'dbo.TaiLieuTaiXe', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.TaiLieuTaiXe (
        MaTL        INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_TaiLieuTaiXe PRIMARY KEY,
        MaTX        INT            NOT NULL,               -- TaiXe.MaTX
        Loai        NVARCHAR(20)   NOT NULL,               -- PhieuThongTin / BienSo / Container / CanXe
        GiaTri      NVARCHAR(30)   NULL,                   -- bien so / so container / so phieu can
        AnhBase64   NVARCHAR(MAX)  NULL,                   -- data:image/jpeg;base64,...
        NoiDung     NVARCHAR(MAX)  NULL,                   -- JSON: truong AI doc tu phieu, do tin cay, cach doc...
        CanTongKg   DECIMAL(10,1)  NULL,                   -- can xe: khoi luong toan bo (xe + hang)
        CanBiKg     DECIMAL(10,1)  NULL,                   -- can xe: khoi luong bi (xe khong / vo container)
        CanHangKg   DECIMAL(10,1)  NULL,                   -- can xe: khoi luong hang
        SoPhieuCan  NVARCHAR(20)   NULL,                   -- PhieuCan.SoPhieu (neu lay tu tram can)
        NguoiTao    NVARCHAR(50)   NULL,
        NgayTao     DATETIME2(0)   NOT NULL CONSTRAINT DF_TaiLieuTaiXe_NgayTao DEFAULT SYSDATETIME(),
        CONSTRAINT CK_TaiLieuTaiXe_Loai CHECK (Loai IN (N'PhieuThongTin', N'BienSo', N'Container', N'CanXe'))
    );
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_TaiLieuTaiXe_MaTX' AND object_id = OBJECT_ID(N'dbo.TaiLieuTaiXe'))
    CREATE INDEX IX_TaiLieuTaiXe_MaTX ON dbo.TaiLieuTaiXe (MaTX, NgayTao DESC);
GO
