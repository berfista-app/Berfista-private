const COOKIE = "berfista_session";
const SESSION_SECONDS = 7 * 24 * 60 * 60;
const enc = new TextEncoder();

function b64u(bytes) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function unb64u(s) {
  const v = s.replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(v + "=".repeat((4 - v.length % 4) % 4)), c => c.charCodeAt(0));
}
async function digest(value) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(value)));
}
async function hmac(value, secret) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(value)));
}
async function passwordHash(password, salt) {
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt: enc.encode(salt), iterations: 100000, hash: "SHA-256" }, key, 256);
  return b64u(new Uint8Array(bits));
}
function randomId(bytes = 16) {
  const a = crypto.getRandomValues(new Uint8Array(bytes));
  return b64u(a);
}
function cookie(value, maxAge) {
  return `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}
function html(body, status = 200) {
  return new Response(`<!doctype html><html lang="tr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#fff0f6"><title>BERFISTA ♡</title><style>*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:22px;background:linear-gradient(145deg,#fff7fb,#f0eafb);font-family:-apple-system,BlinkMacSystemFont,sans-serif;color:#493b45}main{width:min(100%,400px);background:#fff;border:1px solid #f0e3e9;border-radius:26px;padding:26px;box-shadow:0 12px 40px #9c708322;text-align:center}h1{font-family:Georgia,serif;margin:4px 0 8px}p{color:#947f8b;font-size:14px;line-height:1.5}input{width:100%;padding:14px;border:1px solid #e9dbe3;border-radius:13px;font-size:16px;margin:8px 0 14px}button,.btn{display:block;width:100%;padding:14px;border:0;border-radius:13px;background:#d98eaa;color:white;font-size:16px;font-weight:700;text-decoration:none;margin-top:10px}.err{color:#b5475c;min-height:20px;font-size:13px}.code{font-size:25px;letter-spacing:3px;font-weight:800;background:#fff2f7;padding:15px;border-radius:12px;overflow-wrap:anywhere}</style><main><div style="font-size:34px">🎀</div><h1>berfista ♡</h1>${body}</main></html>`, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}
function loginPage(error = "") {
  return html(`<p>Bu küçük dünya yalnızca size ait.<br>Mert veya Berfin hesabınla giriş yap.</p><form method="POST" action="/__login"><input name="username" autocomplete="username" placeholder="Kullanıcı adı (mert / berfin)" required><input name="password" type="password" autocomplete="current-password" placeholder="Parola" required><button type="submit">Giriş yap ♡</button></form><div class="err">${error}</div><p>Berfin, davet kodun varsa <a href="/__register">buradan hesap oluştur.</a></p>`);
}
async function currentUser(request, env) {
  const raw = (request.headers.get("Cookie") || "").split(";").map(x => x.trim()).find(x => x.startsWith(COOKIE + "="));
  if (!raw) return null;
  try {
    const [payload, signature] = raw.slice(COOKIE.length + 1).split(".");
    if (!payload || !signature) return null;
    const expected = b64u(await hmac(payload, env.SESSION_SECRET));
    if (expected !== signature) return null;
    const data = JSON.parse(new TextDecoder().decode(unb64u(payload)));
    if (!data.exp || data.exp < Math.floor(Date.now() / 1000) || !data.uid) return null;
    return await env.DB.prepare("SELECT id, username, pair_id FROM users WHERE id = ?").bind(data.uid).first();
  } catch { return null; }
}
async function setSession(user, env) {
  const payload = b64u(enc.encode(JSON.stringify({ uid: user.id, exp: Math.floor(Date.now() / 1000) + SESSION_SECONDS })));
  const sig = b64u(await hmac(payload, env.SESSION_SECRET));
  return cookie(`${payload}.${sig}`, SESSION_SECONDS);
}
async function ensureMert(env, password) {
  const existing = await env.DB.prepare("SELECT id, username, password_hash, password_salt FROM users WHERE username = 'mert'").first();
  if (existing) return existing;
  if (!env.BERFISTA_PASSWORD || password !== env.BERFISTA_PASSWORD) return null;
  const id = randomId(), salt = randomId(16), hash = await passwordHash(password, salt);
  await env.DB.prepare("INSERT INTO users (id, username, password_hash, password_salt, pair_id) VALUES (?, 'mert', ?, ?, ?)").bind(id, hash, salt, id).run();
  return { id, username: "mert", password_hash: hash, password_salt: salt };
}

async function ensureSchema(env) {
  await env.DB.batch([
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, password_salt TEXT NOT NULL, pair_id TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS invitations (id TEXT PRIMARY KEY, code_hash TEXT NOT NULL UNIQUE, created_by TEXT NOT NULL, expires_at TEXT NOT NULL, used_at TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS private_records (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, record_type TEXT NOT NULL, data TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS notifications (id TEXT PRIMARY KEY, sender_id TEXT NOT NULL, recipient_id TEXT NOT NULL, notification_type TEXT NOT NULL, message TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, read_at TEXT)`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS button_counts (pair_id TEXT NOT NULL, button_key TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(pair_id, button_key))`),
    env.DB.prepare(`CREATE INDEX IF NOT EXISTS idx_notifications_recipient ON notifications(recipient_id, created_at)`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS push_subscriptions (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, endpoint TEXT NOT NULL UNIQUE, p256dh TEXT NOT NULL, auth TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`),
    env.DB.prepare(`CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user ON push_subscriptions(user_id)`)
  ]);
}

async function json(request) {
  try { return await request.json(); } catch { return {}; }
}
function jsonResponse(data, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

function fromB64u(s) { const v=s.replace(/-/g,"+").replace(/_/g,"/"); return Uint8Array.from(atob(v+"=".repeat((4-v.length%4)%4)),c=>c.charCodeAt(0)); }
function toB64u(bytes) { let s=""; for(const b of new Uint8Array(bytes)) s+=String.fromCharCode(b); return btoa(s).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,""); }
async function hmacBytes(keyBytes, data) { const k=await crypto.subtle.importKey("raw",keyBytes,{name:"HMAC",hash:"SHA-256"},false,["sign"]); return new Uint8Array(await crypto.subtle.sign("HMAC",k,data)); }
async function hkdfExpand(prk, info, length) { let out=new Uint8Array(0), t=new Uint8Array(0), i=1; while(out.length<length){ const input=new Uint8Array(t.length+info.length+1); input.set(t);input.set(info,t.length);input[input.length-1]=i++;t=await hmacBytes(prk,input);const n=new Uint8Array(out.length+t.length);n.set(out);n.set(t,out.length);out=n;}return out.slice(0,length); }
async function hkdfExtract(salt, ikm) { return hmacBytes(salt,ikm); }
function concat(...parts) {
  const n=parts.reduce((a,b)=>a+b.length,0),o=new Uint8Array(n);
  let p=0;
  for(const b of parts){o.set(b,p);p+=b.length;}
  return o;
}
function u32(n) {
  return new Uint8Array([(n>>>24)&255,(n>>>16)&255,(n>>>8)&255,n&255]);
}
async function vapidToken(endpoint, env) {
  const cfg=JSON.parse(env.VAPID_PRIVATE_KEY);
  const aud=new URL(endpoint).origin;
  const enc64=v=>toB64u(enc.encode(v));
  const header=enc64(JSON.stringify({typ:"JWT",alg:"ES256"}));
  const claims=enc64(JSON.stringify({
    aud,
    exp:Math.floor(Date.now()/1000)+12*60*60,
    sub:env.VAPID_SUBJECT||"mailto:admin@berfista.app"
  }));
  const input=header+"."+claims;
  const key=await crypto.subtle.importKey("jwk",{
    kty:"EC",crv:"P-256",x:cfg.x,y:cfg.y,d:cfg.d,
    ext:true,key_ops:["sign"]
  },{name:"ECDSA",namedCurve:"P-256"},false,["sign"]);
  const sig=await crypto.subtle.sign(
    {name:"ECDSA",hash:"SHA-256"},key,enc.encode(input)
  );
  return input+"."+toB64u(sig);
}
async function encryptPush(payload,p256dh,authSecret) {
  const uaPub=fromB64u(p256dh),auth=fromB64u(authSecret);
  const uaKey=await crypto.subtle.importKey(
    "raw",uaPub,{name:"ECDH",namedCurve:"P-256"},false,[]
  );
  const asPair=await crypto.subtle.generateKey(
    {name:"ECDH",namedCurve:"P-256"},true,["deriveBits"]
  );
  const shared=new Uint8Array(await crypto.subtle.deriveBits(
    {name:"ECDH",public:uaKey},asPair.privateKey,256
  ));
  const asPub=new Uint8Array(await crypto.subtle.exportKey("raw",asPair.publicKey));
  const prkKey=await hkdfExtract(auth,shared);
  const info=concat(enc.encode("WebPush: info\0"),uaPub,asPub);
  const ikm=await hkdfExpand(prkKey,info,32);
  const salt=crypto.getRandomValues(new Uint8Array(16));
  const prk=await hkdfExtract(salt,ikm);
  const cek=await hkdfExpand(prk,enc.encode("Content-Encoding: aes128gcm\0"),16);
  const nonce=await hkdfExpand(prk,enc.encode("Content-Encoding: nonce\0"),12);
  const key=await crypto.subtle.importKey("raw",cek,{name:"AES-GCM"},false,["encrypt"]);
  const plain=concat(enc.encode(JSON.stringify(payload)),new Uint8Array([2]));
  const cipher=new Uint8Array(await crypto.subtle.encrypt(
    {name:"AES-GCM",iv:nonce},key,plain
  ));
  return concat(salt,u32(4096),new Uint8Array([asPub.length]),asPub,cipher);
}
async function sendPush(subscription,payload,env) {
  if(!env.VAPID_PRIVATE_KEY||!env.VAPID_PUBLIC_KEY)
    throw new Error("VAPID anahtarları eksik");
  const body=await encryptPush(payload,subscription.p256dh,subscription.auth);
  const token=await vapidToken(subscription.endpoint,env);
  return fetch(subscription.endpoint,{
    method:"POST",
    headers:{
      "Authorization":`vapid t=${token}, k=${env.VAPID_PUBLIC_KEY}`,
      "Content-Encoding":"aes128gcm",
      "Content-Type":"application/octet-stream",
      "TTL":"60"
    },
    body
  });
}
