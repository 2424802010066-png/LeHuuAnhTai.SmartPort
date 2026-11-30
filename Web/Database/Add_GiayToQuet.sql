-- ============================================================
-- KHO GIAY TO DA QUET (01/12/2026) — script idempotent, CHI DDL
--   Moi dong la 1 to giay da chup bang camera o man "Lap ho so tai xe bang camera" (hoac anh tai len):
--     phieu          : to phieu thong tin / ly lich tai xe
--     cccd_mat_truoc : mat truoc the Can cuoc / CCCD        cccd_mat_sau : mat sau (ngay cap, dong ma may)
--     gplx           : giay phep lai xe
--     van_ban        : giay co chu tu do (chu in / chu viet tay) — VanBan la ban chep nguyen van (sua duoc)
--     khac           : giay khong nhan ra loai
--   MaTX: gan vao ho so tai xe (TaiXe.MaTX) neu to giay thuoc 1 ho so; NULL = luu rieng trong kho.
--   SoCont / BienSo: to giay di kem container / xe nao (van phong chup giay to cua lo hang, xe) — tim lai theo so.
-- Anh luu dang data URL base64 nhu TaiLieuTaiXe.AnhBase64 (anh nen JPEG <= ~2 MB, API kiem kich thuoc + chu ky tep).
-- Day la DU LIEU CA NHAN: chi Admin / NhanVien da dang nhap doc / ghi (GiayToQuetController).
-- Che do microservices: bang thuoc dich vu cong (dich-vu.json) — dung_csdl_dich_vu.py tu chay script nay cho SmartPortMS_Cong.
-- ============================================================

IF OBJECT_ID(N'dbo.GiayToQuet', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.GiayToQuet (
        MaGT        INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_GiayToQuet PRIMARY KEY,
        Loai        NVARCHAR(20)   NOT NULL,               -- phieu / cccd_mat_truoc / cccd_mat_sau / gplx / van_ban / khac
        TieuDe      NVARCHAR(150)  NULL,                   -- ho ten tren giay / dong dau cua van ban
        VanBan      NVARCHAR(MAX)  NULL,                   -- chu doc duoc (chep nguyen van, nhan vien sua duoc)
        NoiDung     NVARCHAR(MAX)  NULL,                   -- JSON: truong AI doc, canh bao, mo hinh, thoi gian doc
        AnhBase64   NVARCHAR(MAX)  NOT NULL,               -- data:image/jpeg;base64,...
        MaTX        INT            NULL,                   -- TaiXe.MaTX (NULL = luu rieng)
        SoCont      NVARCHAR(15)   NULL,                   -- container to giay di kem (vd MSCU2201417)
        BienSo      NVARCHAR(20)   NULL,                   -- bien so xe to giay di kem (vd 51C-638.72)
        NguoiTao    NVARCHAR(50)   NULL,
        NgayTao     DATETIME2(0)   NOT NULL CONSTRAINT DF_GiayToQuet_NgayTao DEFAULT SYSDATETIME(),
        CONSTRAINT CK_GiayToQuet_Loai CHECK (Loai IN (N'phieu', N'cccd_mat_truoc', N'cccd_mat_sau', N'gplx', N'van_ban', N'khac'))
    );
END
GO

-- 01/12/2026: giay di kem container / xe -> them 2 cot cho bang da tao truoc do
IF COL_LENGTH(N'dbo.GiayToQuet', N'SoCont') IS NULL
    ALTER TABLE dbo.GiayToQuet ADD SoCont NVARCHAR(15) NULL;
GO
IF COL_LENGTH(N'dbo.GiayToQuet', N'BienSo') IS NULL
    ALTER TABLE dbo.GiayToQuet ADD BienSo NVARCHAR(20) NULL;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_GiayToQuet_NgayTao' AND object_id = OBJECT_ID(N'dbo.GiayToQuet'))
    CREATE INDEX IX_GiayToQuet_NgayTao ON dbo.GiayToQuet (NgayTao DESC, MaGT DESC);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_GiayToQuet_MaTX' AND object_id = OBJECT_ID(N'dbo.GiayToQuet'))
    CREATE INDEX IX_GiayToQuet_MaTX ON dbo.GiayToQuet (MaTX);   -- khong dung chi muc loc (WHERE): sqlcmd mac dinh QUOTED_IDENTIFIER OFF
GO
