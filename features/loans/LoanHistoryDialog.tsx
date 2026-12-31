"use client";

import { formatDate, formatRupiah } from "@/lib/format";
import { outstandingTotal } from "@/lib/loan-history";
import type { LoanListItem } from "@/lib/loans";
import { Badge, StatusBadge } from "@/components/ui/Badge";
import { Dialog } from "@/components/ui/Dialog";

// Riwayat semua pinjaman seorang karyawan: kapan diajukan, disetujui, lunas, dan mana yang
// merupakan tambahan saat pinjaman sebelumnya belum lunas.
export function LoanHistoryDialog({
  loan,
  loans,
  onClose,
}: {
  loan: LoanListItem | null; // pinjaman yang diklik; riwayatnya milik karyawan yang sama
  loans: LoanListItem[];
  onClose: () => void;
}) {
  const history = loan
    ? loans
        .filter((l) => l.employeeId === loan.employeeId)
        .sort((a, b) => b.requestDate.localeCompare(a.requestDate) || b.id - a.id)
    : [];
  const remaining = history
    .filter((l) => l.status === "approved" || l.status === "berjalan")
    .reduce((sum, l) => sum + Number(l.remainingBalance), 0);

  return (
    <Dialog
      open={!!loan}
      onClose={onClose}
      title={loan ? `Riwayat pinjaman · ${loan.employeeName}` : ""}
      description={`${history.length} pinjaman tercatat. ${remaining > 0 ? `Sisa yang masih berjalan ${formatRupiah(remaining)}.` : "Tidak ada sisa pinjaman berjalan."}`}
      size="lg"
    >
      <ol className="space-y-3">
        {history.map((l) => {
          const before = outstandingTotal(l, loans);
          const paid = l.installments.filter((i) => i.isPaid).length;
          const early = l.status === "lunas" && l.installments.some((i) => Number(i.plannedDeduction) === 0);
          const facts: [string, string][] = [
            ["Diajukan", formatDate(l.requestDate)],
            ["Disetujui", l.approvalDate ? formatDate(l.approvalDate) : "Belum"],
            ["Cicilan terpotong", l.installments.length ? `${paid} dari ${l.installmentCount}` : "Belum ada jadwal"],
            l.status === "lunas"
              ? ["Lunas", l.payoffDate ? formatDate(l.payoffDate) : "Tanggal tidak tercatat"]
              : ["Sisa", formatRupiah(l.remainingBalance)],
          ];
          return (
            <li key={l.id} className="rounded-lg border border-line p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="nums font-semibold text-ink">
                  {formatRupiah(l.totalLoan)}
                  <span className="font-normal text-ink-2"> · {l.installmentCount}× {formatRupiah(l.monthlyDeduction)}</span>
                </p>
                <div className="flex items-center gap-1.5">
                  {before > 0 ? <Badge tone="warning">Tambahan</Badge> : null}
                  <StatusBadge status={l.status} />
                </div>
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-[13px] sm:grid-cols-4">
                {facts.map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-ink-2">{label}</dt>
                    <dd className="nums font-medium text-ink">{value}</dd>
                  </div>
                ))}
              </dl>
              {before > 0 ? (
                <p className="mt-2.5 text-[13px] text-ink-2">
                  Diajukan saat pinjaman sebelumnya masih sisa {formatRupiah(before)}.
                </p>
              ) : null}
              {l.approvedByName ? (
                <p className="mt-2.5 text-[13px] text-ink-2">Disetujui oleh {l.approvedByName}.</p>
              ) : null}
              {early ? <p className="mt-2.5 text-[13px] text-ink-2">Dilunasi lebih cepat dari jadwal.</p> : null}
            </li>
          );
        })}
      </ol>
    </Dialog>
  );
}
