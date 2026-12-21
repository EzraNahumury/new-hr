-- ============================================================================
-- Reset master dropdown (Jabatan / Departemen / Divisi / Grup) ke nilai terbaru.
-- Jalankan SEKALI di DB LIVE (phpMyAdmin > SQL, atau import file ini).
--
-- CATATAN PENTING:
--  - Ini HANYA mengubah daftar pilihan dropdown (tabel master_lookup).
--  - Nilai yang sudah tersimpan di tiap karyawan (kolom jabatan/divisi/departemen/grup)
--    TIDAK ikut berubah. Kalau nilai lama seorang karyawan tidak ada di daftar baru,
--    nilainya tetap tersimpan tapi tidak muncul di dropdown -> edit karyawan itu & pilih ulang.
--  - Sub Divisi SENGAJA tidak disentuh (datanya masih dipakai backend lama).
-- ============================================================================

DELETE FROM master_lookup WHERE category IN ('jabatan','departemen','divisi','grup');

INSERT INTO master_lookup (category, value, sort) VALUES
  -- Jabatan
  ('jabatan','SPV/PIC',0),
  ('jabatan','Staff',1),
  ('jabatan','Freelance',2),
  ('jabatan','Manager',3),
  ('jabatan','Part Time',4),
  ('jabatan','Sales',5),
  -- Departemen (4)
  ('departemen','Marketing & Sales',0),
  ('departemen','Operasional',1),
  ('departemen','Produksi',2),
  ('departemen','Group',3),
  -- Divisi
  ('divisi','CS AVA',0),
  ('divisi','Marketplace',1),
  ('divisi','Logistik & Purchasing',2),
  ('divisi','Media',3),
  ('divisi','CS Ayres',4),
  ('divisi','PPIC',5),
  ('divisi','Print & Design',6),
  ('divisi','Press & Cutting',7),
  ('divisi','R&D',8),
  ('divisi','Finishing',9),
  ('divisi','Sewing',10),
  ('divisi','EI',11),
  ('divisi','HR',12),
  ('divisi','Finance',13),
  ('divisi','AI',14),
  ('divisi','CS Ayres Solo',15),
  ('divisi','Design',16),
  -- Grup
  ('grup','AVA Sportivo',0),
  ('grup','CS Ayres',1),
  ('grup','Ayres',2),
  ('grup','Official',3),
  ('grup','Ayres Solo',4);
