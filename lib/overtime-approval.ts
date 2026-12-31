import type { ResultSetHeader } from "mysql2";

import type { ApprovalDecision, DecisionResult } from "@/lib/approval-decision";
import { getJakartaDateTime } from "@/lib/attendance";
import { pool } from "@/lib/db";
import { getOvertimeById, getOvertimeForApprover } from "@/lib/overtime";
import { atasanCanDecide, ceoCanApprove, ceoCanReject, overtimeStage } from "@/lib/overtime-stage";
import type { TeamScope } from "@/lib/team-scope";

const CEO_NOTE_SEPARATOR = " | CEO: ";

// Tahap 1: atasan. Approve -> menunggu CEO. Reject -> final ditolak.
export async function decideOvertimeAsAtasan(params: {
  overtimeId: number;
  approverUserId: number;
  scope: TeamScope | null;
  decision: ApprovalDecision;
  note: string | null;
}): Promise<DecisionResult> {
  const { overtimeId, approverUserId, scope, decision, note } = params;
  if (!Number.isInteger(overtimeId) || overtimeId <= 0) {
    return { ok: false, status: 400, message: "ID lembur tidak valid." };
  }

  const row = await getOvertimeForApprover(overtimeId, approverUserId, scope);
  if (!row) {
    return { ok: false, status: 403, message: "Pengajuan lembur ini tidak ditujukan ke Anda." };
  }
  if (!atasanCanDecide(row)) {
    return {
      ok: false,
      status: 409,
      message:
        overtimeStage(row) === "ceo"
          ? "Pengajuan ini sudah disetujui atasan dan sekarang menunggu keputusan CEO."
          : "Approval lembur ini sudah final dan tidak bisa diubah lagi.",
    };
  }

  // Syarat status diulang di WHERE supaya klik ganda / dua atasan bersamaan tidak saling menimpa.
  const guard = `status_approval = 'pending' AND COALESCE(first_approval_status, 'pending') = 'pending'`;
  const now = getJakartaDateTime();
  const [result] =
    decision === "rejected"
      ? await pool.query<ResultSetHeader>(
          `UPDATE lembur
              SET approval_flow = 'double',
                  first_approval_status = 'rejected',
                  first_approver_user_id = ?,
                  first_approved_at = ?,
                  status_approval = 'rejected',
                  approved_by = ?,
                  catatan_atasan = ?
            WHERE id = ? AND ${guard}`,
          [approverUserId, now, approverUserId, note, overtimeId],
        )
      : await pool.query<ResultSetHeader>(
          `UPDATE lembur
              SET approval_flow = 'double',
                  first_approval_status = 'approved',
                  first_approver_user_id = ?,
                  first_approved_at = ?,
                  catatan_atasan = ?
            WHERE id = ? AND ${guard}`,
          [approverUserId, now, note, overtimeId],
        );
  if (result.affectedRows === 0) {
    return { ok: false, status: 409, message: "Pengajuan ini baru saja diproses. Muat ulang halaman." };
  }
  return { ok: true };
}

// Tahap 2 (akhir): CEO. Boleh mendahului atasan, dan membalik keputusannya sendiri bila salah klik.
export async function decideOvertimeAsCeo(params: {
  overtimeId: number;
  ceoUserId: number;
  decision: ApprovalDecision;
  note: string | null;
}): Promise<DecisionResult> {
  const { overtimeId, ceoUserId, decision, note } = params;
  if (!Number.isInteger(overtimeId) || overtimeId <= 0) {
    return { ok: false, status: 400, message: "ID lembur tidak valid." };
  }

  const row = await getOvertimeById(overtimeId);
  if (!row) return { ok: false, status: 404, message: "Data lembur tidak ditemukan." };

  if (decision === "approved" && !ceoCanApprove(row)) {
    return {
      ok: false,
      status: 409,
      message:
        row.status_approval === "approved"
          ? "Pengajuan ini sudah disetujui."
          : "Atasan sudah menolak pengajuan ini. Karyawan perlu mengajukan ulang.",
    };
  }
  if (decision === "rejected" && !ceoCanReject(row)) {
    return { ok: false, status: 409, message: "Pengajuan ini sudah ditolak." };
  }

  // Catatan atasan jangan hilang tertimpa catatan CEO (keduanya disimpan di satu kolom).
  const atasanNote = (row.catatan_atasan ?? "").split(CEO_NOTE_SEPARATOR)[0].trim();
  const combined = note
    ? atasanNote && row.first_approver_user_id
      ? `${atasanNote}${CEO_NOTE_SEPARATOR}${note}`
      : note
    : row.catatan_atasan;

  // Syarat status diulang di WHERE supaya keputusan atasan yang masuk bersamaan tidak tertimpa.
  const [result] = await pool.query<ResultSetHeader>(
    `UPDATE lembur SET status_approval = ?, approved_by = ?, catatan_atasan = ?
      WHERE id = ? AND status_approval = ? AND first_approval_status <=> ?`,
    [decision, ceoUserId, combined, overtimeId, row.status_approval, row.first_approval_status],
  );
  if (result.affectedRows === 0) {
    return { ok: false, status: 409, message: "Pengajuan ini baru saja diproses. Muat ulang halaman." };
  }
  return { ok: true };
}
