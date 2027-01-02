# Catatan Revisi — HR Management System (new-hr)

Log revisi harian. Deploy: push ke `master` → Hostinger auto-build (hrv2.ayreslab.id).

---

## 2 Januari 2027

### 🔴 HR Agent: pindah dari Ollama ke OpenRouter
- Gejala: setiap pertanyaan dijawab "Ollama error 402: Add usage credits or subscribe". Kunci OpenRouter sudah diisi di Hostinger, tetapi kodenya masih memanggil Ollama.
- Fix: `lib/hr-agent.ts` memakai OpenRouter (`OPENROUTER_API_KEY`, `OPENROUTER_MODEL`, `OPENROUTER_BASE_URL`). Variabel `OLLAMA_*` tidak dibaca lagi dan boleh dihapus.
- Kunci salah, saldo habis, kuota harian habis, model salah, izin privasi akun, dan jawaban terlalu lama masing-masing punya pesan sendiri. Gangguan sesaat dicoba ulang otomatis.
- Jawaban boleh sampai 2 menit. Selama menunggu, server mengirim spasi tiap 5 detik supaya koneksinya tidak diputus proxy hosting.
- 🔒 NIK, rekening, bank, alamat, nomor telepon, kontak darurat, foto, dan koordinat tidak pernah dikirim ke layanan AI (`HIDDEN_COLUMN` di `lib/hr-agent-sql.ts`). Nama, absensi, pinjaman, dan data kerja lain tetap terkirim bila dibutuhkan untuk menjawab.
- ⚠️ Model gratis dibatasi 50 permintaan per hari, atau 1.000 bila akunnya pernah membeli minimal 10 kredit. Satu pertanyaan memakai 2 sampai 5 permintaan. Kuota kembali penuh pukul 07.00 WIB.

### 🔴 Potongan Kontrak tidak sesuai web lama
- Gejala: karyawan yang belum selesai masa 3 bulan berstatus "Selesai", dan karyawan yang di web lama sudah terpotong Rp600.000 tampil Rp0.
- Root cause: (1) Data Karyawan yang disimpan tanpa tanggal masuk diam-diam diisi tanggal hari itu. Saat tanggal masuk yang benar diisi, tanggal kontraknya tidak ikut berubah, sehingga bulan potongannya salah. (2) Layar menulis "Selesai" untuk semua karyawan yang hari ini di luar masa potongan, termasuk yang belum mulai. Keduanya terbukti di data uji; database live tidak bisa diperiksa dari sini.
- Fix: tanggal kontrak mengikuti tanggal masuk lagi, di form maupun di server (`resolveContractDates` di `lib/employees.ts`). Tanggal masuk wajib diisi saat menambah karyawan, dan tidak pernah ditebak.
- Layar Potongan Kontrak menampilkan terpotong, sisa, kelima bulannya, dan status: Belum mulai, Berjalan, Lunas, Kurang, atau Dihentikan. Angkanya sama dengan Summary Payroll, termasuk bulan yang nominalnya diganti manual.
- Data yang terlanjur salah dibetulkan HR lewat tombol **Periksa dan sesuaikan** di halaman itu. Yang mungkin memang disengaja (perpanjangan, training dipersingkat) ditampilkan, tetapi tidak dicentang otomatis.
- Pengembalian Kontrak: karyawan yang belum punya tanggal kontrak tidak lagi dianggap lunas dengan Rp1.000.000 yang harus dikembalikan.
- ⚠️ Menyesuaikan tanggal ikut mengubah potongan kontrak di Summary Payroll bulan yang sudah lewat.

### 🔴 Nama lengkap kembali menjadi nama_divisi
- Root cause: form Data Karyawan dan Profil selalu mengirim SEMUA kolom. Layar yang dibuka sebelum namanya diperbaiki masih memegang nama lama, lalu menimpanya saat kolom lain disimpan. Terbukti di data uji; penyebab pasti di database live belum diketahui (bisa juga karena database dipulihkan atau diimpor ulang).
- Fix: kedua form hanya mengirim kolom yang diubah. Server juga menolak nama akun (bagian depan email) menggantikan nama lengkap (`lib/employee-name.ts`), jadi layar versi lama pun aman.
- Data Karyawan menampilkan berapa orang yang masih memakai nama akun, dan **Isi nama lengkap** untuk mengisinya sekaligus.
- ⚠️ Nama yang sudah terlanjur tertimpa tidak tersimpan di tempat lain, jadi perlu diisi ulang.

