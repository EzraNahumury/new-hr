import type { PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";

import {
  addMonthsToIsoDate,
  buildContractDeductionDescription,
  calculateContractEndDate,
  calculateEmploymentTimeline,
  getContractDeductionNominalByRole,
  getContractDeductionPeriods,
} from "@/lib/contract-timeline";
import { pool } from "@/lib/db";
import { jakartaToday } from "@/lib/format";
import { getActivePayrollPeriod } from "@/lib/payroll-admin";

// Kelayakan potongan kontrak (deposit 5 bulan). Konsisten di modul Potongan Kontrak,
// Pengembalian Kontrak, dan pembuatan jadwal. TETAP & FREELANCE & PARTIME & Sales Nasional &
// penempatan JNE TIDAK kena. (Partime: Summary Partime tidak pernah memotong kontrak, jadi
// modul ini juga tidak boleh menjadwalkan potongan kontrak untuk partime — konsisten.)
export function isContractDeductionEligible(
  statusKepegawaian: string | null,
  jabatan: string | null,
  penempatan?: string | null,
): boolean {
  const s = (statusKepegawaian ?? "").trim().toLowerCase();
  const j = (jabatan ?? "").trim().toLowerCase();
  const p = (penempatan ?? "").trim().toLowerCase();
  if (s === "tetap" || s === "freelance" || s === "partime") return false;
  if (j === "freelance" || j === "sales nasional") return false;
  if (p === "jne") return false;
  return true;
}

let ineligibleCleanupDone = false;
// Bersihkan jadwal potongan_kontrak yang tidak valid. Idempotent, jalan sekali per proses.
// (1) Karyawan TIDAK eligible (tetap/freelance/partime/sales nasional/penempatan JNE).
// (2) Baris DI LUAR window 5 bulan berdasarkan tanggal_kontrak (bulan kontrak + 1 .. + 5).
//     Ini menghapus baris STALE dari tanggal_kontrak lama yang tidak ter-regenerate — mis.
//     karyawan kontrak Agustus punya baris Agustus (harusnya mulai September). ym = tahun*12+bulan.
export async function cleanupIneligibleContractSchedules(): Promise<void> {
  if (ineligibleCleanupDone) return;
  ineligibleCleanupDone = true;
  try {
    await ensureContractDeductionColumns();
    await pool.query(
      `DELETE pk FROM potongan_kontrak pk
       INNER JOIN karyawan k ON k.id = pk.karyawan_id
       WHERE LOWER(COALESCE(k.status_kepegawaian, '')) IN ('tetap', 'freelance', 'partime')
          OR LOWER(COALESCE(k.jabatan, '')) IN ('freelance', 'sales nasional')
          OR LOWER(COALESCE(k.penempatan, '')) = 'jne'`,
    );
    // Window efektif: bila "bulan mulai" (potongan_kontrak_start_ym, YYYYMM) di-override -> mulai
    // dari situ; kalau tidak -> default (bulan kontrak + 1). Panjang 5 bulan. ym = tahun*12+bulan.
    await pool.query(
      `DELETE pk FROM potongan_kontrak pk
       INNER JOIN karyawan k ON k.id = pk.karyawan_id
       WHERE k.tanggal_kontrak IS NOT NULL
         AND (pk.tahun * 12 + pk.bulan) NOT BETWEEN
             COALESCE(
               FLOOR(k.potongan_kontrak_start_ym / 100) * 12 + (k.potongan_kontrak_start_ym % 100),
               YEAR(k.tanggal_kontrak) * 12 + MONTH(k.tanggal_kontrak) + 1
             )
             AND
             COALESCE(
               FLOOR(k.potongan_kontrak_start_ym / 100) * 12 + (k.potongan_kontrak_start_ym % 100) + 4,
               YEAR(k.tanggal_kontrak) * 12 + MONTH(k.tanggal_kontrak) + 5
             )`,
    );
  } catch (err) {
    ineligibleCleanupDone = false;
    console.error("cleanupIneligibleContractSchedules failed", err);
  }
}

let contractColumnsReady: Promise<void> | null = null;
// Kolom "bulan potongan terakhir" (cap) di karyawan. YYYYMM; null = penuh 5 bulan.
export async function ensureContractDeductionColumns(): Promise<void> {
  if (!contractColumnsReady) {
    contractColumnsReady = (async () => {
      const addCol = async (sql: string) => {
        try {
          await pool.query(sql);
        } catch (err) {
          const code = (err as { code?: string }).code;
          if (code !== "ER_DUP_FIELDNAME") throw err;
        }
      };
      try {
        // stop = bulan potongan TERAKHIR; start = bulan potongan MULAI (override). null = default.
        await addCol(`ALTER TABLE karyawan ADD COLUMN potongan_kontrak_stop_ym INT NULL DEFAULT NULL`);
        await addCol(`ALTER TABLE karyawan ADD COLUMN potongan_kontrak_start_ym INT NULL DEFAULT NULL`);
      } catch (err) {
        contractColumnsReady = null;
        console.error("ensureContractDeductionColumns failed", err);
      }
    })();
  }
  return contractColumnsReady;
}

export type ContractDeductionItem = {
  id: number;
  employeeId: number;
  employeeName: string;
  nip: string;
  role: string;
  division: string;
  department: string;
  contractDate: string | null;
  annualRaise: string;
  month: number;
  year: number;
  nominalDeduction: string;
  description: string | null;
};

export type ContractDeductionEmployeeOption = {
  employeeId: number;
  name: string;
  nip: string;
  role: string;
  division: string;
  department: string;
  firstJoinDate: string | null;
  contractDate: string | null;
  contractEndDate: string | null;
  annualRaise: string;
  workStatus?: string;
  // Bulan potongan terakhir (YYYYMM). null = penuh 5 bulan (tanpa cap).
  lastDeductionYm?: number | null;
  // Bulan potongan MULAI (YYYYMM). null = default (bulan kontrak + 1).
  firstDeductionYm?: number | null;
};

export type ContractDeductionPayload = {
  nominalDeduction: number;
  // Bulan mulai dan bulan terakhir (YYYYMM). null = mengikuti tanggal kontrak, penuh 5 bulan.
  firstYm: number | null;
  lastYm: number | null;
};

// Kesalahan isian: pesannya untuk ditampilkan ke admin.
export class ContractDeductionError extends Error {}

export type ContractDeductionInstallment = {
  id: number | null;
  sequence: number;
  month: number | null;
  year: number | null;
  monthLabel: string;
  nominalDeduction: string | null;
  deductedAmount: string | null;
  // true = bulan ini di luar batas "potongan terakhir" -> dihentikan (tidak dipotong).
  stopped: boolean;
};

export type ContractDeductionPlanItem = {
  employeeId: number;
  employeeName: string;
  nip: string;
  role: string;
  division: string;
  department: string;
  firstJoinDate: string | null;
  contractDate: string | null;
  contractEndDate: string | null;
  monthlyDeduction: string | null;
  totalPlannedDeduction: string;
  totalDeductedAmount: string;
  remainingDeduction: string;
  annualRaise: string;
  description: string | null;
  status: ContractDeductionStatus;
  // Bulan potongan terakhir (YYYYMM) yang di-set admin. null = penuh 5 bulan.
  lastDeductionYm: number | null;
  // Bulan potongan MULAI (YYYYMM) yang di-set admin. null = default (bulan kontrak + 1).
  firstDeductionYm: number | null;
  installments: ContractDeductionInstallment[];
};

// "kurang": kelima bulannya sudah lewat, tetapi ada bulan yang dipotong lebih kecil di payroll.
export type ContractDeductionStatus = "belum_mulai" | "berjalan" | "lunas" | "kurang" | "dihentikan";

// Karyawan yang potongannya perlu dihitung ulang, lihat findContractFixes.
export type ContractFix = {
  employeeId: number;
  name: string;
  role: string;
  firstJoinDate: string;
  contractDate: string | null;
  newContractDate: string;
  // "beda": tanggal kontraknya salah. "ragu": bukan 3 bulan setelah tanggal masuk, tetapi mungkin memang
  // diatur HR (perpanjangan, training dipersingkat). "kosong": tanggal kontrak belum ada. "jadwal":
  // tanggalnya benar, tetapi ada bulan yang tidak akan terpotong di payroll.
  reason: "beda" | "ragu" | "kosong" | "jadwal";
  months: string | null;
  newMonths: string;
};

type ContractDeductionRow = RowDataPacket & {
  id: number;
  karyawan_id: number;
  nama: string;
  no_karyawan: string;
  jabatan: string;
  divisi: string;
  departemen: string;
  tanggal_kontrak: string | null;
  kenaikan_tiap_tahun: string;
  nominal_potongan: string;
  bulan: number;
  tahun: number;
  keterangan: string | null;
};

type ContractDeductionEmployeeRow = RowDataPacket & {
  employee_id: number;
  nama: string;
  no_karyawan: string;
  jabatan: string;
  divisi: string;
  departemen: string;
  tanggal_masuk_pertama: string | null;
  tanggal_kontrak: string | null;
  tanggal_selesai_kontrak: string | null;
  kenaikan_tiap_tahun: string;
  status_kerja: string;
  potongan_kontrak_stop_ym: number | null;
  potongan_kontrak_start_ym: number | null;
};

type ContractDeductionEmployeeIdentityRow = RowDataPacket & {
  employee_id: number;
  jabatan: string;
  status_kepegawaian: string | null;
  penempatan: string | null;
  tanggal_kontrak: string | null;
};

type ScheduleRow = RowDataPacket & {
  bulan: number;
  tahun: number;
  nominal_potongan: string;
  keterangan: string | null;
};

// Nominal yang diganti manual untuk satu bulan di Summary Payroll.
type ContractOverrideRow = RowDataPacket & {
  employee_id: number;
  periode_bulan: number;
  periode_tahun: number;
  nominal: string;
};

function toNumber(value: string | number | null | undefined) {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : 0;
  }

  if (!value) {
    return 0;
  }

  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function mapRow(row: ContractDeductionRow): ContractDeductionItem {
  return {
    id: row.id,
    employeeId: row.karyawan_id,
    employeeName: row.nama,
    nip: row.no_karyawan,
    role: row.jabatan,
    division: row.divisi,
    department: row.departemen,
    contractDate: row.tanggal_kontrak,
    annualRaise: row.kenaikan_tiap_tahun,
    month: row.bulan,
    year: row.tahun,
    nominalDeduction: row.nominal_potongan,
    description: row.keterangan,
  };
}

function buildPlan(
  employee: ContractDeductionEmployeeOption,
  rows: ContractDeductionItem[],
  overrides: ContractOverrideRow[],
): ContractDeductionPlanItem | null {
  if (!employee.contractDate) {
    return null;
  }

  const employeeRows = rows.filter((row) => row.employeeId === employee.employeeId);
  const employeeOverrides = overrides.filter((row) => row.employee_id === employee.employeeId);
  const monthlyDeduction =
    employeeRows[0]?.nominalDeduction ?? String(getContractDeductionNominalByRole(employee.role));

  // Bulan sampai periode payroll berjalan dihitung sudah terpotong, dengan angka yang sama seperti
  // Summary Payroll: nominal yang diganti manual untuk bulan itu, atau nominal jadwalnya.
  const active = getActivePayrollPeriod();
  const activeYm = active.year * 100 + active.month;
  const stopYm = employee.lastDeductionYm ?? null;

  const installments = getContractDeductionPeriods(employee.contractDate, employee.firstDeductionYm).map(
    (period) => {
      const ym = period.year * 100 + period.month;
      const stopped = stopYm !== null && ym > stopYm;
      const row = employeeRows.find((item) => item.month === period.month && item.year === period.year);
      const planned = row?.nominalDeduction ?? monthlyDeduction;
      const override = employeeOverrides.find(
        (item) => item.periode_bulan === period.month && item.periode_tahun === period.year,
      );

      return {
        id: row?.id ?? null,
        sequence: period.sequence,
        month: period.month,
        year: period.year,
        monthLabel: period.monthLabel,
        nominalDeduction: planned,
        deductedAmount: stopped || ym > activeYm ? null : (override?.nominal ?? planned),
        stopped,
      } satisfies ContractDeductionInstallment;
    },
  );

  // Total dan sisa hanya menghitung bulan yang tidak dihentikan.
  const counted = installments.filter((item) => !item.stopped);
  const totalPlanned = counted.reduce((total, item) => total + toNumber(item.nominalDeduction), 0);
  const totalDeducted = counted.reduce((total, item) => total + toNumber(item.deductedAmount), 0);
  const remaining = Math.max(totalPlanned - totalDeducted, 0);
  const passed = counted.filter((item) => item.deductedAmount !== null).length;

  let status: ContractDeductionStatus;
  if (passed < counted.length) status = passed === 0 ? "belum_mulai" : "berjalan";
  else if (remaining > 0) status = "kurang";
  else status = counted.length < installments.length ? "dihentikan" : "lunas";

  return {
    employeeId: employee.employeeId,
    employeeName: employee.name,
    nip: employee.nip,
    role: employee.role,
    division: employee.division,
    department: employee.department,
    firstJoinDate: employee.firstJoinDate,
    contractDate: employee.contractDate,
    contractEndDate: employee.contractEndDate,
    monthlyDeduction,
    totalPlannedDeduction: String(totalPlanned),
    totalDeductedAmount: String(totalDeducted),
    remainingDeduction: String(remaining),
    annualRaise: employee.annualRaise,
    description: employeeRows[0]?.description ?? null,
    status,
    lastDeductionYm: stopYm,
    firstDeductionYm: employee.firstDeductionYm ?? null,
    installments,
  } satisfies ContractDeductionPlanItem;
}

async function listContractDeductions() {
  const [rows] = await pool.query<ContractDeductionRow[]>(
    `
      SELECT
        pk.id,
        pk.karyawan_id,
        k.nama,
        k.no_karyawan,
        k.jabatan,
        k.divisi,
        k.departemen,
        DATE_FORMAT(k.tanggal_kontrak, '%Y-%m-%d') AS tanggal_kontrak,
        k.kenaikan_tiap_tahun,
        pk.nominal_potongan,
        pk.bulan,
        pk.tahun,
        pk.keterangan
      FROM potongan_kontrak pk
      INNER JOIN karyawan k ON k.id = pk.karyawan_id
      ORDER BY pk.tahun DESC, pk.bulan DESC, k.nama ASC
    `,
  );

  return rows.map(mapRow);
}

async function listContractOverrides() {
  try {
    const [rows] = await pool.query<ContractOverrideRow[]>(
      `
        SELECT
          p.karyawan_id AS employee_id,
          p.periode_bulan,
          p.periode_tahun,
          i.override_kontrak AS nominal
        FROM payroll_employee_input i
        INNER JOIN payroll p ON p.id = i.payroll_id
        WHERE i.override_kontrak IS NOT NULL
      `,
    );
    return rows;
  } catch (error) {
    // Tabel payroll baru dibuat saat Summary Payroll pertama kali dibuka: belum ada yang diganti manual.
    if (["ER_NO_SUCH_TABLE", "ER_BAD_FIELD_ERROR"].includes((error as { code?: string }).code ?? "")) return [];
    throw error;
  }
}

export async function listContractDeductionEmployees() {
  await ensureContractDeductionColumns();
  const [rows] = await pool.query<ContractDeductionEmployeeRow[]>(
    `
      SELECT
        k.id AS employee_id,
        k.nama,
        k.no_karyawan,
        k.jabatan,
        k.divisi,
        k.departemen,
        DATE_FORMAT(k.tanggal_masuk_pertama, '%Y-%m-%d') AS tanggal_masuk_pertama,
        DATE_FORMAT(k.tanggal_kontrak, '%Y-%m-%d') AS tanggal_kontrak,
        DATE_FORMAT(k.tanggal_selesai_kontrak, '%Y-%m-%d') AS tanggal_selesai_kontrak,
        k.kenaikan_tiap_tahun,
        k.status_kerja,
        k.potongan_kontrak_stop_ym,
        k.potongan_kontrak_start_ym
      FROM karyawan k
      WHERE k.status_data = 'aktif'
        AND LOWER(COALESCE(k.status_kepegawaian, '')) NOT IN ('tetap', 'freelance', 'partime')
        AND LOWER(COALESCE(k.jabatan, '')) NOT IN ('freelance', 'sales nasional')
        AND LOWER(COALESCE(k.penempatan, '')) <> 'jne'
      ORDER BY k.nama ASC
    `,
  );

  return rows.map((row) => ({
    employeeId: row.employee_id,
    name: row.nama,
    nip: row.no_karyawan,
    role: row.jabatan,
    division: row.divisi,
    department: row.departemen,
    firstJoinDate: row.tanggal_masuk_pertama,
    contractDate: row.tanggal_kontrak,
    contractEndDate: row.tanggal_selesai_kontrak,
    annualRaise: row.kenaikan_tiap_tahun,
    workStatus: row.status_kerja,
    lastDeductionYm: row.potongan_kontrak_stop_ym ?? null,
    firstDeductionYm: row.potongan_kontrak_start_ym ?? null,
  }));
}

async function loadContractDeductions() {
  await ensureContractDeductionColumns();
  await cleanupIneligibleContractSchedules();
  const [employees, rows, overrides] = await Promise.all([
    listContractDeductionEmployees(),
    listContractDeductions(),
    listContractOverrides(),
  ]);

  const plans = employees.flatMap((employee) => {
    const plan = buildPlan(employee, rows, overrides);
    return plan ? [plan] : [];
  });

  return { employees, plans };
}

export async function listContractDeductionPlans() {
  return (await loadContractDeductions()).plans;
}

export type ContractDeductionOverview = {
  plans: ContractDeductionPlanItem[];
  fixes: ContractFix[];
  withoutJoinDate: string[]; // nama karyawan yang potongannya belum bisa dihitung
};

export async function getContractDeductionOverview(): Promise<ContractDeductionOverview> {
  const { employees, plans } = await loadContractDeductions();
  return {
    plans,
    fixes: findContractFixes(employees, plans),
    withoutJoinDate: employees.filter((e) => !e.firstJoinDate && !e.contractDate).map((e) => e.name),
  };
}

const monthNumber = (iso: string) => Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7));

