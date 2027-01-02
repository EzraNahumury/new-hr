"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { errorText } from "@/lib/client-error";

export async function sendFreelance(method: "POST" | "DELETE", path: string, body?: Record<string, unknown>) {
  const res = await fetch(`/api/admin/freelance/${path}`, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || "Gagal menyimpan.");
}

// Menyimpan isian Payroll Freelance satu karyawan, lalu memuat ulang angkanya dari server.
export function useFreelanceSave() {
  const router = useRouter();
  const [savingId, setSavingId] = useState<number | null>(null);
  const [error, setError] = useState("");

  async function run(employeeId: number, work: () => Promise<void>) {
    setSavingId(employeeId);
    setError("");
    try {
      await work();
      return true;
    } catch (e) {
      setError(errorText(e, "Gagal menyimpan."));
      return false;
    } finally {
      setSavingId(null);
      router.refresh();
    }
  }

  return { savingId, error, setError, run };
}
