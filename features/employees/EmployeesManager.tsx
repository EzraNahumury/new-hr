"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Search, Pencil, Trash2, KeyRound, Users, FileBadge, HandCoins, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { StatCard, PageHeader } from "@/components/ui/StatCard";
import { StatusBadge, Badge } from "@/components/ui/Badge";
import { Input, Field, Label, Select } from "@/components/ui/Input";
import { TableWrap, Table, THead, TH, TBody, TR, TD } from "@/components/ui/Table";
import { EmptyState } from "@/components/ui/Feedback";
import { Dialog } from "@/components/ui/Dialog";
import { capWords } from "@/features/employees/cap-words";
import { FullNameDialog } from "@/features/employees/FullNameDialog";
import { calculateContractEndDate, calculateEmploymentTimeline } from "@/lib/contract-timeline";
import { isAccountName } from "@/lib/employee-name";

type Opt = { label: string; value: string };
export type Lookups = {
  units: Opt[]; roles: Opt[]; departments: Opt[]; divisions: Opt[];
  subDivisions: Opt[]; placements: Opt[]; costAllocations: Opt[]; banks: Opt[];
  workStatuses: Opt[]; dataStatuses: Opt[]; genders: Opt[]; religions: Opt[];
  grups: Opt[];
};

export type Employee = Record<string, unknown> & {
  id: number; name: string; nip: string; email: string;
  unit: string | null; role: string; department: string; division: string;
  employmentStatus: string; dataStatus: string;
};
type Stats = { totalEmployees: number; totalContract: number; activeLoans: number };

const SPECIAL_OPTS = {
  penjahitPayrollType: [{ label: "Mingguan", value: "mingguan" }, { label: "Bulanan", value: "bulanan" }],
  csType: [
    { label: "Selling", value: "selling" }, { label: "Order", value: "order" },
    { label: "Grosir", value: "grosir" }, { label: "Marketplace", value: "marketplace" },
  ],
  bonusGroup: [
    { label: "AVA", value: "ava" }, { label: "Ayres", value: "ayres" },
    { label: "Operasional", value: "operasional" },
  ],
  freelanceTipePayroll: [
    { label: "Jam", value: "jam" }, { label: "Pengerjaan", value: "pengerjaan" },
    { label: "Custom Pengerjaan", value: "custom_pengerjaan" }, { label: "Harian", value: "harian" },
  ],
};

type FieldDef = {
  key: string; label: string;
  type: "text" | "email" | "number" | "date" | "select" | "checkbox";
  lookup?: keyof Lookups; opts?: Opt[]; group: string; hint?: string;
  cap?: boolean; // auto-kapital huruf awal tiap kata (nama, kota, alamat)
};

