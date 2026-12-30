import { CalendarCheck, CircleDollarSign, HandCoins, Plus } from "lucide-react";
import { formatDate, formatRupiah } from "@/lib/format";
import type { LoanMonthlyRecap as Recap } from "@/lib/loan-history";
import type { LoanListItem } from "@/lib/loans";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader, CardTitle } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/Feedback";
import { StatCard } from "@/components/ui/StatCard";
import { TableWrap, Table, THead, TH, TBody, TR, TD } from "@/components/ui/Table";

// Rekap potongan pinjaman satu periode payroll, untuk pengecekan bulanan tim Finance.
export function LoanMonthlyRecap({ recap, isClosed }: { recap: Recap; isClosed: boolean }) {
  const sumLoans = (loans: LoanListItem[]) => loans.reduce((s, l) => s + Number(l.totalLoan), 0);
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Potongan periode ini"
          value={<span className="text-2xl">{formatRupiah(recap.totalPlanned)}</span>}
          sub={`Sudah terpotong ${formatRupiah(recap.totalPaid)}`}
          tone="info"
          icon={<CircleDollarSign className="h-5 w-5" />}
        />
        <StatCard
          label="Sisa seluruh pinjaman"
          value={<span className="text-2xl">{formatRupiah(recap.totalRemaining)}</span>}
          sub="Per akhir periode"
          icon={<HandCoins className="h-5 w-5" />}
        />
        <StatCard
          label="Pinjaman baru"
          value={recap.newLoans.length}
          sub={recap.newLoans.length ? formatRupiah(sumLoans(recap.newLoans)) : undefined}
          tone="warning"
          icon={<Plus className="h-5 w-5" />}
        />
        <StatCard
          label="Lunas periode ini"
          value={recap.paidOff.length}
          sub={recap.paidOff.length ? formatRupiah(sumLoans(recap.paidOff)) : undefined}
          tone="success"
          icon={<CalendarCheck className="h-5 w-5" />}
        />
      </div>

      <Card className="overflow-hidden p-0">
        <CardHeader><CardTitle>Potongan per karyawan</CardTitle></CardHeader>
        {recap.rows.length === 0 ? (
          <div className="p-5">
            <EmptyState icon={<HandCoins className="h-5 w-5" />} title="Tidak ada potongan pinjaman di periode ini" />
          </div>
        ) : (
          <TableWrap>
            <Table>
              <THead>
                <TR>
                  <TH>Karyawan</TH>
                  <TH>Cicilan ke</TH>
                  <TH className="text-right">Potongan</TH>
                  <TH className="text-right">Terpotong</TH>
                  <TH className="text-right">Sisa pinjaman</TH>
                  <TH>Status</TH>
                </TR>
              </THead>
              <TBody>
                {recap.rows.map((r) => (
                  <TR key={r.loanId}>
                    <TD>
                      <div className="font-medium text-ink">{r.employeeName}</div>
                      <div className="text-[13px] text-ink-2">{r.division || "—"}</div>
                    </TD>
                    <TD className="whitespace-nowrap text-ink-2">{r.sequenceLabel}</TD>
                    <TD className="nums text-right text-ink">{formatRupiah(r.planned)}</TD>
                    <TD className="nums text-right text-ink-2">{formatRupiah(r.paid)}</TD>
                    <TD className="nums text-right text-ink">{formatRupiah(r.remaining)}</TD>
                    <TD>
                      {r.paid >= r.planned ? (
                        <Badge tone="success" dot>Terpotong</Badge>
                      ) : isClosed ? (
                        <Badge tone="danger" dot>{r.paid > 0 ? "Kurang potong" : "Belum terpotong"}</Badge>
                      ) : (
                        <Badge tone="neutral" dot>Akan dipotong</Badge>
                      )}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </TableWrap>
        )}
      </Card>

      {recap.newLoans.length > 0 || recap.paidOff.length > 0 ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <LoanList title="Pinjaman baru" empty="Tidak ada pinjaman baru." loans={recap.newLoans} date={(l) => l.approvalDate} />
          <LoanList title="Lunas" empty="Tidak ada yang lunas." loans={recap.paidOff} date={(l) => l.payoffDate} />
        </div>
      ) : null}
    </div>
  );
}

function LoanList({
  title,
  empty,
  loans,
  date,
}: {
  title: string;
  empty: string;
  loans: LoanListItem[];
  date: (l: LoanListItem) => string | null;
}) {
  return (
    <Card className="overflow-hidden p-0">
      <CardHeader><CardTitle>{title}</CardTitle></CardHeader>
      {loans.length === 0 ? (
        <p className="px-5 py-4 text-sm text-ink-2">{empty}</p>
      ) : (
        <ul className="divide-y divide-line">
          {loans.map((l) => (
            <li key={l.id} className="flex items-center justify-between gap-4 px-5 py-3 text-sm">
              <span className="min-w-0">
                <span className="block truncate font-medium text-ink">{l.employeeName}</span>
                <span className="block text-[13px] text-ink-2">{formatDate(date(l))}</span>
              </span>
              <span className="nums flex-none text-ink">{formatRupiah(l.totalLoan)}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
