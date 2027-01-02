"use client";

import { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import type {
  FreelanceCustomRow,
  FreelanceHarianRow,
  FreelanceJamRow,
  FreelancePengerjaanRow,
} from "@/lib/payroll-freelance";
import { formatRupiah } from "@/lib/format";
import { FreelanceSessionsButton } from "@/features/payroll/FreelanceSessionsButton";
import { sendFreelance, useFreelanceSave } from "@/features/payroll/use-freelance-save";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardHeader, CardTitle } from "@/components/ui/Card";
import { Dialog } from "@/components/ui/Dialog";
import { Input } from "@/components/ui/Input";
import { TableWrap, Table, THead, TH, TBody, TR, TD } from "@/components/ui/Table";

type SectionProps<Row> = {
  rows: Row[];
  month: number;
  year: number;
  canEdit: boolean; // hanya akun payroll yang boleh mengisi, admin lain melihat saja
};

const toText = (n: number) => (n ? String(n) : "");
const toNumber = (text: string) => Math.round(Number(text || 0)); // disimpan sebagai Rupiah / pcs bulat

function Section({
  title,
  total,
  error,
  children,
}: {
  title: string;
  total: number;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <Card className="overflow-hidden p-0">
      <CardHeader className="items-center">
        <CardTitle>{title}</CardTitle>
        <span className="nums text-sm font-semibold text-ink">{formatRupiah(total)}</span>
      </CardHeader>
      {error ? <p role="alert" className="px-5 pt-3 text-[13px] text-danger">{error}</p> : null}
      {children}
    </Card>
  );
}

function PayInput({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <Input
      type="number"
      min={0}
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="ml-auto h-9 w-32 text-right"
      placeholder="0"
    />
  );
}

// Jam atau hari yang belum dibayar, supaya terlihat kenapa angkanya masih 0 atau kurang.
function Unpaid({ items }: { items: [number, string][] }) {
  return items.map(([n, text]) =>
    n ? <span key={text} className="block text-[12px] text-warning">{n} {text}</span> : null,
  );
}

export function FreelanceJamSection({ rows, month, year, canEdit }: SectionProps<FreelanceJamRow>) {
  const [draft, setDraft] = useState<Record<number, string>>({});
  const { savingId, error, run } = useFreelanceSave();
  const rateText = (r: FreelanceJamRow) => draft[r.employeeId] ?? toText(r.ratePerJam);

  return (
    <Section title="Per Jam" error={error} total={rows.reduce((t, r) => t + r.jamKerja * toNumber(rateText(r)), 0)}>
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
              const rate = toNumber(rateText(r));
              return (
                <TR key={r.employeeId}>
                  <TD>
                    <span className="font-medium text-ink">{r.name}</span>
                    {r.dual ? <Badge tone="info" className="ml-2">Dual</Badge> : null}
                  </TD>
                  <TD className="nums text-right text-ink-2">
                    {r.jamKerja}
                    <Unpaid items={[[r.jamMenunggu, "jam menunggu atasan"], [r.sesiTerbuka, "sesi belum absen pulang"]]} />
                  </TD>
                  <TD className="nums text-right text-ink-2">
                    {canEdit ? (
                      <PayInput label={`Rate per jam ${r.name}`} value={rateText(r)} onChange={(v) => setDraft((d) => ({ ...d, [r.employeeId]: v }))} />
                    ) : formatRupiah(r.ratePerJam)}
                  </TD>
                  <TD className="nums text-right font-semibold text-ink">{formatRupiah(r.jamKerja * rate)}</TD>
                  <TD className="text-right">
                    <div className="flex items-center justify-end gap-1">
                      <FreelanceSessionsButton employeeId={r.employeeId} name={r.name} month={month} year={year} />
                      {canEdit ? (
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          loading={savingId === r.employeeId}
                          disabled={rate === r.ratePerJam}
                          onClick={() => run(r.employeeId, () => sendFreelance("POST", "jam", { karyawanId: r.employeeId, bulan: month, tahun: year, ratePerJam: rate }))}
                        >
                          Simpan
                        </Button>
                      ) : null}
                    </div>
                  </TD>
                </TR>
              );
            })}
          </TBody>
        </Table>
      </TableWrap>
    </Section>
  );
}

