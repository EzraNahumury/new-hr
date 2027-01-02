"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Scissors, TrendingDown, UserPlus, Wallet } from "lucide-react";
import type { PenjahitCandidate, PenjahitComputedRow, PenjahitInputs } from "@/lib/payroll-penjahit";
import { errorText } from "@/lib/client-error";
import { formatRupiah } from "@/lib/format";
import type { PayrollAccess } from "@/lib/payroll-access";
import { DEFAULT_PENJAHIT_WEEKLY_RATE, type PenjahitPayrollType } from "@/lib/penjahit-roles";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Dialog } from "@/components/ui/Dialog";
import { EmptyState } from "@/components/ui/Feedback";
import { Field, Input, Select } from "@/components/ui/Input";
import { PageHeader, StatCard } from "@/components/ui/StatCard";
import { PayrollFields, savePayroll, type PayrollField } from "@/features/payroll/payroll-form";
import { PayrollAccessNote } from "@/features/payroll/PayrollAccessNote";
import { PayrollPeriodNav } from "@/features/payroll/PayrollPeriodNav";

const C = "border border-line px-3 py-2 whitespace-nowrap";
const CC = `${C} nums text-center`;
const CR = `${C} nums text-right`;
const CG = "border border-line bg-surface-2 px-3 py-2 text-center text-[11px] font-semibold uppercase tracking-wide text-ink-2";

const SALARY_FIELDS: PayrollField[] = [
  { key: "gajiPerDay", label: "Gaji pokok / hari", money: true },
  {
    key: "overrideGajiPokok",
    label: "Gaji pokok / bulan",
    money: true,
    hint: "Cukup isi salah satu, per hari atau per bulan.",
  },
  { key: "tunjanganJabatan", label: "Tunjangan jabatan", money: true },
  { key: "uangMakan", label: "Uang absensi / hari", money: true },
  { key: "uangKerajinan", label: "Uang kerajinan", money: true, placeholder: "otomatis", hint: "Kosong = 10% gaji pokok." },
  { key: "bpjs", label: "BPJS", money: true },
  { key: "bonusPerforma", label: "Bonus performa", money: true },
];

const CORRECTION_FIELDS: PayrollField[] = [
  { key: "overrideMasuk", label: "Hari masuk", placeholder: "otomatis" },
  { key: "overrideSetengahHari", label: "Setengah hari", placeholder: "otomatis" },
  { key: "overrideIzin", label: "Izin", placeholder: "otomatis" },
  { key: "overrideSakit", label: "Sakit", placeholder: "otomatis" },
  { key: "overrideSakitTanpaSurat", label: "Sakit tanpa surat", placeholder: "otomatis" },
  { key: "overrideLembur", label: "Lembur (jam)", placeholder: "otomatis", step: "0.5" },
  { key: "overrideKontrak", label: "Potongan kontrak", money: true, placeholder: "otomatis" },
  { key: "overridePinjaman", label: "Potongan pinjaman", money: true, placeholder: "otomatis" },
  { key: "overridePinjamanPribadi", label: "Potongan lain-lain", money: true },
];

type FormState = {
  mode: "add" | "edit";
  employeeId: string; // "" = belum dipilih
  name: string;
  type: "" | PenjahitPayrollType;
  updatedAt: string | null;
  values: Record<string, string>;
};

// Nominal 0 ditampilkan kosong, tetapi koreksi 0 (mis. potongan pinjaman bulan ini 0) tetap bermakna.
const nominal = (v: number | null) => (v ? String(v) : "");
const correction = (v: number | null) => (v === null ? "" : String(v));

