// Tahap approval lembur (aturan owner 29 Des 2026): atasan dulu, lalu CEO.
// Murni tanpa DB supaya tombol di layar dan validasi di API memakai aturan yang sama.
export type OvertimeStage = "atasan" | "ceo" | "approved" | "rejected";

export type OvertimeStageInput = {
  status_approval: "pending" | "approved" | "rejected";
  approval_flow: "single" | "double";
  first_approval_status: "pending" | "approved" | "rejected" | null;
  // Pengajuan lama 1 tahap yang ditujukan ke atasan (bukan admin/CEO).
  single_to_atasan: number | boolean;
  // Atasan tujuan sudah tidak bisa memproses (resign / nonaktif / bukan atasan lagi).
  atasan_unavailable: number | boolean;
};

function waitsForAtasan(row: OvertimeStageInput) {
  if (row.approval_flow === "double") return row.first_approval_status !== "approved";
  // Data lama 1 tahap ke atasan: aturan baru tetap butuh CEO sesudahnya.
  return Boolean(row.single_to_atasan);
}

export function overtimeStage(row: OvertimeStageInput): OvertimeStage {
  if (row.status_approval !== "pending") return row.status_approval;
  return waitsForAtasan(row) ? "atasan" : "ceo";
}

// Atasan hanya memutuskan di tahapnya sendiri; setelah itu giliran CEO.
export function atasanCanDecide(row: OvertimeStageInput) {
  return overtimeStage(row) === "atasan";
}

// CEO baru bisa approve setelah atasan setuju, kecuali atasannya memang sudah tidak ada.
// Yang sudah ditolak atasan tidak bisa di-approve CEO. CEO boleh membalik keputusannya sendiri.
export function ceoCanApprove(row: OvertimeStageInput) {
  if (row.status_approval === "approved") return false;
  if (row.first_approval_status === "rejected") return false;
  if (!waitsForAtasan(row)) return true;
  return Boolean(row.atasan_unavailable);
}

export function ceoCanReject(row: OvertimeStageInput) {
  return row.status_approval !== "rejected";
}