function monthRange(contractDate: string, startYm: number | null | undefined) {
  const periods = getContractDeductionPeriods(contractDate, startYm);
  return periods.length ? `${periods[0].monthLabel} – ${periods[periods.length - 1].monthLabel}` : null;
}

// Form Data Karyawan pernah memakai tanggal HARI ITU kalau tanggal masuknya belum diisi, lalu tidak
// menghitung ulang tanggal kontrak saat tanggal masuknya diisi. Jadi tanggal kontrak yang salah karena
// itu selalu terlalu lambat dan belum tiba. Yang dibandingkan hanya bulannya, karena itu yang menentukan
// kapan potongan mulai.
function findContractFixes(
  employees: ContractDeductionEmployeeOption[],
  plans: ContractDeductionPlanItem[],
): ContractFix[] {
  const active = getActivePayrollPeriod();
  const activeYm = active.year * 100 + active.month;
  const today = jakartaToday();
  const nextMonth = addMonthsToIsoDate(today, 1) ?? today;
  const planById = new Map(plans.map((plan) => [plan.employeeId, plan]));

  const fixes = employees.flatMap((employee) => {
    const { firstJoinDate, contractDate, firstDeductionYm } = employee;
    const expected = firstJoinDate ? calculateEmploymentTimeline(firstJoinDate)?.contractDate : null;
    if (!firstJoinDate || !expected) return [];

    const gap = contractDate ? monthNumber(contractDate) - monthNumber(expected) : null;
    const missingRow = planById
      .get(employee.employeeId)
      ?.installments.some(
        (item) => !item.stopped && item.id === null && (item.year ?? 0) * 100 + (item.month ?? 0) >= activeYm,
      );
    const isOver = (date: string) => {
      const last = getContractDeductionPeriods(date, firstDeductionYm).at(-1);
      return last !== undefined && last.year * 100 + last.month < activeYm;
    };

    let reason: ContractFix["reason"];
    if (!contractDate || gap === null) {
      reason = "kosong";
    } else if (gap === 0) {
      if (!missingRow) return [];
      reason = "jadwal";
    } else if (isOver(contractDate) && isOver(expected)) {
      return []; // potongannya sudah selesai, dengan tanggal mana pun
    } else {
      const renewal = gap % 12 === 0 && contractDate <= nextMonth;
      reason = gap > 0 && contractDate > today && !renewal ? "beda" : "ragu";
    }

    return {
      employeeId: employee.employeeId,
      name: employee.name,
      role: employee.role,
      firstJoinDate,
      contractDate,
      newContractDate: reason === "jadwal" ? contractDate! : expected,
      reason,
      months: contractDate ? monthRange(contractDate, firstDeductionYm) : null,
      newMonths: monthRange(expected, firstDeductionYm) ?? "",
    };
  });

  return fixes.sort((a, b) => Number(a.reason === "ragu") - Number(b.reason === "ragu"));
}

