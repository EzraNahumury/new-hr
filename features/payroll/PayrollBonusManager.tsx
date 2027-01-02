"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Coins, Pencil, Plus, Trash2 } from "lucide-react";
import type { PayrollBonusEmployeeOption, PayrollBonusSheet, PayrollBonusSheetRow } from "@/lib/payroll-bonus";
import { errorText } from "@/lib/client-error";
import { formatRupiah } from "@/lib/format";
import type { PayrollAccess } from "@/lib/payroll-access";
import { PayrollAccessNote } from "@/features/payroll/PayrollAccessNote";
import { PayrollPeriodNav } from "@/features/payroll/PayrollPeriodNav";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Dialog } from "@/components/ui/Dialog";
import { EmptyState } from "@/components/ui/Feedback";
import { Field, Input, Select, Textarea } from "@/components/ui/Input";
import { PageHeader, StatCard } from "@/components/ui/StatCard";
import { TableWrap, Table, THead, TH, TBody, TR, TD } from "@/components/ui/Table";

type FormState = { row: PayrollBonusSheetRow | null; employeeId: string; amount: string; note: string }; // row null = tambah

export function PayrollBonusManager({
  sheet,
  employeeOptions,
  periodOptions,
  access,
}: {
  sheet: PayrollBonusSheet;
  employeeOptions: PayrollBonusEmployeeOption[];
  periodOptions: { month: number; year: number; label: string }[];
  access: PayrollAccess;
}) {
  const { canEdit } = access;
  const router = useRouter();
  const [form, setForm] = useState<FormState | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const listed = new Set(sheet.rows.map((r) => r.employeeId));
  const available = employeeOptions.filter((e) => !listed.has(e.employeeId));

  function open(row: PayrollBonusSheetRow | null) {
    setErr("");
    setForm({
      row,
      employeeId: row ? String(row.employeeId) : "",
      amount: row?.amount ? String(row.amount) : "",
      note: row?.note ?? "",
    });
  }

  async function send(url: string, init: RequestInit, onDone: () => void) {
    setBusy(true);
    setErr("");
    try {
      const res = await fetch(url, init);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "Gagal menyimpan.");
      onDone();
      router.refresh();
    } catch (e) {
      setErr(errorText(e, "Gagal menyimpan."));
    } finally {
      setBusy(false);
    }
  }

  function save() {
    if (!form) return;
    if (!form.employeeId) return setErr("Pilih karyawannya dulu.");
    void send(
      "/api/admin/payroll-bonus",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          month: sheet.periodMonth,
          year: sheet.periodYear,
          employeeId: Number(form.employeeId),
          amount: Number(form.amount || 0),
          note: form.note || null,
        }),
      },
      () => setForm(null),
    );
  }

  function remove(row: PayrollBonusSheetRow) {
    if (!window.confirm(`Hapus bonus ${row.name} periode ${sheet.periodLabel}?`)) return;
    void send(`/api/admin/payroll-bonus/${row.id}`, { method: "DELETE" }, () => {});
  }

  const addButton =
    canEdit && available.length > 0 ? (
      <Button type="button" onClick={() => open(null)}><Plus className="h-4 w-4" /> Tambah Bonus</Button>
    ) : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Payroll Bonus"
        description={`Periode ${sheet.periodLabel}. Bonus manual per karyawan (terpisah dari payroll utama & finance).`}
        actions={
          <>
            <PayrollPeriodNav periodOptions={periodOptions} month={sheet.periodMonth} year={sheet.periodYear} basePath="/admin/payroll-bonus" />
            {addButton}
          </>
        }
      />
      <PayrollAccessNote access={access} />

      <div className="grid gap-4 sm:grid-cols-2">
        <StatCard label="Total bonus periode" value={<span className="text-2xl">{formatRupiah(sheet.totalAmount)}</span>} tone="brand" icon={<Coins className="h-5 w-5" />} />
        <StatCard label="Karyawan" value={sheet.rows.length} icon={<Coins className="h-5 w-5" />} />
      </div>

      {err && !form ? <p role="alert" className="rounded-lg border border-danger/30 bg-danger-weak px-4 py-3 text-[13px] text-danger">{err}</p> : null}

      <Card>
        {sheet.rows.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={<Coins className="h-5 w-5" />}
              title="Belum ada bonus pada periode ini"
              description={canEdit ? "Klik Tambah Bonus, pilih karyawannya, lalu isi nominalnya." : undefined}
              action={addButton}
            />
          </div>
        ) : (
          <TableWrap>
            <Table>
              <THead>
                <TR>
                  <TH>#</TH><TH>Karyawan</TH><TH>Tipe bonus</TH><TH className="text-right">Nominal</TH><TH>Catatan</TH>
                  {canEdit ? <TH className="text-right">Aksi</TH> : null}
                </TR>
              </THead>
              <TBody>
                {sheet.rows.map((r) => (
                  <TR key={r.employeeId}>
                    <TD className="text-ink-2">{r.number}</TD>
                    <TD><div className="font-medium text-ink">{r.name}</div><div className="text-[13px] text-ink-2">{r.role}</div></TD>
                    <TD><Badge tone="neutral">{r.bonusTypeLabel}</Badge></TD>
                    <TD className="nums text-right font-medium text-ink">{formatRupiah(r.amount)}</TD>
                    <TD className="text-ink-2">{r.note || "—"}</TD>
                    {canEdit ? (
                      <TD className="whitespace-nowrap text-right">
                        <button type="button" onClick={() => open(r)} aria-label={`Edit bonus ${r.name}`} title="Edit bonus" className="rounded-md p-1.5 text-ink-2 hover:bg-surface-2 hover:text-ink"><Pencil className="h-4 w-4" /></button>
                        <button type="button" onClick={() => remove(r)} disabled={busy} aria-label={`Hapus bonus ${r.name}`} title="Hapus bonus" className="rounded-md p-1.5 text-ink-2 hover:bg-danger-weak hover:text-danger disabled:opacity-50"><Trash2 className="h-4 w-4" /></button>
                      </TD>
                    ) : null}
                  </TR>
                ))}
              </TBody>
            </Table>
          </TableWrap>
        )}
      </Card>

      <Dialog
        open={!!form}
        onClose={() => setForm(null)}
        title={form?.row ? `Bonus · ${form.row.name}` : "Tambah bonus"}
        size="sm"
        footer={
          <>
            {err ? <span role="alert" className="mr-auto text-[13px] text-danger">{err}</span> : null}
            <Button type="button" variant="secondary" onClick={() => setForm(null)}>Batal</Button>
            <Button type="button" loading={busy} onClick={save}>Simpan</Button>
          </>
        }
      >
        {form ? (
          <div className="space-y-4">
            {form.row ? null : (
              <Field label="Karyawan" htmlFor="bonus-karyawan" required>
                <Select id="bonus-karyawan" value={form.employeeId} onChange={(e) => setForm({ ...form, employeeId: e.target.value })}>
                  <option value="">Pilih karyawan</option>
                  {available.map((e) => <option key={e.employeeId} value={e.employeeId}>{e.name} ({e.role})</option>)}
                </Select>
              </Field>
            )}
            <Field label="Nominal bonus (Rp)" htmlFor="bonus-nominal" hint={Number(form.amount) > 0 ? formatRupiah(form.amount) : undefined}>
              <Input id="bonus-nominal" type="number" min={0} value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
            </Field>
            <Field label="Catatan" htmlFor="bonus-catatan"><Textarea id="bonus-catatan" maxLength={255} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></Field>
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}
