# Catatan Revisi — HR Management System (new-hr)

Log revisi harian. Deploy: push ke `master` → Hostinger auto-build (hrv2.ayreslab.id).

---

## 28 Desember 2026

### 🔴 Summary Payroll Freelance: periode default ketinggalan 1 periode (jam kerja "kosong")
- Gejala: HR lihat section "Per Jam" di Summary Payroll Freelance, semua "Jam kerja" = 0 ("blm muncul") padahal ada karyawan freelance/dual.
- Root cause: `resolvePeriod` (lib/payroll-freelance.ts) menentukan periode default pakai `new Date()` mentah (`getMonth()+1`) TANPA rollover tgl>25 dan BUKAN waktu Jakarta. Semua halaman lain (Absensi, Summary Payroll) pakai `getActivePayrollPeriod()` yang rollover saat tgl>25 (+ waktu Jakarta). Jadi pada tgl 26-31, halaman freelance menampilkan periode LAMA (mis. hari ini 28 Des → freelance tampil 26 Nov–25 Des, sedangkan Absensi tampil 26 Des–25 Jan). Jam kerja freelance yang diinput setelah tgl 25 masuk periode berjalan, jadi tidak tampil di periode lama yang didefault.
- Fix: `resolvePeriod` sekarang default ke `getActivePayrollPeriod()` (konsisten dgn seluruh app). lib/payroll-freelance.ts. Build tsc 0 + next build 0.
- ⚠️ Catatan penting: jam kerja "Per Jam" HANYA terisi dari sesi check-in freelance yang SUDAH check-out (`absensi_freelance.jam_pulang` terisi) dalam rentang periode. Jadi kalau tetap 0 setelah periode benar: (a) karyawan dual belum pernah "Absen sebagai → Freelance" lalu absen pulang, atau (b) sesi masih terbuka (belum absen pulang → tidak dihitung). Flow check-in/out freelance sendiri sudah benar (diaudit).

### ✨ Manajemen Absensi: tambah kolom search (cari karyawan)
- Permintaan HR: di web baru bagian Absensi tidak ada pencarian, susah cari karyawan di grid bulanan.
- Fix: tambah input search live di atas grid (`features/attendance/AttendanceSheet.tsx`) — filter client-side by nama / NIP / divisi (case-insensitive, `useMemo`). Empty-state ikut adaptif ("Tidak ada karyawan cocok dengan ..." saat query ada). Tidak ada perubahan backend/query; data periode tetap di-load server seperti biasa, search hanya menyaring baris yang sudah tampil.

### 🔴 Lembur: karyawan tidak bisa mengajukan (404 di `/employee/overtime`)
- Gejala: buka menu "Data Lembur" / `hrv2.ayreslab.id/employee/overtime` → halaman 404 "This page could not be found". Karyawan tidak bisa ajukan lembur sama sekali.
- Root cause: halaman `app/employee/overtime/page.tsx` tidak pernah dibuat di web baru (saat redesign cuma `overtime-approvals` + `overtime-history` yang dibuat). Nav sudah menunjuk ke `/employee/overtime` (nav-config:191) tapi route-nya kosong → 404. Backend `GET/POST /api/employee/overtime` sebenarnya sudah ADA & lengkap (validasi overlap jam, approval flow single/double, field khusus Produksi, upload bukti).
- Fix: bikin `app/employee/overtime/page.tsx` (server: `requireEmployeeSession` → ambil karyawan, `getEmployeeOvertime`, `listEligibleApprovers`, `shouldRouteToAdmin`) + komponen form baru `features/overtime/EmployeeOvertimeForm.tsx` (design system web-baru: Card/Field/Input/Select/Button/StatusBadge/Table). Form: tanggal + jam, pilih atasan (kecuali Manager → broadcast admin), jenis pekerjaan, deadline, field Produksi bersyarat (nama order/qty/target), catatan, upload bukti, estimasi jam live. Riwayat pengajuan di bawah form. POST multipart ke `/api/employee/overtime` yang sudah ada — backend tidak diubah.
- Catatan: `routesToAdmin` pakai `shouldRouteToAdmin` (role = manager) biar konsisten dgn logika POST route. Build tsc 0 + next build 0; route `/employee/overtime` kini muncul (ƒ dynamic).

---

## 27 Desember 2026

