"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card, CardHeader, CardTitle } from "@/components/ui/Card";
import { TableWrap, Table, THead, TH, TBody, TR, TD } from "@/components/ui/Table";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { errorText } from "@/lib/client-error";
import type { FreelanceJamRow } from "@/lib/payroll-freelance";
import { formatRupiah } from "@/lib/format";
import { FreelanceSessionsButton } from "@/features/payroll/FreelanceSessionsButton";

export function FreelanceJamSection({ rows, month, year }: { rows: FreelanceJamRow[]; month: number; year: number }) {
  const router = useRouter();
  const [rates, setRates] = useState<Record<number, string>>(() =>
    Object.fromEntries(rows.map((r) => [r.employeeId, r.ratePerJam ? String(r.ratePerJam) : ""])),
  );
  const [savingId, setSavingId] = useState<number | null>(null);
  const [err, setErr] = useState("");

  async function save(employeeId: number) {
    setSavingId(employeeId);
    setErr("");
    try {
      const res = await fetch("/api/admin/freelance/jam", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ karyawanId: employeeId, bulan: month, tahun: year, ratePerJam: Number(rates[employeeId] || 0) }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.message || "Gagal menyimpan.");
      }
      router.refresh();
    } catch (e) {
      setErr(errorText(e, "Gagal menyimpan."));
    } finally {
      setSavingId(null);
    }
  }

  return (
    <Card className="overflow-hidden p-0">
      <CardHeader><CardTitle>Per Jam</CardTitle></CardHeader>
      {err ? <p className="px-5 pb-2 text-[13px] text-danger">{err}</p> : null}
      <TableWrap>
        <Table>
          <THead>
            <TR>
              <TH>Karyawan</TH>
              <TH className="text-right">Jam kerja</TH>
              <TH className="text-right">Rate/jam</TH>
              <TH className="text-right">Total</TH>
              <TH className="text-right">Aksi</TH>
            </TR>
          </THead>
          <TBody>
            {rows.map((r) => {
              const rate = Number(rates[r.employeeId] || 0);
              const total = r.jamKerja * rate;
              return (
                <TR key={r.employeeId}>
                  <TD>
                    <span className="font-medium text-ink">{r.name}</span>
                    {r.dual ? <Badge tone="info" className="ml-2">Dual</Badge> : null}
                  </TD>
                  <TD className="nums text-right text-ink-2">
                    {r.jamKerja}
                    {/* Kenapa jamnya masih 0 / kurang: tampilkan yang belum dihitung. */}
                    {r.jamMenunggu ? <span className="block text-[12px] text-warning">{r.jamMenunggu} jam menunggu atasan</span> : null}
                    {r.sesiTerbuka ? <span className="block text-[12px] text-warning">{r.sesiTerbuka} sesi belum absen pulang</span> : null}
                  </TD>
                  <TD className="text-right">
                    <Input
                      type="number"
                      value={rates[r.employeeId] ?? ""}
                      onChange={(e) => setRates((s) => ({ ...s, [r.employeeId]: e.target.value }))}
                      className="ml-auto h-9 w-32 text-right"
                      placeholder="0"
                    />
                  </TD>
                  <TD className="nums text-right font-semibold text-ink">{formatRupiah(total)}</TD>
                  <TD className="text-right">
                    <div className="flex items-center justify-end gap-1">
                      <FreelanceSessionsButton employeeId={r.employeeId} name={r.name} month={month} year={year} />
                      <Button variant="secondary" size="sm" loading={savingId === r.employeeId} onClick={() => save(r.employeeId)}>
                        Simpan
                      </Button>
                    </div>
                  </TD>
                </TR>
              );
            })}
          </TBody>
        </Table>
      </TableWrap>
    </Card>
  );
}
