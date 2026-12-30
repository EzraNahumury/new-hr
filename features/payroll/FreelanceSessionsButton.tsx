"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus } from "lucide-react";
import type { FreelanceSession, RegularDay } from "@/lib/attendance-freelance";
import type { ApproverOption } from "@/lib/approvers";
import { errorText } from "@/lib/client-error";
import { formatDate, formatMinutes } from "@/lib/format";
import { ApproverSelect, defaultApprover } from "@/features/approvals/ApproverSelect";
import { FreelanceSessionStatus } from "@/features/attendance/FreelanceSessionStatus";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { EmptyState, Skeleton } from "@/components/ui/Feedback";
import { Field, Input, Textarea } from "@/components/ui/Input";
import { TableWrap, Table, THead, TH, TBody, TR, TD } from "@/components/ui/Table";

const keyOf = (s: FreelanceSession) => `${s.source}-${s.id}`;
type Detail = {
  sessions: FreelanceSession[];
  tambah: { regular: RegularDay[]; approvers: ApproverOption[] } | null; // null = bukan karyawan dual
  mulai: string;
  akhir: string;
};
const EMPTY_FORM = { tanggal: "", masuk: "", pulang: "", pekerjaan: "", atasan: "" };
const timeInput = "nums h-9 w-[104px] rounded-md border border-line bg-surface px-2 text-sm text-ink focus:border-primary";