const FIELDS: FieldDef[] = [
  { key: "name", label: "Nama", type: "text", group: "Identitas", cap: true },
  { key: "nip", label: "NIP / No. Karyawan", type: "text", group: "Identitas" },
  { key: "email", label: "Email", type: "email", group: "Identitas" },
  { key: "phoneNumber", label: "No. Telepon", type: "text", group: "Identitas" },
  { key: "unit", label: "Unit", type: "select", lookup: "units", group: "Identitas" },

  { key: "grup", label: "Grup", type: "select", lookup: "grups", group: "Kepegawaian" },
  { key: "role", label: "Jabatan", type: "select", lookup: "roles", group: "Kepegawaian" },
  { key: "department", label: "Departemen", type: "select", lookup: "departments", group: "Kepegawaian" },
  { key: "division", label: "Divisi", type: "select", lookup: "divisions", group: "Kepegawaian" },
  { key: "placement", label: "Penempatan", type: "select", lookup: "placements", group: "Kepegawaian" },
  { key: "employmentStatus", label: "Status Kepegawaian", type: "select", lookup: "workStatuses", group: "Kepegawaian" },
  { key: "workStatus", label: "Status Kerja", type: "select", lookup: "workStatuses", group: "Kepegawaian" },
  { key: "dataStatus", label: "Status Data", type: "select", lookup: "dataStatuses", group: "Kepegawaian" },
  { key: "costAllocation", label: "Pembebanan", type: "select", lookup: "costAllocations", group: "Kepegawaian" },
  { key: "firstJoinDate", label: "Tgl Pertama Masuk", type: "date", group: "Kepegawaian" },
  { key: "contractDate", label: "Tgl Kontrak", type: "date", group: "Kepegawaian", hint: "Terisi otomatis: 3 bulan setelah masuk, tanggal 25. Potongan kontrak mulai bulan berikutnya." },
  { key: "contractEndDate", label: "Tgl Selesai Kontrak", type: "date", group: "Kepegawaian", hint: "Terisi otomatis: 12 bulan setelah tanggal kontrak." },
  { key: "annualRaise", label: "Kenaikan / Tahun", type: "number", group: "Kepegawaian" },
  { key: "isShift", label: "Karyawan Shift", type: "checkbox", group: "Kepegawaian" },
  { key: "userActive", label: "Akun Aktif", type: "checkbox", group: "Kepegawaian" },

  { key: "gender", label: "Jenis Kelamin", type: "select", lookup: "genders", group: "Data Pribadi" },
  { key: "birthPlace", label: "Tempat Lahir", type: "text", group: "Data Pribadi", cap: true },
  { key: "birthDate", label: "Tanggal Lahir", type: "date", group: "Data Pribadi" },
  { key: "nik", label: "NIK", type: "text", group: "Data Pribadi" },
  { key: "religion", label: "Agama", type: "select", lookup: "religions", group: "Data Pribadi" },
  { key: "bank", label: "Bank", type: "select", lookup: "banks", group: "Data Pribadi" },
  { key: "accountNumber", label: "No. Rekening", type: "text", group: "Data Pribadi" },
  { key: "addressKtp", label: "Alamat KTP", type: "text", group: "Data Pribadi", cap: true },
  { key: "addressCurrent", label: "Alamat Domisili", type: "text", group: "Data Pribadi", cap: true },
  { key: "emergencyContactName", label: "Nama Kontak Darurat", type: "text", group: "Data Pribadi", cap: true },
  { key: "emergencyContactPhone", label: "No. Telepon Darurat / Keluarga", type: "text", group: "Data Pribadi" },
  { key: "emergencyContactRelation", label: "Hubungan (mis. Orang Tua)", type: "text", group: "Data Pribadi", cap: true },

  { key: "penjahitPayrollType", label: "Tipe Payroll Penjahit", type: "select", opts: SPECIAL_OPTS.penjahitPayrollType, group: "Payroll Khusus", hint: "Khusus penjahit: gajinya masuk Payroll > Penjahit. Kosongkan kalau bukan penjahit." },
  { key: "penjahitWeeklyRate", label: "Tarif Mingguan Penjahit (Rp, kosong = 500.000)", type: "number", group: "Payroll Khusus" },
  { key: "csType", label: "Tipe CS", type: "select", opts: SPECIAL_OPTS.csType, group: "Payroll Khusus" },
  { key: "bonusGroup", label: "Grup Bonus", type: "select", opts: SPECIAL_OPTS.bonusGroup, group: "Payroll Khusus" },
  { key: "freelanceTipePayroll", label: "Tipe Payroll Freelance", type: "select", opts: SPECIAL_OPTS.freelanceTipePayroll, group: "Payroll Khusus" },
  { key: "cutiHamil", label: "Cuti Hamil", type: "checkbox", group: "Payroll Khusus" },
  { key: "cutiHamilMulai", label: "Mulai Cuti Hamil", type: "date", group: "Payroll Khusus" },
];

const GROUPS = ["Identitas", "Kepegawaian", "Data Pribadi", "Payroll Khusus"];

const inList = (opts: Opt[], value: string) => opts.some((o) => o.value === value);
const textOf = (v: unknown) => (v == null ? "" : String(v).trim());

// Pilihan filter hanya nilai yang benar-benar dipakai karyawan, termasuk nama di luar daftar master.
const EMPTY = "(kosong)";
function FilterSelect({ label, values, opts, value, onChange }: {
  label: string; values: string[]; opts: Opt[]; value: string; onChange: (v: string) => void;
}) {
  const used = [...new Set(values)];
  return (
    <Select aria-label={`Filter ${label.toLowerCase()}`} value={value} onChange={(e) => onChange(e.target.value)} className="h-9 sm:w-44">
      <option value="">Semua {label.toLowerCase()}</option>
      {opts.filter((o) => used.includes(o.value)).map((o) => (
        <option key={o.value} value={o.value}>{o.label}</option>
      ))}
      {used.filter((v) => v && !inList(opts, v)).sort().map((v) => (
        <option key={v} value={v}>{v} (di luar daftar)</option>
      ))}
      {used.includes("") ? <option value={EMPTY}>Belum diisi</option> : null}
    </Select>
  );
}

