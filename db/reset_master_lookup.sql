-- ============================================================================
-- Reset master dropdown (Jabatan / Departemen / Divisi / Grup) ke nilai terbaru.
--
-- TIDAK WAJIB lagi: app sekarang auto-reseed kategori ini ke daftar kanonik
-- sekali tiap deploy (lihat MASTER_SEED_VERSION di lib/master-lookup.ts). File
-- ini hanya cadangan manual (phpMyAdmin > SQL, atau import file ini).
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
  ('jabatan','Kepala Produksi',4),
  ('jabatan','Part Time',5),
  ('jabatan','Sales',6),
  -- Departemen (4)
  ('departemen','Marketing & Sales',0),
  ('departemen','Operasional',1),
  ('departemen','Produksi',2),
  ('departemen','Official',3),
  -- Divisi
  ('divisi','CS AVA',0),
  ('divisi','Marketplace',1),
  ('divisi','Logistik & Purchasing',2),
  ('divisi','Media',3),
  ('divisi','CS Ayres',4),
  ('divisi','PPIC',5),
  ('divisi','Admin PPIC',6),
  ('divisi','Logistik Ayres',7),
  ('divisi','Print & Design',8),
  ('divisi','Press & Cutting',9),
  ('divisi','R&D',10),
  ('divisi','Finishing',11),
  ('divisi','Sewing',12),
  ('divisi','EI',13),
  ('divisi','HR',14),
  ('divisi','Finance',15),
  ('divisi','AI',16),
  ('divisi','CS Ayres Solo',17),
  ('divisi','Design',18),
  -- Grup
  ('grup','AVA Sportivo',0),
  ('grup','CS Ayres',1),
  ('grup','Ayres',2),
  ('grup','Official',3),
  ('grup','Ayres Solo',4);
