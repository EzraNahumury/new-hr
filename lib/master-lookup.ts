import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";

import { pool } from "@/lib/db";

// Isi awal tiap kategori. Sengaja di sini, bukan di lib/employees.ts: modul itu ikut memuat berkas ini,
// dan membaca konstantanya saat impor melingkar membuat halaman error 500 di server yang baru menyala.
const EMPLOYEE_UNITS = ["AVA Sportivo", "Ayres Apparel", "Ayres Solo", "JNE"] as const;
// Grup bonus (top-level) — image "PORSI TEAM BONUS PER DIVISI". Jadi acuan pembagian bonus.
const EMPLOYEE_GRUPS = [
  "AVA Sportivo",
  "CS Ayres",
  "Ayres",
  "Official",
  "Ayres Solo",
] as const;
// Jabatan (permintaan owner). SEED untuk instalasi baru; DB lama dikelola lewat Master -> Jabatan.
const EMPLOYEE_ROLES = [
  "SPV/PIC",
  "Staff",
  "Freelance",
  "Manager",
  "Kepala Produksi",
  "Part Time",
  "Sales",
] as const;
// Departemen resmi (permintaan owner): hanya 4. Ini dipakai sebagai SEED master_lookup untuk
// instalasi baru; untuk DB yang sudah ter-seed, kelola lewat Master -> Departemen (admin UI).
const EMPLOYEE_DEPARTMENTS = [
  "Marketing & Sales",
  "Operasional",
  "Produksi",
  "Official",
] as const;
const EMPLOYEE_DIVISIONS = [
  "CS AVA",
  "Marketplace",
  "Logistik & Purchasing",
  "Media",
  "CS Ayres",
  "PPIC",
  "Admin PPIC",
  "Logistik Ayres",
  "Print & Design",
  "Press & Cutting",
  "R&D",
  "Finishing",
  "Sewing",
  "EI",
  "HR",
  "Finance",
  "AI",
  "CS Ayres Solo",
  "Design",
] as const;
const EMPLOYEE_SUB_DIVISIONS = [
  "Admin Produksi",
  "Print",
  "Press",
  "Finishing",
  "Desain",
  "Quality Control",
  "Gudang Ayres",
  "RnD",
  "Bagian Umum",
  "Procesing",
  "Stok",
  "Sales",
  "Purchase",
  "Marketplace",
  "Customer Service",
  "Markom",
  "Media",
  "Advertiser",
  "Finance",
  "Pajak",
  "HRD",
  "Ekspedisi",
  "Hostlive",
  "Penjahit",
] as const;

// Master dropdown yang bisa dikelola admin (tambah/hapus) tanpa ubah kode.
// value === label (string apa adanya). Di-seed dari const default bila tabel kosong.
export const MASTER_CATEGORIES = {
  unit: { label: "Unit", lookupKey: "units", seed: EMPLOYEE_UNITS },
  grup: { label: "Grup", lookupKey: "grups", seed: EMPLOYEE_GRUPS },
  jabatan: { label: "Jabatan", lookupKey: "roles", seed: EMPLOYEE_ROLES },
  departemen: { label: "Departemen", lookupKey: "departments", seed: EMPLOYEE_DEPARTMENTS },
  divisi: { label: "Divisi", lookupKey: "divisions", seed: EMPLOYEE_DIVISIONS },
  sub_divisi: { label: "Sub Divisi", lookupKey: "subDivisions", seed: EMPLOYEE_SUB_DIVISIONS },
} as const;

export type MasterCategory = keyof typeof MASTER_CATEGORIES;

export function isMasterCategory(v: unknown): v is MasterCategory {
  return typeof v === "string" && v in MASTER_CATEGORIES;
}

// Kategori yang daftarnya dikunci owner (bukan bebas ditambah admin) -> di-reset
// ke seed kanonik sekali tiap versi dinaikkan. Unit & Sub Divisi TIDAK direset
// (unit dikelola admin; sub_divisi masih dipakai data lama).
const RESEED_CATEGORIES: MasterCategory[] = ["jabatan", "departemen", "divisi", "grup"];

// Naikkan string ini setiap kali daftar kanonik (EMPLOYEE_ROLES / DEPARTMENTS /
// DIVISIONS / GRUPS) berubah -> reconcile berikutnya akan menimpa DB live sekali.
// Reset manual lewat db/reset_master_lookup.sql tidak lagi wajib.
const MASTER_SEED_VERSION = "2026-12-24-official-ppic-v1";
const SEED_VERSION_CATEGORY = "__seed_version";