// Menyamakan tanggal kontrak dengan tanggal masuk lalu menyusun ulang jadwal potongannya. Tanggal
// barunya dihitung lagi di sini, bukan diambil dari layar.
export async function alignContractDates(employeeIds: number[]) {
  const chosen = new Set(employeeIds);
  const { fixes } = await getContractDeductionOverview();
  const targets = fixes.filter((fix) => chosen.has(fix.employeeId));

  await inTransaction(async (connection) => {
    for (const fix of targets) {
      if (fix.reason !== "jadwal") {
        await connection.query(
          "UPDATE karyawan SET tanggal_kontrak = ?, tanggal_selesai_kontrak = ? WHERE id = ?",
          [fix.newContractDate, calculateContractEndDate(fix.newContractDate), fix.employeeId],
        );
      }
      const employee = await getEmployeeIdentityForDeduction(fix.employeeId, connection);
      if (employee) await syncContractDeductionSchedule(scheduleInput(employee), connection);
    }
  });

  return targets.length;
}

async function inTransaction(work: (connection: PoolConnection) => Promise<void>) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    await work(connection);
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

// Menyamakan baris potongan_kontrak (yang dibaca payroll) dengan tanggal kontrak karyawan. Nominal dan
// keterangan yang pernah diatur HR dipertahankan, kecuali nominalnya diisi lewat payload.
export async function syncContractDeductionSchedule(
  payload: {
    employeeId: number;
    role: string;
    contractDate: string | null;
    workStatus?: string | null;
    penempatan?: string | null;
    nominalDeduction?: number;
  },
  connection?: PoolConnection,
) {
  const executor = connection ?? pool;
  const { employeeId } = payload;

  const [existing] = await executor.query<ScheduleRow[]>(
    `SELECT bulan, tahun, nominal_potongan, keterangan
       FROM potongan_kontrak WHERE karyawan_id = ? ORDER BY tahun, bulan`,
    [employeeId],
  );

  // Karyawan yang tidak kena potongan kontrak (tetap, freelance, sales nasional, JNE) atau belum punya
  // tanggal kontrak: jadwalnya dihapus saja.
  let wanted: { bulan: number; tahun: number; nominal: number; keterangan: string }[] = [];
  if (
    payload.contractDate &&
    isContractDeductionEligible(payload.workStatus ?? null, payload.role, payload.penempatan ?? null)
  ) {
    const { firstYm, lastYm } = await getDeductionWindow(employeeId, executor);
    const nominal =
      payload.nominalDeduction ??
      (existing[0] ? toNumber(existing[0].nominal_potongan) : getContractDeductionNominalByRole(payload.role));
    const note = existing[0]?.keterangan?.trim();
    const ownNote = note && !/^Potongan kontrak bulan ke-\d+ dari 5$/i.test(note) ? note : null;
    wanted = getContractDeductionPeriods(payload.contractDate, firstYm)
      .filter((p) => lastYm === null || p.year * 100 + p.month <= lastYm)
      .map((p) => ({
        bulan: p.month,
        tahun: p.year,
        nominal,
        keterangan: ownNote ?? buildContractDeductionDescription(p.sequence),
      }));
  }

  const same =
    existing.length === wanted.length &&
    wanted.every(
      (w, i) =>
        existing[i].bulan === w.bulan &&
        existing[i].tahun === w.tahun &&
        toNumber(existing[i].nominal_potongan) === w.nominal &&
        existing[i].keterangan === w.keterangan,
    );
  if (same) return;

  await executor.query<ResultSetHeader>("DELETE FROM potongan_kontrak WHERE karyawan_id = ?", [employeeId]);
  if (wanted.length > 0) {
    await executor.query<ResultSetHeader>(
      "INSERT INTO potongan_kontrak (karyawan_id, bulan, tahun, nominal_potongan, keterangan) VALUES ?",
      [wanted.map((w) => [employeeId, w.bulan, w.tahun, w.nominal, w.keterangan])],
    );
  }
}