function formFrom(mode: FormState["mode"], id: number, name: string, type: FormState["type"], i: PenjahitInputs): FormState {
  return {
    mode,
    employeeId: String(id),
    name,
    type,
    updatedAt: i.inputUpdatedAt,
    values: {
      weeklyRate: nominal(i.tarifMingguan),
      gajiPerDay: nominal(i.inputGajiPerDay),
      overrideGajiPokok: nominal(i.inputOverrideGajiPokok),
      tunjanganJabatan: nominal(i.inputTunjanganJabatan),
      uangMakan: nominal(i.inputUangMakan),
      uangKerajinan: nominal(i.inputUangKerajinan),
      bpjs: nominal(i.inputBpjs),
      bonusPerforma: nominal(i.inputBonusPerforma),
      overrideMasuk: correction(i.inputOverrideMasuk),
      overrideSetengahHari: correction(i.inputOverrideSetengahHari),
      overrideIzin: correction(i.inputOverrideIzin),
      overrideSakit: correction(i.inputOverrideSakit),
      overrideSakitTanpaSurat: correction(i.inputOverrideSakitTanpaSurat),
      overrideLembur: correction(i.inputOverrideLembur),
      overrideKontrak: correction(i.inputOverrideKontrak),
      overridePinjaman: correction(i.inputOverridePinjaman),
      overridePinjamanPribadi: nominal(i.inputPotonganLainLain),
    },
  };
}

const EMPTY_FORM: FormState = { mode: "add", employeeId: "", name: "", type: "", updatedAt: null, values: {} };

const ADJUST = {
  denda: {
    title: "Potongan denda",
    hint: "Otomatis: telat, setengah hari, dan uang kerajinan yang hangus.",
    action: "save_denda_penjahit",
    value: (r: PenjahitComputedRow) => r.potonganDenda,
    override: (r: PenjahitComputedRow) => r.inputOverrideDenda,
  },
  kerajinan: {
    title: "Uang kerajinan",
    hint: "Otomatis: penuh kalau tidak ada alfa, izin, atau sakit tanpa surat, dan sakit paling banyak 2 hari. Yang hangus masuk potongan denda.",
    action: "save_kerajinan_penjahit",
    value: (r: PenjahitComputedRow) => r.kerajinanEarned,
    override: (r: PenjahitComputedRow) => r.inputOverrideKerajinan,
  },
} as const;
type AdjustKind = keyof typeof ADJUST;

