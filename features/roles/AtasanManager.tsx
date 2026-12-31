"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Pencil, UsersRound } from "lucide-react";
import type { AtasanItem, DivisiCoverage } from "@/lib/atasan";
import { errorText } from "@/lib/client-error";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardHeader, CardTitle } from "@/components/ui/Card";
import { Dialog } from "@/components/ui/Dialog";
import { EmptyState } from "@/components/ui/Feedback";
import { PageHeader } from "@/components/ui/StatCard";
import { TableWrap, Table, THead, TH, TBody, TR, TD } from "@/components/ui/Table";

export function AtasanManager({
  atasan,
  coverage,
  divisiOptions,
}: {
  atasan: AtasanItem[];
  coverage: DivisiCoverage[];
  divisiOptions: string[];
}) {
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const [editing, setEditing] = useState<AtasanItem | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const uncovered = coverage.filter((c) => c.atasan.length === 0);

  function openEdit(item: AtasanItem) {
    setEditing(item);
    setSelected(item.extraDivisi);
    setError("");
  }

  async function save() {
    if (!editing) return;
    setSaving(true);
    setError("");
    try {
      const res = await fetch(`/api/admin/atasan/${editing.userId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ divisi: selected }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "Gagal menyimpan divisi atasan.");
      setEditing(null);
      startRefresh(() => router.refresh());
    } catch (e) {
      setError(errorText(e, "Gagal menyimpan divisi atasan."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Atasan per Divisi"
        description="Menentukan staf mana yang absensinya bisa dilihat dan disetujui tiap atasan. Urutan approval: SPV/PIC, lalu Manager atau Kepala Produksi, lalu CEO."
      />

      {uncovered.length > 0 ? (
        <div className="rounded-xl border border-warning/30 bg-warning-weak px-5 py-4 text-[13px] text-ink">
          <p className="font-medium">{uncovered.length} divisi belum punya atasan</p>
          <p className="mt-1 text-ink-2">
            Absensi stafnya tidak terlihat atasan mana pun, dan pengajuan mereka ditujukan ke CEO. Tambahkan divisinya ke salah satu atasan di bawah.
          </p>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {uncovered.map((c) => <Badge key={c.divisi} tone="warning">{c.divisi} · {c.jumlahStaf} staf</Badge>)}
          </div>
        </div>
      ) : null}

      <Card className="overflow-hidden p-0">
        <CardHeader><CardTitle>Daftar atasan</CardTitle></CardHeader>
        {atasan.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={<UsersRound className="h-5 w-5" />}
              title="Belum ada atasan"
              description="Isi jabatan SPV/PIC, Manager, atau Kepala Produksi di Data Karyawan, atau buat akun Supervisor di menu Role."
            />
          </div>
        ) : (
          <TableWrap className={refreshing ? "opacity-60" : undefined}>
            <Table>
              <THead>
                <TR>
                  <TH>Atasan</TH>
                  <TH>Cakupan bawaan</TH>
                  <TH>Divisi tambahan</TH>
                  <TH className="text-right">Staf</TH>
                  <TH className="text-right">Aksi</TH>
                </TR>
              </THead>
              <TBody>
                {atasan.map((a) => (
                  <TR key={a.userId}>
                    <TD>
                      <div className="font-medium text-ink">{a.name}</div>
                      <div className="text-[13px] text-ink-2">{a.jabatan}</div>
                    </TD>
                    <TD className="text-ink-2">{a.ownScope || "—"}</TD>
                    <TD>
                      {a.extraDivisi.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {a.extraDivisi.map((d) => <Badge key={d} tone="info">{d}</Badge>)}
                        </div>
                      ) : a.ownScope ? (
                        <span className="text-ink-2">—</span>
                      ) : (
                        <Badge tone="warning" dot>Belum diatur</Badge>
                      )}
                    </TD>
                    <TD className="nums text-right text-ink">{a.jumlahStaf}</TD>
                    <TD className="text-right">
                      <Button variant="secondary" size="sm" onClick={() => openEdit(a)}>
                        <Pencil className="h-3.5 w-3.5" /> Atur divisi
                      </Button>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </TableWrap>
        )}
      </Card>

      <Dialog
        open={!!editing}
        onClose={() => setEditing(null)}
        title={editing ? `Divisi tambahan · ${editing.name}` : ""}
        description={
          editing?.ownScope
            ? `Bawaan dari data karyawan: ${editing.ownScope}. Centang bila memegang divisi lain juga.`
            : "Akun portal SPV tidak punya data karyawan, jadi divisinya dipilih di sini."
        }
        size="md"
        footer={
          <>
            {error ? <span role="alert" className="mr-auto text-[13px] text-danger">{error}</span> : null}
            <Button variant="secondary" onClick={() => setEditing(null)}>Batal</Button>
            <Button onClick={save} loading={saving}>Simpan</Button>
          </>
        }
      >
        <div className="grid gap-x-4 gap-y-2.5 sm:grid-cols-2">
          {divisiOptions.map((d) => (
            <label key={d} className="flex items-center gap-2 text-sm text-ink">
              <input
                type="checkbox"
                checked={selected.includes(d)}
                onChange={(e) => setSelected((s) => (e.target.checked ? [...s, d] : s.filter((x) => x !== d)))}
                className="h-4 w-4 accent-[color:var(--primary)]"
              />
              {d}
            </label>
          ))}
        </div>
      </Dialog>
    </div>
  );
}