// Bulan mulai dan bulan terakhir yang diatur admin. Kalau kolomnya belum ada, dianggap tidak diatur.
async function getDeductionWindow(employeeId: number, executor: Pick<PoolConnection, "query">) {
  try {
    const [rows] = await executor.query<
      (RowDataPacket & { first_ym: number | null; last_ym: number | null })[]
    >(
      `SELECT potongan_kontrak_start_ym AS first_ym, potongan_kontrak_stop_ym AS last_ym
         FROM karyawan WHERE id = ? LIMIT 1`,
      [employeeId],
    );
    return { firstYm: rows[0]?.first_ym ?? null, lastYm: rows[0]?.last_ym ?? null };
  } catch (error) {
    if ((error as { code?: string }).code !== "ER_BAD_FIELD_ERROR") throw error;
    return { firstYm: null, lastYm: null };
  }
}

async function getEmployeeIdentityForDeduction(
  employeeId: number,
  executor: Pick<PoolConnection, "query"> = pool,
) {
  const [rows] = await executor.query<ContractDeductionEmployeeIdentityRow[]>(
    `
      SELECT
        k.id AS employee_id,
        k.jabatan,
        k.status_kepegawaian,
        k.penempatan,
        DATE_FORMAT(k.tanggal_kontrak, '%Y-%m-%d') AS tanggal_kontrak
      FROM karyawan k
      WHERE k.id = ?
      LIMIT 1
    `,
    [employeeId],
  );

  return rows[0] ?? null;
}