// Jabatan yang menyusul di DB yang sudah berjalan. Ditambahkan SEKALI tanpa menimpa daftar admin;
// kalau nanti dihapus admin, tidak muncul lagi.
const ADDED_ROLES = ["Kepala Produksi"];
const ADDED_ROLE_CATEGORY = "__added_jabatan";

let masterSchemaReady: Promise<void> | null = null;

function ensureMasterLookupSchema(): Promise<void> {
  if (!masterSchemaReady) {
    masterSchemaReady = (async () => {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS master_lookup (
          id INT AUTO_INCREMENT PRIMARY KEY,
          category VARCHAR(32) NOT NULL,
          value VARCHAR(150) NOT NULL,
          sort INT NOT NULL DEFAULT 0,
          can_approve TINYINT(1) NOT NULL DEFAULT 0,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          UNIQUE KEY uq_master_cat_value (category, value),
          INDEX idx_master_category (category)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
      `);

      // Kolom can_approve (jabatan yang boleh approve lembur & absensi) — tambah bila belum ada.
      try {
        await pool.query(
          `ALTER TABLE master_lookup ADD COLUMN can_approve TINYINT(1) NOT NULL DEFAULT 0`,
        );
      } catch {
        // kolom sudah ada — abaikan.
      }

      // Seed per kategori bila kosong (agar dropdown tidak hilang di instalasi lama).
      for (const [category, cfg] of Object.entries(MASTER_CATEGORIES)) {
        const [rows] = await pool.query<(RowDataPacket & { total: number })[]>(
          `SELECT COUNT(*) AS total FROM master_lookup WHERE category = ?`,
          [category],
        );
        if ((rows[0]?.total ?? 0) > 0) continue;
        const seed = cfg.seed as readonly string[];
        if (seed.length === 0) continue;
        const placeholders = seed.map(() => "(?, ?, ?)").join(", ");
        const values: (string | number)[] = [];
        seed.forEach((v, i) => values.push(category, v, i));
        await pool.query(
          `INSERT IGNORE INTO master_lookup (category, value, sort) VALUES ${placeholders}`,
          values,
        );
      }

      // Reconcile sekali per versi: timpa kategori owner-locked ke seed kanonik.
      // Ini yang membuat perubahan konstanta (mis. jabatan baru) ikut berlaku di
      // DB live yang sudah ter-seed — empty-seed di atas hanya jalan saat kosong.
      const [verRows] = await pool.query<(RowDataPacket & { value: string })[]>(
        `SELECT value FROM master_lookup WHERE category = ? ORDER BY id DESC LIMIT 1`,
        [SEED_VERSION_CATEGORY],
      );
      const appliedVersion = (verRows[0]?.value ?? "").trim();
      if (appliedVersion !== MASTER_SEED_VERSION) {
        // Simpan flag can_approve jabatan (berdasarkan nilai) sebelum dihapus,
        // lalu terapkan ulang ke jabatan baru yang namanya sama.
        const [approveRows] = await pool.query<(RowDataPacket & { value: string })[]>(
          `SELECT value FROM master_lookup WHERE category = 'jabatan' AND can_approve = 1`,
        );
        const keepApprove = new Set(
          approveRows.map((r) => (r.value ?? "").trim().toLowerCase()),
        );

        for (const category of RESEED_CATEGORIES) {
          const seed = MASTER_CATEGORIES[category].seed as readonly string[];
          if (seed.length === 0) continue;
          await pool.query(`DELETE FROM master_lookup WHERE category = ?`, [category]);
          const ph = seed.map(() => "(?, ?, ?, ?)").join(", ");
          const vals: (string | number)[] = [];
          seed.forEach((v, i) =>
            vals.push(
              category,
              v,
              i,
              category === "jabatan" && keepApprove.has(v.trim().toLowerCase()) ? 1 : 0,
            ),
          );
          await pool.query(
            `INSERT INTO master_lookup (category, value, sort, can_approve) VALUES ${ph}`,
            vals,
          );
        }

        // Catat versi (DELETE+INSERT; UNIQUE key (category,value) bikin upsert tak cocok saat value berubah).
        await pool.query(`DELETE FROM master_lookup WHERE category = ?`, [SEED_VERSION_CATEGORY]);
        await pool.query(
          `INSERT INTO master_lookup (category, value, sort) VALUES (?, ?, 0)`,
          [SEED_VERSION_CATEGORY, MASTER_SEED_VERSION],
        );
      }

      for (const role of ADDED_ROLES) {
        const [done] = await pool.query<RowDataPacket[]>(
          `SELECT 1 FROM master_lookup WHERE category = ? AND value = ? LIMIT 1`,
          [ADDED_ROLE_CATEGORY, role],
        );
        if (done.length > 0) continue;
        await pool.query(
          `INSERT IGNORE INTO master_lookup (category, value, sort)
           SELECT 'jabatan', ?, COALESCE(MAX(sort), -1) + 1 FROM master_lookup WHERE category = 'jabatan'`,
          [role],
        );
        await pool.query(`INSERT IGNORE INTO master_lookup (category, value) VALUES (?, ?)`, [
          ADDED_ROLE_CATEGORY,
          role,
        ]);
      }
    })().catch((error) => {
      masterSchemaReady = null; // jangan mengunci kegagalan sesaat sampai server di-restart
      throw error;
    });
  }
  return masterSchemaReady;
}

export type MasterLookupItem = { id: number; value: string; canApprove: boolean };

export async function listMasterLookup(category: MasterCategory): Promise<MasterLookupItem[]> {
  await ensureMasterLookupSchema();
  const [rows] = await pool.query<(RowDataPacket & { id: number; value: string; can_approve: number })[]>(
    `SELECT id, value, can_approve FROM master_lookup WHERE category = ? ORDER BY sort ASC, id ASC`,
    [category],
  );
  return rows.map((r) => ({ id: r.id, value: r.value, canApprove: Number(r.can_approve ?? 0) === 1 }));
}

// Set jabatan (lowercase) yang boleh approve lembur & absensi (can_approve = 1).
export async function getApprovalJabatanSet(): Promise<Set<string>> {
  await ensureMasterLookupSchema();
  const [rows] = await pool.query<(RowDataPacket & { value: string })[]>(
    `SELECT value FROM master_lookup WHERE category = 'jabatan' AND can_approve = 1`,
  );
  return new Set(rows.map((r) => (r.value ?? "").trim().toLowerCase()));
}

// Toggle izin approve untuk 1 jabatan.
export async function setMasterLookupApprove(
  category: MasterCategory,
  id: number,
  canApprove: boolean,
): Promise<void> {
  await ensureMasterLookupSchema();
  await pool.query<ResultSetHeader>(
    `UPDATE master_lookup SET can_approve = ? WHERE id = ? AND category = ?`,
    [canApprove ? 1 : 0, id, category],
  );
}

// Semua opsi 5 kategori untuk getEmployeeLookups (fallback ke seed bila kosong).
export async function getMasterLookupOptions(): Promise<
  Record<(typeof MASTER_CATEGORIES)[MasterCategory]["lookupKey"], { label: string; value: string }[]>
> {
  await ensureMasterLookupSchema();
  const [rows] = await pool.query<(RowDataPacket & { category: string; value: string })[]>(
    `SELECT category, value FROM master_lookup ORDER BY sort ASC, id ASC`,
  );
  const byCat = new Map<string, string[]>();
  for (const r of rows) {
    const arr = byCat.get(r.category) ?? [];
    arr.push(r.value);
    byCat.set(r.category, arr);
  }
  const out = {} as Record<string, { label: string; value: string }[]>;
  for (const [category, cfg] of Object.entries(MASTER_CATEGORIES)) {
    const list = byCat.get(category) ?? (cfg.seed as readonly string[]).slice();
    out[cfg.lookupKey] = list.map((value) => ({ label: value, value }));
  }
  return out as Record<(typeof MASTER_CATEGORIES)[MasterCategory]["lookupKey"], { label: string; value: string }[]>;
}

export async function addMasterLookup(category: MasterCategory, value: string): Promise<void> {
  await ensureMasterLookupSchema();
  const clean = value.trim();
  if (!clean) throw new Error("Nilai tidak boleh kosong.");
  if (clean.length > 150) throw new Error("Nilai terlalu panjang (maks 150 karakter).");
  const [maxRows] = await pool.query<(RowDataPacket & { maxSort: number | null })[]>(
    `SELECT MAX(sort) AS maxSort FROM master_lookup WHERE category = ?`,
    [category],
  );
  const nextSort = (maxRows[0]?.maxSort ?? -1) + 1;
  await pool.query<ResultSetHeader>(
    `INSERT IGNORE INTO master_lookup (category, value, sort) VALUES (?, ?, ?)`,
    [category, clean, nextSort],
  );
}

export async function deleteMasterLookup(category: MasterCategory, id: number): Promise<void> {
  await ensureMasterLookupSchema();
  await pool.query<ResultSetHeader>(
    `DELETE FROM master_lookup WHERE id = ? AND category = ?`,
    [id, category],
  );
}