### ✨ Divisi
- Daftar divisi kembali seperti sebelum revisi 31 Desember.

## 31 Desember 2026

### 🔒 Payroll hanya bisa diisi akun yang dipilih
- Gejala: akun admin di luar daftar Akun Payroll tetap bisa menyimpan tarif freelance, payroll bonus, summary bonus, dan lembur tambahan Finance. Akun itu juga bisa menambahkan dirinya sendiri ke daftar.
- Fix: semua API pengisian payroll memakai satu penjaga (`guardPayrollWrite` di `lib/payroll-access.ts`). Akun lain tetap bisa melihat, dan halamannya menyebut siapa yang boleh mengisi.
- Daftar Akun Payroll hanya bisa diubah oleh akun payroll atau CEO, dan hanya akun admin yang bisa dipilih.
- Login akun payroll dan CEO di menu Role hanya bisa diubah oleh akun-akun itu. Sebelumnya admin lain cukup mengganti password-nya. Bila email akun payroll diganti, haknya ikut.
- Koreksi jam freelance tetap terbuka untuk HR.
- Dipulihkan dari web lama: isian freelance Harian, Pengerjaan, dan Custom, serta tambah/hapus di Payroll Bonus.

### ✨ Summary Payroll: Payroll Kontrak dan Payroll Training
- Tab Semua / Payroll Kontrak / Payroll Training (Tetap dan Lainnya muncul bila ada isinya). Total di atas tabel, THP PDF, dan Finance XLSX mengikuti tab.
- Pembagiannya memakai Tanggal Kontrak, sama seperti potongan kontrak: periode sampai tanggal kontrak = Training, sesudahnya = Kontrak (`lib/payroll-status.ts`). Yang statusnya belum cocok dengan tanggalnya ditampilkan supaya bisa dibetulkan HR.

### ✨ Runtutan staf: Unit › Departemen › Divisi › staf
- Gejala: divisi yang sama di unit berbeda (mis. Media) tercampur. PIC Media AVA ikut melihat staf Media Ayres.
- Fix: staf mengikuti atasan di unitnya sendiri, untuk absensi tim maupun approval. Unit yang belum punya atasan sendiri tetap dipegang semua atasan divisi itu (`lib/team-scope.ts`).
- Atasan per Divisi menampilkan nama staf per unit dan rantai penyetujunya. Admin bisa mengatur atasan per unit.
- Form lembur mengenali departemen Produksi, jadi kolom order, QTY, dan target muncul lagi.

### 🔴 HR Agent error
- Query model kini benar-benar dibatasi ke tabel di daftar, di transaksi read-only (`lib/hr-agent-sql.ts`). Sebelumnya daftar itu hanya ada di prompt, sehingga `users` dan `otp_codes` masih bisa dibaca.
- Jawaban menampilkan tabel dan daftar, plus contoh pertanyaan. Halaman memberi tahu langkahnya bila kunci AI belum diisi.
- Layanan AI-nya sendiri diganti 2 Januari 2027, lihat di atas.

### ✨ Data Karyawan: unit dan divisi
- Kolom serta filter unit dan divisi. Karyawan dengan nama divisi lama bisa disimpan lagi (sebelumnya ditolak "Divisi tidak valid").
- Rencana mengganti nama divisi (CS menjadi Merchandiser) dibatalkan owner 2 Januari 2027, sebelum sempat dideploy. Daftar divisi tetap seperti sebelumnya.

## 30 Desember 2026

