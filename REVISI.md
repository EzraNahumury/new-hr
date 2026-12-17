# Catatan Revisi — HR Management System (new-hr)

Log revisi harian. Deploy: push ke `master` → Hostinger auto-build (hrv2.ayreslab.id).

---

## 17 Desember 2026

Commit: `cde938a`, `497c262`, `7a38e5b`, `1157524`

### 1. Absensi — Freelancer murni tidak tercatat (bug) — `cde938a`, `497c262`
- **Masalah:** karyawan freelance murni (status kepegawaian = `freelance`, jabatan ≠ `freelance`, mis. Wawa Syifa "Staff · freelance") absen freelance tapi **tidak muncul di Manajemen Absensi**. Deteksi "freelance" tidak konsisten (jabatan vs status vs status tambahan).
- **Akar masalah:** absennya nyasar ke tabel `absensi_freelance` (alur dual), padahal recap baca tabel `absensi`; dan Summary Payroll Freelance hanya pilih `jabatan = 'freelance'`.
- **Fix:**
  - Hanya karyawan **DUAL** (punya >1 status) yang pakai alur `absensi_freelance`. Freelancer murni kembali ke alur reguler → tercatat di `absensi`.
  - `getFreelanceSheet` memilih freelancer by `jabatan = 'freelance'` **ATAU** `status_kepegawaian = 'freelance'`.
  - Cross-guard "tutup sesi freelance dulu" sekarang **hanya untuk karyawan DUAL** (hilangkan deadlock saat ada sesi lama nyangkut di `absensi_freelance`).

### 2. Slip Gaji — komponen disamakan dengan web lama — `7a38e5b`
- Komponen slip gaji baru disamakan dengan `web_hr-main`:
  - **Pendapatan:** Gaji Pokok · Tunjangan Jabatan · **Tunjangan Lain-Lain** (= uang makan + BPJS + bonus omzet + uang kerajinan + subsidi) · Bonus Performa · Lembur · Pengembalian Kontrak. (Sales: Transport + Insentif; Sales Nasional: Kendaraan + Perjalanan Dinas + Bonus.)
  - **Potongan:** Keterlambatan · Uang Kerajinan · Pinjaman · Kontrak · Potongan Lain-lain.
  - Tampil **semua baris** (termasuk Rp0) + stat **Hari Kerja / Lembur / Terlambat** + catatan isi Tunjangan Lain-Lain. Logo + tanda tangan owner tetap.

### 3. UI Penempatan — dropdown bertambah/berkurang — `7a38e5b`
- Penempatan tambahan diubah dari chips menjadi **baris dropdown**: tiap penempatan = dropdown "Pilih penempatan" + tombol **×** (hapus), plus tombol **+ Tambah Penempatan**. Opsi otomatis membuang penempatan yang sudah dipilih + penempatan utama (tidak dobel).

### 4. Absensi — lupa absen pulang → buka otomatis jam 10:00, tanpa approval — `1157524`
- Kalau karyawan lupa absen pulang, presensi masuk esoknya **diblokir sampai jam 10:00 WIB**, lalu **terbuka otomatis**. Setelah jam 10:00 absen → otomatis **Telat (kode T)** dan **TIDAK perlu approval atasan** (langsung dihitung hadir).

### 5. Master — tambah kategori "Grup" + field di Data Karyawan — `1157524`
- Kategori master baru **Grup** (AVA Sportivo, CS Ayres, Ayres, Official, Ayres Solo) — muncul di **Master → Grup**, bisa ditambah/hapus admin.
- Kolom `karyawan.grup` + field **Grup** di form Data Karyawan (di atas Jabatan). Jadi fondasi pembagian bonus per grup.

### 6. Master — penyesuaian seed Jabatan / Departemen / Divisi — `1157524`
- Seed (instalasi baru) disesuaikan: **Jabatan** = Manager, SPV, Staff · **Departemen** = Marketing & Sales, Operasional, Produksi · **Divisi** sesuai sheet "porsi team bonus per divisi".
- Catatan: DB live sudah ter-seed nilai lama → dikelola lewat **Master → (kategori)** di admin (hapus/tambah manual).

### 7. Bonus — faktor jabatan "SPV" terbaca — `1157524`
- `getOmzetFactor` sekarang mengenali **"SPV"** = faktor bonus **0,5** (sama dengan Supervisor). Sebelumnya "SPV" tidak terbaca → hanya dapat level Staff (0,25).

### 8. Input — huruf kapital otomatis di awal kata — `1157524`
- Field **Nama**, **Tempat Lahir (kota)**, dan **Alamat** otomatis kapital di huruf awal tiap kata saat mengetik. Email / kode / angka **tidak** diubah.

### Masih menunggu
- **Rumus pembagian bonus per divisi** (porsi pool per grup, bagian Manager/SPV/Staff) — fondasi (Grup, Departemen, Divisi, Jabatan, faktor) sudah siap; menunggu aturan angka dari owner.
