"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronRight, Pencil, Search, UsersRound } from "lucide-react";
import type { AtasanItem, AtasanOverview, ChainGroup, TeamMember } from "@/lib/atasan";
import { errorText } from "@/lib/client-error";
import type { DivisiAssignment } from "@/lib/team-scope";
import { chainLabel, groupByChain, NO_UNIT, unitName } from "@/lib/unit-chain";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardHeader, CardTitle } from "@/components/ui/Card";
import { Dialog } from "@/components/ui/Dialog";
import { EmptyState } from "@/components/ui/Feedback";
import { Input } from "@/components/ui/Input";
import { PageHeader } from "@/components/ui/StatCard";
import { TableWrap, Table, THead, TH, TBody, TR, TD } from "@/components/ui/Table";

const ALL_UNITS = "*"; // sama dengan ALL_UNITS di lib/team-scope.ts (modul itu khusus server)

type View = "unit" | "atasan";

const assignmentLabel = (a: DivisiAssignment) =>
  a.unit === ALL_UNITS ? `${a.divisi} · semua unit` : `${a.divisi} · ${a.unit}`;

// Urutan persetujuan untuk satu kelompok staf: SPV/PIC, lalu Manager / Kepala Produksi, lalu CEO.
function ApprovalChain({ group }: { group: ChainGroup }) {
  const steps = [group.spv, group.manager].filter((names) => names.length > 0);
  if (steps.length === 0) return <Badge tone="warning" dot>Belum ada atasan, langsung ke CEO</Badge>;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1 gap-y-0.5">
      {[...steps, ["CEO"]].map((names, i) => (
        <span key={i} className="inline-flex items-center gap-1">
          {i > 0 ? <ChevronRight className="h-3.5 w-3.5 flex-none text-muted" aria-label="lalu" /> : null}
          <span className={i === steps.length ? "text-ink-2" : "text-ink"}>{names.join(" / ")}</span>
        </span>
      ))}
    </span>
  );
}

