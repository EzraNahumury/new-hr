export async function saveContract(body: Record<string, unknown>) {
  const res = await fetch("/api/admin/contract-deductions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || "Gagal menyimpan.");
}
