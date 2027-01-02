import { ResultSetHeader, RowDataPacket } from "mysql2/promise";

import { syncContractDeductionSchedule } from "@/lib/contract-deductions";
import { calculateContractEndDate, calculateEmploymentTimeline, isIsoDate } from "@/lib/contract-timeline";
import { keepFullName } from "@/lib/employee-name";
import { pool } from "@/lib/db";
import { isPenjahit } from "@/lib/penjahit-roles";

export type EmployeeListItem = {
  id: number;
  userId: number;
  name: string;
  nip: string;
  email: string;
  passwordLabel: string;
  unit: string | null;
  role: string;
  department: string;
  division: string;
  subDivision: string | null;
  placement: string | null;
  extraPlacements: string[];
  extraEmploymentStatuses: string[];
  grup: string | null;
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
  emergencyContactRelation: string | null;
  recapGroup: string | null;
  costAllocation: string | null;
  bank: string | null;
  accountNumber: string | null;
  gender: "laki-laki" | "perempuan" | null;
  birthPlace: string | null;
  birthDate: string | null;
  nik: string | null;
  religion: string | null;
  addressKtp: string | null;
  addressCurrent: string | null;
  phoneNumber: string | null;
  ktpPhoto: string | null;
  employmentStatus: "training" | "tetap" | "kontrak" | "freelance" | "partime";
  workStatus: "training" | "tetap" | "kontrak" | "freelance" | "partime";
  dataStatus: "aktif" | "nonaktif";
  firstJoinDate: string | null;
  contractDate: string | null;
  contractEndDate: string | null;
  annualRaise: string;
  userActive: boolean;
  penjahitPayrollType: "mingguan" | "bulanan" | null;
  penjahitWeeklyRate: number | null;
  csType: "selling" | "order" | "grosir" | "marketplace" | null;
  bonusGroup: "ava" | "ayres" | "operasional" | null;
  cutiHamil: boolean;
  cutiHamilMulai: string | null;
  freelanceTipePayroll: "jam" | "pengerjaan" | "custom_pengerjaan" | "harian" | null;
  isShift: boolean;
  createdAt: string;
  updatedAt: string;
};

export type LookupOption = {
  label: string;
  value: string;
};

export const DEPARTMENT_CODES: Record<string, string> = {
  Sales: "SL",
  Marketing: "MR",
  Operation: "OPS",
  Production: "PRD",
  // Kode lama tetap dipertahankan agar data karyawan existing (departemen lama) tetap punya kode.
  Secretary: "SC",
  HRD: "HRD",
  Finance: "FC",
  Operasional: "OP",
  Ekspedisi: "EKS",
  "Business Relation": "BR",
  AI: "AI",
  OD: "OD",
};

export const DIVISION_CODES: Record<string, string> = {
  Produksi: "PRO",
  RnD: "RND",
  Logistik: "LOG",
  "Sales & Retail": "SR",
  "Marketing & Media": "MM",
  Finance: "FC",
  HRD: "HRD",
  Ekspedisi: "EKS",
  AI: "AI",
  OD: "OD",
  "Business Relation": "BR",
};
export const EMPLOYEE_PLACEMENTS = [
  "Office",
  "Ayres",
  "Toko",
  "Toko Solo",
  "Gudang",
  "WFA",
  "JNE",
  "Bank BCA KC Adisucipto",
] as const;
export const EMPLOYEE_WORK_STATUSES = [
  "training",
  "kontrak",
  "tetap",
  "freelance",
  "partime",
] as const;
export const EMPLOYEE_RELIGIONS = [
  "Islam",
  "Kristen",
  "Katolik",
  "Hindu",
  "Buddha",
  "Konghucu",
] as const;
export const EMPLOYEE_COST_ALLOCATIONS = [
  "produksi ava",
  "penjualan ava",
  "umum ava",
  "produksi ayres",
  "penjualan ayres",
  "umum ayres",
  "tidak keduanya",
] as const;

export type EmployeePayload = {
  name: string;
  nip: string;
  email: string;
  password: string | null;
  unit: string | null;
  role: string;
  department: string;
  division: string;
  subDivision: string | null;
  placement: string | null;
  extraPlacements?: string[];
  extraEmploymentStatuses?: string[];
  grup?: string | null;
  emergencyContactName?: string | null;
  emergencyContactPhone?: string | null;
  emergencyContactRelation?: string | null;
  recapGroup: string | null;
  costAllocation: string | null;
  bank: string | null;
  accountNumber: string | null;
  gender: "laki-laki" | "perempuan" | null;
  birthPlace: string | null;
  birthDate: string | null;
  nik: string | null;
  religion: string | null;
  addressKtp: string | null;
  addressCurrent: string | null;
  phoneNumber: string | null;
  ktpPhoto: string | null;
  employmentStatus: "training" | "tetap" | "kontrak" | "freelance" | "partime";
  workStatus: "training" | "tetap" | "kontrak" | "freelance" | "partime";
  dataStatus: "aktif" | "nonaktif";
  firstJoinDate: string | null;
  contractDate: string | null;
  contractEndDate: string | null;
  annualRaise: number;
  userActive: boolean;
  penjahitPayrollType: "mingguan" | "bulanan" | null;
  penjahitWeeklyRate: number | null;
  csType: "selling" | "order" | "grosir" | "marketplace" | null;
  bonusGroup: "ava" | "ayres" | "operasional" | null;
  cutiHamil: boolean;
  cutiHamilMulai: string | null;
  freelanceTipePayroll: "jam" | "pengerjaan" | "custom_pengerjaan" | "harian" | null;
  isShift: boolean;
};