export function AtasanManager({ atasan, members, groups, divisiOptions }: AtasanOverview) {
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const [view, setView] = useState<View>("unit");
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<AtasanItem | null>(null);
  const [selected, setSelected] = useState<DivisiAssignment[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const memberById = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);
  const membersOf = (ids: number[]) =>
    ids.map((id) => memberById.get(id)).filter((m): m is TeamMember => !!m);

  const uncovered = groups.filter(
    (g) => g.spv.length === 0 && g.manager.length === 0 && g.memberIds.length > 0,
  );

  const s = q.trim().toLowerCase();
  const hit = (...values: (string | null)[]) => values.some((v) => (v ?? "").toLowerCase().includes(s));
  const shownGroups = !s
    ? groups
    : groups.filter(
        (g) =>
          hit(g.unit, g.departemen, g.divisi, ...g.spv, ...g.manager) ||
          membersOf(g.memberIds).some((m) => hit(m.name)),
      );
  const shownAtasan = !s
    ? atasan
    : atasan.filter(
        (a) =>
          hit(a.name, a.jabatan, a.unit, a.own?.label ?? null, ...a.extra.map((e) => e.divisi)) ||
          membersOf(a.memberIds).some((m) => hit(m.name)),
      );
  const unitTotals = new Map<string, number>();
  for (const m of members) unitTotals.set(unitName(m), (unitTotals.get(unitName(m)) ?? 0) + 1);
  const units = [...new Set(shownGroups.map((g) => unitName(g)))];

  function openEdit(item: AtasanItem) {
    setEditing(item);
    // Divisi yang sudah tidak ada di mana pun tidak bisa dicentang lagi, jadi tidak ikut disimpan ulang.
    setSelected(item.extra.filter((e) => divisiOptions.some((o) => o.divisi === e.divisi)));
    setError("");
  }

  const unitsOf = (divisi: string) => selected.filter((a) => a.divisi === divisi).map((a) => a.unit);
  function setUnits(divisi: string, next: string[]) {
    setSelected((prev) => [
      ...prev.filter((a) => a.divisi !== divisi),
      ...next.map((unit) => ({ divisi, unit })),
    ]);
  }
  function toggleUnit(divisi: string, unit: string) {
    if (unit === ALL_UNITS) return setUnits(divisi, [ALL_UNITS]);
    const current = unitsOf(divisi).filter((u) => u !== ALL_UNITS);
    const next = current.includes(unit) ? current.filter((u) => u !== unit) : [...current, unit];
    setUnits(divisi, next.length > 0 ? next : [ALL_UNITS]);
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

  const tabs: { key: View; label: string }[] = [
    { key: "unit", label: "Per unit" },
    { key: "atasan", label: "Per atasan" },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Atasan per Divisi"
        description="Runtutan Unit › Departemen › Divisi › staf, dan siapa yang menyetujui pengajuan mereka. Unit, departemen, dan divisi staf diambil dari Data Karyawan."
      />

      {uncovered.length > 0 ? (
        <div className="rounded-xl border border-warning/30 bg-warning-weak px-5 py-4 text-[13px] text-ink">
          <p className="font-medium">{uncovered.length} divisi belum punya atasan</p>
          <p className="mt-1 text-ink-2">
            Absensi stafnya tidak terlihat atasan mana pun, dan pengajuan mereka ditujukan ke CEO. Buka Per atasan, lalu tambahkan divisinya ke salah satu atasan.
          </p>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {uncovered.map((g) => <Badge key={g.key} tone="warning">{chainLabel(g)} · {g.memberIds.length} staf</Badge>)}
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex gap-1 rounded-lg border border-line bg-surface p-1">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              aria-pressed={view === t.key}
              onClick={() => setView(t.key)}
              className={
                "rounded-md px-3 py-1.5 text-sm font-medium transition-colors " +
                (view === t.key ? "bg-primary-weak text-primary" : "text-ink-2 hover:bg-surface-2 hover:text-ink")
              }
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="relative w-full sm:ml-auto sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-2" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari staf / atasan / divisi / unit…" className="pl-9" />
        </div>
      </div>

      {view === "unit" ? (
        units.length === 0 ? (
          <EmptyState icon={<UsersRound className="h-5 w-5" />} title="Tidak ada data" description={s ? `Tidak ada yang cocok dengan "${q.trim()}".` : "Belum ada karyawan aktif."} />
        ) : (
          units.map((unit) => (
            <Card key={unit} className={"overflow-hidden p-0" + (refreshing ? " opacity-60" : "")}>
              <CardHeader className="items-center">
                <CardTitle>{unit === NO_UNIT ? NO_UNIT : `Unit ${unit}`}</CardTitle>
                <span className="text-[13px] text-ink-2">{unitTotals.get(unit) ?? 0} karyawan</span>
              </CardHeader>
              {unit === NO_UNIT ? (
                <p className="border-b border-line bg-warning-weak px-5 py-2.5 text-[13px] text-ink">
                  Unitnya belum diisi. Lengkapi di Data Karyawan supaya runtutannya benar.
                </p>
              ) : null}
              <TableWrap>
                <Table>
                  <THead>
                    <TR><TH>Departemen</TH><TH>Divisi</TH><TH>Staf</TH><TH>Penyetuju</TH></TR>
                  </THead>
                  <TBody>
                    {shownGroups.filter((g) => unitName(g) === unit).map((g) => (
                      <TR key={g.key}>
                        <TD className="align-top text-ink-2">{g.departemen || "Belum diisi"}</TD>
                        <TD className="align-top font-medium text-ink">{g.divisi || "Belum diisi"}</TD>
                        <TD className="min-w-[220px] align-top text-ink-2">
                          {g.memberIds.length > 0 ? (
                            <>
                              <span className="mr-1.5 font-medium text-ink">{g.memberIds.length}</span>
                              {membersOf(g.memberIds).map((m) => m.name).join(", ")}
                            </>
                          ) : "—"}
                        </TD>
                        <TD className="min-w-[200px] align-top"><ApprovalChain group={g} /></TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              </TableWrap>
            </Card>
          ))
        )
      ) : (
        <Card className="overflow-hidden p-0">
          <CardHeader><CardTitle>Daftar atasan</CardTitle></CardHeader>
          {shownAtasan.length === 0 ? (
            <div className="p-5">
              <EmptyState
                icon={<UsersRound className="h-5 w-5" />}
                title={s ? "Tidak ada data" : "Belum ada atasan"}
                description={s ? `Tidak ada yang cocok dengan "${q.trim()}".` : "Isi jabatan SPV/PIC, Manager, atau Kepala Produksi di Data Karyawan, atau buat akun Supervisor di menu Role."}
              />
            </div>
          ) : (
            <TableWrap className={refreshing ? "opacity-60" : undefined}>
              <Table>
                <THead>
                  <TR>
                    <TH>Atasan</TH>
                    <TH>Memegang</TH>
                    <TH>Staf bawahan</TH>
                    <TH className="text-right">Aksi</TH>
                  </TR>
                </THead>
                <TBody>
                  {shownAtasan.map((a) => {
                    const staf = membersOf(a.memberIds);
                    return (
                      <TR key={a.userId}>
                        <TD className="align-top">
                          <div className="font-medium text-ink">{a.name}</div>
                          <div className="text-[13px] text-ink-2">{[a.jabatan, a.unit].filter(Boolean).join(" · ")}</div>
                        </TD>
                        <TD className="align-top">
                          {a.own ? (
                            <div className="text-ink">
                              {a.own.label}
                              {a.own.exceptUnits.length > 0 ? (
                                <div className="text-[13px] text-ink-2">Selain unit {a.own.exceptUnits.join(", ")}, yang sudah punya atasan sendiri</div>
                              ) : null}
                            </div>
                          ) : null}
                          {a.extra.length > 0 ? (
                            <div className={"flex flex-wrap gap-1" + (a.own ? " mt-1.5" : "")}>
                              {a.extra.map((e) => <Badge key={`${e.divisi}|${e.unit}`} tone="info">{assignmentLabel(e)}</Badge>)}
                            </div>
                          ) : a.own ? null : (
                            <Badge tone="warning" dot>Belum diatur</Badge>
                          )}
                        </TD>
                        <TD className="min-w-[260px] align-top">
                          {staf.length === 0 ? <span className="text-ink-2">Belum ada staf</span> : (
                            <details open={!!s}>
                              <summary className="cursor-pointer text-ink">{staf.length} staf</summary>
                              <ul className="mt-2 space-y-2 text-[13px]">
                                {groupByChain(staf).map((g) => (
                                  <li key={g.key}>
                                    <div className="font-medium text-ink">{g.label}</div>
                                    <div className="text-ink-2">{g.rows.map((m) => m.name).join(", ")}</div>
                                  </li>
                                ))}
                              </ul>
                            </details>
                          )}
                        </TD>
                        <TD className="align-top text-right">
                          <Button type="button" variant="secondary" size="sm" onClick={() => openEdit(a)}>
                            <Pencil className="h-3.5 w-3.5" /> Atur divisi
                          </Button>
                        </TD>
                      </TR>
                    );
                  })}
                </TBody>
              </Table>
            </TableWrap>
          )}
        </Card>
      )}

      <Dialog
        open={!!editing}
        onClose={() => setEditing(null)}
        title={editing ? `Divisi tambahan · ${editing.name}` : ""}
        description={
          editing?.own
            ? `Bawaan dari Data Karyawan: ${editing.own.label}. Centang bila memegang divisi lain juga, lalu pilih unitnya.`
            : "Akun ini tidak punya divisi bawaan, jadi divisi dan unitnya dipilih di sini."
        }
        size="lg"
        footer={
          <>
            {error ? <span role="alert" className="mr-auto text-[13px] text-danger">{error}</span> : null}
            <Button type="button" variant="secondary" onClick={() => setEditing(null)}>Batal</Button>
            <Button type="button" onClick={save} loading={saving}>Simpan</Button>
          </>
        }
      >
        <ul className="divide-y divide-line">
          {divisiOptions.map((o) => {
            const chosen = unitsOf(o.divisi);
            const isOwn = !!editing?.own?.divisi && editing.own.divisi.toLowerCase() === o.divisi.toLowerCase();
            const unitChoices = [
              ...o.units,
              ...chosen
                .filter((u) => u !== ALL_UNITS && !o.units.some((x) => x.unit === u))
                .map((unit) => ({ unit, total: 0 })),
            ];
            return (
              <li key={o.divisi} className="py-2.5">
                <label className="flex items-center gap-2 text-sm text-ink">
                  <input
                    type="checkbox"
                    checked={chosen.length > 0}
                    onChange={(e) => setUnits(o.divisi, e.target.checked ? [ALL_UNITS] : [])}
                    className="h-4 w-4 accent-[color:var(--primary)]"
                  />
                  <span>{o.divisi}</span>
                  <span className="text-[13px] text-ink-2">
                    {isOwn ? "divisi sendiri" : o.units.length > 0 ? o.units.map((u) => `${u.unit} (${u.total})`).join(", ") : "belum ada karyawan"}
                  </span>
                </label>
                {chosen.length > 0 && (unitChoices.length > 1 || !chosen.includes(ALL_UNITS)) ? (
                  <div className="ml-6 mt-2 flex flex-wrap gap-x-4 gap-y-1.5" role="group" aria-label={`Unit untuk ${o.divisi}`}>
                    {[{ unit: ALL_UNITS, total: 0 }, ...unitChoices].map((u) => (
                      <label key={u.unit} className="flex items-center gap-1.5 text-[13px] text-ink">
                        <input
                          type="checkbox"
                          checked={chosen.includes(u.unit)}
                          onChange={() => toggleUnit(o.divisi, u.unit)}
                          className="h-3.5 w-3.5 accent-[color:var(--primary)]"
                        />
                        {u.unit === ALL_UNITS ? "Semua unit" : `${u.unit} (${u.total})`}
                      </label>
                    ))}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      </Dialog>
    </div>
  );
}
