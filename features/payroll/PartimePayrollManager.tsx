"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, UserPlus, Users } from "lucide-react";
import type { PartimeComputedRow } from "@/lib/payroll-partime";
import { errorText } from "@/lib/client-error";
import { formatRupiah } from "@/lib/format";
import type { PayrollAccess } from "@/lib/payroll-access";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Dialog } from "@/components/ui/Dialog";
import { EmptyState } from "@/components/ui/Feedback";
import { Field, Select } from "@/components/ui/Input";
import { PageHeader } from "@/components/ui/StatCard";
import { PayrollFields, savePayroll, type PayrollField } from "@/features/payroll/payroll-form";
import { PayrollAccessNote } from "@/features/payroll/PayrollAccessNote";
import { PayrollPeriodNav } from "@/features/payroll/PayrollPeriodNav";

const C = "border border-line px-3 py-2 whitespace-nowrap";
const CC = `${C} nums text-center`;
const CR = `${C} nums text-right`;
const CG = "border border-line bg-surface-2 px-3 py-2 text-center text-[11px] font-semibold uppercase tracking-wide text-ink-2";

const FIELDS: PayrollField[] = [
  { key: "gajiPerDay", label: "Insentif kehadiran / hari", money: true },
  { key: "uangMakan", label: "Uang makan / hari", money: true },
  { key: "tunjanganJabatan", label: "Tunjangan jabatan", money: true },
  { key: "subsidi", label: "Subsidi", money: true },
  { key: "bpjs", label: "BPJS", money: true },
];

type FormState = {
  mode: "add" | "edit";
  employeeId: string;
  name: string;
  updatedAt: string | null;
  values: Record<string, string>;
};

const nominal = (v: number) => (v ? String(v) : "");

