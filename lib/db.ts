import mysql from "mysql2/promise";

declare global {
  var __mysqlPool: mysql.Pool | undefined;
  var __mysqlPoolKey: string | undefined;
}

function requireEnv(name: string, fallback?: string) {
  const value = process.env[name] ?? fallback;

  if (!value) {
    throw new Error(`Missing environment variable: ${name}`);
  }

  return value;
}

export const dbConfig = {
  host: requireEnv("DB_HOST", "127.0.0.1"),
  port: Number(requireEnv("DB_PORT", "3306")),
  user: requireEnv("DB_USER", "root"),
  password: process.env.DB_PASSWORD ?? "",
  database: requireEnv("DB_NAME", "hris_payroll_app_v2"),
};

const poolKey = `${dbConfig.host}:${dbConfig.port}/${dbConfig.database}:${dbConfig.user}`;

// connectionLimit DIBATASI rendah: host (Hostinger shared MySQL) membatasi
// max_user_connections (sering ~25). Pool 30 koneksi bisa menembus batas itu saat jam sibuk
// (banyak login/absen bersamaan) -> koneksi ditolak/menggantung -> request hang ("Menyimpan...")
// -> gagal login / gagal absen untuk BANYAK orang. 8 memberi headroom aman; request HR cepat,
// jadi antrean (waitForConnections) cepat terurai.
const CONNECTION_LIMIT = Number(process.env.DB_CONNECTION_LIMIT ?? "8");
// Antrean tidak menambah koneksi ke host, jadi boleh panjang: menunggu sebentar lebih baik daripada
// ditolak. Dengan 200, sekitar 100 orang yang membuka presensi di detik yang sama sudah mendapat
// error "Queue limit reached.".
const QUEUE_LIMIT = 2000;

export const pool =
  global.__mysqlPool && global.__mysqlPoolKey === poolKey
    ? global.__mysqlPool
    : mysql.createPool({
        ...dbConfig,
        connectionLimit: Number.isFinite(CONNECTION_LIMIT) && CONNECTION_LIMIT > 0 ? CONNECTION_LIMIT : 8,
        waitForConnections: true,
        queueLimit: QUEUE_LIMIT,
        namedPlaceholders: true,
        enableKeepAlive: true,
        keepAliveInitialDelay: 10000,
        connectTimeout: 15000,
      });

// Cache pool di global untuk SEMUA environment (termasuk production). Mencegah pembuatan pool
// ganda bila modul ini dievaluasi lebih dari sekali, yang melipatgandakan jumlah koneksi aktif.
global.__mysqlPool = pool;
global.__mysqlPoolKey = poolKey;
