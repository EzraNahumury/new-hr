import type { QueryOptions, RowDataPacket } from "mysql2/promise";

import { pool } from "@/lib/db";

// Query yang ditulis model AI hanya boleh MEMBACA tabel di daftar ini. Hasilnya dikirim ke OpenRouter,
// jadi tabel akun login, kode OTP, dan pengaturan akses tidak pernah boleh terbaca.
const ALLOWED_TABLES = new Set([
  "karyawan",
  "absensi",
  "absensi_freelance",
  "jadwal_karyawan",
  "libur_nasional",
  "lembur",
  "perjalanan_dinas",
  "reimbursements",
  "pinjaman",
  "pinjaman_cicilan",
  "potongan_kontrak",
  "pengembalian_kontrak",
  "payroll",
  "payroll_employee_input",
  "payroll_bonus",
  "omzet_bulanan",
  "slip_gaji",
  "log_distribusi_slip",
  "laporan_kunjungan",
  "finance_lembur_tambahan",
]);

// Kolom yang tidak pernah dikirim ke layanan AI: identitas dan kontak pribadi, serta berkas foto dan
// koordinat yang tidak berguna untuk menjawab pertanyaan.
const HIDDEN_COLUMN =
  /^(nik|bank|no_rekening|nomor_telepon|alamat_.+|kontak_darurat_.+|no_hp_.+|foto_.+|latitude.*|longitude.*|.+_path)$/i;

const MAX_ROWS = 100;
const MAX_RESULT_CHARS = 20_000;
const ROW_LIMIT = 500;
const QUERY_TIMEOUT_MS = 15_000;
const CATALOG_TTL_MS = 5 * 60 * 1000;

type Catalog = {
  schemaText: string;
  forbiddenNames: Set<string>; // tabel di luar daftar dan database lain, huruf kecil
};

let catalogCache: { value: Catalog; expiresAt: number } | null = null;

// Skema dibaca langsung dari database, jadi kolom baru otomatis dikenal.
async function getCatalog(): Promise<Catalog> {
  if (catalogCache && catalogCache.expiresAt > Date.now()) return catalogCache.value;

  const [columns] = await pool.query<(RowDataPacket & { tabel: string; kolom: string; tipe: string })[]>(
    `SELECT TABLE_NAME AS tabel, COLUMN_NAME AS kolom, COLUMN_TYPE AS tipe
       FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
      ORDER BY TABLE_NAME, ORDINAL_POSITION`,
  );
  const [schemas] = await pool.query<(RowDataPacket & { nama: string })[]>(
    `SELECT SCHEMA_NAME AS nama FROM information_schema.SCHEMATA WHERE SCHEMA_NAME <> DATABASE()`,
  );

  const forbiddenNames = new Set(
    ["information_schema", "performance_schema", "mysql", "sys", ...schemas.map((s) => s.nama)].map((s) =>
      s.toLowerCase(),
    ),
  );
  const byTable = new Map<string, string[]>();
  for (const { tabel, kolom, tipe } of columns) {
    if (!ALLOWED_TABLES.has(tabel.toLowerCase())) {
      forbiddenNames.add(tabel.toLowerCase());
    } else if (!HIDDEN_COLUMN.test(kolom)) {
      byTable.set(tabel, [...(byTable.get(tabel) ?? []), `${kolom} ${tipe}`]);
    }
  }

  const value = {
    schemaText: [...byTable].map(([table, cols]) => `${table}(${cols.join(", ")})`).join("\n"),
    forbiddenNames,
  };
  catalogCache = { value, expiresAt: Date.now() + CATALOG_TTL_MS };
  return value;
}

export async function getSchemaText() {
  return (await getCatalog()).schemaText;
}

// Perintah tulis, penguncian baris, baca/tulis berkas, fungsi yang menahan server, dan cara lain membaca
// seluruh tabel (TABLE, PROCEDURE ANALYSE).
const FORBIDDEN_WORDS =
  /\b(insert|update|delete|drop|alter|create|grant|revoke|call|handler|into|load_file|sleep|benchmark|get_lock|release_lock|table|procedure)\b|\bfor\s+share\b|\block\s+in\s+share\b/i;

// Tanda * yang berarti semua kolom, bukan COUNT(*) atau perkalian.
const ALL_COLUMNS = /(?:[.,]|\b(?:select|all|distinct(?:row)?|high_priority|straight_join|sql_\w+))\s*\*/gi;

// Membuang komentar, dan membuat salinan yang isi teksnya dikosongkan supaya kata di dalam tanda
// kutip (mis. keterangan 'update stok; selesai') tidak dikira perintah.
function readSql(raw: string) {
  let sql = "";
  let masked = "";
  let i = 0;
  while (i < raw.length) {
    const c = raw[i];
    if (c === "'" || c === '"') {
      let end = i + 1;
      while (end < raw.length && raw[end] !== c) end += raw[end] === "\\" ? 2 : 1;
      if (end >= raw.length) throw new Error("Tanda kutip di SQL tidak ditutup.");
      sql += raw.slice(i, end + 1);
      masked += "''";
      i = end + 1;
    } else if (raw.startsWith("/*", i)) {
      const end = raw.indexOf("*/", i + 2);
      if (/^\/\*M?!/.test(raw.slice(i, i + 4)) || end < 0) throw new Error("Komentar SQL tidak diizinkan.");
      sql += " ";
      masked += " ";
      i = end + 2;
    } else if (c === "#" || /^--(\s|$)/.test(raw.slice(i, i + 3))) {
      const end = raw.indexOf("\n", i);
      i = end < 0 ? raw.length : end;
    } else {
      sql += c;
      masked += c;
      i += 1;
    }
  }
  const trim = (s: string) => s.trim().replace(/[;\s]+$/, "");
  return { sql: trim(sql), masked: trim(masked) };
}

