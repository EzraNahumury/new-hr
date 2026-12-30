import type { LoanInstallment, LoanListItem } from "@/lib/loans";

// Perhitungan riwayat pinjaman. Murni (tanpa DB) supaya dipakai server, layar admin/Finance, dan tes.

const COUNTED_STATUS = new Set(["approved", "berjalan", "lunas"]);

const pad = (n: number) => String(n).padStart(2, "0");

// Tanggal potongan sebuah cicilan. Bulanan: tutup periode payroll (tgl 25). Mingguan (penjahit):
// tgl 8, 16, 25, dan tgl 1 bulan berikutnya.
export function installmentClosingDate(period: { month: number; year: number; minggu: number }): string {
  const { month, year, minggu } = period;
  if (minggu === 4) return month === 12 ? `${year + 1}-01-01` : `${year}-${pad(month + 1)}-01`;
  const day = minggu === 1 ? 8 : minggu === 2 ? 16 : 25;
  return `${year}-${pad(month)}-${pad(day)}`;
}

const paidAmount = (i: LoanInstallment) => Number(i.paidDeduction ?? 0) || 0;

// Sisa pinjaman pada akhir tanggal `date`.
export function remainingAt(loan: LoanListItem, date: string): number {
  const paid = loan.installments
    .filter((i) => installmentClosingDate(i) <= date)
    .reduce((sum, i) => sum + paidAmount(i), 0);
  return Math.max(Math.round((Number(loan.totalLoan) - paid) * 100) / 100, 0);
}

// Pinjaman lain milik karyawan yang sama yang BELUM lunas saat `loan` diajukan. Tidak kosong
// berarti `loan` adalah tambahan pinjaman.
export function findOutstandingLoans(
  loan: LoanListItem,
  loans: LoanListItem[],
): { loan: LoanListItem; remaining: number }[] {
  return loans
    .filter(
      (other) =>
        other.id !== loan.id &&
        other.employeeId === loan.employeeId &&
        COUNTED_STATUS.has(other.status) &&
        (other.requestDate < loan.requestDate ||
          (other.requestDate === loan.requestDate && other.id < loan.id)),
    )
    .map((other) => ({ loan: other, remaining: remainingAt(other, loan.requestDate) }))
    .filter((entry) => entry.remaining > 0);
}

export function outstandingTotal(loan: LoanListItem, loans: LoanListItem[]): number {
  return findOutstandingLoans(loan, loans).reduce((sum, entry) => sum + entry.remaining, 0);
}

export type LoanRecapRow = {
  loanId: number;
  employeeId: number;
  employeeName: string;
  division: string | null;
  sequenceLabel: string; // "3 dari 10", atau "5-8 dari 20" untuk cicilan mingguan
  planned: number;
  paid: number;
  remaining: number; // sisa setelah periode ini
};

export type LoanMonthlyRecap = {
  rows: LoanRecapRow[];
  totalPlanned: number;
  totalPaid: number;
  totalRemaining: number; // sisa seluruh pinjaman pada akhir periode
  newLoans: LoanListItem[]; // disetujui dalam periode ini
  paidOff: LoanListItem[]; // lunas dalam periode ini
};

// Rekap satu periode payroll: siapa yang dipotong, berapa, dan sisanya.
export function buildLoanMonthlyRecap(
  loans: LoanListItem[],
  period: { month: number; year: number; startSql: string; endSql: string },
): LoanMonthlyRecap {
  const counted = loans.filter((l) => COUNTED_STATUS.has(l.status));
  const inPeriod = (date: string | null) => !!date && date >= period.startSql && date <= period.endSql;
  // Cicilan minggu ke-4 penjahit jatuh tgl 1 bulan berikutnya, tetapi tetap milik periode ini.
  const periodEnd = installmentClosingDate({ month: period.month, year: period.year, minggu: 4 });

  const rows: LoanRecapRow[] = [];
  for (const loan of counted) {
    const due = loan.installments.filter(
      (i) => i.month === period.month && i.year === period.year && Number(i.plannedDeduction) > 0,
    );
    if (due.length === 0) continue;
    const first = due[0].sequence;
    const last = due[due.length - 1].sequence;
    rows.push({
      loanId: loan.id,
      employeeId: loan.employeeId,
      employeeName: loan.employeeName,
      division: loan.division,
      sequenceLabel: `${first === last ? first : `${first}-${last}`} dari ${loan.installmentCount}`,
      planned: due.reduce((sum, i) => sum + Number(i.plannedDeduction), 0),
      paid: due.reduce((sum, i) => sum + paidAmount(i), 0),
      remaining: remainingAt(loan, periodEnd),
    });
  }
  rows.sort((a, b) => a.employeeName.localeCompare(b.employeeName) || a.loanId - b.loanId);

  return {
    rows,
    totalPlanned: rows.reduce((sum, r) => sum + r.planned, 0),
    totalPaid: rows.reduce((sum, r) => sum + r.paid, 0),
    totalRemaining: counted
      .filter((l) => (l.approvalDate ?? l.requestDate) <= period.endSql)
      .reduce((sum, l) => sum + remainingAt(l, periodEnd), 0),
    newLoans: counted.filter((l) => inPeriod(l.approvalDate)),
    paidOff: counted.filter((l) => inPeriod(l.payoffDate)),
  };
}