### 🔴 Payroll Penjahit kosong dan HR tidak bisa menambah penjahit
- Gejala: Summary Payroll Penjahit berisi "Tidak ada penjahit pada periode ini", tanpa tombol untuk menambah.
- Root cause: (1) field Sub Divisi dihapus dari form 21 Des, tetapi setiap Simpan di Data Karyawan tetap mengosongkan `sub_divisi`. Penjahit dikenali dari kolom itu, jadi mereka pindah ke Summary Payroll utama. (2) Halaman Penjahit hanya menampilkan orang yang sudah punya baris payroll, dan tidak punya tombol Tambah/Edit. (3) Gaji pokok yang diisi per bulan menjadi 0 di bulan berikutnya.
- Fix: Simpan di Data Karyawan tidak lagi mengubah `sub_divisi` dan `pembagian_rekapan`. Penanda penjahit sekarang **Tipe Payroll Penjahit**: diisi = penjahit, dikosongkan = bukan (`subDivisionAfterEdit` di `lib/penjahit-roles.ts`).
- Halaman Penjahit punya **Tambah Penjahit** dan Edit (gaji, tarif mingguan, koreksi periode). Orang yang ditandai penjahit tetapi belum punya gaji ditampilkan di atas. Denda dan kerajinan yang diubah manual bisa dikembalikan ke otomatis. Partime, Solo, dan Sales Nasional juga mendapat tombol tambah.
- Data yang terlanjur kosong dipulihkan SATU kali (`restore_penjahit_sub_divisi_v1`), hanya bila tipenya terisi dan ada bukti lain: tarif mingguan, divisi Sewing, denda/kerajinan manual, atau cicilan per minggu. Freelance dan partime tidak disentuh.
- Penjahit berstatus partime tidak lagi terhitung dua kali di halaman Finance.
- ⚠️ Memindahkan orang ke atau dari Penjahit berlaku di SEMUA periode. **Periksa ulang angka Desember dan Januari para penjahit.**
- ⚠️ Sub divisi lain yang ikut terhapus (Media, Hostlive, Advertiser) tidak bisa dipulihkan otomatis. Pengaruhnya hanya di hari tanpa jadwal: masuk siang bisa terhitung telat.

### 🔴 Tambah Karyawan selalu gagal
- Root cause: form tidak pernah mengirim password, dan email selalu dikosongkan server, padahal keduanya wajib di tabel `users`. Hasilnya error 500 di setiap percobaan (web lama juga begitu).
- Fix: form meminta email `@avagroup.com` dan password awal, dengan aturan yang sama seperti Sign Up (`parseLoginAccount` di `lib/employees.ts`). NIP dibuat otomatis, akun langsung aktif.

### 🔴 Slip Gaji: penjahit & partime tidak muncul, nominal di akun karyawan salah
- Root cause: (1) menu Slip Gaji admin hanya membaca sheet utama, yang memang tidak memuat penjahit dan partime. (2) Slip Gaji karyawan menampilkan `payroll.gaji_bersih`, yaitu salinan saat HR menekan Simpan. Isinya 0 untuk bulan yang terbawa otomatis, dan rumusnya berbeda untuk penjahit. Contoh uji: tampil 2.730.000, resminya 3.090.000.
- Fix: `lib/payslips.ts` menghitung slip dari summary payroll masing-masing, dipakai admin, karyawan, dan API slip. Karyawan melihat lembar slip yang sama dengan admin, hanya untuk periode yang sudah dibagikan.
- HR Agent diberi tahu bahwa kolom itu bukan gaji yang diterima.