export function checkSql(raw: string, forbiddenNames: Set<string>): string {
  const { sql, masked } = readSql(raw);
  if (!sql) throw new Error("SQL kosong.");
  if (masked.includes(";")) throw new Error("Hanya boleh satu statement SELECT.");
  if (!/^\(*\s*(select|with)\b/i.test(masked)) throw new Error("Hanya query SELECT yang diizinkan.");
  if (FORBIDDEN_WORDS.test(masked)) throw new Error("Hanya boleh membaca data, bukan mengubahnya.");
  // Kolom dari * di dalam subquery atau UNION bisa berganti nama, sehingga kolom pribadinya tidak
  // dikenali lagi saat hasilnya disaring. SELECT * yang paling luar aman.
  const beforeStars = [...masked.matchAll(ALL_COLUMNS)].map((m) => masked.slice(0, m.index));
  const nested = beforeStars.some((text) => text.split("(").length > text.split(")").length);
  if (nested || (beforeStars.length > 0 && /\b(union|intersect|except)\b/i.test(masked))) {
    throw new Error("SELECT * tidak boleh dipakai di dalam subquery atau UNION. Sebutkan kolomnya.");
  }
  const words = masked.toLowerCase().match(/[\w$]+/g) ?? [];
  const table = words.find((word) => forbiddenNames.has(word));
  if (table) throw new Error(`Tabel "${table}" tidak boleh dibaca. Pakai hanya tabel di skema.`);
  const column = words.find((word) => HIDDEN_COLUMN.test(word));
  if (column) throw new Error(`Kolom "${column}" tidak boleh dibaca. Pakai hanya kolom di skema.`);
  return /\blimit\b/i.test(masked) ? sql : `${sql} LIMIT ${ROW_LIMIT}`;
}

// Hasil dipotong supaya muat di konteks model; model diberi tahu bila ada baris yang tidak ikut. Kolom
// pribadi yang ikut terbaca lewat SELECT * dibuang.
function packRows(rows: RowDataPacket[]) {
  const kept: string[] = [];
  let size = 0;
  for (const row of rows.slice(0, MAX_ROWS)) {
    const text = JSON.stringify(
      Object.fromEntries(
        Object.entries(row)
          .filter(([k]) => !HIDDEN_COLUMN.test(k))
          .map(([k, v]) => [k, Buffer.isBuffer(v) ? v.toString("utf8") : v]),
      ),
    );
    size += text.length;
    if (size > MAX_RESULT_CHARS) break;
    kept.push(text);
  }
  const note =
    kept.length < rows.length
      ? `,"catatan":"Hanya ${kept.length} dari ${rows.length}${rows.length >= ROW_LIMIT ? "+" : ""} baris yang ditampilkan. Untuk jumlah atau total, pakai COUNT/SUM."`
      : "";
  return `{"rowCount":${rows.length},"rows":[${kept.join(",")}]${note}}`;
}

// Menjalankan query model. Kesalahan dikembalikan sebagai teks supaya model bisa memperbaiki SQL-nya.
export async function runReadonlySql(raw: string): Promise<string> {
  let sql: string;
  try {
    sql = checkSql(raw, (await getCatalog()).forbiddenNames);
  } catch (error) {
    return JSON.stringify({ error: error instanceof Error ? error.message : "SQL tidak valid." });
  }

  const connection = await pool.getConnection();
  let reusable = false;
  try {
    // Transaksi read-only: lapisan kedua bila ada perintah tulis yang lolos dari pemeriksaan di atas.
    await connection.query("START TRANSACTION READ ONLY");
    const options: QueryOptions & { dateStrings: boolean } = { sql, timeout: QUERY_TIMEOUT_MS, dateStrings: true };
    const [rows] = await connection.query<RowDataPacket[]>(options);
    return packRows(rows);
  } catch (error) {
    const code = (error as { code?: string }).code;
    return JSON.stringify({
      error:
        code === "PROTOCOL_SEQUENCE_TIMEOUT"
          ? "Query terlalu lama. Persempit periode atau pakai COUNT/SUM."
          : error instanceof Error
            ? error.message
            : "Query gagal dijalankan.",
    });
  } finally {
    try {
      await connection.query({ sql: "ROLLBACK", timeout: 2_000 });
      reusable = true;
    } catch {
      /* koneksi masih sibuk atau putus: dibuang di bawah */
    }
    if (reusable) connection.release();
    else connection.destroy();
  }
}