### ✨ HR Agent proaktif (2 arah) — laporan keterlambatan harian 09.00 WIB
- Dulu HR Agent cuma reaktif (ditanya → jawab, pakai Ollama cloud). Tambah jalur PROAKTIF pertama: tiap 09.00 WIB sistem otomatis bikin laporan karyawan telat (dari `absensi.terlambat_menit > 0`) → tampil sebagai notifikasi in-app.
- File baru: `lib/hr-notifications.ts` (tabel `notifikasi_hr` idempotent per jenis+tanggal; `generateLateReportForDate`, list/read), `lib/hr-scheduler.ts` (timer in-process 60 dtk, cek jam ≥ 09.00 WIB + catch-up, sekali/hari), `instrumentation.ts` (start scheduler saat server hidup), `app/api/cron/laporan-telat` (endpoint cron eksternal, token `CRON_SECRET`), `app/admin/notifikasi` + `features/notifikasi/NotifikasiManager.tsx` (halaman + tandai dibaca), `app/api/admin/notifikasi` (mark read). Nav admin: menu "Notifikasi".
- Keandalan: timer in-process WIB-correct; kalau proses idle, catch-up generate saat request pertama setelah 09.00. Untuk pasti, opsional set `CRON_SECRET` di env + cron hPanel 09.00 WIB (UTC: 02.00) panggil `/api/cron/laporan-telat?token=...`. Dua jalur idempotent (aman dobel).
- ⚠️ ENV baru (opsional, untuk cron eksternal): `CRON_SECRET`. Tanpa ini, jalur in-process tetap jalan.

### ✨ HR Agent → push ke Telegram (gratis, pengganti WhatsApp berbayar)
- Laporan telat harian (09.00 WIB) bisa di-PUSH otomatis ke grup/chat Telegram. Gratis, ga perlu provider berbayar.
- File baru: `lib/telegram.ts` (`sendTelegramMessage`, `isTelegramConfigured`), endpoint tes `app/api/cron/test-telegram` (token `CRON_SECRET`). `lib/hr-notifications.ts`: kolom `terkirim_telegram` + `pushTelegramOnce` (klaim atomik → kirim TEPAT 1×/hari, anti-dobel saat restart/catch-up/cron; gagal → klaim dilepas untuk retry).
- ⚠️ ENV baru (opsional): `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`. Tanpa ini, push Telegram di-skip (notifikasi in-app tetap jalan). Setup: @BotFather → token; tambah bot ke grup + kirim 1 pesan → `getUpdates` → chat_id. Tes: `/api/cron/test-telegram?token=CRON_SECRET`.

### 🔴 Pinjaman: potongan cicilan 2x sekaligus (periode berjalan ketandai dini)
- Gejala: pinjaman tampil 2 cicilan terpotong sekaligus di awal bulan (mis. Des 2026 + Jan 2027, "2/17"), sisa pinjaman jadi kurang.
- Root cause: `autoAttachLoanInstallmentsForPeriod` (lib/loans.ts) menandai cicilan terpotong untuk periode `<= periodKey`, sedang `getActiveLoanPayrollPeriod()` saat tgl>25 sudah lompat ke bulan BERIKUTNYA (periode yg masih BERJALAN). Begitu baris payroll periode baru ada (hasil clone saat ganti periode tgl 26), cicilan periode berjalan ikut ketandai bareng periode yg baru tutup = 2x. Bertentangan dgn komentar fungsinya sendiri ("hanya periode SUDAH TUTUP").
- Fix: cap `periodKey = min(diminta, periode tutup terakhir)` (= periode berjalan − 1 bulan). Periode berjalan hanya dicatat lewat Simpan Payroll manual (`attachLoanInstallmentsToPayroll`).
- Catatan: tanda ini KOSMETIK — `getLoanDeductionForPeriod` potong by jadwal cicilan (abaikan flag terpotong), jadi gaji TIDAK kepotong 2x; angka 2/17 juga mengoreksi sendiri saat periode berjalan tutup. Baris lama yg terlanjur ketandai tidak di-detach otomatis (detach per-request bakal merusak finalize sah di tgl 25).
- ⚠️ Bug sama persis juga ada di WEB LAMA (`web_hr-main/lib/loans.ts`) — screenshot dari hr.ayreslab.id. Perlu keputusan apakah web lama ikut diperbaiki (repo/DB terpisah).

---

## 26 Desember 2026

### Penjahit mingguan: tarif per orang bisa diedit (default 500rb)
- Sebelumnya pencairan mingguan penjahit hardcoded Rp500.000 (minggu 1–3) + sisa di minggu 4 — tidak bisa diubah per orang (mis. pak Jais 800rb/minggu).
- Tambah kolom `tarif_mingguan_penjahit` (INT NULL, default→500rb) + field **"Tarif Mingguan Penjahit"** di Data Karyawan. Dipakai `getPenjahitSheet` sbg `weeklyBase`: minggu 1–3 = tarif, minggu 4 = sisa. Slip & summary ikut otomatis. Touchpoints: `lib/employees.ts` (type/mapper/SELECT/migrasi/create+update), `lib/payroll-penjahit.ts`, 2 API employees, form, SQL dump.