export function FreelanceHarianSection({ rows, month, year, canEdit }: SectionProps<FreelanceHarianRow>) {
  const [draft, setDraft] = useState<Record<number, string>>({});
  const { savingId, error, run } = useFreelanceSave();
  const priceText = (r: FreelanceHarianRow) => draft[r.employeeId] ?? toText(r.hargaPerHari);

  return (
    <Section title="Harian" error={error} total={rows.reduce((t, r) => t + r.hariMasuk * toNumber(priceText(r)), 0)}>
      <TableWrap>
        <Table>
          <THead>
            <TR>
              <TH>Karyawan</TH>
              <TH className="text-right">Hari masuk</TH>
              <TH className="text-right">Harga/hari</TH>
              <TH className="text-right">Total</TH>
              <TH className="text-right">Aksi</TH>
            </TR>
          </THead>
          <TBody>
            {rows.map((r) => {
              const price = toNumber(priceText(r));
              return (
                <TR key={r.employeeId}>
                  <TD className="font-medium text-ink">{r.name}</TD>
                  <TD className="nums text-right text-ink-2">
                    {r.hariMasuk}
                    <Unpaid items={[[r.hariMenunggu, "hari menunggu atasan"], [r.hariTerbuka, "hari belum absen pulang"]]} />
                  </TD>
                  <TD className="nums text-right text-ink-2">
                    {canEdit ? (
                      <PayInput label={`Harga per hari ${r.name}`} value={priceText(r)} onChange={(v) => setDraft((d) => ({ ...d, [r.employeeId]: v }))} />
                    ) : formatRupiah(r.hargaPerHari)}
                  </TD>
                  <TD className="nums text-right font-semibold text-ink">{formatRupiah(r.hariMasuk * price)}</TD>
                  <TD className="text-right">
                    <div className="flex items-center justify-end gap-1">
                      <FreelanceSessionsButton employeeId={r.employeeId} name={r.name} month={month} year={year} />
                      {canEdit ? (
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          loading={savingId === r.employeeId}
                          disabled={price === r.hargaPerHari}
                          onClick={() => run(r.employeeId, () => sendFreelance("POST", "harian", { karyawanId: r.employeeId, bulan: month, tahun: year, hargaPerHari: price }))}
                        >
                          Simpan
                        </Button>
                      ) : null}
                    </div>
                  </TD>
                </TR>
              );
            })}
          </TBody>
        </Table>
      </TableWrap>
    </Section>
  );
}

type PcsDraft = { harga?: string; pcs?: string };

