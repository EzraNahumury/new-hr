// Pesan error untuk ditampilkan di layar. Saat jaringan putus, browser melempar pesan bahasa
// Inggris yang berbeda-beda ("Failed to fetch", "NetworkError ...", "Load failed").
export function errorText(error: unknown, fallback: string): string {
  if (!(error instanceof Error) || !error.message) return fallback;
  if (/failed to fetch|networkerror|load failed/i.test(error.message)) {
    return "Koneksi internet bermasalah.";
  }
  return error.message;
}