// Tombol "Detail" di Payroll Freelance: jam masuk/pulang per sesi beserta pekerjaannya, dan koreksi
// jam bila karyawan lupa absen pulang, atau pencatatan sesi yang tidak terekam. Persetujuan tetap di atasan, admin hanya membetulkan jam.
export function FreelanceSessionsButton({
  employeeId,
  name,
  month,
  year,
}: {
  employeeId: number;
  name: string;
  month: number;
  year: number;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [form, setForm] = useState<typeof EMPTY_FORM | null>(null);
  const sessions = detail?.sessions ?? null;
  const [error, setError] = useState("");
  const [edit, setEdit] = useState<{ key: string; masuk: string; pulang: string } | null>(null);
  const [saving, setSaving] = useState(false);

  async function load() {
    try {
      const res = await fetch(
        `/api/admin/freelance/jam?karyawanId=${employeeId}&bulan=${month}&tahun=${year}`,
        { cache: "no-store" },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "Gagal memuat sesi freelance.");
      setDetail(data);
    } catch (e) {
      setError(errorText(e, "Gagal memuat sesi freelance."));
    }
  }

  function openDialog() {
    setOpen(true);
    setDetail(null);
    setForm(null);
    setEdit(null);
    setError("");
    void load();
  }

  async function save(session: FreelanceSession) {
    if (!edit) return;
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/admin/freelance/jam", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          source: session.source,
          sessionId: session.id,
          jamMasuk: edit.masuk,
          jamPulang: edit.pulang || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "Gagal menyimpan jam.");
      setEdit(null);
      await load();
      router.refresh();
    } catch (e) {
      setError(errorText(e, "Gagal menyimpan jam."));
    } finally {
      setSaving(false);
    }
  }

  async function add(event: React.FormEvent) {
    event.preventDefault();
    if (!form) return;
    setSaving(true);
    setError("");
    try {
      const send = async (izinkanBentrokReguler: boolean) => {
        const res = await fetch("/api/admin/freelance/sesi", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            karyawanId: employeeId,
            tanggal: form.tanggal,
            jamMasuk: form.masuk,
            jamPulang: form.pulang,
            pekerjaan: form.pekerjaan,
            assignedApproverUserId: form.atasan,
            izinkanBentrokReguler,
          }),
        });
        return { ok: res.ok, data: await res.json().catch(() => ({})) };
      };
      let result = await send(false);
      if (!result.ok && result.data.bentrokReguler) {
        if (!window.confirm(`${result.data.message}\n\nTetap tambahkan sesi freelance ini?`)) return;
        result = await send(true);
      }
      if (!result.ok) throw new Error(result.data.message || "Gagal menambah sesi freelance.");
      setForm(null);
      await load();
      router.refresh();
    } catch (e) {
      setError(errorText(e, "Gagal menambah sesi freelance."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Button variant="ghost" size="sm" onClick={openDialog}>Detail</Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={`Sesi freelance · ${name}`}
        description={`Periode ${month}/${year}. Jam dibayar setelah disetujui atasan.`}
        size="xl"
      >
        {error ? (
          <p role="alert" className="mb-3 rounded-lg border border-danger/30 bg-danger-weak px-4 py-3 text-[13px] text-danger">{error}</p>
        ) : null}
        {detail?.tambah ? (
          form ? (
            <form onSubmit={add} className="mb-4 rounded-lg border border-line p-4">
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Tanggal" required htmlFor="sesi-tanggal">
                  <Input id="sesi-tanggal" type="date" required min={detail.mulai} max={detail.akhir} value={form.tanggal} onChange={(e) => setForm({ ...form, tanggal: e.target.value })} />
                </Field>
                <Field label="Jam masuk" required htmlFor="sesi-masuk">
                  <Input id="sesi-masuk" type="time" required value={form.masuk} onChange={(e) => setForm({ ...form, masuk: e.target.value })} />
                </Field>
                <Field label="Jam pulang" required htmlFor="sesi-pulang">
                  <Input id="sesi-pulang" type="time" required value={form.pulang} onChange={(e) => setForm({ ...form, pulang: e.target.value })} />
                </Field>
              </div>
              <Field label="Pekerjaan" required htmlFor="sesi-pekerjaan" className="mt-3">
                <Textarea id="sesi-pekerjaan" required maxLength={500} value={form.pekerjaan} onChange={(e) => setForm({ ...form, pekerjaan: e.target.value })} />
              </Field>
              <Field label="Atasan yang menyetujui" required htmlFor="sesi-atasan" className="mt-3">
                <ApproverSelect id="sesi-atasan" directLabel="Atasan divisinya" options={detail.tambah.approvers} value={form.atasan} onChange={(atasan) => setForm({ ...form, atasan })} />
              </Field>
              {detail.tambah.regular.length > 0 ? (
                <div className="mt-3 text-[13px] text-ink-2">
                  <p>Absen reguler di periode ini:</p>
                  <ul className="nums mt-1 flex flex-wrap gap-x-4 gap-y-1">
                    {detail.tambah.regular.map((r) => (
                      <li key={r.tanggal}>{formatDate(r.tanggal)}, {r.jamMasuk} s/d {r.jamPulang ?? "belum pulang"}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              <div className="mt-4 flex justify-end gap-2">
                <Button type="button" size="sm" variant="secondary" onClick={() => setForm(null)} disabled={saving}>Batal</Button>
                <Button size="sm" type="submit" loading={saving}>Kirim ke atasan</Button>
              </div>
            </form>
          ) : (
            <div className="mb-3 flex justify-end">
              <Button size="sm" variant="secondary" onClick={() => { setForm({ ...EMPTY_FORM, atasan: defaultApprover(detail.tambah?.approvers ?? []) }); setEdit(null); setError(""); }}>
                <Plus className="h-3.5 w-3.5" /> Tambah sesi
              </Button>
            </div>
          )
        ) : null}
        {sessions === null ? (
          error ? null : (
            <div className="space-y-2" aria-label="Memuat">
              <Skeleton className="h-10" />
              <Skeleton className="h-10" />
              <Skeleton className="h-10" />
            </div>
          )
        ) : sessions.length === 0 ? (
          <EmptyState
            title="Belum ada sesi freelance"
            description="Di periode ini belum ada absen masuk sebagai Freelance. Kalau orangnya sudah kerja, kemungkinan ia absen sebagai Reguler; catat lewat Tambah sesi."
          />
        ) : (
          <>
            <TableWrap>
              <Table>
                <THead>
                  <TR>
                    <TH>Tanggal</TH>
                    <TH>Masuk</TH>
                    <TH>Pulang</TH>
                    <TH>Durasi</TH>
                    <TH>Pekerjaan</TH>
                    <TH>Status</TH>
                    <TH className="text-right">Aksi</TH>
                  </TR>
                </THead>
                <TBody>
                  {sessions.map((s) => {
                    const key = keyOf(s);
                    const editing = edit?.key === key;
                    return (
                      <TR key={key}>
                        <TD className="whitespace-nowrap">{formatDate(s.tanggal)}</TD>
                        <TD className="nums">
                          {editing ? (
                            <input type="time" aria-label="Jam masuk" value={edit.masuk} onChange={(e) => setEdit({ ...edit, masuk: e.target.value })} className={timeInput} />
                          ) : (
                            s.jamMasuk ?? "—"
                          )}
                        </TD>
                        <TD className="nums">
                          {editing ? (
                            <input type="time" aria-label="Jam pulang" value={edit.pulang} onChange={(e) => setEdit({ ...edit, pulang: e.target.value })} className={timeInput} />
                          ) : (
                            <>
                              {s.jamPulang ?? "—"}
                              {s.pulangBesok ? <span className="block text-[12px] text-ink-2">hari berikutnya</span> : null}
                            </>
                          )}
                        </TD>
                        <TD className="whitespace-nowrap">{s.totalMenit === null ? "—" : formatMinutes(s.totalMenit)}</TD>
                        <TD className="max-w-[260px]">
                          <span className="whitespace-pre-wrap break-words">{s.pekerjaan || <span className="text-ink-2">Belum diisi</span>}</span>
                        </TD>
                        <TD>
                          <FreelanceSessionStatus session={s} />
                          {s.diputuskanOleh || s.atasanTujuan ? (
                            <span className="mt-1 block text-[12px] text-ink-2">{s.diputuskanOleh || s.atasanTujuan}</span>
                          ) : null}
                          {s.dikoreksiAdmin ? <Badge tone="info" className="mt-1">Jam diisi admin</Badge> : null}
                        </TD>
                        <TD>
                          <div className="flex justify-end gap-1">
                            {editing ? (
                              <>
                                <Button size="sm" variant="secondary" onClick={() => setEdit(null)} disabled={saving}>Batal</Button>
                                <Button size="sm" onClick={() => save(s)} loading={saving}>Simpan</Button>
                              </>
                            ) : (
                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={saving}
                                onClick={() => { setEdit({ key, masuk: s.jamMasuk ?? "", pulang: s.jamPulang ?? "" }); setError(""); }}
                              >
                                <Pencil className="h-3.5 w-3.5" /> Koreksi
                              </Button>
                            )}
                          </div>
                        </TD>
                      </TR>
                    );
                  })}
                </TBody>
              </Table>
            </TableWrap>
            <p className="mt-3 text-[13px] text-ink-2">
              Jam pulang yang lebih kecil dari jam masuk dihitung pulang keesokan harinya. Sesi yang tadinya belum ditutup akan masuk ke antrean atasan setelah jam pulangnya diisi.
            </p>
          </>
        )}
      </Dialog>
    </>
  );
}