export function FreelancePengerjaanSection({ rows, month, year, canEdit }: SectionProps<FreelancePengerjaanRow>) {
  const [draft, setDraft] = useState<Record<number, PcsDraft>>({});
  const { savingId, error, run } = useFreelanceSave();
  const textOf = (r: FreelancePengerjaanRow) => ({
    harga: draft[r.employeeId]?.harga ?? toText(r.hargaPerPcs),
    pcs: draft[r.employeeId]?.pcs ?? toText(r.jumlahPcs),
  });
  const set = (id: number, change: PcsDraft) => setDraft((d) => ({ ...d, [id]: { ...d[id], ...change } }));
  const totalOf = (r: FreelancePengerjaanRow) => toNumber(textOf(r).harga) * toNumber(textOf(r).pcs);

  return (
    <Section title="Per Pengerjaan" error={error} total={rows.reduce((t, r) => t + totalOf(r), 0)}>
      <TableWrap>
        <Table>
          <THead>
            <TR>
              <TH>Karyawan</TH>
              <TH className="text-right">Harga/pcs</TH>
              <TH className="text-right">Jumlah pcs</TH>
              <TH className="text-right">Total</TH>
              {canEdit ? <TH className="text-right">Aksi</TH> : null}
            </TR>
          </THead>
          <TBody>
            {rows.map((r) => {
              const text = textOf(r);
              const harga = toNumber(text.harga);
              const pcs = toNumber(text.pcs);
              return (
                <TR key={r.employeeId}>
                  <TD className="font-medium text-ink">{r.name}</TD>
                  <TD className="nums text-right text-ink-2">
                    {canEdit ? <PayInput label={`Harga per pcs ${r.name}`} value={text.harga} onChange={(v) => set(r.employeeId, { harga: v })} /> : formatRupiah(r.hargaPerPcs)}
                  </TD>
                  <TD className="nums text-right text-ink-2">
                    {canEdit ? <PayInput label={`Jumlah pcs ${r.name}`} value={text.pcs} onChange={(v) => set(r.employeeId, { pcs: v })} /> : r.jumlahPcs}
                  </TD>
                  <TD className="nums text-right font-semibold text-ink">{formatRupiah(harga * pcs)}</TD>
                  {canEdit ? (
                    <TD className="text-right">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        loading={savingId === r.employeeId}
                        disabled={harga === r.hargaPerPcs && pcs === r.jumlahPcs}
                        onClick={() => run(r.employeeId, () => sendFreelance("POST", "pengerjaan", { karyawanId: r.employeeId, bulan: month, tahun: year, hargaPerPcs: harga, jumlahPcs: pcs }))}
                      >
                        Simpan
                      </Button>
                    </TD>
                  ) : null}
                </TR>
              );
            })}
          </TBody>
        </Table>
      </TableWrap>
    </Section>
  );
}

