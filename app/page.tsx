import LoginClient from "./LoginClient";

// Render per-request (never statically prerendered / CDN-cached). Without this
// the login page was emitted as a static HTML file; after each deploy the build
// produces new hashed JS chunk names, but Hostinger's CDN / the browser kept
// serving the OLD cached HTML which still pointed at the previous build's chunks
// (/_next/static/chunks/<oldhash>.js). Those 404 -> React can't hydrate -> every
// button is dead ("ngga bisa klik login"), until the stale cache expires.
// force-dynamic makes Next serve this document with Cache-Control: no-store, so
// the HTML always references the live build's chunks.
export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

export default function Home() {
  return <LoginClient />;
}
