"use client";

/* eslint-disable @next/next/no-img-element */
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Camera, MapPin, RefreshCw, RotateCcw, Send, User } from "lucide-react";
import type { ApproverOption } from "@/lib/approvers";
import type { FreelanceSession } from "@/lib/attendance-freelance";
import { cn } from "@/lib/cn";
import { formatDate, formatMinutes } from "@/lib/format";
import { ApproverSelect, defaultApprover } from "@/features/approvals/ApproverSelect";

type AttendanceRole = { value: string; label: string; freelance: boolean };
type Today = { tanggal: string; jamMasuk: string | null; jamPulang: string | null; statusAbsensi: string | null } | null;
type Mode = "check-in" | "check-out";
type CheckInStatus = "hadir" | "izin" | "sakit" | "sakit_tanpa_surat";
type LocationSnapshot = { latitude: number; longitude: number; accuracy: number; capturedAt: number };
type GeofencePopup = { message: string; distanceMeters: number | null; maxRadiusMeters: number; targetLabel: string | null; placement: string | null };

// Kolom absensi.keterangan = VARCHAR(255).
const NOTE_MAX_LENGTH = 250;

const LOCATION_CACHE_KEY = "web_hr_last_location";
const LOCATION_CACHE_MAX_AGE = 2 * 60 * 1000;

const FILTERS: { id: string; label: string; css: string }[] = [
  { id: "normal", label: "Normal", css: "none" },
  { id: "clarendon", label: "Clarendon", css: "brightness(1.1) contrast(1.2) saturate(1.35)" },
  { id: "gingham", label: "Gingham", css: "brightness(1.05) sepia(0.12) hue-rotate(-10deg)" },
  { id: "moon", label: "Moon", css: "grayscale(1) brightness(1.1) contrast(1.1)" },
  { id: "lark", label: "Lark", css: "brightness(1.12) contrast(0.88) saturate(1.2)" },
  { id: "reyes", label: "Reyes", css: "sepia(0.22) brightness(1.1) contrast(0.85) saturate(0.75)" },
  { id: "juno", label: "Juno", css: "saturate(1.4) contrast(1.08) brightness(1.05)" },
  { id: "slumber", label: "Slumber", css: "saturate(0.66) brightness(1.05) sepia(0.1)" },
  { id: "valencia", label: "Valencia", css: "sepia(0.18) contrast(1.08) brightness(1.08) saturate(1.1)" },
];

const CHECK_IN_OPTIONS: { value: CheckInStatus; label: string; short: string; helper: string }[] = [
  { value: "hadir", label: "Masuk", short: "O", helper: "Selfie & lokasi wajib." },
  { value: "izin", label: "Izin / Off", short: "X", helper: "Isi keterangan, tanpa selfie." },
  { value: "sakit", label: "Sakit + Surat", short: "S", helper: "Upload surat sakit." },
  { value: "sakit_tanpa_surat", label: "Sakit", short: "SX", helper: "Isi keterangan sakit." },
];

// Karyawan dual: pilihan awal mengikuti sesi yang sedang berjalan. Dulu selalu "Reguler", jadi
// absen pulang freelance sering terkirim sebagai reguler, sesinya tidak pernah tertutup, dan jam
// kerjanya tetap 0 di payroll.
function initialRole(mode: Mode, roles: AttendanceRole[], today: Today, openFreelance: FreelanceSession | null) {
  const freelance = roles.find((r) => r.freelance);
  const regular = roles.find((r) => !r.freelance);
  if (freelance && openFreelance) return freelance.value;
  if (regular && today?.jamMasuk && !today.jamPulang) return regular.value;
  // Reguler hari ini sudah selesai -> absen masuk berikutnya pasti freelance.
  if (freelance && mode === "check-in" && today?.jamPulang) return freelance.value;
  return roles[0]?.value ?? "";
}

