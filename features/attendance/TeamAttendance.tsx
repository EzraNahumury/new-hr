import { Fragment } from "react";
import { UsersRound } from "lucide-react";
import { getJakartaDate } from "@/lib/attendance";
import { formatDate } from "@/lib/format";
import { describeScope, isEmptyScope, type TeamScope } from "@/lib/team-scope";
import { divisiUnitLabel, groupByChain } from "@/lib/unit-chain";
import { AttendanceMonthNav } from "@/features/attendance/AttendanceMonthNav";
import { AttendanceSheet } from "@/features/attendance/AttendanceSheet";
import { loadAttendanceMonth, type AttendanceMonthParams } from "@/features/attendance/data";
import { Badge, type Tone } from "@/components/ui/Badge";
import { Card, CardHeader, CardTitle } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/Feedback";
import { PageHeader } from "@/components/ui/StatCard";
import { TableWrap, Table, THead, TH, TBody, TR, TD } from "@/components/ui/Table";

type Day = Awaited<ReturnType<typeof loadAttendanceMonth>>["sheet"]["rows"][number]["daily"][number];

function todayStatus(day: Day | undefined, codeLabel: Map<string, string>): { tone: Tone; label: string } {
  if (!day) return { tone: "warning", label: "Belum absen" };
  if (day.needsApproval) {
    return day.approvalStatus === "rejected"
      ? { tone: "danger", label: "Ditolak atasan" }
      : { tone: "warning", label: "Menunggu approval" };
  }
  const label = codeLabel.get(day.code) ?? day.code;
  if (day.status === "hadir") return { tone: day.lateMinutes ? "warning" : "success", label };
  if (day.status === "alfa") return { tone: "danger", label };
  return { tone: "neutral", label };
}

// Absensi staf untuk atasan (portal karyawan & portal SPV): hanya melihat, dan hanya timnya.
export async function TeamAttendance({
  scope,
  basePath,
  params,
}: {
  scope: TeamScope;
  basePath: string;
  params: AttendanceMonthParams;
}) {
  if (isEmptyScope(scope)) {
    return (
      <div className="space-y-6">
        <PageHeader title="Absensi Tim" />
        <EmptyState
          icon={<UsersRound className="h-5 w-5" />}
          title="Divisi yang kamu pegang belum diatur"
          description="Minta admin mengaturnya di menu Pengaturan, Atasan per Divisi. Setelah itu absensi stafnya langsung muncul di sini."
        />
      </div>
    );
  }

  const { sheet, range, holidayMap, codeOptions } = await loadAttendanceMonth(params, scope);
  const today = getJakartaDate();
  const showToday = today >= range.startSql && today <= range.endSql;
  const codeLabel = new Map(codeOptions.map((c) => [c.code, c.label]));
  // Staf diurutkan menurut runtutannya: Unit > Departemen > Divisi.
  const groups = groupByChain(
    sheet.rows.map((r) => ({ ...r, departemen: r.department, divisi: r.division })),
  );

  // Yang dikirim ke browser hanya kolom yang ditampilkan. Email dan titik lokasi staf tidak ikut,
  // begitu juga foto surat sakit (disimpan di kolom foto masuk).
  const rows = groups.flatMap((g) => g.rows).map((r) => ({
    employeeId: r.employeeId,
    name: r.name,
    nip: r.nip,
    division: divisiUnitLabel(r),
    daily: Object.fromEntries(
      Object.entries(r.daily).map(([day, d]) => [
        day,
        {
          code: d.code,
          status: d.status,
          lateMinutes: d.lateMinutes,
          needsApproval: d.needsApproval,
          approvalStatus: d.approvalStatus,
          timeIn: d.timeIn,
          timeOut: d.timeOut,
          photoIn: d.status === "sakit" ? null : d.photoIn,
          photoOut: d.photoOut,
          note: d.note,
        },
      ]),
    ),
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Absensi Tim"
        description={`${sheet.rows.length} staf dari ${describeScope(scope)}. Klik tanggal untuk melihat jam masuk dan pulang.`}
        actions={<AttendanceMonthNav month={sheet.month} year={sheet.year} basePath={basePath} />}
      />

      {sheet.rows.length === 0 ? (
        <EmptyState
          icon={<UsersRound className="h-5 w-5" />}
          title="Belum ada staf aktif"
          description={`Tidak ada staf aktif di ${describeScope(scope)}.`}
        />
      ) : (
        <>
          {showToday ? (
            <Card className="overflow-hidden p-0">
              <CardHeader><CardTitle>Hari ini, {formatDate(today)}</CardTitle></CardHeader>
              <TableWrap>
                <Table>
                  <THead>
                    <TR><TH>Karyawan</TH><TH>Masuk</TH><TH>Pulang</TH><TH>Status</TH></TR>
                  </THead>
                  <TBody>
                    {groups.map((g) => (
                      <Fragment key={g.key}>
                        <TR className="bg-surface-2/60">
                          <TD colSpan={4} className="py-2 text-[13px] font-medium text-ink-2">
                            {g.label} · {g.rows.length} staf
                          </TD>
                        </TR>
                        {g.rows.map((r) => {
                          const day = r.daily[Number(today.slice(8))];
                          const status = todayStatus(day, codeLabel);
                          return (
                            <TR key={r.employeeId}>
                              <TD>
                                <div className="font-medium text-ink">{r.name}</div>
                                <div className="text-[13px] text-ink-2">{r.role || r.nip}</div>
                              </TD>
                              <TD className="nums whitespace-nowrap text-ink-2">
                                {day?.timeIn ?? "—"}
                                {day?.lateMinutes ? <span className="block text-[12px] text-warning">telat {day.lateMinutes}m</span> : null}
                              </TD>
                              <TD className="nums text-ink-2">{day?.timeOut ?? "—"}</TD>
                              <TD><Badge tone={status.tone} dot>{status.label}</Badge></TD>
                            </TR>
                          );
                        })}
                      </Fragment>
                    ))}
                  </TBody>
                </Table>
              </TableWrap>
            </Card>
          ) : null}

          <Card className="overflow-hidden p-0">
            <CardHeader><CardTitle>Rekap periode</CardTitle></CardHeader>
            <AttendanceSheet
              days={sheet.days}
              rows={rows}
              month={sheet.month}
              year={sheet.year}
              holidayMap={holidayMap}
              codeOptions={codeOptions}
              readOnly
            />
          </Card>
        </>
      )}
    </div>
  );
}