type FormValues = Record<string, string | boolean>;

// Tanggal kontrak mengikuti tanggal masuk, dan tanggal selesai mengikuti tanggal kontrak.
function withValue(form: FormValues, key: string, value: string | boolean): FormValues {
  const next = { ...form, [key]: value };
  if (key === "firstJoinDate") {
    const timeline = calculateEmploymentTimeline(String(value));
    next.contractDate = timeline?.contractDate ?? "";
    next.contractEndDate = timeline?.contractEndDate ?? "";
  } else if (key === "contractDate") {
    next.contractEndDate = calculateContractEndDate(String(value)) ?? "";
  }
  return next;
}

function toForm(e: Employee | null): FormValues {
  const f: FormValues = {};
  for (const fd of FIELDS) {
    const v = e ? (e as Record<string, unknown>)[fd.key] : undefined;
    if (fd.type === "checkbox") f[fd.key] = Boolean(v);
    else f[fd.key] = v == null ? "" : String(v);
  }
  return f;
}

// Isi form yang berbeda dari data saat form dibuka. Hanya ini yang dikirim: kalau semua kolom dikirim,
// layar yang sudah lama terbuka menimpa perubahan orang lain (mis. nama lengkap kembali ke nama akun).
function changedFields(editing: Employee, form: FormValues, lists: Record<string, string[]>) {
  const before = toForm(editing);
  const changes: Record<string, unknown> = {};
  for (const key of Object.keys(form)) {
    if (form[key] !== before[key]) changes[key] = form[key];
  }
  // Tanggal kontrak yang sengaja dikembalikan ke nilai lama harus tetap ikut terkirim.
  if ("firstJoinDate" in changes) {
    changes.contractDate = form.contractDate;
    changes.contractEndDate = form.contractEndDate;
  }
  for (const [key, list] of Object.entries(lists)) {
    const old = Array.isArray(editing[key]) ? (editing[key] as string[]) : [];
    if (list.join() !== old.filter(Boolean).join()) changes[key] = list;
  }
  return changes;
}