// Custom: satu karyawan punya beberapa jenis pekerjaan, masing-masing dengan harga dan jumlahnya.
export function FreelanceCustomSection({ rows, month, year, canEdit }: SectionProps<FreelanceCustomRow>) {
  const [openId, setOpenId] = useState<number | null>(null);
  const [draft, setDraft] = useState<Record<number, PcsDraft>>({});
  const [newItem, setNewItem] = useState("");
  const { savingId, error, setError, run } = useFreelanceSave();
  const row = rows.find((r) => r.employeeId === openId) ?? null;
  const busy = savingId !== null;

  const items = (row?.items ?? []).map((it) => {
    const harga = draft[it.itemId]?.harga ?? toText(it.hargaPerPcs);
    const pcs = draft[it.itemId]?.pcs ?? toText(it.jumlahPcs);
    return { ...it, hargaText: harga, pcsText: pcs, harga: toNumber(harga), pcs: toNumber(pcs) };
  });
  const changed = items.filter((it) => it.harga !== it.hargaPerPcs || it.pcs !== it.jumlahPcs);
  const set = (id: number, change: PcsDraft) => setDraft((d) => ({ ...d, [id]: { ...d[id], ...change } }));

  function open(employeeId: number) {
    setDraft({});
    setNewItem("");
    setError("");
    setOpenId(employeeId);
  }

  async function addItem() {
    const namaJenis = newItem.trim();
    if (!row || !namaJenis) return;
    if (await run(row.employeeId, () => sendFreelance("POST", "custom-items", { karyawanId: row.employeeId, namaJenis }))) {
      setNewItem("");
    }
  }

  async function removeItem(itemId: number, name: string) {
    if (!row) return;
    // Jenis dipakai bersama semua bulan, jadi menghapusnya ikut menghilangkan angka bulan lain.
    if (!window.confirm(`Hapus jenis "${name}" milik ${row.name}?\n\nHarga dan jumlahnya di SEMUA bulan ikut hilang dari payroll. Kalau bulan ini tidak dikerjakan, cukup kosongkan jumlahnya.`)) return;
    await run(row.employeeId, () => sendFreelance("DELETE", `custom-items?id=${itemId}`));
  }

  async function saveAll() {
    if (!row) return;
    const ok = await run(row.employeeId, async () => {
      for (const it of changed) {
        await sendFreelance("POST", "custom-pengerjaan", { karyawanId: row.employeeId, itemId: it.itemId, bulan: month, tahun: year, hargaPerPcs: it.harga, jumlahPcs: it.pcs });
      }
    });
    if (ok) setOpenId(null);
  }

  return (
    <Section title="Custom Pengerjaan" total={rows.reduce((t, r) => t + r.grandTotal, 0)}>
      <div className="divide-y divide-line">
        {rows.map((r) => (
          <div key={r.employeeId} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-5 py-3">
            <div className="min-w-0 flex-1">
              <div className="font-medium text-ink">{r.name}</div>
              <div className="mt-1 flex flex-wrap gap-1">
                {r.items.length === 0 ? <span className="text-[13px] text-ink-2">Belum ada jenis pekerjaan</span> : null}
                {r.items.map((it) => (
                  <Badge key={it.itemId} tone="neutral">{it.namaJenis}: {it.jumlahPcs}×{formatRupiah(it.hargaPerPcs)}</Badge>
                ))}
              </div>
            </div>
            <div className="flex items-center gap-3">
              <span className="nums font-semibold text-ink">{formatRupiah(r.grandTotal)}</span>
              {canEdit ? (
                <Button type="button" variant="secondary" size="sm" onClick={() => open(r.employeeId)}>
                  <Pencil className="h-3.5 w-3.5" /> Isi
                </Button>
              ) : null}
            </div>
          </div>
        ))}
      </div>

      <Dialog
        open={!!row}
        onClose={() => setOpenId(null)}
        title={row ? `Custom pengerjaan · ${row.name}` : ""}
        description="Isi harga dan jumlah tiap jenis pekerjaan untuk periode ini."
        size="lg"
        footer={
          <>
            {error ? <span role="alert" className="mr-auto text-[13px] text-danger">{error}</span> : null}
            <Button type="button" variant="secondary" onClick={() => setOpenId(null)}>Tutup</Button>
            <Button type="button" onClick={saveAll} loading={busy} disabled={changed.length === 0}>Simpan</Button>
          </>
        }
      >
        {items.length > 0 ? (
          <TableWrap>
            <Table>
              <THead>
                <TR>
                  <TH>Jenis</TH>
                  <TH className="text-right">Harga/pcs</TH>
                  <TH className="text-right">Jumlah pcs</TH>
                  <TH className="text-right">Total</TH>
                  <TH><span className="sr-only">Hapus</span></TH>
                </TR>
              </THead>
              <TBody>
                {items.map((it) => (
                  <TR key={it.itemId}>
                    <TD className="font-medium text-ink">{it.namaJenis}</TD>
                    <TD><PayInput label={`Harga per pcs ${it.namaJenis}`} value={it.hargaText} onChange={(v) => set(it.itemId, { harga: v })} /></TD>
                    <TD><PayInput label={`Jumlah pcs ${it.namaJenis}`} value={it.pcsText} onChange={(v) => set(it.itemId, { pcs: v })} /></TD>
                    <TD className="nums text-right font-semibold text-ink">{formatRupiah(it.harga * it.pcs)}</TD>
                    <TD className="text-right">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => removeItem(it.itemId, it.namaJenis)}
                        aria-label={`Hapus jenis ${it.namaJenis}`}
                        className="rounded-md p-1.5 text-ink-2 hover:bg-danger-weak hover:text-danger disabled:opacity-50"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </TableWrap>
        ) : (
          <p className="text-sm text-ink-2">Belum ada jenis pekerjaan. Tambahkan dulu di bawah, misalnya STANDAR.</p>
        )}
        <form
          className="mt-4 flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void addItem();
          }}
        >
          <Input
            value={newItem}
            onChange={(e) => setNewItem(e.target.value)}
            maxLength={100}
            aria-label="Nama jenis baru"
            placeholder="Nama jenis baru"
            className="w-auto flex-1"
          />
          <Button type="submit" variant="secondary" disabled={busy || !newItem.trim()}>
            <Plus className="h-4 w-4" /> Tambah jenis
          </Button>
        </form>
      </Dialog>
    </Section>
  );
}