const scheduleInput = (employee: ContractDeductionEmployeeIdentityRow) => ({
  employeeId: employee.employee_id,
  role: employee.jabatan,
  contractDate: employee.tanggal_kontrak,
  workStatus: employee.status_kepegawaian,
  penempatan: employee.penempatan,
});

// Mengatur potongan kontrak satu karyawan: nominal, bulan mulai, dan bulan terakhir (mis. karyawan
// resign). Potongan yang terlanjur tersimpan di payroll setelah bulan terakhir dinolkan.
export async function updateContractDeduction(employeeId: number, payload: ContractDeductionPayload) {
  await ensureContractDeductionColumns();
  const employee = await getEmployeeIdentityForDeduction(employeeId);
  if (!employee) throw new ContractDeductionError("Data karyawan tidak ditemukan.");
  if (!isContractDeductionEligible(employee.status_kepegawaian, employee.jabatan, employee.penempatan)) {
    throw new ContractDeductionError("Karyawan ini tidak kena potongan kontrak.");
  }
  if (!employee.tanggal_kontrak) {
    throw new ContractDeductionError("Tanggal kontraknya belum ada. Isi tanggal masuknya dulu di Data Karyawan.");
  }

  const ymOf = (p: { year: number; month: number }) => p.year * 100 + p.month;
  const months = getContractDeductionPeriods(employee.tanggal_kontrak, payload.firstYm).map(ymOf);
  if (months.length === 0) throw new ContractDeductionError("Bulan mulai tidak valid.");
  if (payload.lastYm !== null && !months.includes(payload.lastYm)) {
    throw new ContractDeductionError("Bulan terakhir harus salah satu dari 5 bulan potongannya.");
  }

  // Pilihan yang sama dengan aturan bawaan tidak disimpan, supaya tetap mengikuti tanggal kontrak.
  const defaultMonths = getContractDeductionPeriods(employee.tanggal_kontrak).map(ymOf);
  const firstYm = payload.firstYm === defaultMonths[0] ? null : payload.firstYm;
  const lastYm = payload.lastYm === months[months.length - 1] ? null : payload.lastYm;

  await inTransaction(async (connection) => {
    await connection.query(
      "UPDATE karyawan SET potongan_kontrak_start_ym = ?, potongan_kontrak_stop_ym = ? WHERE id = ?",
      [firstYm, lastYm, employeeId],
    );
    await syncContractDeductionSchedule(
      { ...scheduleInput(employee), nominalDeduction: payload.nominalDeduction },
      connection,
    );
    if (lastYm !== null) {
      await connection.query(
        `UPDATE payroll SET potongan_kontrak = 0
          WHERE karyawan_id = ? AND (periode_tahun * 100 + periode_bulan) > ? AND potongan_kontrak > 0`,
        [employeeId, lastYm],
      );
    }
  });
}
