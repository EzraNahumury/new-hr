import { Fragment } from "react";
import { requireAdminSession } from "@/lib/auth";
import { getPayrollAccess } from "@/lib/payroll-access";
import { formatPayrollPeriodLabel, listPayrollPeriods } from "@/lib/payroll-admin";
import { getFreelanceSheet } from "@/lib/payroll-freelance";
import { PageHeader, StatCard } from "@/components/ui/StatCard";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/Feedback";
import { PayrollPeriodNav } from "@/features/payroll/PayrollPeriodNav";
import {
  FreelanceCustomSection,
  FreelanceHarianSection,
  FreelanceJamSection,
  FreelancePengerjaanSection,
} from "@/features/payroll/FreelancePaySections";
import { PayrollAccessNote } from "@/features/payroll/PayrollAccessNote";
import { formatRupiah } from "@/lib/format";

export const dynamic = "force-dynamic";

function pint(v: string | string[] | undefined) {
  if (typeof v !== "string") return undefined;
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : undefined;
}

export default async function AdminPayrollFreelancePage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const admin = await requireAdminSession();
  const sp = (await searchParams) ?? {};
  const [sheet, periodOptions, access] = await Promise.all([
    getFreelanceSheet({ month: pint(sp.month), year: pint(sp.year) }),
    listPayrollPeriods(),
    getPayrollAccess(admin.email),
  ]);
  const section = { month: sheet.periodMonth, year: sheet.periodYear, canEdit: access.canEdit };

  const grand =
    sheet.jam.reduce((t, r) => t + r.total, 0) +
    sheet.pengerjaan.reduce((t, r) => t + r.total, 0) +
    sheet.harian.reduce((t, r) => t + r.total, 0) +
    sheet.custom.reduce((t, r) => t + r.grandTotal, 0);
  const empty = !sheet.jam.length && !sheet.pengerjaan.length && !sheet.harian.length && !sheet.custom.length && !sheet.unassigned.length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Summary Payroll Freelance"
        description={`Periode ${formatPayrollPeriodLabel(sheet.periodMonth, sheet.periodYear)}. Jam dan hari freelance dibayar setelah disetujui atasan.`}
        actions={<PayrollPeriodNav periodOptions={periodOptions} month={sheet.periodMonth} year={sheet.periodYear} basePath="/admin/payroll-freelance" />}
      />
      <PayrollAccessNote access={access} />

      <div className="grid gap-4 sm:grid-cols-2">
        <StatCard label="Total freelance periode" value={<span className="text-2xl">{formatRupiah(grand)}</span>} tone="brand" />
        <StatCard label="Belum di-set tipe" value={sheet.unassigned.length} tone={sheet.unassigned.length ? "warning" : "neutral"} />
      </div>

      {empty ? <EmptyState title="Tidak ada karyawan freelance pada periode ini" /> : null}

      {/* key per periode: isian yang belum disimpan tidak terbawa saat pindah bulan. */}
      <Fragment key={`${sheet.periodMonth}-${sheet.periodYear}`}>
        {sheet.jam.length ? <FreelanceJamSection rows={sheet.jam} {...section} /> : null}
        {sheet.pengerjaan.length ? <FreelancePengerjaanSection rows={sheet.pengerjaan} {...section} /> : null}
        {sheet.harian.length ? <FreelanceHarianSection rows={sheet.harian} {...section} /> : null}
        {sheet.custom.length ? <FreelanceCustomSection rows={sheet.custom} {...section} /> : null}
      </Fragment>

      {sheet.unassigned.length ? (
        <Card className="overflow-hidden p-0">
          <CardHeader>
            <div>
              <CardTitle>Belum di-set tipe freelance</CardTitle>
              <CardDescription>Isi Tipe Freelance di Data Karyawan supaya upahnya bisa dihitung.</CardDescription>
            </div>
          </CardHeader>
          <div className="flex flex-wrap gap-2 px-5 py-4">
            {sheet.unassigned.map((r) => <Badge key={r.employeeId} tone="warning">{r.name}</Badge>)}
          </div>
        </Card>
      ) : null}
    </div>
  );
}