export function AttendanceCapture({
  mode,
  employeeName,
  employeeMeta,
  todayAttendance,
  scheduledShift = null,
  regularIsFreelance = false,
  approvers = [],
  roles = [],
  openFreelance = null,
  freelanceToday = [],
}: {
  mode: Mode;
  employeeName: string;
  employeeMeta: string;
  todayAttendance: Today;
  scheduledShift?: string | null;
  // Status utama / jabatannya freelance: absen "reguler"-nya dihitung sebagai jam freelance, jadi
  // tidak terikat jam pulang tetapi wajib mencatat pekerjaan dan disetujui atasan.
  regularIsFreelance?: boolean;
  approvers?: ApproverOption[];
  roles?: AttendanceRole[];
  openFreelance?: FreelanceSession | null; // sesi freelance yang belum absen pulang
  freelanceToday?: FreelanceSession[];
}) {
  const isCheckIn = mode === "check-in";
  const router = useRouter();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const watchIdRef = useRef<number | null>(null);
  const locationTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bestAccuracyRef = useRef<number | null>(null);
  const [isPending, startTransition] = useTransition();
  const [nowMins, setNowMins] = useState(() => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); });
  const [cameraReady, setCameraReady] = useState(false);
  const [locationReady, setLocationReady] = useState(false);
  const [locationPromptActive, setLocationPromptActive] = useState(true);
  const [isLocating, setIsLocating] = useState(false);
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [location, setLocation] = useState<{ latitude: number; longitude: number } | null>(null);
  const [locationAccuracy, setLocationAccuracy] = useState<number | null>(null);
  const [locationMessage, setLocationMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [checkInStatus, setCheckInStatus] = useState<CheckInStatus>("hadir");
  const [sickFile, setSickFile] = useState<File | null>(null);
  const [sickNote, setSickNote] = useState("");
  const [earlyLeaveNote, setEarlyLeaveNote] = useState("");
  const [geofencePopup, setGeofencePopup] = useState<GeofencePopup | null>(null);
  const [blockedPopup, setBlockedPopup] = useState<string | null>(null);
  const [showApprovalFields, setShowApprovalFields] = useState(false);
  const [approvalNote, setApprovalNote] = useState("");
  const [assignedApprover, setAssignedApprover] = useState(() => defaultApprover(approvers));
  const [workNote, setWorkNote] = useState(isCheckIn ? "" : openFreelance?.pekerjaan ?? "");
  const [filter, setFilter] = useState(FILTERS[0]);
  const [role, setRole] = useState<string>(() => initialRole(mode, roles, todayAttendance, openFreelance));

  const activeRole = roles.find((r) => r.value === role) ?? roles[0] ?? null;
  const multiRole = roles.length > 1;
  // Hanya karyawan DUAL (punya >1 status, salah satunya freelance) yang pakai alur absensi
  // freelance TERPISAH (tabel absensi_freelance). Freelancer MURNI (status tunggal = freelance)
  // tetap pakai alur reguler → tercatat di tabel `absensi` & dibaca Manajemen Absensi + Summary
  // Payroll Freelance seperti biasa. (Dulu freelancer murni salah masuk ke absensi_freelance.)
  const isFreelanceRole = multiRole && !!activeRole?.freelance;
  // Izin/sakit hanya meniadakan absen pulang REGULER; sesi freelance tetap harus bisa ditutup.
  const isCheckOutBlocked = !isCheckIn && !isFreelanceRole && (todayAttendance?.statusAbsensi === "izin" || todayAttendance?.statusAbsensi === "sakit");
  // Absen pulang freelance: catat pekerjaan + pilih atasan yang menyetujui jamnya.
  const needsWorkNote = !isCheckIn && !isCheckOutBlocked && (isFreelanceRole || regularIsFreelance);

  const needsSelfie = isFreelanceRole || !isCheckIn || checkInStatus === "hadir";
  const needsSickProof = !isFreelanceRole && isCheckIn && checkInStatus === "sakit";
  const showsNote = !isFreelanceRole && isCheckIn && (checkInStatus === "izin" || checkInStatus === "sakit" || checkInStatus === "sakit_tanpa_surat");
  const noteIsRequired = !isFreelanceRole && isCheckIn && (checkInStatus === "izin" || checkInStatus === "sakit_tanpa_surat");

  const isEarlyLeaveNow = (() => {
    if (isCheckIn || regularIsFreelance) return false;
    const jamMasuk = todayAttendance?.jamMasuk;
    if (!jamMasuk) return false;
    const CO: Record<string, number> = { pagi: 990, lembur: 1200, siang: 1200, pagi_full: 990, pagi_short: 870, siang_sore: 990, jne_pagi: 930, jne_siang: 1230, jne_minggu: 1170 };
    const shift = scheduledShift && scheduledShift in CO ? scheduledShift : "pagi";
    return nowMins < (CO[shift] ?? 990);
  })();

  useEffect(() => { const id = setInterval(() => { const d = new Date(); setNowMins(d.getHours() * 60 + d.getMinutes()); }, 60_000); return () => clearInterval(id); }, []);

  const stopLocationTracking = useCallback(() => {
    if (watchIdRef.current !== null) { navigator.geolocation.clearWatch(watchIdRef.current); watchIdRef.current = null; }
    if (locationTimeoutRef.current) { clearTimeout(locationTimeoutRef.current); locationTimeoutRef.current = null; }
  }, []);

  const applySnapshot = useCallback((s: LocationSnapshot) => {
    if (bestAccuracyRef.current === null || s.accuracy < bestAccuracyRef.current) {
      bestAccuracyRef.current = s.accuracy;
      setLocation({ latitude: s.latitude, longitude: s.longitude });
      setLocationAccuracy(s.accuracy);
      setLocationReady(true);
      setLocationPromptActive(false);
      setLocationMessage(`Lokasi diperbarui. Akurasi ~${Math.round(s.accuracy)} m.`);
      try { sessionStorage.setItem(LOCATION_CACHE_KEY, JSON.stringify(s)); } catch {}
    }
  }, []);

  const startLocationTracking = useCallback((forceRefresh = false) => {
    if (!navigator.geolocation) { setLocationPromptActive(false); setErrorMessage("Browser tidak mendukung GPS lokasi."); return; }
    stopLocationTracking();
    bestAccuracyRef.current = null;
    setIsLocating(true); setLocationPromptActive(true); setLocationMessage("Mencari lokasi saat ini..."); setErrorMessage("");
    if (!forceRefresh) {
      try {
        const saved = sessionStorage.getItem(LOCATION_CACHE_KEY);
        if (saved) { const p = JSON.parse(saved) as LocationSnapshot; if (Date.now() - p.capturedAt <= LOCATION_CACHE_MAX_AGE) applySnapshot(p); else sessionStorage.removeItem(LOCATION_CACHE_KEY); }
      } catch {}
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => applySnapshot({ latitude: pos.coords.latitude, longitude: pos.coords.longitude, accuracy: pos.coords.accuracy, capturedAt: Date.now() }),
      () => { setErrorMessage("Izin lokasi dibutuhkan untuk presensi."); setLocationPromptActive(false); },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 },
    );
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => { applySnapshot({ latitude: pos.coords.latitude, longitude: pos.coords.longitude, accuracy: pos.coords.accuracy, capturedAt: Date.now() }); if (pos.coords.accuracy <= 30) { setIsLocating(false); stopLocationTracking(); } },
      () => { setIsLocating(false); setLocationPromptActive(false); setErrorMessage("Izin lokasi dibutuhkan untuk presensi."); },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 },
    );
    locationTimeoutRef.current = setTimeout(() => {
      setIsLocating(false); setLocationPromptActive(false); stopLocationTracking();
      const best = bestAccuracyRef.current;
      if (best !== null) {
        setLocationMessage(
          best > 100
            ? `Akurasi GPS masih rendah (~${Math.round(best)} m). Aktifkan "Lokasi presisi tinggi" di HP, keluar dari dalam ruangan, lalu tekan Refresh.`
            : `Lokasi terbaik ditemukan. Akurasi ~${Math.round(best)} m.`,
        );
      } else {
        setErrorMessage("Lokasi belum berhasil didapatkan. Coba tekan Refresh.");
      }
    }, 25000);
  }, [applySnapshot, stopLocationTracking]);

  useEffect(() => {
    let active = true;
    const t = window.setTimeout(() => startLocationTracking(), 0);
    (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: false });
        if (!active) { stream.getTracks().forEach((tr) => tr.stop()); return; }
        streamRef.current = stream;
        if (videoRef.current) videoRef.current.srcObject = stream;
        setCameraReady(true);
      } catch { setErrorMessage("Izin kamera dibutuhkan untuk selfie presensi."); }
    })();
    return () => { active = false; window.clearTimeout(t); stopLocationTracking(); streamRef.current?.getTracks().forEach((tr) => tr.stop()); };
  }, [startLocationTracking, stopLocationTracking]);

  // Elemen <video> dibuat ulang tiap kali kamera disembunyikan lalu ditampilkan lagi (ambil ulang,
  // ganti jenis presensi, ganti role), jadi stream-nya harus dipasang lagi.
  const showsCamera = needsSelfie && !isCheckOutBlocked && !photoDataUrl;
  useEffect(() => { if (showsCamera && videoRef.current && streamRef.current) videoRef.current.srcObject = streamRef.current; }, [showsCamera]);

  function captureSelfie() {
    const video = videoRef.current, canvas = canvasRef.current;
    if (!video || !canvas) { setErrorMessage("Kamera belum siap."); return; }
    canvas.width = video.videoWidth || 720; canvas.height = video.videoHeight || 960;
    const ctx = canvas.getContext("2d");
    if (!ctx) { setErrorMessage("Gagal memproses selfie."); return; }
    ctx.save(); ctx.translate(canvas.width, 0); ctx.scale(-1, 1); ctx.filter = filter.css;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height); ctx.restore();
    setPhotoDataUrl(canvas.toDataURL("image/jpeg", 0.9)); setErrorMessage("");
  }

  function submit() {
    if (isCheckOutBlocked) { setErrorMessage("Status izin/sakit hari ini tidak memerlukan presensi pulang."); return; }
    if (needsWorkNote) {
      if (!workNote.trim()) { setErrorMessage("Isi dulu pekerjaan yang kamu kerjakan."); return; }
      if (approvers.length > 0 && !assignedApprover) { setErrorMessage("Pilih atasan yang menyetujui jam kerjamu."); return; }
    }
    if (!isFreelanceRole) {
      if (needsSickProof && !sickFile) { setErrorMessage("Upload bukti sakit dulu."); return; }
      if (noteIsRequired && !sickNote.trim()) { setErrorMessage("Keterangan wajib diisi."); return; }
      if (isEarlyLeaveNow && !earlyLeaveNote.trim()) { setErrorMessage("Pulang lebih awal — wajib isi keterangan dulu."); return; }
    }
    if (needsSelfie && (!photoDataUrl || !location)) { setErrorMessage(!photoDataUrl ? "Ambil selfie dulu." : "Lokasi belum tersedia."); return; }
    setErrorMessage(""); setSuccessMessage("");
    // Jaringan putus melempar error; tanpa catch, transition meneruskannya ke halaman error dan
    // selfie yang sudah diambil hilang.
    startTransition(() => send().catch(() => setErrorMessage("Koneksi internet bermasalah. Presensi belum terkirim, coba kirim lagi.")));
  }

  async function send() {
    // Role FREELANCE → endpoint terpisah (absensi_freelance): selfie + GPS + pekerjaan.
    if (isFreelanceRole) {
      const fEndpoint = isCheckIn
        ? "/api/employee/attendance/freelance/check-in"
        : "/api/employee/attendance/freelance/check-out";
      const fres = await fetch(fEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ photoDataUrl, latitude: location?.latitude, longitude: location?.longitude, accuracy: locationAccuracy ?? undefined, keterangan: workNote.trim() || undefined, assignedApproverUserId: isCheckIn ? undefined : assignedApprover || undefined }),
      });
      const fresult = await fres.json().catch(() => ({})) as { message?: string; geofence?: GeofencePopup };
      if (!fres.ok) {
        if (fres.status === 403 && fresult.geofence) setGeofencePopup({ message: fresult.message || "Di luar radius presensi.", distanceMeters: fresult.geofence.distanceMeters, maxRadiusMeters: fresult.geofence.maxRadiusMeters, targetLabel: fresult.geofence.targetLabel, placement: fresult.geofence.placement });
        else setErrorMessage(fresult.message || "Presensi freelance gagal disimpan.");
        return;
      }
      setSuccessMessage(fresult.message || (isCheckIn ? "Presensi masuk freelance tersimpan." : "Presensi pulang freelance tersimpan."));
      setPhotoDataUrl(null); setWorkNote("");
      router.refresh();
      return;
    }
    const endpoint = isCheckIn ? "/api/employee/attendance/check-in" : "/api/employee/attendance/check-out";
    let res: Response;
    if (isCheckIn) {
      const fd = new FormData();
      fd.append("status", checkInStatus);
      fd.append("keterangan", checkInStatus === "hadir" && showApprovalFields ? approvalNote : sickNote);
      if (assignedApprover) fd.append("assignedApproverUserId", assignedApprover);
      if (checkInStatus === "hadir") {
        fd.append("photoDataUrl", photoDataUrl ?? "");
        fd.append("latitude", String(location?.latitude ?? ""));
        fd.append("longitude", String(location?.longitude ?? ""));
        fd.append("accuracy", String(locationAccuracy ?? ""));
      } else if (sickFile) fd.append("sickProof", sickFile);
      res = await fetch(endpoint, { method: "POST", body: fd });
    } else {
      res = await fetch(endpoint, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ photoDataUrl, latitude: location?.latitude, longitude: location?.longitude, accuracy: locationAccuracy ?? undefined, keterangan: (needsWorkNote ? workNote : earlyLeaveNote).trim() || undefined, assignedApproverUserId: assignedApprover || undefined }),
      });
    }
    const result = await res.json().catch(() => ({})) as { message?: string; blocked?: boolean; needApproval?: boolean; earlyLeave?: boolean; geofence?: GeofencePopup };
    if (!res.ok) {
      if (result.needApproval || result.earlyLeave) { setShowApprovalFields(true); setErrorMessage(result.message || "Terlambat / pulang awal. Isi keterangan (+ pilih atasan), lalu submit lagi."); }
      else if (res.status === 403 && result.blocked) setBlockedPopup(result.message || "Absensi diblokir. Hubungi admin.");
      else if (res.status === 403 && result.geofence) setGeofencePopup({ message: result.message || "Di luar radius presensi.", distanceMeters: result.geofence.distanceMeters, maxRadiusMeters: result.geofence.maxRadiusMeters, targetLabel: result.geofence.targetLabel, placement: result.geofence.placement });
      else setErrorMessage(result.message || "Presensi gagal disimpan.");
      return;
    }
    setSuccessMessage(result.message || (isCheckIn ? "Presensi masuk berhasil disimpan." : "Presensi pulang berhasil disimpan."));
    if (isCheckIn) { setCheckInStatus("hadir"); setSickFile(null); setSickNote(""); setPhotoDataUrl(null); setShowApprovalFields(false); setApprovalNote(""); setAssignedApprover(defaultApprover(approvers)); }
    router.refresh();
  }

  // Sesi yang belum ditutup dari hari sebelumnya ikut ditampilkan.
  const freelanceSessions = openFreelance && !freelanceToday.some((s) => s.id === openFreelance.id) ? [openFreelance, ...freelanceToday] : freelanceToday;
  const regularOpen = !!todayAttendance?.jamMasuk && !todayAttendance.jamPulang;
  const openSince = openFreelance ? `${formatDate(openFreelance.tanggal)} ${openFreelance.jamMasuk ?? ""}`.trim() : "";
  const roleHint = !multiRole
    ? null
    : isCheckIn
      ? openFreelance
        ? { text: `Sesi freelance sejak ${openSince} belum absen pulang. Tutup dulu sebelum absen masuk lagi.`, link: true }
        : isFreelanceRole && regularOpen
          ? { text: "Absen reguler hari ini belum absen pulang. Tutup dulu sebelum mulai freelance.", link: true }
          : null
      : isFreelanceRole && !openFreelance
        ? { text: "Belum ada sesi freelance yang berjalan. Kalau tadi absen masuk sebagai reguler, pilih reguler.", link: false }
        : !isFreelanceRole && openFreelance
          ? { text: `Sesi freelance sejak ${openSince} masih berjalan. Pilih Freelance untuk menutupnya.`, link: false }
          : null;

  const mapUrl = location ? `https://www.google.com/maps?q=${location.latitude},${location.longitude}&z=18&output=embed` : null;

  return (
    <div className="space-y-4">
      {blockedPopup ? <Popup title="Absensi Diblokir" body={blockedPopup} onClose={() => setBlockedPopup(null)} /> : null}
      {geofencePopup ? (
        <Popup title="Presensi Ditolak" body={geofencePopup.message} onClose={() => setGeofencePopup(null)}>
          {geofencePopup.distanceMeters !== null ? (
            <div className="rounded-lg border border-line bg-surface-2 px-4 py-3 text-center">
              <p className="text-[12px] text-ink-2">Jarak Anda sekarang</p>
              <p className="nums mt-1 text-2xl font-bold text-primary">{Math.round(geofencePopup.distanceMeters)} m</p>
              <p className="mt-0.5 text-[12px] text-ink-2">Maks: {geofencePopup.maxRadiusMeters} m{geofencePopup.targetLabel ? ` · ${geofencePopup.targetLabel}` : ""}</p>
            </div>
          ) : null}
        </Popup>
      ) : null}

      {/* Menempel di bawah header: di HP tombol kirim ada jauh di bawah, pesannya harus tetap terlihat. */}
      {errorMessage ? <div role="alert" className="sticky top-[72px] z-10 rounded-lg border border-danger/30 bg-danger-weak px-4 py-3 text-[13px] text-danger">{errorMessage}</div> : null}
      {successMessage ? <div role="status" className="sticky top-[72px] z-10 rounded-lg border border-success/30 bg-success-weak px-4 py-3 text-[13px] text-success">{successMessage}</div> : null}

      {multiRole ? (
        <div className="rounded-xl border border-primary/30 bg-primary-weak/50 px-4 py-3">
          <label className="text-[12px] font-medium text-ink-2">Absen sebagai</label>
          <select
            value={role}
            onChange={(e) => { setRole(e.target.value); setErrorMessage(""); setSuccessMessage(""); setPhotoDataUrl(null); }}
            className="mt-1 h-10 w-full rounded-md border border-line bg-surface px-3 text-sm font-medium text-ink focus:border-primary sm:max-w-xs"
          >
            {roles.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
          </select>
          {isFreelanceRole ? (
            <p className="mt-1.5 text-[12px] text-ink-2">Mode freelance, dihitung per jam. Absen pulangnya juga pilih Freelance supaya sesinya tertutup.</p>
          ) : null}
          {roleHint && !successMessage ? (
            <p role="status" className="mt-2 rounded-md border border-warning/30 bg-warning-weak px-3 py-2 text-[12px] text-warning">
              {roleHint.text}
              {roleHint.link ? <> <Link href="/employee/check-out" className="font-semibold underline">Buka absen pulang</Link></> : null}
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,0.85fr)]">
        {/* Capture card */}
        <section className="overflow-hidden rounded-xl border border-line bg-surface" style={{ boxShadow: "var(--shadow-sm)" }}>
          <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-10 w-10 flex-none items-center justify-center rounded-lg bg-primary text-on-primary"><Camera className="h-5 w-5" /></span>
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-muted">Presensi aktif</p>
                <h3 className="truncate text-base font-semibold text-ink">{isCheckIn ? "Check-In Selfie" : "Check-Out Selfie"}</h3>
              </div>
            </div>
            <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium", cameraReady ? "bg-success-weak text-success" : "bg-warning-weak text-warning")}>
              <span className={cn("h-1.5 w-1.5 rounded-full", cameraReady ? "bg-success" : "animate-pulse bg-warning")} />
              {cameraReady ? "Aktif" : "Menyiapkan"}
            </span>
          </div>

          <div className="p-5">
            {isCheckIn && !isFreelanceRole ? (
              <div className="mb-5">
                <p className="mb-2 text-xs font-medium text-muted">Jenis presensi</p>
                <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-2">
                  {CHECK_IN_OPTIONS.map((o) => {
                    const sel = checkInStatus === o.value;
                    return (
                      <button key={o.value} type="button" onClick={() => { setCheckInStatus(o.value); setSickFile(null); setErrorMessage(""); }}
                        className={cn("flex flex-col items-start gap-0.5 rounded-lg border px-3.5 py-2.5 text-left transition-colors", sel ? "border-primary/40 bg-primary-weak" : "border-line bg-surface hover:bg-surface-2")}>
                        <div className="flex w-full items-center justify-between gap-2">
                          <span className={cn("text-sm font-semibold", sel ? "text-primary" : "text-ink")}>{o.label}</span>
                          <span className={cn("rounded px-1.5 py-0.5 text-[10px] font-semibold", sel ? "bg-primary text-on-primary" : "bg-surface-2 text-ink-2")}>{o.short}</span>
                        </div>
                        <span className="text-[11px] text-ink-2">{o.helper}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}

            <div className="mx-auto w-full max-w-[360px]">
              {needsSelfie ? <div className="mb-2 rounded-lg border border-warning/30 bg-warning-weak px-3 py-2 text-[12px] text-warning">Arahkan kamera separuh badan sampai terlihat bajunya.</div> : null}
              <div className="overflow-hidden rounded-xl border border-line bg-black">
                {isCheckIn && !needsSelfie ? (
                  <div className="flex aspect-[4/5] items-center justify-center bg-surface-2 px-5 text-center text-[13px] text-ink-2">Untuk {checkInStatus === "sakit" ? "sakit + surat, upload bukti" : checkInStatus === "sakit_tanpa_surat" ? "sakit tanpa surat, isi keterangan" : "izin/off, isi keterangan"}. Selfie tidak wajib.</div>
                ) : isCheckOutBlocked ? (
                  <div className="flex aspect-[4/5] items-center justify-center bg-surface-2 px-5 text-center text-[13px] text-ink-2">Presensi pulang dinonaktifkan untuk status izin/sakit.</div>
                ) : !photoDataUrl ? (
                  <video ref={videoRef} autoPlay playsInline muted style={{ filter: filter.css }} className="aspect-[4/5] w-full -scale-x-100 bg-black object-cover" />
                ) : (
                  <div className="relative">
                    <img src={photoDataUrl} alt="Selfie presensi" className="aspect-[4/5] w-full object-cover" />
                    <button type="button" onClick={() => setPhotoDataUrl("")} aria-label="Ambil ulang" className="absolute right-2 top-2 flex h-9 w-9 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur hover:bg-black/75"><RotateCcw className="h-4 w-4" /></button>
                  </div>
                )}
              </div>
            </div>

            {needsSelfie && !isCheckOutBlocked && !photoDataUrl ? (
              <div className="mt-3 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                <div className="flex gap-3 pb-1">
                  {FILTERS.map((f) => (
                    <button key={f.id} type="button" onClick={() => setFilter(f)} className="flex flex-none flex-col items-center gap-1.5">
                      <span className={cn("h-11 w-11 overflow-hidden rounded-lg border-2", filter.id === f.id ? "border-primary" : "border-transparent")}>
                        <span className="block h-full w-full" style={{ background: "linear-gradient(135deg,#f5c8a0,#a8d5c8 45%,#c8a8e8)", filter: f.css }} />
                      </span>
                      <span className={cn("text-[9px] font-medium", filter.id === f.id ? "text-primary" : "text-ink-2")}>{f.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            <canvas ref={canvasRef} className="hidden" />

            <div className="mt-5 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
              {needsSelfie && !isCheckOutBlocked ? (
                <button type="button" onClick={captureSelfie} className="inline-flex h-11 items-center justify-center gap-2 rounded-md bg-primary px-5 text-sm font-medium text-on-primary hover:bg-primary-strong">
                  <Camera className="h-4 w-4" /> {photoDataUrl ? "Ambil Ulang" : "Ambil Selfie"}
                </button>
              ) : null}
              <button type="button" onClick={submit} disabled={isPending || isCheckOutBlocked} className="inline-flex h-11 items-center justify-center gap-2 rounded-md border border-line bg-surface px-5 text-sm font-medium text-ink hover:bg-surface-2 disabled:opacity-60">
                {isPending ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent" /> : <Send className="h-4 w-4" />}
                {isPending ? "Menyimpan…" : `Kirim Presensi ${isCheckIn ? "Masuk" : "Pulang"}${multiRole ? (isFreelanceRole ? " Freelance" : " Reguler") : ""}`}
              </button>
            </div>

            {/* Freelance: pekerjaan yang dikerjakan (opsional saat masuk, wajib saat pulang) */}
            {isCheckIn && isFreelanceRole ? (
              <div className="mt-5 rounded-xl border border-line bg-surface-2 p-4">
                <label htmlFor="rencana-kerja" className="text-sm font-medium text-ink">Pekerjaan yang akan dikerjakan (opsional)</label>
                <textarea id="rencana-kerja" value={workNote} onChange={(e) => setWorkNote(e.target.value)} rows={2} maxLength={500} placeholder="Contoh: bantu packing order." className="mt-2 w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-primary" />
                <p className="mt-1 text-[11px] text-ink-2">Bisa dilengkapi lagi saat absen pulang.</p>
              </div>
            ) : null}
            {needsWorkNote ? (
              <ApprovalBox tone="info" title="Catat pekerjaanmu. Jam kerja dihitung setelah disetujui atasan." note={workNote} setNote={setWorkNote} noteLabel="Pekerjaan yang dikerjakan" notePlaceholder="Contoh: finishing 40 pcs jersey, packing." noteMaxLength={isFreelanceRole ? 500 : NOTE_MAX_LENGTH} approvers={approvers} approver={assignedApprover} setApprover={setAssignedApprover} />
            ) : null}
            {/* Early-leave (check-out) */}
            {!isCheckIn && !needsWorkNote && (isEarlyLeaveNow || showApprovalFields) ? (
              <ApprovalBox tone="warning" title="Kamu pulang lebih awal. Wajib isi keterangan." note={earlyLeaveNote} setNote={setEarlyLeaveNote} noteLabel="Keterangan pulang awal" approvers={approvers} approver={assignedApprover} setApprover={setAssignedApprover} />
            ) : null}
            {/* Late (check-in) */}
            {isCheckIn && !isFreelanceRole && showApprovalFields ? (
              <ApprovalBox tone="info" title="Kamu datang terlambat. Isi keterangan & pilih atasan." note={approvalNote} setNote={setApprovalNote} noteLabel="Keterangan keterlambatan" approvers={approvers} approver={assignedApprover} setApprover={setAssignedApprover} />
            ) : null}

            {/* Sick / note */}
            {isCheckIn && (needsSickProof || showsNote) ? (
              <div className="mt-5 space-y-4 rounded-xl border border-line bg-surface-2 p-4">
                {needsSickProof ? (
                  <div>
                    <p className="text-sm font-medium text-ink">Upload bukti sakit</p>
                    <input type="file" accept=".jpg,.jpeg,.png,.webp,.pdf" onChange={(e) => setSickFile(e.target.files?.[0] ?? null)} className="mt-2 block w-full text-sm text-ink file:mr-3 file:rounded-md file:border-0 file:bg-primary file:px-3 file:py-1.5 file:text-sm file:text-on-primary" />
                  </div>
                ) : null}
                {showsNote ? (
                  <div>
                    <p className="text-sm font-medium text-ink">Keterangan</p>
                    <textarea value={sickNote} onChange={(e) => setSickNote(e.target.value)} rows={3} maxLength={NOTE_MAX_LENGTH} placeholder={checkInStatus === "izin" ? "Contoh: izin keperluan keluarga / off." : "Contoh: demam, istirahat di rumah."} className="mt-2 w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-primary" />
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        </section>

        {/* Info column */}
        <section className="space-y-4">
          <Panel label={multiRole ? "Absen reguler hari ini" : "Status hari ini"}>
            <div className="grid grid-cols-3 gap-2">
              {[["Tanggal", todayAttendance?.tanggal], ["Masuk", todayAttendance?.jamMasuk], ["Pulang", todayAttendance?.jamPulang]].map(([k, v]) => (
                <div key={k} className="rounded-lg bg-surface-2 px-3 py-2">
                  <p className="text-[10px] text-ink-2">{k}</p>
                  <p className="nums mt-0.5 text-[13px] font-semibold text-ink">{v || "-"}</p>
                </div>
              ))}
            </div>
          </Panel>

          {multiRole ? (
            <Panel label="Sesi freelance hari ini" action={<Link href="/employee/attendance-history" className="text-[11px] font-medium text-primary hover:underline">Lihat riwayat</Link>}>
              {freelanceSessions.length === 0 ? (
                <p className="text-[13px] text-ink-2">Belum ada sesi freelance hari ini.</p>
              ) : (
                <ul className="space-y-2">
                  {freelanceSessions.map((s) => (
                    <li key={s.id} className="rounded-lg bg-surface-2 px-3 py-2">
                      <div className="grid grid-cols-3 gap-2">
                        {[["Tanggal", formatDate(s.tanggal)], ["Masuk", s.jamMasuk], ["Pulang", s.jamPulang]].map(([k, v]) => (
                          <div key={k}>
                            <p className="text-[10px] text-ink-2">{k}</p>
                            <p className="nums mt-0.5 text-[13px] font-semibold text-ink">{v || "-"}</p>
                          </div>
                        ))}
                      </div>
                      <p className="mt-1.5 text-[11px] text-ink-2">
                        {s.totalMenit === null ? "Masih berjalan, belum absen pulang." : `Durasi ${formatMinutes(s.totalMenit)}${s.approvalStatus === "pending" ? ", menunggu atasan" : s.approvalStatus === "rejected" ? ", ditolak atasan" : ""}`}
                      </p>
                      {s.pekerjaan ? <p className="mt-0.5 break-words text-[11px] text-ink-2">{s.pekerjaan}</p> : null}
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          ) : null}

          <Panel label="Izin device" action={<button type="button" onClick={() => startLocationTracking(true)} className="inline-flex items-center gap-1.5 rounded-md border border-line px-2.5 py-1 text-[11px] font-medium text-ink hover:bg-surface-2"><RefreshCw className={cn("h-3 w-3", isLocating && "animate-spin")} /> {isLocating ? "Mencari…" : "Refresh"}</button>}>
            <div className="space-y-2">
              <DeviceRow ok={cameraReady} icon={<Camera className="h-4 w-4" />} label="Kamera" value={cameraReady ? "Diizinkan" : "Menunggu izin"} />
              <DeviceRow ok={locationReady} icon={<MapPin className="h-4 w-4" />} label="Lokasi" value={locationReady ? "Diizinkan" : isLocating ? "Sedang mencari…" : locationPromptActive ? "Meminta izin…" : "Belum diizinkan"} badge={locationAccuracy ? `~${Math.round(locationAccuracy)} m` : undefined} />
              {location ? <div className="rounded-lg bg-surface-2 px-3 py-2 text-[11px] nums text-ink-2">{location.latitude.toFixed(6)}, {location.longitude.toFixed(6)}</div> : null}
              {locationAccuracy !== null && locationAccuracy > 100 ? (
                <div className="rounded-lg border border-warning/40 bg-warning-weak px-3 py-2 text-[11px] leading-relaxed text-warning">
                  Akurasi GPS rendah (~{Math.round(locationAccuracy)} m) — titik lokasi bisa meleset jauh. Aktifkan GPS / &quot;Lokasi presisi tinggi&quot;, keluar ruangan, lalu tekan Refresh sampai akurasi &lt; 50 m.
                </div>
              ) : null}
            </div>
            {locationMessage ? <p className="mt-3 text-[11px] text-ink-2">{locationMessage}</p> : null}
          </Panel>

          <div className="overflow-hidden rounded-xl border border-line bg-surface" style={{ boxShadow: "var(--shadow-sm)" }}>
            <div className="flex items-center justify-between px-5 pt-4">
              <p className="text-xs font-medium text-muted">Lokasi saat ini</p>
              {location ? <a href={`https://www.google.com/maps?q=${location.latitude},${location.longitude}`} target="_blank" rel="noopener noreferrer" className="text-[11px] font-medium text-primary hover:underline">Buka Maps</a> : null}
            </div>
            <div className="mt-3 bg-surface-2">
              {mapUrl ? <iframe title="Peta lokasi" src={mapUrl} className="block h-[220px] w-full border-0" loading="lazy" referrerPolicy="no-referrer-when-downgrade" /> : <div className="flex h-[220px] items-center justify-center px-6 text-center text-[13px] text-ink-2">Menunggu izin lokasi untuk menampilkan peta.</div>}
            </div>
          </div>

          <Panel label="Karyawan">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-primary-weak text-primary"><User className="h-5 w-5" /></span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-ink">{employeeName}</p>
                <p className="truncate text-[11px] text-ink-2">{employeeMeta}</p>
              </div>
            </div>
          </Panel>
        </section>
      </div>
    </div>
  );
}

function Panel({ label, action, children }: { label: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-line bg-surface p-5" style={{ boxShadow: "var(--shadow-sm)" }}>
      <div className="mb-3 flex items-center justify-between gap-3"><p className="text-xs font-medium text-muted">{label}</p>{action}</div>
      {children}
    </div>
  );
}

function DeviceRow({ ok, icon, label, value, badge }: { ok: boolean; icon: React.ReactNode; label: string; value: string; badge?: string }) {
  return (
    <div className="flex items-center gap-3 rounded-lg bg-surface-2 px-3 py-2.5">
      <span className={cn("flex h-8 w-8 flex-none items-center justify-center rounded-lg", ok ? "bg-success-weak text-success" : "bg-warning-weak text-warning")}>{icon}</span>
      <div className="min-w-0 flex-1"><p className="text-[12px] font-semibold text-ink">{label}</p><p className="text-[11px] text-ink-2">{value}</p></div>
      {badge ? <span className="nums rounded-md bg-surface px-2 py-0.5 text-[10px] font-medium text-ink-2">{badge}</span> : null}
    </div>
  );
}

function ApprovalBox({ tone, title, note, setNote, noteLabel, notePlaceholder, noteMaxLength = NOTE_MAX_LENGTH, approvers, approver, setApprover }: { tone: "warning" | "info"; title: string; note: string; setNote: (v: string) => void; noteLabel: string; notePlaceholder?: string; noteMaxLength?: number; approvers: ApproverOption[]; approver: string; setApprover: (v: string) => void }) {
  const toneCls = tone === "warning" ? "border-warning/30 bg-warning-weak" : "border-info/30 bg-info-weak";
  return (
    <div className={cn("mt-5 space-y-4 rounded-xl border p-4", toneCls)}>
      <p className="text-[13px] text-ink">{title}</p>
      <div>
        <label htmlFor="approval-note" className="text-sm font-medium text-ink">{noteLabel}</label>
        <textarea id="approval-note" value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={noteMaxLength} placeholder={notePlaceholder} className="mt-2 w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-primary" />
      </div>
      {approvers.length > 0 ? (
        <div>
          <label htmlFor="approval-atasan" className="text-sm font-medium text-ink">Atasan tujuan approval</label>
          <ApproverSelect id="approval-atasan" options={approvers} value={approver} onChange={setApprover} className="mt-2 h-10 w-full rounded-md border border-line bg-surface px-3 text-sm text-ink focus:border-primary" />
          <p className="mt-1 text-[11px] text-ink-2">Kehadiran dihitung setelah disetujui atasan.</p>
        </div>
      ) : null}
    </div>
  );
}

function Popup({ title, body, children, onClose }: { title: string; body: string; children?: React.ReactNode; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-md overflow-hidden rounded-xl border border-line bg-surface" style={{ boxShadow: "var(--shadow-lg)" }}>
        <div className="border-b border-line px-5 py-4"><h4 className="text-base font-semibold text-ink">{title}</h4><p className="mt-1 text-sm text-ink-2">{body}</p></div>
        {children ? <div className="px-5 py-4">{children}</div> : null}
        <div className="flex justify-end border-t border-line px-5 py-3"><button type="button" onClick={onClose} className="h-10 rounded-md bg-primary px-5 text-sm font-medium text-on-primary hover:bg-primary-strong">Mengerti</button></div>
      </div>
    </div>
  );
}