### KPI / Bonus — DITUNDA (pedoman belum final)
- Owner (Gek Ayu) kirim pedoman bonus/KPI tapi tegas: "belum fix, pelajari dulu, jangan dibuat". Jadi TIDAK dibangun dulu. Rencana: KPI individu (disiplin/absensi), KPI divisi/team (penilaian owner + % bonus), KPI company (omzet per grup); dikelompokkan otomatis per divisi/company/jabatan; HR bisa edit semua.
- Catatan terkait: mulai Jan 2027 insentif bonus dibayar TERPISAH dari take-home-pay (bukan di payroll reguler).

### 🔴 SPV tidak bisa set jadwal / approval (regresi rename jabatan)
- Jabatan di-rename ke **"SPV/PIC"**, tapi `canSetSchedule` cuma kenal "supervisor"/"manager" & `isSupervisorRole` kenal "supervisor"/"spv". Jadi semua karyawan jabatan "SPV/PIC" kehilangan hak: menu Set Jadwal hilang (`caps.scheduler`), akses simpan jadwal (3 API `/api/spv/jadwal*`), approval lembur+absensi (`canApproveRequests`), menu overtime-approver. Jadwal "hilang" = menu/akses hilang + (sebagian) rollover periode payroll tgl 26.
- Fix: `lib/scheduler-roles.ts` — `canSetSchedule` & `isSupervisorRole` kenal "spv/pic", "spv", "pic" (+ nama lama tetap). (`scheduler-roles`)
- Catatan: hari ini >25 → periode aktif pindah ke bln depan; jadwal periode lalu ada di nav bulan ◄ (bukan hilang).

### Modal ubah absensi (admin): tampilkan foto + jam + terlambat
- Modal "Absensi" cuma punya dropdown kode; hilang vs web lama. Data (jam masuk/pulang, foto masuk/pulang, terlambat menit, keterangan) sudah dikirim server `getAttendanceSheet`, tinggal dirender. `features/attendance/AttendanceSheet.tsx`: tambah foto selfie masuk+pulang (klik → full, buat pantau seragam), jam masuk/pulang, terlambat menit, keterangan. Dropdown kode tetap.

### Geofence absen: radius 1km → 3km
- Banyak karyawan ditolak absen (mis. "1710 m dari Toko", "1317 m dari Toko Solo") padahal di lokasi. Akar: **akurasi GPS HP ~2000 m** di dalam ruangan (atap seng/beton → HP pakai lokasi wifi/tower, bukan satelit). Matematika geofence benar, input GPS yg meleset.
- Audit web lama: kode ambil GPS **sama persis**, radius malah lebih kecil (50 m) → bukan solusi.
- Keputusan owner: **perbesar radius** semua lokasi kerja 1000 m → **3000 m** di `lib/geofence.ts` (cover fix GPS indoor). Toleransi akurasi cap tetap 40 m. Trade-off: anti titip-absen lebih longgar.

---

## 24 Desember 2026

### 🔴 Tombol "Sign In" mati / tidak bisa diklik (banyak user)
- Login page `app/page.tsx` dulu client-component tanpa data server → di-prerender STATIC. CDN Hostinger/browser kirim HTML lama tiap redeploy; HTML lama nunjuk chunk JS build lama (hash berubah) → 404 → React gagal hydrate → semua tombol mati. Fix: split server-wrapper `force-dynamic` + `app/LoginClient.tsx`, header `no-store` utk `/`. Build: route `/` jadi `ƒ` (dynamic). (`836651f`)

### Master dropdown masih nilai lama di live (jabatan dll)
- Akar: dropdown baca tabel `master_lookup` (DB live), konstanta kode cuma seed saat kategori kosong → perubahan kode tidak pernah masuk ke DB live yang sudah terisi.
- Fix: **auto-reseed version-guarded** di `lib/master-lookup.ts` (`MASTER_SEED_VERSION`). Tiap deploy, kategori owner-locked (jabatan/departemen/divisi/grup) ditimpa ke daftar kanonik SEKALI; flag `can_approve` jabatan dipertahankan by-value. Reset SQL manual tidak wajib lagi.
- Nilai final: Departemen #4 = **Official** (bukan Group). Divisi tambah **Admin PPIC** & **Logistik Ayres** (dekat PPIC, permintaan hanifah).

---

## 21 Desember 2026

### 🔴 Bug kritis — banyak orang gagal login / absen pulang
- Pool DB `connectionLimit` 30 menembus batas koneksi host (Hostinger shared MySQL ~25) saat jam sibuk → koneksi ditolak/menggantung → request hang ("Menyimpan...") → gagal login & absen untuk banyak orang sekaligus. Diturunkan ke **8** (override `DB_CONNECTION_LIMIT`), antrean diperlebar, pool di-cache global. (`bad1432`)