### 🔴 Absen pulang: kotak "Kamu pulang lebih awal" muncul padahal sudah waktunya
- Root cause: layar menghitung jam memakai zona waktu mesin. Server berjalan di UTC (7 jam lebih lambat), jadi kotaknya tampil sekejap lalu hilang (React error #418). Daftar jam pulangnya juga ditulis ulang di layar dan tidak lengkap: partime, setengah hari, dan shift buatan sendiri dianggap pulang 16:30.
- Fix: batas pulang awal dihitung server dengan aturan yang sama seperti saat menyimpan (`getEarlyLeaveCutoff` di `lib/attendance.ts`), dan jamnya selalu WIB (`lib/format.ts`). Diuji untuk semua shift: layar dan server sepakat.

### 🔴 Pelunasan pinjaman terisi bulan yang salah di tanggal 26–31
- Root cause: dialognya berisi bulan kalender, padahal sejak tanggal 26 periode payroll yang berjalan sudah bulan berikutnya.
- Fix: diganti pilihan periode seperti web lama. Hanya bulan yang belum terpotong yang tampil, dan HR harus memilihnya.
- Tanggal awal di form pinjaman, reimburse, perjalanan dinas, peminjaman barang, dan pengembalian kontrak kini tanggal WIB (dulu masih "kemarin" sebelum pukul 07.00).

### 🔴 Banyak orang membuka web bersamaan: sebagian mendapat error 500
- Ditemukan lewat uji beban (179 karyawan, 8 koneksi database seperti di server), bukan dari laporan.
- Root cause: `queueLimit: 200` di `lib/db.ts` menolak permintaan begitu antrean database penuh. 100 orang membuka presensi di detik yang sama: 80 gagal.
- Fix: antrean 2.000. Jumlah koneksi ke host tetap 8, jadi batas Hostinger tidak terlampaui; yang ramai hanya menunggu sebentar.
- Slip Gaji karyawan: orang yang membuka bersamaan memakai satu hasil hitungan (`lib/payslips.ts`).
- 8 penyimpanan payroll serentak tepat setelah server menyala membuat web macet total, karena `upsertPayrollFromForm` meminta koneksi kedua di dalam transaksi. Sekarang diminta sebelum transaksi.

### 🔴 Error 500 setelah deploy atau restart
- Root cause: impor melingkar `lib/employees` → … → `lib/master-lookup` → `lib/employees`. Rantainya baru tertutup sejak push `5fe9e5d` (30 Des siang); versi sebelumnya diperiksa dan bersih. Kalau halaman pertama yang dibuka di server yang baru menyala adalah salah satu dari 20 halaman/API tertentu (Data Karyawan, Bagan Set Jadwal, Pinjaman Karyawan, Sign Up, dan lainnya), halaman itu error 500.
- Fix: daftar isi awal master dipindah ke `lib/master-lookup.ts`. Semua 207 titik masuk diuji dimuat pertama kali: 0 rusak.

### 🔒 Approval absensi & lembur: SPV → Manager / Kepala Produksi → CEO
- Permintaan owner: yang menyetujui hanya SPV/PIC, Manager, Kepala Produksi, dan CEO. HR hanya melihat.
- Jabatan baru **Kepala Produksi**, setingkat Manager, ditambahkan sekali ke Master Jabatan. ⚠️ Pasang jabatan ini ke orangnya di Data Karyawan.
- Kalau SPV tidak ada, Manager / Kepala Produksi departemennya bisa langsung memutuskan. CEO bisa memutuskan pengajuan staf mana pun, termasuk lembur yang belum diputuskan atasan (tahap atasan tercatat "Dilewati").
- Pilihan CEO di form pengajuan hanya muncul bila pengaju tidak punya atasan sendiri, atau pengajunya SPV ke atas.
- Pengajuan lama yang ditujukan ke akun HR kini bertuliskan "Atasan divisi atau CEO".

### 🔒 Finance: tanpa akses payroll, boleh menyetujui pinjaman
- Halaman Finance di portal karyawan dihapus, dan file Excel Finance hanya bisa diunduh admin.
- Karyawan divisi Finance bisa menyetujui atau menolak pengajuan pinjaman (`PATCH /api/employee/employee-loans/[id]`) dengan konfirmasi, kecuali pinjamannya sendiri. Mengubah, menghapus, dan pelunasan tetap di admin. Nama penyetuju tercatat di riwayat.
- Pinjaman yang sama tidak bisa diproses dua kali bila admin dan Finance menekan bersamaan.

---

## 29 Desember 2026

### 🔴 Jadwal: shift yang sudah diubah SPV kembali ke jadwal semula (toko & gudang)
- Gejala: SPV menukar shift di Bagan Set Jadwal, beberapa waktu kemudian kembali ke jadwal awal.
- Root cause: (1) siapa pun yang menekan simpan di **Master Set Jadwal** menimpa SEMUA baris Bagan, semua divisi, satu periode penuh. Jadi tukar shift SPV toko hilang saat SPV gudang menyimpan Master. (2) Layar yang lama terbuka mengirim ulang nilai basi milik SPV lain. (3) Pindah bulan memakai isian bulan sebelumnya, pesan gagal nyaris tidak terlihat, tombol simpan di luar layar.
- Fix: `lib/jadwal-plan.ts` (aturan murni) + `saveMasterAndApply` di `lib/jadwal-karyawan.ts`: Master hanya menyentuh hari & karyawan yang memang diubah, dan hanya tanggal yang masih mengikuti pola lama. Ubahan manual dibiarkan dan jumlahnya dilaporkan. Rentang default: hari ini s/d akhir periode. Tersedia "Isi tanggal kosong" dan "Samakan" (per karyawan, dengan konfirmasi) bila memang ingin ditimpa.
- Layar Bagan & Master hanya mengirim sel yang diubah, menampilkan jumlah perubahan yang belum disimpan, dan memperingatkan sebelum pindah halaman.
- Bukti: skenario yang sama dijalankan dengan kode lama (tukar shift 27 Des, 5–6 Jan hilang) dan kode baru (tetap).

### ✨ Absensi Tim: atasan melihat absensi stafnya
- Menu baru "Absensi Tim" (`/employee/team-attendance`, `/spv/attendance`): status hari ini + rekap periode, jam masuk/pulang per tanggal. Hanya melihat; surat sakit, email, dan koordinat tidak ikut dikirim.
- Cakupan (`lib/team-scope.ts`): SPV/PIC = divisinya sendiri, Manager = departemennya. Admin bisa menambah divisi lewat menu baru **Pengaturan → Atasan per Divisi** (`/admin/atasan`), yang juga menandai divisi tanpa atasan.
- ⚠️ Akun portal SPV (role `spv`) tidak punya data divisi, jadi WAJIB diatur admin di menu itu. Tanpa itu Absensi Tim-nya kosong.

### 🔒 Approval telat / pulang awal: hanya atasan, HR tidak bisa
- Permintaan owner. Mengganti aturan 30 Nov (admin = approver global). HR/admin hanya melihat; API admin menolak dengan 403. CEO tetap bisa memutuskan sebagai atasan tertinggi.
- Pilihan atasan mengikuti divisi/departemen pengaju (`lib/approvers.ts`, menggantikan `lib/attendance-approver.ts`). Tidak bisa menyetujui diri sendiri.
- Pengajuan lama yang ditujukan ke HR atau atasan nonaktif tidak macet: bisa diambil atasan divisinya atau CEO.
- Telat dan pulang awal di hari yang sama kini menyimpan kedua alasan. Dulu alasan telat tertimpa.

### ✨ Approval lembur dua tahap: atasan, lalu CEO
- Staf → atasan → CEO. SPV/PIC → Manager → CEO (atau langsung CEO). Manager → CEO. HR hanya melihat.
- CEO tidak bisa menyetujui yang sudah ditolak atasan, atau yang belum diputuskan atasan yang masih aktif. Lembur baru dihitung setelah CEO setuju. Tahapnya terlihat di semua layar (`lib/overtime-stage.ts`).

### ✨ Pinjaman karyawan: riwayat, tanggal lunas, pinjaman tambahan
- Kolom baru `pinjaman.tanggal_lunas` (otomatis dibuat; pinjaman lama diisi dari cicilan terakhirnya). Tanggal lunas = tutup periode potongan cicilan terakhir, atau hari pencatatan bila dilunasi lebih awal.
- Pinjaman baru saat yang lama belum lunas ditandai **Tambahan** beserta sisa pinjaman saat itu, di daftar, detail, dan form buat pinjaman. Tombol riwayat menampilkan semua pinjaman seorang karyawan.
- Riwayat dilindungi: pinjaman yang cicilannya sudah terpotong tidak bisa diubah jumlahnya atau dihapus, dan "pelunasan dipercepat" tidak lagi menolkan cicilan yang sudah terpotong.
- Jeda pengajuan dihitung dari bulan lunas sebenarnya. Dulu dari `updated_at`, yang ikut berubah tiap data diedit.

### ✨ Finance bisa melihat Pinjaman Karyawan
- `/employee/employee-loans` untuk karyawan divisi/departemen Finance: daftar, riwayat, dan rekap potongan per bulan. Hanya melihat.
- Halaman Finance karyawan kembali dijaga di server (pagar ini hilang saat redesign).

### ✨ Freelance: jam terlihat, catatan pekerjaan, approval atasan
- Karyawan freelance & dual melihat jam masuk/pulang, durasi, dan status tiap sesi di layar absen dan Riwayat Absensi.
- Catatan pekerjaan wajib saat absen pulang, lalu masuk ke antrean atasan. **Dibayar hanya setelah disetujui.** Sesi lama sebelum aturan ini tetap dibayar.
- Mulai 31 Des 2026, hari freelance yang belum absen pulang belum dihitung sampai jamnya dilengkapi dan disetujui (`OPEN_DAY_RULE_FROM` di `lib/attendance-freelance.ts`). ⚠️ Kalau deploy mundur, geser tanggal ini.
- Admin bisa mengoreksi jam (Payroll Freelance → Detail), misalnya lupa absen pulang. Mengoreksi tidak sama dengan menyetujui: tetap menunggu atasan. Durasi di atas 16 jam ditandai.

### 🔴 Jam kerja freelance masih 0 (Evan dkk)
- **Koreksi catatan 28 Des** yang menyebut alur absen freelance "sudah benar": API-nya benar, tetapi layarnya tidak. Pilihan "Absen sebagai" selalu mulai dari **Reguler**, juga saat absen pulang, dan sesi freelance yang masih terbuka tidak terlihat oleh karyawan maupun admin. Akibatnya sesi mudah tidak pernah ditutup dan jamnya 0.
- Fix: peran otomatis mengikuti sesi yang masih terbuka, sesi terbuka diberi peringatan, dan Payroll Freelance menampilkan "sesi belum absen pulang" serta "menunggu atasan".
- Root cause kedua: karyawan yang status UTAMA-nya freelance dan punya status tambahan selalu 0 jam, karena sesinya tersimpan di `absensi_freelance` tetapi hanya tabel `absensi` yang dibaca. Kini keduanya dijumlahkan.
- Lanjutan 30 Des: jam Evan muncul 4,5 (Selasa), Senin tetap tidak ada. Di kode live, sesi freelance yang masih terbuka memblokir absen masuk freelance berikutnya, jadi Senin bukan "lupa absen pulang" melainkan tidak terekam sebagai sesi freelance (kemungkinan terabsen Reguler atau tidak absen).
- Fix: **Payroll Freelance → Detail → Tambah sesi** untuk karyawan dual. Admin mengisi tanggal, jam, pekerjaan, dan atasannya; sesi masuk antrean atasan dan dibayar setelah disetujui. Absen reguler periode itu ditampilkan. Ditolak bila bertumpuk dengan sesi freelance lain, dan minta konfirmasi bila bertumpuk dengan absen reguler (risiko bayar dobel).
- Catatan: data produksi tidak bisa diperiksa dari sini, jadi absen Evan hari Senin perlu dilihat di layar itu.

### 🔴 Gaji reguler karyawan dual hilang di Summary Payroll, slip, dan Finance
- Gejala: karyawan dual (status utama reguler + freelance) hanya tampil sebesar upah freelance-nya. Contoh uji: 80.000, padahal gaji regulernya 3.415.000.
- Root cause: sejak `a5bb1f6` (3 Des) baris dual ikut masuk `freelanceTotalMap` di `lib/payroll-summary.ts`, sehingga gaji reguler dan potongannya tertimpa total freelance.
- Fix: gaji reguler dihitung seperti biasa; upah freelance dilaporkan terpisah (`dualFreelance`) di Summary Payroll, slip, dan baris "(Freelance)" di Finance.
- ⚠️ **Periksa ulang payroll Desember semua karyawan dual.**

### 🔴 Keamanan: 23 halaman admin/SPV bisa dibuka tanpa login
- Root cause: pengecekan login hanya ada di `layout.tsx`. Permintaan navigasi yang dibuat khusus membuat Next.js melewati layout, sehingga isi halaman (termasuk nama karyawan) terkirim tanpa login.
- Fix: setiap `page.tsx` di `app/admin`, `app/spv`, dan `app/employee` memeriksa sesinya sendiri. Halaman baru WAJIB melakukan hal yang sama.

### 🔧 Perbaikan lain yang ditemukan saat audit
- Internet putus saat mengirim absen: dulu pindah ke halaman error dan selfie hilang; kini muncul pesan dan bisa dikirim ulang.
- `getJakartaDateTime` memakai `hourCycle: "h23"`: di Node versi lama, absen jam 00.00–00.59 ditulis "24:xx" dan ditolak MySQL.
- `db/hris_payroll_app_v2_full.sql` bisa diimpor lagi (rusak sejak `1dd525f`; kolom `tarif_mingguan_penjahit` ditambahkan otomatis oleh aplikasi).
- Alasan telat lebih dari 255 karakter tidak lagi menggagalkan absen.

### ✅ Setelah deploy (admin)
1. Buka **Pengaturan → Atasan per Divisi**: isi divisi untuk tiap akun portal SPV dan lengkapi divisi yang belum punya atasan.
2. Periksa payroll Desember karyawan dual.
3. Payroll Freelance → Detail: lengkapi jam pulang sesi yang masih terbuka.
- Perubahan struktur database dibuat otomatis oleh aplikasi (tabel `atasan_divisi`, kolom baru di `absensi_freelance` dan `pinjaman`).

### Pengujian
- `tsc` 0 + `next build` 0. 70 tes API/aturan di database uji terpisah, 228 kombinasi halaman × peran, 71 halaman + 112 API tanpa login, dan tes layar di browser (absen, approval, pinjaman, Bagan, Master).

---

## 28 Desember 2026

### 🔴 Summary Payroll Freelance: periode default ketinggalan 1 periode (jam kerja "kosong")
- Gejala: HR lihat section "Per Jam" di Summary Payroll Freelance, semua "Jam kerja" = 0 ("blm muncul") padahal ada karyawan freelance/dual.
- Root cause: `resolvePeriod` (lib/payroll-freelance.ts) menentukan periode default pakai `new Date()` mentah (`getMonth()+1`) TANPA rollover tgl>25 dan BUKAN waktu Jakarta. Semua halaman lain (Absensi, Summary Payroll) pakai `getActivePayrollPeriod()` yang rollover saat tgl>25 (+ waktu Jakarta). Jadi pada tgl 26-31, halaman freelance menampilkan periode LAMA (mis. hari ini 28 Des → freelance tampil 26 Nov–25 Des, sedangkan Absensi tampil 26 Des–25 Jan). Jam kerja freelance yang diinput setelah tgl 25 masuk periode berjalan, jadi tidak tampil di periode lama yang didefault.
- Fix: `resolvePeriod` sekarang default ke `getActivePayrollPeriod()` (konsisten dgn seluruh app). lib/payroll-freelance.ts. Build tsc 0 + next build 0.
- ⚠️ Catatan penting: jam kerja "Per Jam" HANYA terisi dari sesi check-in freelance yang SUDAH check-out (`absensi_freelance.jam_pulang` terisi) dalam rentang periode. Jadi kalau tetap 0 setelah periode benar: (a) karyawan dual belum pernah "Absen sebagai → Freelance" lalu absen pulang, atau (b) sesi masih terbuka (belum absen pulang → tidak dihitung). ~~Flow check-in/out freelance sendiri sudah benar (diaudit).~~ **Koreksi 29 Des:** API-nya benar, tetapi layar absennya bermasalah (lihat 29 Desember).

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
