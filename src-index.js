const COOKIE = "berfista_session";
const SESSION_SECONDS = 7 * 24 * 60 * 60;

function bytesToBase64Url(bytes) {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function base64UrlToBytes(value) {
  const s = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = s + "=".repeat((4 - s.length % 4) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, c => c.charCodeAt(0));
}
async function hmac(value, secret) {
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]
  );
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value)));
}
async function validSession(request, env) {
  const cookieHeader = request.headers.get("Cookie") || "";
  const item = cookieHeader.split(";").map(x => x.trim()).find(x => x.startsWith(COOKIE + "="));
  if (!item) return false;
  try {
    const token = item.slice(COOKIE.length + 1).split(".");
    if (token.length !== 2) return false;
    const expires = Number(token[0]);
    if (!Number.isFinite(expires) || expires < Math.floor(Date.now() / 1000)) return false;
    const expected = await hmac(token[0], env.SESSION_SECRET);
    const supplied = base64UrlToBytes(token[1]);
    if (expected.length !== supplied.length) return false;
    let diff = 0;
    for (let i = 0; i < expected.length; i++) diff |= expected[i] ^ supplied[i];
    return diff === 0;
  } catch { return false; }
}
function loginPage(error = "") {
  return new Response(`<!doctype html><html lang="tr"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#fff0f6"><title>BERFISTA • Özel giriş</title>
<style>
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;background:linear-gradient(145deg,#fff7fb,#f0eafb);font-family:-apple-system,BlinkMacSystemFont,sans-serif;color:#493b45}
main{width:min(100%,390px);background:#fff;border:1px solid #f0e3e9;border-radius:26px;padding:28px;box-shadow:0 12px 40px #9c708322;text-align:center}
h1{font-family:Georgia,serif;margin:4px 0 8px}p{color:#947f8b;font-size:14px;line-height:1.5}
input{width:100%;padding:14px;border:1px solid #e9dbe3;border-radius:13px;font-size:16px;margin:14px 0}
button{width:100%;padding:14px;border:0;border-radius:13px;background:#d98eaa;color:white;font-size:16px;font-weight:700}
.err{color:#b5475c;min-height:20px;font-size:13px}
</style><main><div style="font-size:34px">🎀</div><h1>berfista ♡</h1>
<p>Bu küçük dünya yalnızca size ait.<br>Devam etmek için ortak parolanızı girin.</p>
<form method="POST" action="/__login"><input name="password" type="password" autocomplete="current-password" placeholder="Özel parola" required autofocus>
<button type="submit">Giriş yap ♡</button></form><div class="err">${error}</div></main></html>`, {
    status: 200, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" }
  });
}
function cookie(value, maxAge) {
  return `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/__login") return loginPage();
    if (request.method === "POST" && url.pathname === "/__login") {
      const origin = request.headers.get("Origin");
      if (origin && origin !== url.origin) return new Response("Forbidden", { status: 403 });
      const form = await request.formData();
      const supplied = String(form.get("password") || "");
      const [a, b] = await Promise.all([
        crypto.subtle.digest("SHA-256", new TextEncoder().encode(supplied)),
        crypto.subtle.digest("SHA-256", new TextEncoder().encode(env.BERFISTA_PASSWORD || ""))
      ]);
      const aa = new Uint8Array(a), bb = new Uint8Array(b);
      let diff = aa.length ^ bb.length;
      for (let i = 0; i < Math.min(aa.length, bb.length); i++) diff |= aa[i] ^ bb[i];
      if (!env.BERFISTA_PASSWORD || diff !== 0) {
        return loginPage("Parola doğru değil. Tekrar dene.");
      }
      const exp = String(Math.floor(Date.now() / 1000) + SESSION_SECONDS);
      const sig = bytesToBase64Url(await hmac(exp, env.SESSION_SECRET));
      return new Response(null, {
        status: 303,
        headers: { "Location": "/", "Set-Cookie": cookie(`${exp}.${sig}`, SESSION_SECONDS), "Cache-Control": "no-store" }
      });
    }
    if (request.method === "POST" && url.pathname === "/__logout") {
      return new Response(null, { status: 303, headers: { "Location": "/__login", "Set-Cookie": cookie("", 0) } });
    }
    if (!(await validSession(request, env))) {
      if (request.method === "GET" || request.method === "HEAD") return loginPage();
      return new Response("Unauthorized", { status: 401 });
    }
    const response = await env.ASSETS.fetch(request);
    const headers = new Headers(response.headers);
    headers.set("Cache-Control", "private, no-store");
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("Referrer-Policy", "same-origin");
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  }
};