### Revisi master (`29ed1a5`)
- Jabatan → SPV/PIC, Staff, Freelance, Manager, Part Time, Sales.
- Departemen → Marketing & Sales, Operasional, Produksi, Group (4).
- Sub Divisi dihapus dari form Data Karyawan + sidebar Master.
- Divisi & Grup sesuai kiriman. SEED utk instalasi baru; untuk DB live jalankan **`db/reset_master_lookup.sql`**.

### #6 Finance export — sembunyikan nama (`d040ec2`)
- Karyawan **divisi/departemen Finance** yang download Finance XLSX: kolom Nama disembunyikan ("—"), hanya nominal + bank. Admin tetap lihat nama.

### #7 Keterangan hutang (admin) — lengkapi kolom seperti web lama (`5d03cc7`)
- Tabel **Pinjaman (admin)** sekarang menampilkan kolom lengkap: NIP, Jabatan, Total Pinjaman, Angsuran, Potongan/Bln, Pengajuan, Approval, Mulai Potong, Status, Progress, Sisa.

> Catatan: Grup master + link sidebar & Kontak Darurat karyawan ada di entri 18 Des.

---

## 18 Desember 2026

### Kontak darurat karyawan
- Data Karyawan + Profil karyawan: tambah **Nama Kontak Darurat**, **No. Telepon Darurat / Keluarga**, **Hubungan**.
- Karyawan **WAJIB** isi No. Telepon Darurat saat melengkapi profil (divalidasi di form + server). Untuk dihubungi kalau tidak masuk tanpa kabar.

### Master Grup — link sidebar
- Menu **Master → Grup** ditambahkan di sidebar admin (sebelumnya kategori Grup sudah ada tapi link-nya belum muncul di nav).

### Slip Penjahit mingguan — pencairan per tanggal
- Slip Gaji penjahit **mingguan** menampilkan pencairan tiap tanggal: Minggu 1 (Tgl 8), Minggu 2 (Tgl 16), Minggu 3 (Tgl 25), Minggu 4 (Tgl 1) + nominal.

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

### 9. Summary Payroll — komponen/kolom disamakan web lama — `5dc6881`, (+ partime/penjahit)
- **Summary Payroll utama** (dipakai main, Solo, Sales Nasional): tabel dibangun ulang mengikuti **semua kolom** web lama (`web_hr-main/AdminPayrollSummaryManager`): identitas + Nominal Tetap (Insentif Kehadiran, Tunjangan Jabatan, Uang Makan, Subsidi, Kerajinan, BPJS, Bonus Performa), Hari Kerja/Masuk, Total Gaji Pokok, Omzet/Insentif, Uang Makan, Kerajinan, Transport, Kendaraan, Perjalanan Dinas, Lembur (Jam/Bonus), Izin/Sakit/Sakit TS, Setengah Hari, Telat, Total Potongan, Total Gaji, Tambahan (Kontrak/Pinjaman Persh/Pribadi), Potongan (Denda/Kontrak/Pinjaman), Potongan Absensi, Lain-lain, Total All Potongan, Gaji Kontrak, Pengembalian Kontrak, THP Sebelum, THP.
- **Summary Partime**: kolom lengkap (Insentif/Hari, Uang Makan/Hari, Tunjangan, Subsidi, BPJS, Hari Tetap, Masuk, Lembur Jam/Bonus, Telat, Insentif ×Masuk, Uang Makan ×Masuk, Total Sblm Potongan, Potongan Telat, Total Gaji).
- **Summary Penjahit**: kolom lengkap (Gaji/Hari, Tunjangan, BPJS, Bonus Performa, Hari Kerja, Masuk, Total Gaji Pokok, Kerajinan, Lembur, Telat, Total Gaji, potongan breakdown, Pengembalian Kontrak, Penerimaan Bersih, Pencairan Minggu 1–4).
- **Summary Freelance**: sudah sesuai (Per Jam / Pengerjaan / Harian / Custom).
- **Summary Bonus**: masih placeholder (nominal 0) — menunggu rumus bonus.

### 10. Sign up — wajib email @avagroup.com — `5dc6881`
- Pendaftaran akun ditolak kalau email bukan domain **@avagroup.com** (format: `nama_divisi@avagroup.com`).

### Masih menunggu
- **Rumus pembagian bonus per divisi** (porsi pool per grup, bagian Manager/SPV/Staff) — fondasi (Grup, Departemen, Divisi, Jabatan, faktor) sudah siap; menunggu aturan angka dari owner.
- **Summary Bonus** nominal — menunggu rumus bonus di atas.
