import { calculateEmploymentTimeline } from "@/lib/contract-timeline";
import { formatDate } from "@/lib/format";

// Pembagian Summary Payroll: Payroll Kontrak dan Payroll Training. Dipakai tabel di layar dan
// file ekspornya, jadi keduanya selalu sama.

export type PayrollStatus = "kontrak" | "training" | "tetap" | "lainnya";

export const PAYROLL_STATUS_LABEL: Record<PayrollStatus, string> = {
  kontrak: "Kontrak",
  training: "Training",
  tetap: "Tetap",
  lainnya: "Lainnya",
};

export function parsePayrollStatus(value: unknown): PayrollStatus | null {
  return typeof value === "string" && Object.hasOwn(PAYROLL_STATUS_LABEL, value)
    ? (value as PayrollStatus)
    : null;
}

export type EmploymentDates = {
  status: string | null; // status_kepegawaian di Data Karyawan
  firstJoinDate: string | null; // YYYY-MM-DD
  contractDate: string | null; // YYYY-MM-DD, selalu tgl 25
};

// Hari terakhir masa training. Tanggal kontrak yang diperpanjang bertahun-tahun kemudian bukan
// akhir training, jadi dibatasi masa training normal dihitung dari tanggal masuk pertama.
function trainingEnd({ firstJoinDate, contractDate }: EmploymentDates) {
  if (!contractDate || !firstJoinDate) return null;
  const normal = calculateEmploymentTimeline(firstJoinDate)?.contractDate;
  return normal && normal < contractDate ? normal : contractDate;
}

// Status untuk SATU periode payroll. Potongan kontrak berjalan dari tanggal kontrak, bukan dari
// kolom status, jadi pembagian ini memakai tanggal yang sama: periode sampai tanggal kontrak =
// Training, sesudahnya = Kontrak. Tanpa tanggal, statusnya dipakai apa adanya.
export function payrollStatusFor(employee: EmploymentDates, periodEnd: string): PayrollStatus {
  const status = (employee.status ?? "").trim().toLowerCase();
  if (status === "tetap") return "tetap";
  if (status !== "kontrak" && status !== "training") return "lainnya";
  const end = trainingEnd(employee);
  if (!end) return status;
  return end >= periodEnd ? "training" : "kontrak";
}

// Keterangan bila kolom status di Data Karyawan belum cocok dengan tanggal kontraknya per hari ini.
export function statusMismatch(employee: EmploymentDates, today: string): string | null {
  const status = (employee.status ?? "").trim().toLowerCase();
  const end = trainingEnd(employee);
  if (!end) return null;
  if (status === "training" && end < today) return `status masih Training, kontrak mulai ${formatDate(end)}`;
  if (status === "kontrak" && end > today) return `status sudah Kontrak, kontrak baru mulai ${formatDate(end)}`;
  return null;
}
