import { requireAdminSession } from "@/lib/auth";
import { getJadwalMasterData } from "@/features/jadwal/data";
import { JadwalMasterManager } from "@/features/jadwal/JadwalMasterManager";

export const dynamic = "force-dynamic";

export default async function AdminJadwalMasterPage() {
  await requireAdminSession();
  const data = await getJadwalMasterData();
  return (
    <JadwalMasterManager
      key={data.periodStart}
      karyawanList={data.karyawanList}
      master={data.master}
      optionsByKaryawan={data.options}
      shiftLabels={data.shiftLabels}
      periodStart={data.periodStart}
      periodEnd={data.periodEnd}
      defaultRangeStart={data.defaultRangeStart}
    />
  );
}