type EmployeeRow = RowDataPacket & {
  id: number;
  user_id: number;
  nama: string;
  no_karyawan: string;
  email: string;
  unit: string | null;
  jabatan: string;
  departemen: string;
  divisi: string;
  sub_divisi: string | null;
  penempatan: string | null;
  pembagian_rekapan: string | null;
  pembebanan: string | null;
  bank: string | null;
  no_rekening: string | null;
  jenis_kelamin: EmployeeListItem["gender"];
  tempat_lahir: string | null;
  tanggal_lahir: string | null;
  nik: string | null;
  agama: string | null;
  alamat_ktp: string | null;
  alamat_rumah_kost: string | null;
  nomor_telepon: string | null;
  foto_ktp: string | null;
  status_kepegawaian: EmployeeListItem["employmentStatus"];
  status_kerja: EmployeeListItem["workStatus"];
  status_data: EmployeeListItem["dataStatus"];
  tanggal_masuk_pertama: string | null;
  tanggal_kontrak: string | null;
  tanggal_selesai_kontrak: string | null;
  kenaikan_tiap_tahun: string;
  tipe_payroll_penjahit: "mingguan" | "bulanan" | null;
  tarif_mingguan_penjahit: number | null;
  cs_type: "selling" | "order" | "grosir" | "marketplace" | null;
  bonus_group: "ava" | "ayres" | "operasional" | null;
  cuti_hamil: number;
  cuti_hamil_mulai: string | null;
  tipe_freelance: "jam" | "pengerjaan" | "custom_pengerjaan" | "harian" | null;
  penempatan_extra: string | null;
  status_kepegawaian_extra: string | null;
  grup: string | null;
  kontak_darurat_nama: string | null;
  kontak_darurat_telepon: string | null;
  kontak_darurat_hubungan: string | null;
  is_shift: number;
  status_aktif: number;
  created_at: string;
  updated_at: string;
};

type CountRow = RowDataPacket & {
  total: number;
};