export function EmployeesManager({
  employees,
  lookups,
  stats,
}: {
  employees: Employee[];
  lookups: Lookups;
  stats: Stats;
}) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [unit, setUnit] = useState("");
  const [division, setDivision] = useState("");
  const [editing, setEditing] = useState<Employee | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<FormValues>(toForm(null));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [pwFor, setPwFor] = useState<Employee | null>(null);
  const [pw, setPw] = useState("");
  const [extra, setExtra] = useState<string[]>([]);
  const [extraStatus, setExtraStatus] = useState<string[]>([]);
  const [naming, setNaming] = useState(false);

  const unnamed = employees.filter((e) => e.dataStatus === "aktif" && isAccountName(e.name, e.email));
  const setField = (key: string, value: string | boolean) => setForm((s) => withValue(s, key, value));

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    const matches = (chosen: string, v: unknown) => !chosen || textOf(v) === (chosen === EMPTY ? "" : chosen);
    return employees.filter(
      (e) =>
        matches(unit, e.unit) &&
        matches(division, e.division) &&
        (!s ||
          [e.name, e.nip, e.email, e.unit, e.role, e.department, e.division].some((v) =>
            textOf(v).toLowerCase().includes(s),
          )),
    );
  }, [q, unit, division, employees]);

  function openCreate() {
    setEditing(null);
    setForm({ ...toForm(null), dataStatus: "aktif", userActive: true, password: "" });
    setExtra([]);
    setExtraStatus([]);
    setErr("");
    setShowForm(true);
  }
  function openEdit(e: Employee) {
    setEditing(e);
    setForm(toForm(e));
    const xp = (e as Record<string, unknown>).extraPlacements;
    setExtra(Array.isArray(xp) ? (xp as string[]).filter(Boolean) : []);
    const xs = (e as Record<string, unknown>).extraEmploymentStatuses;
    setExtraStatus(Array.isArray(xs) ? (xs as string[]).filter(Boolean) : []);
    setErr("");
    setShowForm(true);
  }

  async function submit() {
    const lists = {
      extraPlacements: [...new Set(extra.filter((v) => v && v !== form.placement))],
      extraEmploymentStatuses: extraStatus.filter((v) => v && v !== form.employmentStatus),
    };
    const body = editing ? changedFields(editing, form, lists) : { ...form, ...lists };
    if (Object.keys(body).length === 0) return setShowForm(false);

    setBusy(true);
    setErr("");
    try {
      const url = editing
        ? `/api/admin/employees/${editing.id}`
        : "/api/admin/employees";
      const res = await fetch(url, {
        method: editing ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "Gagal menyimpan.");
      setShowForm(false);
      router.refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Gagal menyimpan.");
    } finally {
      setBusy(false);
    }
  }

  async function remove(e: Employee) {
    if (!confirm(`Hapus karyawan "${e.name}"? Tindakan ini menghapus akun & datanya.`)) return;
    const res = await fetch(`/api/admin/employees/${e.id}`, { method: "DELETE" });
    if (res.ok) router.refresh();
    else alert("Gagal menghapus karyawan.");
  }

  async function savePw() {
    if (!pwFor || pw.length < 6) {
      setErr("Password minimal 6 karakter.");
      return;
    }
    setBusy(true);
    const res = await fetch(`/api/admin/employees/${pwFor.id}/password`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: pw }),
    });
    setBusy(false);
    if (res.ok) {
      setPwFor(null);
      setPw("");
    } else {
      setErr("Gagal mengatur password.");
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Data Karyawan"
        description="Master karyawan — akun, identitas kerja, kontrak, dan rekening."
        actions={
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" /> Tambah Karyawan
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Total karyawan" value={stats.totalEmployees} icon={<Users className="h-5 w-5" />} />
        <StatCard label="Status kontrak" value={stats.totalContract} tone="info" icon={<FileBadge className="h-5 w-5" />} />
        <StatCard label="Pinjaman aktif" value={stats.activeLoans} tone="warning" icon={<HandCoins className="h-5 w-5" />} />
      </div>

      {unnamed.length > 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-xl border border-warning/30 bg-warning-weak px-5 py-4 text-sm text-ink sm:flex-row sm:items-center sm:justify-between">
          <p>
            <span className="font-medium">{unnamed.length} karyawan masih memakai nama akun</span> (nama_divisi), belum nama lengkap.
          </p>
          <Button size="sm" onClick={() => setNaming(true)}>Isi nama lengkap</Button>
        </div>
      ) : null}

      <Card>
        <div className="flex flex-col gap-2 border-b border-line px-4 py-3 sm:flex-row sm:items-center">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <Search className="h-4 w-4 flex-none text-muted" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Cari nama, NIP, email, jabatan, divisi…"
              className="w-full bg-transparent text-sm text-ink outline-none placeholder:text-muted"
            />
            <Badge tone="neutral">{filtered.length}</Badge>
          </div>
          <FilterSelect label="Unit" values={employees.map((e) => textOf(e.unit))} opts={lookups.units} value={unit} onChange={setUnit} />
          <FilterSelect label="Divisi" values={employees.map((e) => textOf(e.division))} opts={lookups.divisions} value={division} onChange={setDivision} />
        </div>

        {filtered.length === 0 ? (
          <div className="p-5">
            {employees.length > 0 ? (
              <EmptyState
                icon={<Users className="h-5 w-5" />}
                title="Tidak ada karyawan yang cocok"
                description="Ubah kata pencarian, unit, atau divisinya."
              />
            ) : (
              <EmptyState
                icon={<Users className="h-5 w-5" />}
                title="Belum ada karyawan"
                description="Tambahkan karyawan pertama untuk mulai mengelola data HR."
                action={<Button onClick={openCreate}><Plus className="h-4 w-4" /> Tambah Karyawan</Button>}
              />
            )}
          </div>
        ) : (
          <TableWrap>
            <Table>
              <THead>
                <TR>
                  <TH>Nama</TH>
                  <TH>NIP</TH>
                  <TH>Jabatan</TH>
                  <TH>Divisi</TH>
                  <TH>Status</TH>
                  <TH className="text-right">Aksi</TH>
                </TR>
              </THead>
              <TBody>
                {filtered.map((e) => (
                  <TR key={e.id}>
                    <TD>
                      <div className="font-medium text-ink">{e.name}</div>
                      <div className="text-[13px] text-ink-2">{e.email || "—"}</div>
                    </TD>
                    <TD className="nums text-ink-2">{e.nip || "—"}</TD>
                    <TD className="text-ink-2">{e.role || "—"}</TD>
                    <TD>
                      <div className="flex flex-wrap items-center gap-1.5 text-ink">
                        {textOf(e.division) || <span className="text-muted">Belum diisi</span>}
                        {textOf(e.division) && !inList(lookups.divisions, textOf(e.division)) ? (
                          <Badge tone="warning">di luar daftar</Badge>
                        ) : null}
                      </div>
                      <div className="text-[13px] text-ink-2">
                        {[e.unit, e.department].map(textOf).filter(Boolean).join(" · ") || "—"}
                      </div>
                    </TD>
                    <TD>
                      <div className="flex flex-wrap gap-1.5">
                        <StatusBadge status={e.employmentStatus} />
                        <StatusBadge status={e.dataStatus} />
                      </div>
                    </TD>
                    <TD>
                      <div className="flex items-center justify-end gap-1">
                        <button onClick={() => openEdit(e)} title="Edit" className="rounded-md p-1.5 text-ink-2 hover:bg-surface-2 hover:text-ink">
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button onClick={() => { setPwFor(e); setPw(""); setErr(""); }} title="Reset password" className="rounded-md p-1.5 text-ink-2 hover:bg-surface-2 hover:text-ink">
                          <KeyRound className="h-4 w-4" />
                        </button>
                        <button onClick={() => remove(e)} title="Hapus" className="rounded-md p-1.5 text-ink-2 hover:bg-danger-weak hover:text-danger">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </TableWrap>
        )}
      </Card>

      {/* Create / Edit */}
      <Dialog
        open={showForm}
        onClose={() => setShowForm(false)}
        title={editing ? `Edit: ${editing.name}` : "Tambah Karyawan"}
        description={editing ? undefined : "Nama, email, password awal, dan tanggal pertama masuk wajib diisi. Sisanya bisa dilengkapi nanti."}
        size="xl"
        footer={
          <>
            {err ? <span className="mr-auto text-[13px] text-danger">{err}</span> : null}
            <Button variant="secondary" onClick={() => setShowForm(false)}>Batal</Button>
            <Button onClick={submit} loading={busy}>{editing ? "Simpan" : "Tambah"}</Button>
          </>
        }
      >
        <div className="space-y-6">
          {GROUPS.map((group) => (
            <div key={group}>
              <h3 className="mb-3 text-sm font-semibold text-ink">{group}</h3>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {FIELDS.filter((f) => f.group === group).map((f) => {
                  if (f.type === "checkbox") {
                    return (
                      <label key={f.key} className="flex items-center gap-2 pt-6 text-sm text-ink">
                        <input
                          type="checkbox"
                          checked={Boolean(form[f.key])}
                          onChange={(e) => setField(f.key, e.target.checked)}
                          className="h-4 w-4 accent-[color:var(--primary)]"
                        />
                        {f.label}
                      </label>
                    );
                  }
                  const opts = (f.lookup ? lookups[f.lookup] : f.opts) ?? [];
                  const saved = textOf(editing?.[f.key]);
                  // Email login tidak ikut tersimpan saat edit, dan NIP karyawan baru selalu dibuat sistem.
                  const locked = f.key === (editing ? "email" : "nip");
                  const newEmail = !editing && f.key === "email";
                  return (
                    <Field
                      key={f.key}
                      label={f.label}
                      hint={newEmail ? "Dipakai untuk login, domain @avagroup.com." : f.hint}
                      required={f.key === "name" || newEmail || (!editing && f.key === "firstJoinDate")}
                    >
                      {f.type === "select" ? (
                        <Select
                          value={String(form[f.key] ?? "")}
                          onChange={(e) => setField(f.key, e.target.value)}
                        >
                          <option value="">— pilih —</option>
                          {saved && !inList(opts, saved) ? <option value={saved}>{saved} (di luar daftar)</option> : null}
                          {opts.map((o) => (
                            <option key={o.value} value={o.value}>{o.label}</option>
                          ))}
                        </Select>
                      ) : (
                        <Input
                          type={f.type}
                          value={String(form[f.key] ?? "")}
                          disabled={locked}
                          placeholder={locked && !editing ? "Dibuat otomatis" : undefined}
                          autoComplete={newEmail ? "off" : undefined}
                          onChange={(e) => setField(f.key, f.cap ? capWords(e.target.value) : e.target.value)}
                        />
                      )}
                    </Field>
                  );
                })}
                {group === "Identitas" && !editing ? (
                  <Field label="Password awal" hint="Minimal 6 karakter. Sampaikan ke karyawannya." required>
                    <Input
                      type="password"
                      autoComplete="new-password"
                      value={String(form.password ?? "")}
                      onChange={(e) => setField("password", e.target.value)}
                    />
                  </Field>
                ) : null}
              </div>

              {group === "Kepegawaian" ? (
                <div className="mt-4 rounded-xl border border-line bg-surface-2/50 p-4">
                  <h4 className="text-sm font-semibold text-ink">Penempatan Tambahan</h4>
                  <p className="mb-3 mt-0.5 text-[13px] text-ink-2">
                    Selain penempatan utama di atas, pilih penempatan lain di sini — boleh lebih dari
                    satu. Karyawan bisa presensi di titik mana pun yang dipilih.
                    {extra.length > 0 ? ` (${extra.length} dipilih)` : ""}
                  </p>
                  {lookups.placements.length === 0 ? (
                    <p className="text-[13px] text-muted">Belum ada master penempatan.</p>
                  ) : (
                    <div className="space-y-2">
                      {extra.map((val, i) => (
                        <div key={i} className="flex items-center gap-2">
                          <Select
                            value={val}
                            onChange={(e) => setExtra((s) => s.map((v, j) => (j === i ? e.target.value : v)))}
                            className="max-w-sm"
                          >
                            <option value="">Pilih penempatan</option>
                            {lookups.placements
                              .filter((o) => o.value === val || (o.value !== form.placement && !extra.includes(o.value)))
                              .map((o) => (
                                <option key={o.value} value={o.value}>{o.label}</option>
                              ))}
                          </Select>
                          <button
                            type="button"
                            onClick={() => setExtra((s) => s.filter((_, j) => j !== i))}
                            className="flex h-10 w-10 flex-none items-center justify-center rounded-md border border-line text-ink-2 hover:bg-danger-weak hover:text-danger"
                            title="Hapus penempatan"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={() => setExtra((s) => [...s, ""])}
                        className="inline-flex items-center gap-1.5 rounded-md border border-dashed border-line px-3 py-2 text-sm font-medium text-ink-2 hover:bg-surface-2 hover:text-ink"
                      >
                        <Plus className="h-4 w-4" /> Tambah Penempatan
                      </button>
                    </div>
                  )}
                </div>
              ) : null}

              {group === "Kepegawaian" ? (
                <div className="mt-4 rounded-xl border border-line bg-surface-2/50 p-4">
                  <h4 className="text-sm font-semibold text-ink">Status Kepegawaian Tambahan</h4>
                  <p className="mb-3 mt-0.5 text-[13px] text-ink-2">
                    Kalau karyawan ini punya lebih dari satu status (mis. reguler + freelance), pilih
                    status tambahannya di sini. Kosongkan kalau cuma satu status.
                    {extraStatus.length > 0 ? ` (${extraStatus.length} dipilih)` : ""}
                  </p>
                  {lookups.workStatuses.length === 0 ? (
                    <p className="text-[13px] text-muted">Belum ada master status kepegawaian.</p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {lookups.workStatuses.map((o) => {
                        const on = extraStatus.includes(o.value);
                        const isPrimary = form.employmentStatus === o.value;
                        return (
                          <button
                            type="button"
                            key={o.value}
                            disabled={isPrimary}
                            onClick={() =>
                              setExtraStatus((s) => (on ? s.filter((v) => v !== o.value) : [...s, o.value]))
                            }
                            className={`rounded-full border px-3 py-1.5 text-sm transition ${
                              on
                                ? "border-[color:var(--primary)] bg-primary-weak text-primary"
                                : "border-line text-ink-2 hover:bg-surface-2"
                            } ${isPrimary ? "cursor-not-allowed opacity-40" : ""}`}
                            title={isPrimary ? "Sudah jadi status utama" : undefined}
                          >
                            {on ? "✓ " : ""}{o.label}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : null}
            </div>
          ))}
        </div>
      </Dialog>

      {naming ? <FullNameDialog people={unnamed} onClose={() => setNaming(false)} /> : null}

      {/* Password reset */}
      <Dialog
        open={!!pwFor}
        onClose={() => setPwFor(null)}
        title={pwFor ? `Reset password: ${pwFor.name}` : ""}
        size="sm"
        footer={
          <>
            {err ? <span className="mr-auto text-[13px] text-danger">{err}</span> : null}
            <Button variant="secondary" onClick={() => setPwFor(null)}>Batal</Button>
            <Button onClick={savePw} loading={busy}>Simpan</Button>
          </>
        }
      >
        <Field label="Password baru" hint="Minimal 6 karakter.">
          <Input type="password" value={pw} onChange={(e) => setPw(e.target.value)} />
        </Field>
      </Dialog>
    </div>
  );
}