export function PartimePayrollManager({
  rows,
  employeeOptions,
  month,
  year,
  periodLabel,
  periodOptions,
  access,
}: {
  rows: PartimeComputedRow[];
  employeeOptions: { employeeId: number; name: string; role: string }[]; // partime aktif yang belum masuk periode ini
  month: number;
  year: number;
  periodLabel: string;
  periodOptions: { month: number; year: number; label: string }[];
  access: PayrollAccess;
}) {
  const { canEdit } = access;
  const router = useRouter();
  const [form, setForm] = useState<FormState | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  function openAdd() {
    setErr("");
    setForm({ mode: "add", employeeId: "", name: "", updatedAt: null, values: {} });
  }

  function openEdit(r: PartimeComputedRow) {
    setErr("");
    setForm({
      mode: "edit",
      employeeId: String(r.employeeId),
      name: r.nama,
      updatedAt: r.inputUpdatedAt,
      values: {
        gajiPerDay: nominal(r.insentifPerHari),
        uangMakan: nominal(r.uangMakanPerHari),
        tunjanganJabatan: nominal(r.tunjanganJabatan),
        subsidi: nominal(r.subsidi),
        bpjs: nominal(r.bpjs),
      },
    });
  }

  async function save() {
    if (!form) return;
    if (!form.employeeId) return setErr("Pilih karyawannya dulu.");
    if (!(Number(form.values.gajiPerDay) > 0)) return setErr("Isi insentif kehadiran per hari.");
    setBusy(true);
    setErr("");
    try {
      const body: Record<string, unknown> = {
        action: "save_payroll",
        month,
        year,
        employeeId: Number(form.employeeId),
        expectedInputUpdatedAt: form.updatedAt,
        // Komponen yang tidak dipakai partime.
        uangKerajinan: 0,
        bonusPerforma: 0,
        insentif: 0,
        uangTransport: 0,
        kendaraan: 0,
        perjalananDinasReimburse: 0,
      };
      for (const f of FIELDS) body[f.key] = Number(form.values[f.key] || 0);
      await savePayroll(body);
      setForm(null);
      router.refresh();
    } catch (e) {
      setErr(errorText(e, "Gagal menyimpan payroll."));
    } finally {
      setBusy(false);
    }
  }

  const canAdd = canEdit && employeeOptions.length > 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Summary Payroll Partime"
        description={`Periode ${periodLabel}. Insentif dan uang makan dihitung per hari masuk, potongan telat Rp5.000 per kejadian.`}
        actions={
          <>
            <PayrollPeriodNav periodOptions={periodOptions} month={month} year={year} basePath="/admin/payroll-summary/partime" />
            {canAdd ? <Button onClick={openAdd}><UserPlus className="h-4 w-4" /> Tambah Partime</Button> : null}
          </>
        }
      />
      <PayrollAccessNote access={access} />
      <Card className="overflow-hidden p-0">
        {rows.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={<Users className="h-5 w-5" />}
              title="Belum ada karyawan partime di payroll periode ini"
              description={
                canAdd
                  ? "Klik Tambah Partime, pilih orangnya, lalu isi nominalnya. Bulan berikutnya terbawa otomatis."
                  : "Ubah Status Kepegawaian menjadi Partime di Data Karyawan supaya orangnya bisa ditambahkan di sini."
              }
              action={canAdd ? <Button onClick={openAdd}><UserPlus className="h-4 w-4" /> Tambah Partime</Button> : undefined}
            />
          </div>
        ) : (
          <div className="overflow-auto" style={{ maxHeight: "72vh" }}>
            <table className="min-w-max border-collapse text-left text-[13px] text-ink">
              <thead className="sticky top-0 z-20">
                <tr>
                  <th className={`${CG} sticky left-0 z-20 text-left`}>Nama</th>
                  <th className={CG}>Divisi</th>
                  <th className={CG}>Insentif/Hari</th>
                  <th className={CG}>Uang Makan/Hari</th>
                  <th className={CG}>Tunjangan Jabatan</th>
                  <th className={CG}>Subsidi</th>
                  <th className={CG}>BPJS</th>
                  <th className={CG}>Hari (Tetap)</th>
                  <th className={CG}>Masuk</th>
                  <th className={CG}>Lembur (Jam)</th>
                  <th className={CG}>Lembur (Bonus)</th>
                  <th className={CG}>Telat</th>
                  <th className={CG}>Insentif (×Masuk)</th>
                  <th className={CG}>Uang Makan (×Masuk)</th>
                  <th className={CG}>Total Sblm Potongan</th>
                  <th className={CG}>Potongan Telat</th>
                  <th className={CG}>Total Gaji</th>
                  {canEdit ? <th className={CG}>Aksi</th> : null}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.employeeId} className="odd:bg-surface even:bg-surface-2/40">
                    <td className={`${C} sticky left-0 z-10 bg-surface font-semibold`}>{r.nama}</td>
                    <td className={C}>{r.divisi}</td>
                    <td className={CR}>{formatRupiah(r.insentifPerHari)}</td>
                    <td className={CR}>{formatRupiah(r.uangMakanPerHari)}</td>
                    <td className={CR}>{formatRupiah(r.tunjanganJabatan)}</td>
                    <td className={CR}>{formatRupiah(r.subsidi)}</td>
                    <td className={CR}>{formatRupiah(r.bpjs)}</td>
                    <td className={CC}>{r.hariTetap}</td>
                    <td className={CC}>{r.masuk}</td>
                    <td className={CC}>{r.overtimeHours}</td>
                    <td className={CR}>{formatRupiah(r.overtimeBonus)}</td>
                    <td className={CC}>{r.telat}</td>
                    <td className={CR}>{formatRupiah(r.insentifTotal)}</td>
                    <td className={CR}>{formatRupiah(r.uangMakanTotal)}</td>
                    <td className={`${CR} font-semibold`}>{formatRupiah(r.totalGajiSebelumPotongan)}</td>
                    <td className={`${CR} text-danger`}>{formatRupiah(r.potonganTelat)}</td>
                    <td className={`${CR} font-semibold text-primary`}>{formatRupiah(r.totalGaji)}</td>
                    {canEdit ? (
                      <td className={`${C} text-center`}>
                        <button
                          type="button"
                          onClick={() => openEdit(r)}
                          title="Edit gaji partime"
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
        title={form?.mode === "edit" ? `Edit gaji · ${form.name}` : "Tambah partime ke payroll"}
        description={`Periode ${periodLabel}. Terbawa otomatis ke bulan berikutnya.`}
        size="lg"
        footer={
          <>
            {err ? <span role="alert" className="mr-auto text-[13px] text-danger">{err}</span> : null}
            <Button variant="secondary" onClick={() => setForm(null)}>Batal</Button>
            <Button onClick={save} loading={busy}>Simpan</Button>
          </>
        }
      >
        {form ? (
          <div className="space-y-4">
            {form.mode === "add" ? (
              <Field label="Karyawan" required htmlFor="partime-karyawan">
                <Select
                  id="partime-karyawan"
                  value={form.employeeId}
                  onChange={(e) => setForm({ ...form, employeeId: e.target.value })}
                >
                  <option value="">Pilih karyawan</option>
                  {employeeOptions.map((e) => (
                    <option key={e.employeeId} value={e.employeeId}>{[e.name, e.role].filter(Boolean).join(" · ")}</option>
                  ))}
                </Select>
              </Field>
            ) : null}
            <PayrollFields
              fields={FIELDS}
              values={form.values}
              onChange={(key, value) => setForm((f) => (f ? { ...f, values: { ...f.values, [key]: value } } : f))}
            />
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}
