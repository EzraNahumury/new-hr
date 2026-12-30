import { listFreelanceSessions, usesFreelanceSessions } from "@/lib/attendance-freelance";
import { requireEmployeeSession } from "@/lib/auth";
import { formatDate, formatMinutes } from "@/lib/format";
import { getEmployeeByUserId, getEmployeeAttendanceHistory } from "@/lib/hris";
import { FreelanceSessionStatus } from "@/features/attendance/FreelanceSessionStatus";
import { PageHeader } from "@/components/ui/StatCard";
import { Card, CardHeader, CardTitle } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/Badge";
import { TableWrap, Table, THead, TH, TBody, TR, TD } from "@/components/ui/Table";
import { EmptyState } from "@/components/ui/Feedback";

export const dynamic = "force-dynamic";

const APPROVAL_LABEL: Record<string, string> = {
  pending: "menunggu",
  approved: "disetujui",
  rejected: "ditolak",
};

export default async function EmployeeAttendanceHistoryPage() {
  const session = await requireEmployeeSession();
  const employee = await getEmployeeByUserId(session.userId);
  const [history, sessions] = employee
    ? await Promise.all([getEmployeeAttendanceHistory(employee.id), listFreelanceSessions(employee.id)])
    : [[], []];
  const rows = history.slice(0, 200);
  // Karyawan dual punya dua catatan: absen reguler (1 baris per hari) dan sesi freelance.
  const showFreelance =
    sessions.length > 0 ||
    usesFreelanceSessions(employee?.status_kepegawaian, employee?.status_kepegawaian_extra);

  return (
    <div className="space-y-6">
      <PageHeader title="Riwayat Absensi" description="Rekap kehadiran pribadi (200 terbaru)." />

      {showFreelance ? (
        <Card className="overflow-hidden p-0">
          <CardHeader><CardTitle>Sesi freelance</CardTitle></CardHeader>
          {sessions.length === 0 ? (
            <div className="p-5">
              <EmptyState title="Belum ada sesi freelance" description="Pilih Freelance di kolom Absen sebagai saat absen masuk dan pulang." />
            </div>
          ) : (
            <TableWrap>
              <Table>
                <THead>
                  <TR><TH>Tanggal</TH><TH>Masuk</TH><TH>Pulang</TH><TH>Durasi</TH><TH>Pekerjaan</TH><TH>Status</TH></TR>
                </THead>
                <TBody>
                  {sessions.map((s) => (
                    <TR key={s.id}>
                      <TD className="whitespace-nowrap text-ink">{formatDate(s.tanggal)}</TD>
                      <TD className="nums text-ink-2">{s.jamMasuk ?? "—"}</TD>
                      <TD className="nums text-ink-2">
                        {s.jamPulang ?? "—"}
                        {s.pulangBesok ? <span className="block text-[12px]">hari berikutnya</span> : null}
                      </TD>
                      <TD className="whitespace-nowrap text-ink-2">{s.totalMenit === null ? "—" : formatMinutes(s.totalMenit)}</TD>
                      <TD className="max-w-[280px] text-[13px] text-ink-2">
                        <span className="whitespace-pre-wrap break-words">{s.pekerjaan || "—"}</span>
                      </TD>
                      <TD>
                        <FreelanceSessionStatus session={s} />
                        {s.diputuskanOleh || s.atasanTujuan ? (
                          <span className="mt-1 block text-[12px] text-ink-2">{s.diputuskanOleh || s.atasanTujuan}</span>
                        ) : null}
                        {s.catatanAtasan ? <span className="block text-[12px] text-ink-2">Catatan: {s.catatanAtasan}</span> : null}
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </TableWrap>
          )}
        </Card>
      ) : null}

      <Card className="overflow-hidden p-0">
        {showFreelance ? <CardHeader><CardTitle>Absen reguler</CardTitle></CardHeader> : null}
        {rows.length === 0 ? (
          <div className="p-5"><EmptyState title="Belum ada riwayat absensi" /></div>
        ) : (
          <TableWrap>
            <Table>
              <THead>
                <TR><TH>Tanggal</TH><TH>Status</TH><TH>Masuk</TH><TH>Pulang</TH><TH className="text-right">Telat</TH><TH>Keterangan</TH></TR>
              </THead>
              <TBody>
                {rows.map((r) => (
                  <TR key={r.tanggal}>
                    <TD className="text-ink">{r.tanggal}</TD>
                    <TD>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <StatusBadge status={r.status_absensi} />
                        {r.approval_status ? (
                          <StatusBadge status={APPROVAL_LABEL[r.approval_status] ?? r.approval_status} />
                        ) : null}
                      </div>
                    </TD>
                    <TD className="nums text-ink-2">{r.jam_masuk || "—"}</TD>
                    <TD className="nums text-ink-2">{r.jam_pulang || "—"}</TD>
                    <TD className="nums text-right text-ink-2">{r.terlambat_menit ? `${r.terlambat_menit}m` : "—"}</TD>
                    <TD className="text-[13px] text-ink-2">
                      {r.keterangan || "—"}
                      {r.catatan_atasan ? <span className="block text-[12px]">Catatan atasan: {r.catatan_atasan}</span> : null}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </TableWrap>
        )}
      </Card>
    </div>
  );
}