export function PenjahitPayrollManager({
  rows,
  candidates,
  month,
  year,
  periodLabel,
  workDays,
  isActivePeriod,
  periodOptions,
  access,
}: {
  rows: PenjahitComputedRow[];
  candidates: PenjahitCandidate[];
  month: number;
  year: number;
  periodLabel: string;
  workDays: number;
  isActivePeriod: boolean;
  periodOptions: { month: number; year: number; label: string }[];
  access: PayrollAccess;
}) {
  const { canEdit } = access;
  const router = useRouter();
  const [form, setForm] = useState<FormState | null>(null);
  const [adjust, setAdjust] = useState<{ kind: AdjustKind; row: PenjahitComputedRow; value: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  // Sudah ditandai penjahit tetapi gajinya belum diisi di periode berjalan.
  const waiting = isActivePeriod ? candidates.filter((c) => c.isPenjahit || c.hasPayrollType) : [];
  const groups = [
    { label: "Penjahit, belum masuk payroll", items: candidates.filter((c) => c.isPenjahit) },
    {
      label: "Kemungkinan penjahit",
      items: candidates.filter((c) => !c.isPenjahit && (c.hasPayrollType || c.isSewing)),
    },
    {
      label: "Karyawan lain",
      items: candidates.filter((c) => !c.isPenjahit && !c.hasPayrollType && !c.isSewing),
    },
  ].filter((g) => g.items.length > 0);
  const picked = form?.mode === "add" ? candidates.find((c) => String(c.employeeId) === form.employeeId) : undefined;

  const weekly = rows.filter((r) => r.tipePayroll === "mingguan").length;
  const totalNet = rows.reduce((t, r) => t + r.penerimaanBersih, 0);
  const totalCut = rows.reduce(
    (t, r) => t + r.potonganDenda + r.potonganKontrak + r.potonganPinjaman + r.potonganLainLain,
    0,
  );

  function openAdd(candidate?: PenjahitCandidate) {
    setErr("");
    setForm(candidate ? formFromCandidate(candidate) : EMPTY_FORM);
  }

  function openEdit(row: PenjahitComputedRow) {
    setErr("");
    setForm(formFrom("edit", row.employeeId, row.nama, row.tipePayroll, row));
  }

  function pick(id: string) {
    const candidate = candidates.find((c) => String(c.employeeId) === id);
    setErr("");
    setForm(candidate ? formFromCandidate(candidate) : EMPTY_FORM);
  }

  function setValue(key: string, value: string) {
    setForm((f) => (f ? { ...f, values: { ...f.values, [key]: value } } : f));
  }

  async function run(body: Record<string, unknown>, onDone: () => void) {
    setBusy(true);
    setErr("");
    try {
      await savePayroll({ ...body, month, year });
      onDone();
      router.refresh();
    } catch (e) {
      setErr(errorText(e, "Gagal menyimpan payroll."));
    } finally {
      setBusy(false);
    }
  }

  function save() {
    if (!form) return;
    const v = form.values;
    if (!form.employeeId) return setErr("Pilih karyawannya dulu.");
    if (!form.type) return setErr("Pilih dibayar mingguan atau bulanan.");
    if (!(Number(v.gajiPerDay) > 0) && !(Number(v.overrideGajiPokok) > 0)) {
      return setErr("Isi gaji pokok per hari atau per bulan.");
    }
    const body: Record<string, unknown> = {
      action: "save_penjahit",
      employeeId: Number(form.employeeId),
      expectedInputUpdatedAt: form.updatedAt,
      penjahitPayrollType: form.type,
      penjahitWeeklyRate: v.weeklyRate ?? "",
      // Wajib ada di payload, tetapi bukan komponen penjahit: server mempertahankan nilai yang tersimpan.
      subsidi: 0,
      insentif: 0,
      uangTransport: 0,
      kendaraan: 0,
      perjalananDinasReimburse: 0,
    };
    for (const f of SALARY_FIELDS) body[f.key] = Number(v[f.key] || 0);
    body.overrideGajiPokok = v.overrideGajiPokok ?? "";
    for (const f of CORRECTION_FIELDS) body[f.key] = v[f.key] ?? "";
    run(body, () => setForm(null));
  }

  function openAdjust(kind: AdjustKind, row: PenjahitComputedRow) {
    setErr("");
    setAdjust({ kind, row, value: String(Math.round(ADJUST[kind].value(row))) });
  }

  function saveAdjust(value: string) {
    if (!adjust) return;
    run({ action: ADJUST[adjust.kind].action, employeeId: adjust.row.employeeId, [adjust.kind]: value }, () => setAdjust(null));
  }

  const adjustable = (kind: AdjustKind, row: PenjahitComputedRow) => {
    const amount = formatRupiah(ADJUST[kind].value(row));
    if (!canEdit) return amount;
    return (
      <button
        type="button"
        onClick={() => openAdjust(kind, row)}
        title={`Ubah ${ADJUST[kind].title.toLowerCase()} ${row.nama}`}
        className="underline decoration-dotted underline-offset-4 hover:text-primary"
      >
        {amount}
        {ADJUST[kind].override(row) !== null ? <span className="ml-1 text-[11px] text-warning">manual</span> : null}
      </button>
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Summary Payroll Penjahit"
        description={`Periode ${periodLabel}. Mingguan dibayar tgl 8, 16, 25, dan 1; bulanan tgl 25.`}
        actions={
          <>
            <PayrollPeriodNav periodOptions={periodOptions} month={month} year={year} basePath="/admin/payroll-summary/penjahit" />
            {canEdit ? (
              <Button onClick={() => openAdd()}><UserPlus className="h-4 w-4" /> Tambah Penjahit</Button>
            ) : null}
          </>
        }
      />
      <PayrollAccessNote access={access} />

      {waiting.length > 0 ? (
        <div className="rounded-xl border border-warning/30 bg-warning-weak px-5 py-4 text-[13px] text-ink">
          <p className="font-medium">{waiting.length} orang belum masuk payroll penjahit periode ini</p>
          <p className="mt-1 text-ink-2">
            Klik namanya untuk mengisi gaji. Kalau bukan penjahit, kosongkan Tipe Payroll Penjahit di Data Karyawan.
          </p>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {waiting.map((c) => (
              <Button key={c.employeeId} size="sm" variant="secondary" onClick={() => openAdd(c)}>
                <UserPlus className="h-3.5 w-3.5" /> {c.name}
              </Button>
            ))}
          </div>
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Penjahit"
          value={rows.length}
          sub={rows.length > 0 ? `${weekly} mingguan, ${rows.length - weekly} bulanan` : undefined}
          icon={<Scissors className="h-5 w-5" />}
        />
        <StatCard
          label="Total penerimaan bersih"
          value={<span className="text-2xl">{formatRupiah(totalNet)}</span>}
          tone="info"
          icon={<Wallet className="h-5 w-5" />}
        />
        <StatCard
          label="Total potongan"
          value={<span className="text-2xl">{formatRupiah(totalCut)}</span>}
          tone="warning"
          icon={<TrendingDown className="h-5 w-5" />}
        />
      </div>

      <Card className="overflow-hidden p-0">
        {rows.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={<Scissors className="h-5 w-5" />}
              title="Belum ada penjahit di payroll periode ini"
              description={
                canEdit
                  ? "Klik Tambah Penjahit, pilih orangnya, lalu isi gajinya. Bulan berikutnya terbawa otomatis."
                  : "Penjahit ditambahkan oleh akun yang diberi akses edit payroll (menu Akun Payroll)."
              }
              action={
                canEdit ? (
                  <Button onClick={() => openAdd()}><UserPlus className="h-4 w-4" /> Tambah Penjahit</Button>
                ) : undefined
              }
            />
          </div>
        ) : (
          <div className="overflow-auto" style={{ maxHeight: "72vh" }}>
            <table className="min-w-max border-collapse text-left text-[13px] text-ink">
              <thead className="sticky top-0 z-20">
                <tr>
                  <th className={`${CG} sticky left-0 z-20 text-left`}>Nama</th>
                  <th className={CG}>Divisi</th>
                  <th className={CG}>Bank</th>
                  <th className={CG}>No Rekening</th>
                  <th className={CG}>Tipe</th>
                  <th className={CG}>Gaji/Hari</th>
                  <th className={CG}>Hari Kerja</th>
                  <th className={CG}>Masuk</th>
                  <th className={CG}>Total Gaji Pokok</th>
                  <th className={CG}>Tunjangan Jabatan</th>
                  <th className={CG}>Uang Absensi</th>
                  <th className={CG}>Kerajinan</th>
                  <th className={CG}>BPJS</th>
                  <th className={CG}>Bonus Performa</th>
                  <th className={CG}>Lembur (Jam)</th>
                  <th className={CG}>Lembur (Bonus)</th>
                  <th className={CG}>Izin</th>
                  <th className={CG}>Sakit</th>
                  <th className={CG}>Sakit Tanpa Surat</th>
                  <th className={CG}>Setengah Hari</th>
                  <th className={CG}>Telat</th>
                  <th className={CG}>Potongan Telat</th>
                  <th className={CG}>Potongan Denda</th>
                  <th className={CG}>Total Gaji</th>
                  <th className={CG}>Potongan Kontrak</th>
                  <th className={CG}>Potongan Pinjaman</th>
                  <th className={CG}>Potongan Lain-lain</th>
                  <th className={CG}>Pengembalian Kontrak</th>
                  <th className={CG}>Penerimaan Bersih</th>
                  <th className={CG}>Minggu 1 (Tgl 8)</th>
                  <th className={CG}>Minggu 2 (Tgl 16)</th>
                  <th className={CG}>Minggu 3 (Tgl 25)</th>
                  <th className={CG}>Minggu 4 (Tgl 1)</th>
                  {canEdit ? <th className={CG}>Aksi</th> : null}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.employeeId} className="odd:bg-surface even:bg-surface-2/40">
                    <td className={`${C} sticky left-0 z-10 bg-surface font-semibold`}>{r.nama}</td>
                    <td className={C}>{r.divisi}</td>
                    <td className={`${C} uppercase`}>{r.bank}</td>
                    <td className={C}>{r.noRekening}</td>
                    <td className={`${C} text-center`}>
                      <Badge tone={r.tipePayroll === "mingguan" ? "info" : "neutral"}>{r.tipePayroll}</Badge>
                    </td>
                    <td className={CR}>{formatRupiah(r.gajiPokokPerHari)}</td>
                    <td className={CC}>{r.hariKerja}</td>
                    <td className={CC}>{r.masuk}</td>
                    <td className={CR}>{formatRupiah(r.totalGajiPokok)}</td>
                    <td className={CR}>{formatRupiah(r.tunjanganJabatan)}</td>
                    <td className={CR}>{formatRupiah(r.uangAbsensiTotal)}</td>
                    <td className={CR}>{adjustable("kerajinan", r)}</td>
                    <td className={CR}>{formatRupiah(r.bpjs)}</td>
                    <td className={CR}>{formatRupiah(r.bonusPerforma)}</td>
                    <td className={CC}>{r.lemburJam}</td>
                    <td className={CR}>{formatRupiah(r.bonusLembur)}</td>
                    <td className={CC}>{r.izin}</td>
                    <td className={CC}>{r.sakit}</td>
                    <td className={CC}>{r.sakitTanpaSurat}</td>
                    <td className={CC}>{r.setengahHari}</td>
                    <td className={CC}>{r.telat}</td>
                    <td className={`${CR} text-danger`}>{formatRupiah(r.potonganTelat)}</td>
                    <td className={`${CR} text-danger`}>{adjustable("denda", r)}</td>
                    <td className={`${CR} font-semibold`}>{formatRupiah(r.totalGaji)}</td>
                    <td className={`${CR} text-danger`}>{formatRupiah(r.potonganKontrak)}</td>
                    <td className={`${CR} text-danger`}>{formatRupiah(r.potonganPinjaman)}</td>
                    <td className={`${CR} text-danger`}>{formatRupiah(r.potonganLainLain)}</td>
                    <td className={`${CR} text-success`}>{r.contractReturn > 0 ? formatRupiah(r.contractReturn) : "-"}</td>
                    <td className={`${CR} font-semibold text-primary`}>{formatRupiah(r.penerimaanBersih)}</td>
                    <td className={CR}>{r.pencairan ? formatRupiah(r.pencairan.minggu1) : "-"}</td>
                    <td className={CR}>{r.pencairan ? formatRupiah(r.pencairan.minggu2) : "-"}</td>
                    <td className={CR}>{r.pencairan ? formatRupiah(r.pencairan.minggu3) : "-"}</td>
                    <td className={CR}>{r.pencairan ? formatRupiah(r.pencairan.minggu4) : "-"}</td>
                    {canEdit ? (
                      <td className={`${C} text-center`}>
                        <button
                          type="button"
                          onClick={() => openEdit(r)}
                          title="Edit gaji penjahit"
                          aria-label={`Edit gaji ${r.nama}`}
                          className="rounded-md p-1.5 text-ink-2 hover:bg-surface-2 hover:text-ink"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Dialog
        open={!!form}
        onClose={() => setForm(null)}
        title={form?.mode === "edit" ? `Edit gaji · ${form.name}` : "Tambah penjahit ke payroll"}
        description={`Periode ${periodLabel}, ${workDays} hari kerja.`}
        size="xl"
        footer={
          <>
            {err ? <span role="alert" className="mr-auto text-[13px] text-danger">{err}</span> : null}
            <Button variant="secondary" onClick={() => setForm(null)}>Batal</Button>
            <Button onClick={save} loading={busy}>Simpan</Button>
          </>
        }
      >
        {form ? (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {form.mode === "add" ? (
                <Field label="Karyawan" required htmlFor="penjahit-karyawan">
                  <Select id="penjahit-karyawan" value={form.employeeId} onChange={(e) => pick(e.target.value)}>
                    <option value="">Pilih karyawan</option>
                    {groups.map((g) => (
                      <optgroup key={g.label} label={g.label}>
                        {g.items.map((c) => (
                          <option key={c.employeeId} value={c.employeeId}>
                            {[c.name, c.division || c.role].filter(Boolean).join(" · ")}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </Select>
                </Field>
              ) : null}
              <Field label="Dibayar" required htmlFor="penjahit-tipe">
                <Select
                  id="penjahit-tipe"
                  value={form.type}
                  onChange={(e) => setForm({ ...form, type: e.target.value as FormState["type"] })}
                >
                  <option value="">Pilih</option>
                  <option value="mingguan">Mingguan</option>
                  <option value="bulanan">Bulanan</option>
                </Select>
              </Field>
              {form.type === "mingguan" ? (
                <Field
                  label="Tarif mingguan"
                  htmlFor="penjahit-tarif"
                  hint={
                    Number(form.values.weeklyRate) > 0
                      ? `${formatRupiah(form.values.weeklyRate)} di tgl 8, 16, dan 25. Sisanya tgl 1.`
                      : `Kosong = ${formatRupiah(DEFAULT_PENJAHIT_WEEKLY_RATE)}. Berlaku di semua periode.`
                  }
                >
                  <Input
                    id="penjahit-tarif"
                    type="number"
                    min={0}
                    value={form.values.weeklyRate ?? ""}
                    placeholder={String(DEFAULT_PENJAHIT_WEEKLY_RATE)}
                    onChange={(e) => setValue("weeklyRate", e.target.value)}
                  />
                </Field>
              ) : null}
            </div>
            {picked && !picked.isPenjahit && picked.inOtherSummary ? (
              <p className="rounded-md border border-warning/30 bg-warning-weak px-3 py-2 text-[13px] text-ink">
                Gaji {picked.name} sekarang dihitung di summary payroll lain. Setelah disimpan, pindah ke halaman ini di
                semua periode, termasuk bulan yang sudah lewat.
              </p>
            ) : null}
            <section>
              <h3 className="text-sm font-semibold text-ink">Gaji</h3>
              <p className="mb-3 mt-0.5 text-[13px] text-ink-2">Terbawa otomatis ke bulan berikutnya.</p>
              <PayrollFields fields={SALARY_FIELDS} values={form.values} onChange={setValue} />
            </section>
            <section>
              <h3 className="text-sm font-semibold text-ink">Koreksi periode ini</h3>
              <p className="mb-3 mt-0.5 text-[13px] text-ink-2">
                Boleh dikosongkan. Yang kosong dihitung dari absensi, lembur, kontrak, dan pinjaman.
              </p>
              <PayrollFields fields={CORRECTION_FIELDS} values={form.values} onChange={setValue} />
            </section>
          </div>
        ) : null}
      </Dialog>

      <Dialog
        open={!!adjust}
        onClose={() => setAdjust(null)}
        title={adjust ? `${ADJUST[adjust.kind].title} · ${adjust.row.nama}` : ""}
        description={`Hanya berlaku di periode ${periodLabel}.`}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setAdjust(null)}>Batal</Button>
            {adjust && ADJUST[adjust.kind].override(adjust.row) !== null ? (
              <Button variant="secondary" onClick={() => saveAdjust("")} disabled={busy}>Kembali otomatis</Button>
            ) : null}
            <Button onClick={() => adjust && saveAdjust(adjust.value || "0")} loading={busy}>Simpan</Button>
          </>
        }
      >
        {adjust ? (
          <Field
            label="Nominal"
            htmlFor="penjahit-adjust"
            error={err || undefined}
            hint={ADJUST[adjust.kind].hint}
          >
            <Input
              id="penjahit-adjust"
              type="number"
              min={0}
              value={adjust.value}
              onChange={(e) => setAdjust({ ...adjust, value: e.target.value })}
            />
          </Field>
        ) : null}
      </Dialog>
    </div>
  );
}

function formFromCandidate(c: PenjahitCandidate): FormState {
  // Tipe yang belum pernah diisi harus dipilih HR, jangan diam-diam dianggap mingguan.
  return formFrom("add", c.employeeId, c.name, c.isPenjahit || c.hasPayrollType ? c.tipePayroll : "", c);
}