function mapEmployee(row: EmployeeRow): EmployeeListItem {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.nama,
    nip: row.no_karyawan,
    email: row.email,
    passwordLabel: "Tersimpan",
    unit: row.unit,
    role: row.jabatan,
    department: row.departemen,
    division: row.divisi,
    subDivision: row.sub_divisi,
    placement: row.penempatan,
    extraPlacements: row.penempatan_extra
      ? row.penempatan_extra.split(",").map((s) => s.trim()).filter(Boolean)
      : [],
    recapGroup: row.pembagian_rekapan,
    costAllocation: row.pembebanan,
    bank: row.bank,
    accountNumber: row.no_rekening,
    gender: row.jenis_kelamin,
    birthPlace: row.tempat_lahir,
    birthDate: row.tanggal_lahir,
    nik: row.nik,
    religion: row.agama,
    addressKtp: row.alamat_ktp,
    addressCurrent: row.alamat_rumah_kost,
    phoneNumber: row.nomor_telepon,
    ktpPhoto: row.foto_ktp,
    employmentStatus: row.status_kepegawaian,
    extraEmploymentStatuses: row.status_kepegawaian_extra
      ? row.status_kepegawaian_extra.split(",").map((s) => s.trim()).filter(Boolean)
      : [],
    grup: row.grup ?? null,
    emergencyContactName: row.kontak_darurat_nama ?? null,
    emergencyContactPhone: row.kontak_darurat_telepon ?? null,
    emergencyContactRelation: row.kontak_darurat_hubungan ?? null,
    workStatus: row.status_kerja,
    dataStatus: row.status_data,
    firstJoinDate: row.tanggal_masuk_pertama,
    contractDate: row.tanggal_kontrak,
    contractEndDate: row.tanggal_selesai_kontrak,
    annualRaise: row.kenaikan_tiap_tahun,
    userActive: row.status_aktif === 1,
    // Penjahit yang tipenya belum diisi dibayar mingguan (aturan lib/payroll-penjahit.ts).
    penjahitPayrollType: row.tipe_payroll_penjahit ?? (isPenjahit(row.sub_divisi) ? "mingguan" : null),
    penjahitWeeklyRate: row.tarif_mingguan_penjahit != null ? Number(row.tarif_mingguan_penjahit) : null,
    csType: row.cs_type ?? null,
    bonusGroup: row.bonus_group ?? null,
    cutiHamil: row.cuti_hamil === 1,
    cutiHamilMulai: row.cuti_hamil_mulai ?? null,
    freelanceTipePayroll: row.tipe_freelance ?? null,
    isShift: row.is_shift === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const employeeSelectQuery = `
  SELECT
    k.id,
    k.user_id,
    k.nama,
    k.no_karyawan,
    u.email,
    k.unit,
    k.jabatan,
    k.departemen,
    k.divisi,
    k.sub_divisi,
    k.penempatan,
    k.penempatan_extra,
    k.is_shift,
    k.pembagian_rekapan,
    k.pembebanan,
    k.bank,
    k.no_rekening,
    k.jenis_kelamin,
    k.tempat_lahir,
    DATE_FORMAT(k.tanggal_lahir, '%Y-%m-%d') AS tanggal_lahir,
    k.nik,
    k.agama,
    k.alamat_ktp,
    k.alamat_rumah_kost,
    k.nomor_telepon,
    k.foto_ktp,
    k.status_kepegawaian,
    k.status_kepegawaian_extra,
    k.grup,
    k.kontak_darurat_nama,
    k.kontak_darurat_telepon,
    k.kontak_darurat_hubungan,
    k.status_kerja,
    k.status_data,
    DATE_FORMAT(k.tanggal_masuk_pertama, '%Y-%m-%d') AS tanggal_masuk_pertama,
    DATE_FORMAT(k.tanggal_kontrak, '%Y-%m-%d') AS tanggal_kontrak,
    DATE_FORMAT(k.tanggal_selesai_kontrak, '%Y-%m-%d') AS tanggal_selesai_kontrak,
    k.kenaikan_tiap_tahun,
    k.tipe_payroll_penjahit,
    k.tarif_mingguan_penjahit,
    k.cs_type,
    k.bonus_group,
    k.cuti_hamil,
    DATE_FORMAT(k.cuti_hamil_mulai, '%Y-%m-%d') AS cuti_hamil_mulai,
    k.tipe_freelance,
    u.status_aktif,
    DATE_FORMAT(k.created_at, '%Y-%m-%d %H:%i:%s') AS created_at,
    DATE_FORMAT(k.updated_at, '%Y-%m-%d %H:%i:%s') AS updated_at
  FROM karyawan k
  INNER JOIN users u ON u.id = k.user_id
`;

let employeeSchemaReady: Promise<void> | null = null;

export async function ensureEmployeeSchemaSupport() {
  if (!employeeSchemaReady) {
    employeeSchemaReady = (async () => {
      const safeMigrate = async (sql: string) => {
        try {
          await pool.query(sql);
        } catch (error: unknown) {
          if (!(typeof error === "object" && error !== null && "code" in error) || (error.code !== "ER_DUP_FIELDNAME" && error.code !== "ER_BAD_FIELD_ERROR")) {
            throw error;
          }
        }
      };

      await safeMigrate(
        `ALTER TABLE karyawan ADD COLUMN pembebanan VARCHAR(100) NULL AFTER pembagian_rekapan`,
      );
      await safeMigrate(
        `ALTER TABLE karyawan MODIFY COLUMN jabatan VARCHAR(100) NULL`,
      );
      await safeMigrate(
        `ALTER TABLE karyawan MODIFY COLUMN departemen VARCHAR(100) NULL`,
      );
      await safeMigrate(
        `ALTER TABLE karyawan MODIFY COLUMN divisi VARCHAR(100) NULL`,
      );
      await safeMigrate(
        `ALTER TABLE karyawan MODIFY COLUMN no_karyawan VARCHAR(50) NULL`,
      );
      await safeMigrate(
        `ALTER TABLE karyawan MODIFY COLUMN status_kepegawaian ENUM('training','kontrak','tetap','freelance','partime','magang','resign') NOT NULL DEFAULT 'kontrak'`,
      );
      await safeMigrate(
        `ALTER TABLE karyawan MODIFY COLUMN status_kerja ENUM('training','kontrak','tetap','freelance','partime','magang','resign') NOT NULL DEFAULT 'kontrak'`,
      );
      await safeMigrate(
        `ALTER TABLE karyawan ADD COLUMN cs_type ENUM('selling','order','grosir','marketplace') NULL AFTER sub_divisi`,
      );
      await safeMigrate(
        `ALTER TABLE karyawan MODIFY COLUMN cs_type ENUM('selling','order','grosir','marketplace') NULL`,
      );
      // Golongan bonus: AVA / Ayres / Operasional (mengarah ke pembagian Summary Bonus).
      await safeMigrate(
        `ALTER TABLE karyawan ADD COLUMN bonus_group ENUM('ava','ayres','operasional') NULL AFTER cs_type`,
      );
      // Cuti Hamil: centang di Data Karyawan + tanggal mulai. Otomatis ke Summary Payroll
      // (gaji pokok harian × hari kerja cuti, maks 25 hari kerja).
      await safeMigrate(
        `ALTER TABLE karyawan ADD COLUMN cuti_hamil TINYINT(1) NOT NULL DEFAULT 0 AFTER bonus_group`,
      );
      await safeMigrate(
        `ALTER TABLE karyawan ADD COLUMN cuti_hamil_mulai DATE NULL DEFAULT NULL AFTER cuti_hamil`,
      );
      await safeMigrate(
        `ALTER TABLE karyawan ADD COLUMN tipe_payroll_penjahit ENUM('mingguan','bulanan') NULL AFTER jabatan`,
      );
      await safeMigrate(
        `ALTER TABLE karyawan ADD COLUMN tipe_freelance ENUM('jam','pengerjaan','custom_pengerjaan','harian') NULL AFTER tipe_payroll_penjahit`,
      );
      // Tarif pencairan mingguan penjahit per orang (Rp). NULL/0 = default Rp500.000.
      await safeMigrate(
        `ALTER TABLE karyawan ADD COLUMN tarif_mingguan_penjahit INT NULL AFTER tipe_payroll_penjahit`,
      );
      await safeMigrate(
        `ALTER TABLE karyawan ADD COLUMN penempatan_extra VARCHAR(500) NULL AFTER penempatan`,
      );
      // Status kepegawaian tambahan (mis. karyawan reguler yang JUGA freelance). CSV, mirror
      // pola penempatan_extra. Kosong = karyawan single-status (perilaku lama).
      await safeMigrate(
        `ALTER TABLE karyawan ADD COLUMN status_kepegawaian_extra VARCHAR(255) NULL AFTER status_kepegawaian`,
      );
      // Grup bonus (AVA Sportivo, CS Ayres, Ayres, Official, Ayres Solo) — acuan pembagian bonus.
      await safeMigrate(
        `ALTER TABLE karyawan ADD COLUMN grup VARCHAR(100) NULL AFTER status_kepegawaian_extra`,
      );
      // Kontak darurat / keluarga yang bisa dihubungi.
      await safeMigrate(
        `ALTER TABLE karyawan ADD COLUMN kontak_darurat_nama VARCHAR(150) NULL AFTER grup`,
      );
      await safeMigrate(
        `ALTER TABLE karyawan ADD COLUMN kontak_darurat_telepon VARCHAR(40) NULL AFTER kontak_darurat_nama`,
      );
      await safeMigrate(
        `ALTER TABLE karyawan ADD COLUMN kontak_darurat_hubungan VARCHAR(60) NULL AFTER kontak_darurat_telepon`,
      );
      // Flag "Shift": karyawan yang ikut Set Jadwal (Bagan + Master). Backfill HANYA saat kolom
      // baru dibuat (deploy pertama) supaya uncheck manual admin tidak tertimpa di restart berikut.
      {
        let isShiftJustAdded = false;
        try {
          await pool.query(
            `ALTER TABLE karyawan ADD COLUMN is_shift TINYINT(1) NOT NULL DEFAULT 0 AFTER penempatan_extra`,
          );
          isShiftJustAdded = true;
        } catch (error: unknown) {
          const code = typeof error === "object" && error !== null && "code" in error ? (error as { code: string }).code : "";
          if (code !== "ER_DUP_FIELDNAME") throw error;
        }
        if (isShiftJustAdded) {
          await pool.query(
            `UPDATE karyawan SET is_shift = 1
              WHERE penempatan IN ('Toko','Gudang','JNE')
                 OR LOWER(COALESCE(sub_divisi,'')) IN ('media','hostlive','advertiser')`,
          );
        }
      }
      // Flag "Editor Jadwal": karyawan yang diberi izin akses Set Jadwal (Perizinan Akses).
      await safeMigrate(
        `ALTER TABLE karyawan ADD COLUMN jadwal_editor TINYINT(1) NOT NULL DEFAULT 0 AFTER is_shift`,
      );
      // Tanggal karyawan di-nonaktifkan (resign). Dipakai filter Summary Payroll:
      // karyawan nonaktif tetap muncul di periode SEBELUM resign, hilang dari periode resign & seterusnya.
      await safeMigrate(
        `ALTER TABLE karyawan ADD COLUMN tanggal_nonaktif DATE NULL DEFAULT NULL AFTER status_data`,
      );
      // Backfill perkiraan tanggal resign utk yang SUDAH nonaktif (pakai tanggal edit terakhir).
      await safeMigrate(
        `UPDATE karyawan SET tanggal_nonaktif = DATE(updated_at) WHERE status_data = 'nonaktif' AND tanggal_nonaktif IS NULL`,
      );

      // One-time data migration: pindahin karyawan jabatan="Penjahit" ke sub_divisi="Penjahit".
      // Jabatan diisi "Staff" default (admin bisa override manual via form).
      try {
        await pool.query(
          `
            UPDATE karyawan
            SET sub_divisi = 'Penjahit',
                jabatan = 'Staff'
            WHERE LOWER(jabatan) = 'penjahit'
          `,
        );
      } catch (error) {
        console.error("Migration warning karyawan penjahit jabatan -> sub_divisi:", error);
      }

      // One-time data migration: regenerate semua NIP karyawan ke format
      // {DEPT_CODE}.{DIV_CODE}.{TAHUN_MASUK}.{0001}.
      try {
        await pool.query(
          `
            CREATE TABLE IF NOT EXISTS hris_migration_log (
              migration_key VARCHAR(150) PRIMARY KEY,
              applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
          `,
        );

        const [logRows] = await pool.query<(RowDataPacket & { migration_key: string })[]>(
          `SELECT migration_key FROM hris_migration_log WHERE migration_key = ? LIMIT 1`,
          ["nip_auto_format_v1"],
        );

        if (logRows.length === 0) {
          const [karyawanRows] = await pool.query<
            (RowDataPacket & {
              id: number;
              departemen: string | null;
              divisi: string | null;
              tanggal_masuk_pertama: string | null;
            })[]
          >(
            `
              SELECT id, departemen, divisi,
                     DATE_FORMAT(tanggal_masuk_pertama, '%Y-%m-%d') AS tanggal_masuk_pertama
              FROM karyawan
              ORDER BY departemen ASC, divisi ASC, tanggal_masuk_pertama ASC, id ASC
            `,
          );

          const groupCounter = new Map<string, number>();
          const currentYear = String(new Date().getFullYear());

          for (const row of karyawanRows) {
            const deptCode = DEPARTMENT_CODES[row.departemen ?? ""] ?? "XX";
            const divCode = DIVISION_CODES[row.divisi ?? ""] ?? "XX";
            const year =
              row.tanggal_masuk_pertama && /^\d{4}/.test(row.tanggal_masuk_pertama)
                ? row.tanggal_masuk_pertama.slice(0, 4)
                : currentYear;
            const prefix = `${deptCode}.${divCode}.${year}`;
            const nextSeq = (groupCounter.get(prefix) ?? 0) + 1;
            groupCounter.set(prefix, nextSeq);
            const newNip = `${prefix}.${String(nextSeq).padStart(4, "0")}`;

            await pool.query(`UPDATE karyawan SET no_karyawan = ? WHERE id = ?`, [
              newNip,
              row.id,
            ]);
          }

          await pool.query(
            `INSERT INTO hris_migration_log (migration_key) VALUES (?)`,
            ["nip_auto_format_v1"],
          );
        }
      } catch (error) {
        console.error("Migration warning karyawan NIP regenerate:", error);
      }

      try {
        await restorePenjahitSubDivisionOnce();
      } catch (error) {
        console.error("Migration warning karyawan restore penjahit:", error);
      }
    })();
  }

  await employeeSchemaReady;
}


// Perbaikan data satu kali. Sejak field Sub Divisi dihapus dari form (21 Des 2026) setiap Simpan di Data
// Karyawan mengosongkan sub_divisi, sehingga penjahit pindah ke Summary Payroll utama. Yang dipulihkan
// hanya yang tipenya terisi DAN punya bukti lain; sisanya ditawarkan ke HR di halaman Penjahit.
async function restorePenjahitSubDivisionOnce() {
  const key = "restore_penjahit_sub_divisi_v1";
  const [done] = await pool.query<RowDataPacket[]>(
    `SELECT 1 FROM hris_migration_log WHERE migration_key = ? LIMIT 1`,
    [key],
  );
  if (done.length > 0) return;

  const evidence = [
    `COALESCE(k.tarif_mingguan_penjahit, 0) > 0 OR LOWER(TRIM(COALESCE(k.divisi, ''))) = 'sewing'`,
    // Denda / kerajinan yang diubah manual hanya ada di Summary Payroll Penjahit.
    `EXISTS (SELECT 1 FROM payroll_employee_input i
              WHERE i.karyawan_id = k.id AND (i.override_denda IS NOT NULL OR i.override_kerajinan IS NOT NULL))`,
    // Cicilan per minggu hanya dibuat untuk penjahit mingguan.
    `EXISTS (SELECT 1 FROM pinjaman p INNER JOIN pinjaman_cicilan c ON c.pinjaman_id = p.id
              WHERE p.karyawan_id = k.id AND c.minggu > 0)`,
  ];
  for (const condition of evidence) {
    try {
      await pool.query(
        `UPDATE karyawan k SET k.sub_divisi = 'Penjahit'
          WHERE TRIM(COALESCE(k.sub_divisi, '')) = '' AND k.tipe_payroll_penjahit IS NOT NULL
            -- Freelance dan partime punya halaman payroll sendiri, jangan dipindahkan otomatis.
            AND LOWER(COALESCE(k.status_kepegawaian, '')) NOT IN ('freelance', 'partime')
            AND LOWER(COALESCE(k.jabatan, '')) <> 'freelance'
            AND (${condition})`,
      );
    } catch (error) {
      const code = (error as { code?: string } | null)?.code;
      if (code !== "ER_NO_SUCH_TABLE" && code !== "ER_BAD_FIELD_ERROR") throw error;
    }
  }
  await pool.query(`INSERT IGNORE INTO hris_migration_log (migration_key) VALUES (?)`, [key]);
}

// Cek apakah karyawan bagian HRD (untuk aturan read-only data HRD). Sejak master baru, HR adalah
// DIVISI; data lama menyimpannya sebagai departemen "HRD".
export async function isEmployeeInHrd(employeeId: number): Promise<boolean> {
  if (!Number.isInteger(employeeId) || employeeId <= 0) return false;
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT 1 FROM karyawan
      WHERE id = ?
        AND (LOWER(TRIM(COALESCE(departemen, ''))) = 'hrd'
             OR LOWER(TRIM(COALESCE(divisi, ''))) IN ('hr', 'hrd'))
      LIMIT 1`,
    [employeeId],
  );
  return rows.length > 0;
}

export async function listEmployees() {
  await ensureEmployeeSchemaSupport();
  const [rows] = await pool.query<EmployeeRow[]>(
    `
      ${employeeSelectQuery}
      ORDER BY k.nama ASC, k.id ASC
    `,
  );

  return rows.map(mapEmployee);
}

export async function getEmployeeById(id: number) {
  await ensureEmployeeSchemaSupport();
  const [rows] = await pool.query<EmployeeRow[]>(
    `
      ${employeeSelectQuery}
      WHERE k.id = ?
      LIMIT 1
    `,
    [id],
  );

  return rows[0] ? mapEmployee(rows[0]) : null;
}

export async function getEmployeeLookups() {
  await ensureEmployeeSchemaSupport();

  // 5 kategori ini (unit/jabatan/departemen/divisi/sub_divisi) dikelola dari menu Master
  // (tabel master_lookup), bukan hardcode. Sisanya tetap dari konstanta.
  const { getMasterLookupOptions } = await import("@/lib/master-lookup");
  const master = await getMasterLookupOptions();

  return {
    units: master.units,
    roles: master.roles,
    grups: master.grups,
    departments: master.departments,
    divisions: master.divisions,
    subDivisions: master.subDivisions,
    placements: EMPLOYEE_PLACEMENTS.map((value) => ({ label: value, value })),
    costAllocations: EMPLOYEE_COST_ALLOCATIONS.map((value) => ({
      label: value.replace(/\b\w/g, (char) => char.toUpperCase()),
      value,
    })),
    banks: [{ label: "BCA", value: "BCA" }],
    workStatuses: EMPLOYEE_WORK_STATUSES.map((value) => ({
      label:
        value === "training"
          ? "Training"
          : value === "kontrak"
            ? "Kontrak"
            : value === "tetap"
              ? "Tetap"
              : value === "freelance"
                ? "Freelance"
                : "Partime",
      value,
    })),
    dataStatuses: [
      { label: "Aktif", value: "aktif" },
      { label: "Nonaktif", value: "nonaktif" },
    ],
    genders: [
      { label: "Laki-laki", value: "laki-laki" },
      { label: "Perempuan", value: "perempuan" },
    ],
    religions: EMPLOYEE_RELIGIONS.map((value) => ({ label: value, value })),
  };
}

export async function getEmployeeStats() {
  await ensureEmployeeSchemaSupport();
  const [employeeRows, contractRows, activeLoanRows] = await Promise.all([
    pool.query<CountRow[]>("SELECT COUNT(*) AS total FROM karyawan"),
    pool.query<CountRow[]>(
      "SELECT COUNT(*) AS total FROM karyawan WHERE status_kepegawaian = 'kontrak'",
    ),
    pool.query<CountRow[]>(
      "SELECT COUNT(*) AS total FROM pinjaman WHERE status_pinjaman IN ('approved', 'berjalan')",
    ),
  ]);

  return {
    totalEmployees: employeeRows[0][0]?.total ?? 0,
    totalContract: contractRows[0][0]?.total ?? 0,
    activeLoans: activeLoanRows[0][0]?.total ?? 0,
  };
}

// Tanggal kontrak yang tidak diisi dihitung dari tanggal masuk. Tanpa tanggal masuk, keduanya tetap
// kosong: tanggal karangan membuat bulan potongan kontraknya salah.
function resolveContractDates(payload: EmployeePayload) {
  const timeline = payload.firstJoinDate ? calculateEmploymentTimeline(payload.firstJoinDate) : null;
  const contractDate = payload.contractDate ?? timeline?.contractDate ?? null;
  return {
    contractDate,
    contractEndDate: payload.contractEndDate ?? (contractDate ? calculateContractEndDate(contractDate) : null),
  };
}

type NipExecutor = {
  query: <T extends RowDataPacket[]>(sql: string, values?: unknown[]) => Promise<[T, unknown]>;
};

async function generateNextNip(
  department: string | null,
  division: string | null,
  firstJoinDate: string | null,
  executor: NipExecutor,
): Promise<string> {
  const deptCode = DEPARTMENT_CODES[department ?? ""] ?? "XX";
  const divCode = DIVISION_CODES[division ?? ""] ?? "XX";
  const year = (() => {
    if (firstJoinDate && /^\d{4}-\d{2}-\d{2}$/.test(firstJoinDate)) {
      return firstJoinDate.slice(0, 4);
    }
    return String(new Date().getFullYear());
  })();
  const prefix = `${deptCode}.${divCode}.${year}.`;

  const [rows] = await executor.query<(RowDataPacket & { max_seq: number | null })[]>(
    `
      SELECT MAX(CAST(SUBSTRING_INDEX(no_karyawan, '.', -1) AS UNSIGNED)) AS max_seq
      FROM karyawan
      WHERE no_karyawan LIKE ?
    `,
    [`${prefix}%`],
  );

  const lastSeq = rows[0]?.max_seq ?? 0;
  const nextSeq = Number(lastSeq) + 1;
  const seqPadded = String(nextSeq).padStart(4, "0");

  return `${prefix}${seqPadded}`;
}

export async function insertEmployee(payload: EmployeePayload) {
  await ensureEmployeeSchemaSupport();
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const { contractDate, contractEndDate } = resolveContractDates(payload);

    const generatedNip = await generateNextNip(
      payload.department,
      payload.division,
      payload.firstJoinDate,
      connection as unknown as NipExecutor,
    );

    const [userResult] = await connection.query<ResultSetHeader>(
      `
        INSERT INTO users (nama, email, password, role, status_aktif)
        VALUES (?, ?, SHA2(?, 256), 'karyawan', ?)
      `,
      [payload.name, payload.email, payload.password, payload.userActive ? 1 : 0],
    );

    const userId = userResult.insertId;

    const [employeeResult] = await connection.query<ResultSetHeader>(
      `
        INSERT INTO karyawan (
          user_id,
          no_karyawan,
          nama,
          unit,
          jabatan,
          departemen,
          divisi,
          sub_divisi,
          penempatan,
          penempatan_extra,
          pembagian_rekapan,
          pembebanan,
          bank,
          no_rekening,
          jenis_kelamin,
          tempat_lahir,
          tanggal_lahir,
          nik,
          agama,
          alamat_ktp,
          alamat_rumah_kost,
          nomor_telepon,
          foto_ktp,
          status_kepegawaian,
          status_kerja,
          status_data,
          tanggal_nonaktif,
          tanggal_masuk_pertama,
          tanggal_kontrak,
          tanggal_selesai_kontrak,
          kenaikan_tiap_tahun,
          tipe_payroll_penjahit,
          tipe_freelance,
          is_shift,
          cs_type,
          bonus_group,
          cuti_hamil,
          cuti_hamil_mulai
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CASE WHEN ? = 'nonaktif' THEN CURDATE() ELSE NULL END, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      [
        userId,
        generatedNip,
        payload.name,
        payload.unit,
        payload.role,
        payload.department,
        payload.division,
        payload.subDivision,
        payload.placement,
        payload.extraPlacements?.filter(Boolean).join(",") || null,
        payload.recapGroup,
        payload.costAllocation,
        payload.bank,
        payload.accountNumber,
        payload.gender,
        payload.birthPlace,
        payload.birthDate,
        payload.nik,
        payload.religion,
        payload.addressKtp,
        payload.addressCurrent,
        payload.phoneNumber,
        payload.ktpPhoto,
        payload.employmentStatus,
        payload.workStatus,
        payload.dataStatus,
        payload.dataStatus,
        payload.firstJoinDate,
        contractDate,
        contractEndDate,
        payload.annualRaise,
        payload.penjahitPayrollType ?? null,
        payload.freelanceTipePayroll ?? null,
        payload.isShift ? 1 : 0,
        payload.csType ?? null,
        payload.bonusGroup ?? null,
        payload.cutiHamil ? 1 : 0,
        payload.cutiHamil ? (payload.cutiHamilMulai ?? null) : null,
      ],
    );

    // Status kepegawaian tambahan + grup (opsional) — di-set terpisah agar INSERT utama tidak berubah.
    await connection.query(
      `UPDATE karyawan SET status_kepegawaian_extra = ?, grup = ?, kontak_darurat_nama = ?, kontak_darurat_telepon = ?, kontak_darurat_hubungan = ?, tarif_mingguan_penjahit = ? WHERE id = ?`,
      [
        payload.extraEmploymentStatuses?.filter(Boolean).join(",") || null,
        payload.grup?.trim() || null,
        payload.emergencyContactName?.trim() || null,
        payload.emergencyContactPhone?.trim() || null,
        payload.emergencyContactRelation?.trim() || null,
        payload.penjahitWeeklyRate && payload.penjahitWeeklyRate > 0 ? payload.penjahitWeeklyRate : null,
        employeeResult.insertId,
      ],
    );

    await syncContractDeductionSchedule(
      {
        employeeId: employeeResult.insertId,
        role: payload.role,
        contractDate,
        workStatus: payload.employmentStatus,
        penempatan: payload.placement ?? null,
      },
      connection,
    );

    await connection.commit();

    return getEmployeeById(employeeResult.insertId);
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function updateEmployee(id: number, payload: EmployeePayload) {
  await ensureEmployeeSchemaSupport();
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const { contractDate, contractEndDate } = resolveContractDates(payload);

    const [existingRows] = await connection.query<
      (RowDataPacket & { user_id: number; no_karyawan: string | null; nama: string })[]
    >(
      "SELECT user_id, no_karyawan, nama FROM karyawan WHERE id = ? LIMIT 1",
      [id],
    );

    const existing = existingRows[0];

    if (!existing) {
      await connection.rollback();
      return null;
    }

    const name = keepFullName(payload.name, existing.nama, payload.email);

    // Pastikan NIP terisi. Jika payload kosong, pakai NIP lama; kalau lama juga kosong,
    // auto-generate (cegah unique conflict pada empty string no_karyawan).
    let finalNip = (payload.nip ?? "").trim();
    if (!finalNip) {
      const existingNip = (existing.no_karyawan ?? "").trim();
      if (existingNip) {
        finalNip = existingNip;
      } else {
        finalNip = await generateNextNip(
          payload.department,
          payload.division,
          payload.firstJoinDate,
          connection as unknown as NipExecutor,
        );
      }
    }

    // Jika NIP mengandung segmen "XX" dan prefix baru berbeda (dept/divisi sudah terisi),
    // regenerate agar NIP mencerminkan data terkini.
    if (finalNip.split(".").includes("XX")) {
      const newDeptCode = DEPARTMENT_CODES[payload.department ?? ""] ?? "XX";
      const newDivCode = DIVISION_CODES[payload.division ?? ""] ?? "XX";
      const firstJoinYear =
        payload.firstJoinDate?.slice(0, 4) ?? String(new Date().getFullYear());
      const newPrefix = `${newDeptCode}.${newDivCode}.${firstJoinYear}`;
      const currentPrefix = finalNip.split(".").slice(0, 3).join(".");
      if (newPrefix !== currentPrefix) {
        finalNip = await generateNextNip(
          payload.department,
          payload.division,
          payload.firstJoinDate,
          connection as unknown as NipExecutor,
        );
      }
    }

    if (payload.password) {
      await connection.query(
        `
          UPDATE users
          SET nama = ?, email = ?, password = SHA2(?, 256), status_aktif = ?
          WHERE id = ?
        `,
        [name, payload.email, payload.password, payload.userActive ? 1 : 0, existing.user_id],
      );
    } else {
      await connection.query(
        `
          UPDATE users
          SET nama = ?, email = ?, status_aktif = ?
          WHERE id = ?
        `,
        [name, payload.email, payload.userActive ? 1 : 0, existing.user_id],
      );
    }

    await connection.query(
      `
        UPDATE karyawan
        SET
          no_karyawan = ?,
          nama = ?,
          unit = ?,
          jabatan = ?,
          departemen = ?,
          divisi = ?,
          sub_divisi = ?,
          penempatan = ?,
          penempatan_extra = ?,
          pembagian_rekapan = ?,
          pembebanan = ?,
          bank = ?,
          no_rekening = ?,
          jenis_kelamin = ?,
          tempat_lahir = ?,
          tanggal_lahir = ?,
          nik = ?,
          agama = ?,
          alamat_ktp = ?,
          alamat_rumah_kost = ?,
          nomor_telepon = ?,
          foto_ktp = ?,
          status_kepegawaian = ?,
          status_kerja = ?,
          status_data = ?,
          tanggal_nonaktif = CASE WHEN ? = 'nonaktif' THEN COALESCE(tanggal_nonaktif, CURDATE()) ELSE NULL END,
          tanggal_masuk_pertama = ?,
          tanggal_kontrak = ?,
          tanggal_selesai_kontrak = ?,
          kenaikan_tiap_tahun = ?,
          tipe_payroll_penjahit = ?,
          tipe_freelance = ?,
          is_shift = ?,
          cs_type = ?,
          bonus_group = ?,
          cuti_hamil = ?,
          cuti_hamil_mulai = ?
        WHERE id = ?
      `,
      [
        finalNip,
        name,
        payload.unit,
        payload.role,
        payload.department,
        payload.division,
        payload.subDivision,
        payload.placement,
        payload.extraPlacements?.filter(Boolean).join(",") || null,
        payload.recapGroup,
        payload.costAllocation,
        payload.bank,
        payload.accountNumber,
        payload.gender,
        payload.birthPlace,
        payload.birthDate,
        payload.nik,
        payload.religion,
        payload.addressKtp,
        payload.addressCurrent,
        payload.phoneNumber,
        payload.ktpPhoto,
        payload.employmentStatus,
        payload.workStatus,
        payload.dataStatus,
        payload.dataStatus,
        payload.firstJoinDate,
        contractDate,
        contractEndDate,
        payload.annualRaise,
        payload.penjahitPayrollType ?? null,
        payload.freelanceTipePayroll ?? null,
        payload.isShift ? 1 : 0,
        payload.csType ?? null,
        payload.bonusGroup ?? null,
        payload.cutiHamil ? 1 : 0,
        payload.cutiHamil ? (payload.cutiHamilMulai ?? null) : null,
        id,
      ],
    );

    // Status kepegawaian tambahan + grup (opsional) — di-set terpisah agar UPDATE utama tidak berubah.
    await connection.query(
      `UPDATE karyawan SET status_kepegawaian_extra = ?, grup = ?, kontak_darurat_nama = ?, kontak_darurat_telepon = ?, kontak_darurat_hubungan = ?, tarif_mingguan_penjahit = ? WHERE id = ?`,
      [
        payload.extraEmploymentStatuses?.filter(Boolean).join(",") || null,
        payload.grup?.trim() || null,
        payload.emergencyContactName?.trim() || null,
        payload.emergencyContactPhone?.trim() || null,
        payload.emergencyContactRelation?.trim() || null,
        payload.penjahitWeeklyRate && payload.penjahitWeeklyRate > 0 ? payload.penjahitWeeklyRate : null,
        id,
      ],
    );

    await syncContractDeductionSchedule(
      {
        employeeId: id,
        role: payload.role,
        contractDate,
        workStatus: payload.employmentStatus,
        penempatan: payload.placement ?? null,
      },
      connection,
    );

    await connection.commit();

    return getEmployeeById(id);
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

// Nama lengkap beberapa karyawan sekaligus.
export async function setEmployeeNames(names: { id: number; name: string }[]) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    for (const { id, name } of names) {
      await connection.query(
        "UPDATE karyawan k JOIN users u ON u.id = k.user_id SET k.nama = ?, u.nama = ? WHERE k.id = ?",
        [name, name, id],
      );
    }
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

const DATE_FIELDS: Record<string, string> = {
  birthDate: "Tanggal lahir",
  firstJoinDate: "Tanggal pertama masuk",
  contractDate: "Tanggal kontrak",
  contractEndDate: "Tanggal selesai kontrak",
  cutiHamilMulai: "Tanggal mulai cuti hamil",
};

// Kolom tanggal di browser menerima tahun 5 atau 6 angka (mis. 20026), yang ditolak database.
export function findInvalidDate(body: Record<string, unknown>): string | null {
  for (const [key, label] of Object.entries(DATE_FIELDS)) {
    const value = body[key];
    if (typeof value === "string" && value.trim() && !isIsoDate(value.trim())) {
      return `${label} tidak valid. Periksa lagi tahunnya.`;
    }
  }
  return null;
}

// Akun login karyawan, dipakai Sign Up dan Tambah Karyawan supaya syaratnya sama.
export function parseLoginAccount(input: {
  email?: unknown;
  password?: unknown;
}): { email: string; password: string } | { error: string } {
  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  const password = typeof input.password === "string" ? input.password.trim() : "";
  if (!email || !password) return { error: "Email dan password wajib diisi." };
  // Akun karyawan WAJIB pakai email domain perusahaan @avagroup.com.
  if (!email.endsWith("@avagroup.com")) {
    return { error: "Email harus menggunakan domain @avagroup.com (contoh: nama_divisi@avagroup.com)." };
  }
  if (password.length < 6) return { error: "Password minimal 6 karakter." };
  return { email, password };
}

export async function signupEmployee(email: string, password: string) {
  await ensureEmployeeSchemaSupport();
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const [userResult] = await connection.query<ResultSetHeader>(
      `
        INSERT INTO users (nama, email, password, role, status_aktif)
        VALUES (?, ?, SHA2(?, 256), 'karyawan', 1)
      `,
      [email.split("@")[0], email, password],
    );

    const userId = userResult.insertId;

    await connection.query<ResultSetHeader>(
      `
        INSERT INTO karyawan (
          user_id, nama,
          status_kepegawaian, status_kerja, status_data,
          kenaikan_tiap_tahun
        ) VALUES (?, ?, 'training', 'training', 'aktif', 0)
      `,
      [userId, email.split("@")[0]],
    );

    await connection.commit();
    return { userId };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function updateEmployeeProfile(
  userId: number,
  data: {
    name: string;
    gender: "laki-laki" | "perempuan" | null;
    birthPlace: string | null;
    birthDate: string | null;
    nik: string | null;
    religion: string | null;
    phoneNumber: string | null;
    addressKtp: string | null;
    addressCurrent: string | null;
    ktpPhotoLink: string | null;
    bank: string | null;
    accountNumber: string | null;
    emergencyContactName?: string | null;
    emergencyContactPhone?: string | null;
    emergencyContactRelation?: string | null;
  },
) {
  await ensureEmployeeSchemaSupport();

  // Satu perintah untuk dua tabel: kalau NIK-nya ditolak, nama di akunnya juga tidak berubah.
  await pool.query(
    `
      UPDATE karyawan k
      INNER JOIN users u ON u.id = k.user_id
      SET
        u.nama = ?,
        k.nama = ?,
        k.jenis_kelamin = ?,
        k.tempat_lahir = ?,
        k.tanggal_lahir = ?,
        k.nik = ?,
        k.agama = ?,
        k.nomor_telepon = ?,
        k.alamat_ktp = ?,
        k.alamat_rumah_kost = ?,
        k.foto_ktp = ?,
        k.bank = ?,
        k.no_rekening = ?,
        k.kontak_darurat_nama = ?,
        k.kontak_darurat_telepon = ?,
        k.kontak_darurat_hubungan = ?
      WHERE k.user_id = ?
    `,
    [
      data.name,
      data.name,
      data.gender,
      data.birthPlace,
      data.birthDate,
      data.nik,
      data.religion,
      data.phoneNumber,
      data.addressKtp,
      data.addressCurrent,
      data.ktpPhotoLink,
      data.bank,
      data.accountNumber,
      data.emergencyContactName ?? null,
      data.emergencyContactPhone ?? null,
      data.emergencyContactRelation ?? null,
      userId,
    ],
  );
}

export async function getEmployeeProfileByUserId(userId: number) {
  await ensureEmployeeSchemaSupport();
  const [rows] = await pool.query<EmployeeRow[]>(
    `${employeeSelectQuery} WHERE k.user_id = ? LIMIT 1`,
    [userId],
  );
  return rows[0] ? mapEmployee(rows[0]) : null;
}

// Reset password login Web HR karyawan (bukan password Gmail). Hash SHA2-256 sama seperti
// alur signup/login. Mengembalikan false bila karyawan tidak ada / belum punya akun users.
// Cek keberadaan akun dulu supaya set password yang sama (affectedRows=0) tidak salah dianggap gagal.
export async function updateEmployeePassword(employeeId: number, password: string) {
  const [rows] = await pool.query<(RowDataPacket & { user_id: number | null })[]>(
    "SELECT user_id FROM karyawan WHERE id = ? LIMIT 1",
    [employeeId],
  );
  const userId = rows[0]?.user_id;
  if (!userId) return false;

  await pool.query("UPDATE users SET password = SHA2(?, 256) WHERE id = ?", [password, userId]);
  return true;
}

export async function deleteEmployee(id: number) {
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const [existingRows] = await connection.query<(RowDataPacket & { user_id: number })[]>(
      "SELECT user_id FROM karyawan WHERE id = ? LIMIT 1",
      [id],
    );

    const existing = existingRows[0];

    if (!existing) {
      await connection.rollback();
      return false;
    }

    await connection.query("DELETE FROM karyawan WHERE id = ?", [id]);
    await connection.query("DELETE FROM users WHERE id = ?", [existing.user_id]);

    await connection.commit();

    return true;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}
