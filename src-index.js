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
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS push_subscriptions (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, endpoint TEXT NOT NULL UNIQUE, p256dh TEXT NOT NULL, auth TEXT NOT NULL, subscription_data TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`),
    env.DB.prepare(`CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user ON push_subscriptions(user_id)`)
    ,env.DB.prepare(`CREATE TABLE IF NOT EXISTS couple_settings (pair_id TEXT PRIMARY KEY, data TEXT NOT NULL, updated_by TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS couple_tasks (id TEXT PRIMARY KEY, pair_id TEXT NOT NULL, created_by TEXT NOT NULL, assigned_to TEXT, title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', points INTEGER NOT NULL DEFAULT 10, status TEXT NOT NULL DEFAULT 'open', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, approved_at TEXT)`),
    env.DB.prepare(`CREATE INDEX IF NOT EXISTS idx_couple_tasks_pair ON couple_tasks(pair_id,created_at)`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS couple_evidence (id TEXT PRIMARY KEY, task_id TEXT NOT NULL, pair_id TEXT NOT NULL, submitted_by TEXT NOT NULL, object_key TEXT NOT NULL, mime_type TEXT NOT NULL, file_name TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, reviewed_at TEXT)`),
    env.DB.prepare(`CREATE INDEX IF NOT EXISTS idx_couple_evidence_pair ON couple_evidence(pair_id,created_at)`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS couple_score_events (id TEXT PRIMARY KEY, pair_id TEXT NOT NULL, user_id TEXT NOT NULL, task_id TEXT NOT NULL, points INTEGER NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(task_id,user_id))`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS couple_content (id TEXT PRIMARY KEY, pair_id TEXT NOT NULL, created_by TEXT NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '', meta TEXT NOT NULL DEFAULT '{}', unlock_at TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS couple_assets (id TEXT PRIMARY KEY, pair_id TEXT NOT NULL, created_by TEXT NOT NULL, object_key TEXT NOT NULL, mime_type TEXT NOT NULL, file_name TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`),
    env.DB.prepare(`CREATE INDEX IF NOT EXISTS idx_couple_content_pair_kind ON couple_content(pair_id,kind,created_at)`)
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
function concat(...parts){const n=parts.reduce((a,b)=>a+b.length,0),o=new Uint8Array(n);let p=0;for(const b of parts){o.set(b,p);p+=b.length;}return o;}
function u32(n){return new Uint8Array([(n>>>24)&255,(n>>>16)&255,(n>>>8)&255,n&255]);}
async function vapidToken(endpoint, env) {
  const cfg=JSON.parse(env.VAPID_PRIVATE_KEY); const aud=new URL(endpoint).origin; const enc64=v=>toB64u(enc.encode(v));
  const header=enc64(JSON.stringify({typ:"JWT",alg:"ES256"}));
  const claims=enc64(JSON.stringify({aud,exp:Math.floor(Date.now()/1000)+12*60*60,sub:env.VAPID_SUBJECT||"mailto:admin@berfista.app"}));
  const input=header+"."+claims;
  const key=await crypto.subtle.importKey("jwk",{kty:"EC",crv:"P-256",x:cfg.x,y:cfg.y,d:cfg.d,ext:true,key_ops:["sign"]},{name:"ECDSA",namedCurve:"P-256"},false,["sign"]);
  const sig=await crypto.subtle.sign({name:"ECDSA",hash:"SHA-256"},key,enc.encode(input));
  return input+"."+toB64u(sig);
}
async function encryptPush(payload, p256dh, authSecret) {
  const uaPub=fromB64u(p256dh), auth=fromB64u(authSecret);
  const uaKey=await crypto.subtle.importKey("raw",uaPub,{name:"ECDH",namedCurve:"P-256"},false,[]);
  const asPair=await crypto.subtle.generateKey({name:"ECDH",namedCurve:"P-256"},true,["deriveBits"]);
  const shared=new Uint8Array(await crypto.subtle.deriveBits({name:"ECDH",public:uaKey},asPair.privateKey,256));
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
  const cipher=new Uint8Array(await crypto.subtle.encrypt({name:"AES-GCM",iv:nonce},key,plain));
  return concat(salt,u32(4096),new Uint8Array([asPub.length]),asPub,cipher);
}
async function sendPush(subscription, payload, env) {
  if(!env.VAPID_PRIVATE_KEY||!env.VAPID_PUBLIC_KEY) throw new Error("VAPID anahtarları eksik");
  const body=await encryptPush(payload,subscription.p256dh,subscription.auth);
  const token=await vapidToken(subscription.endpoint,env);
  return fetch(subscription.endpoint,{method:"POST",headers:{"Authorization":`vapid t=${token}, k=${env.VAPID_PUBLIC_KEY}`,"Content-Encoding":"aes128gcm","Content-Type":"application/octet-stream","TTL":"60"},body});
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    try { await ensureSchema(env); } catch (error) { return new Response("BERFISTA veritabanı hazırlanamadı: " + (error?.message || "DB bağlantısını kontrol edin"), { status: 500 }); }
    if (request.method === "GET" && url.pathname === "/__login") return loginPage();

    if (request.method === "POST" && url.pathname === "/__login") {
      const origin = request.headers.get("Origin");
      if (origin && origin !== url.origin) return new Response("Forbidden", { status: 403 });
      const form = await request.formData();
      const username = String(form.get("username") || "").trim().toLowerCase();
      const password = String(form.get("password") || "");
      let user = null;
      if (username === "mert") user = await ensureMert(env, password);
      else user = await env.DB.prepare("SELECT id, username, password_hash, password_salt, pair_id FROM users WHERE username = ?").bind(username).first();
      if (!user || !user.password_hash || await passwordHash(password, user.password_salt) !== user.password_hash) return loginPage("Kullanıcı adı veya parola hatalı.");
      return new Response(null, { status: 303, headers: { "Location": "/", "Set-Cookie": await setSession(user, env), "Cache-Control": "no-store" } });
    }

    if (request.method === "GET" && url.pathname === "/__register") {
      const code = url.searchParams.get("code") || "";
      return html(`<p>Berfin için davetli hesap oluşturma.</p><form method="POST" action="/__register"><input name="code" value="${code.replace(/[^A-Za-z0-9-]/g, "")}" placeholder="Davet kodu" required><input name="username" value="berfin" placeholder="Kullanıcı adı" required><input name="password" type="password" minlength="10" autocomplete="new-password" placeholder="Kendi parolan (en az 10 karakter)" required><button type="submit">Hesabımı oluştur ♡</button></form>`);
    }

    if (request.method === "POST" && url.pathname === "/__register") {
      const form = await request.formData();
      const code = String(form.get("code") || "").trim().toUpperCase();
      const username = String(form.get("username") || "berfin").trim().toLowerCase();
      const password = String(form.get("password") || "");
      if (!/^[a-z0-9_]{3,20}$/.test(username) || password.length < 10 || !code) return html(`<p class="err">Kullanıcı adı veya parola kurallara uymuyor. Parola en az 10 karakter olmalı.</p><a class="btn" href="/__register">Geri dön</a>`, 400);
      const codeHash = b64u(await digest(code));
      const invite = await env.DB.prepare("SELECT id, created_by, expires_at, used_at FROM invitations WHERE code_hash = ?").bind(codeHash).first();
      if (!invite || invite.used_at || new Date(invite.expires_at).getTime() < Date.now()) return html(`<p class="err">Davet kodu geçersiz, kullanılmış veya süresi dolmuş.</p><a class="btn" href="/__register">Tekrar dene</a>`, 400);
      const exists = await env.DB.prepare("SELECT id FROM users WHERE username = ?").bind(username).first();
      if (exists) return html(`<p class="err">Bu kullanıcı adı kullanılıyor.</p><a class="btn" href="/__register">Başka ad dene</a>`, 409);
      const inviter = await env.DB.prepare("SELECT id, pair_id FROM users WHERE id = ?").bind(invite.created_by).first();
      if (!inviter) return new Response("Davet sahibi bulunamadı", { status: 400 });
      const pairId = inviter.pair_id || inviter.id;
      const id = randomId(), salt = randomId(16), hash = await passwordHash(password, salt);
      await env.DB.batch([
        env.DB.prepare("INSERT INTO users (id, username, password_hash, password_salt, pair_id) VALUES (?, ?, ?, ?, ?)").bind(id, username, hash, salt, pairId),
        env.DB.prepare("UPDATE users SET pair_id = ? WHERE id = ?").bind(pairId, inviter.id),
        env.DB.prepare("UPDATE invitations SET used_at = CURRENT_TIMESTAMP WHERE id = ? AND used_at IS NULL").bind(invite.id)
      ]);
      const user = { id, username, pair_id: pairId };
      return new Response(null, { status: 303, headers: { "Location": "/", "Set-Cookie": await setSession(user, env), "Cache-Control": "no-store" } });
    }

    if (request.method === "POST" && url.pathname === "/__logout") return new Response(null, { status: 303, headers: { "Location": "/__login", "Set-Cookie": cookie("", 0) } });

    const user = await currentUser(request, env);
    if (request.method === "GET" && url.pathname === "/__login") return loginPage();
    if (!user) {
      if (request.method === "GET" || request.method === "HEAD") return loginPage();
      return jsonResponse({ error: "Oturum gerekli" }, 401);
    }

    if (request.method === "GET" && url.pathname === "/api/push/public-key") {
      if (!env.VAPID_PUBLIC_KEY) return jsonResponse({error:"Push anahtarı henüz ayarlanmadı."},503);
      return jsonResponse({publicKey:env.VAPID_PUBLIC_KEY});
    }
    if (request.method === "POST" && url.pathname === "/api/push/subscribe") {
      const body=await json(request); const sub=body.subscription;
      if(!sub||typeof sub.endpoint!=="string"||!sub.endpoint.startsWith("https://")||!sub.keys?.p256dh||!sub.keys?.auth) return jsonResponse({error:"Geçersiz bildirim aboneliği."},400);
      await env.DB.prepare("INSERT INTO push_subscriptions (id,user_id,endpoint,p256dh,auth,subscription_data) VALUES (?,?,?,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET user_id=excluded.user_id,p256dh=excluded.p256dh,auth=excluded.auth,subscription_data=excluded.subscription_data").bind(randomId(),user.id,sub.endpoint,sub.keys.p256dh,sub.keys.auth,JSON.stringify(sub)).run();
      return jsonResponse({ok:true});
    }
    if (request.method === "POST" && url.pathname === "/api/push/test") {
      const rows=await env.DB.prepare("SELECT endpoint,p256dh,auth FROM push_subscriptions WHERE user_id=?").bind(user.id).all();
      let sent=0; for(const sub of (rows.results||[])){const r=await sendPush(sub,{title:"BERFISTA ♡",body:"Bildirimler hazır! 💗",url:"/"},env);if(r.ok)sent++;else if(r.status===404||r.status===410)await env.DB.prepare("DELETE FROM push_subscriptions WHERE endpoint=?").bind(sub.endpoint).run();}
      return jsonResponse({ok:true,sent});
    }
    if (request.method === "GET" && url.pathname === "/api/me") return jsonResponse({ id: user.id, username: user.username, pair_id: user.pair_id });
    if (request.method === "GET" && url.pathname === "/api/couple-space") {
      const row = await env.DB.prepare("SELECT data, updated_at FROM couple_settings WHERE pair_id = ?").bind(user.pair_id).first();
      return jsonResponse(row ? { ...JSON.parse(row.data), updated_at: row.updated_at } : { target_title: "Bir sonraki güzel günümüz", target_at: "", mert_avatar: "🧑🏻‍🚀", berfin_avatar: "👩🏻‍🚀", theme: "galaxy" });
    }
    if (request.method === "POST" && url.pathname === "/api/couple-space") {
      const body = await json(request);
      const data = { target_title: String(body.target_title || "Bir sonraki güzel günümüz").slice(0,80), target_at: String(body.target_at || ""), mert_avatar: String(body.mert_avatar || "🧑🏻‍🚀").slice(0,16), berfin_avatar: String(body.berfin_avatar || "👩🏻‍🚀").slice(0,16), theme: "galaxy" };
      if (data.target_at && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(data.target_at)) return jsonResponse({ error: "Geri sayım tarihi geçersiz." }, 400);
      await env.DB.prepare("INSERT INTO couple_settings (pair_id,data,updated_by) VALUES (?,?,?) ON CONFLICT(pair_id) DO UPDATE SET data=excluded.data, updated_by=excluded.updated_by, updated_at=CURRENT_TIMESTAMP").bind(user.pair_id, JSON.stringify(data), user.id).run();
      const partner = await env.DB.prepare("SELECT id FROM users WHERE pair_id = ? AND id != ? LIMIT 1").bind(user.pair_id, user.id).first();
      if (partner) await env.DB.prepare("INSERT INTO notifications (id,sender_id,recipient_id,notification_type,message) VALUES (?,?,?,?,?)").bind(randomId(), user.id, partner.id, "couple_space", "Ortak dünyanızın geri sayım/avatarlari güncellendi. ✨").run();
      return jsonResponse({ ok: true, ...data });
    }
    // Private couple tasks and evidence stored in the private R2 bucket.
    if (request.method === "GET" && url.pathname === "/api/couple/tasks") {
      const tasks = await env.DB.prepare("SELECT t.*, (SELECT COUNT(*) FROM couple_evidence e WHERE e.task_id=t.id) AS evidence_count FROM couple_tasks t WHERE t.pair_id=? ORDER BY t.created_at DESC LIMIT 100").bind(user.pair_id).all();
      const scores = await env.DB.prepare("SELECT u.id,u.username,COALESCE(SUM(s.points),0) AS points FROM users u LEFT JOIN couple_score_events s ON s.user_id=u.id AND s.pair_id=u.pair_id WHERE u.pair_id=? GROUP BY u.id,u.username ORDER BY points DESC").bind(user.pair_id).all();
      const monthly=await env.DB.prepare("SELECT u.id,u.username,COALESCE(SUM(s.points),0) AS points FROM users u LEFT JOIN couple_score_events s ON s.user_id=u.id AND s.pair_id=u.pair_id AND substr(s.created_at,1,7)=strftime('%Y-%m','now') WHERE u.pair_id=? GROUP BY u.id,u.username ORDER BY points DESC").bind(user.pair_id).all();
      const archive=await env.DB.prepare("SELECT substr(s.created_at,1,7) AS month,u.username,SUM(s.points) AS points FROM couple_score_events s JOIN users u ON u.id=s.user_id WHERE s.pair_id=? GROUP BY month,u.id ORDER BY month DESC,points DESC LIMIT 24").bind(user.pair_id).all();
      const evidence = await env.DB.prepare("SELECT e.id,e.task_id,e.submitted_by,e.file_name,e.mime_type,e.status,e.created_at,u.username FROM couple_evidence e JOIN users u ON u.id=e.submitted_by WHERE e.pair_id=? ORDER BY e.created_at DESC LIMIT 100").bind(user.pair_id).all();
      return jsonResponse({tasks:tasks.results||[],scores:scores.results||[],monthly:monthly.results||[],archive:archive.results||[],evidence:evidence.results||[]});
    }
    if (request.method === "POST" && url.pathname === "/api/couple/tasks") {
      const body=await json(request), title=String(body.title||"").trim(), description=String(body.description||"").trim();
      const points=Math.max(5,Math.min(100,Math.floor(Number(body.points)||10)));
      if(title.length<3||title.length>100||description.length>500) return jsonResponse({error:"Görev başlığı 3–100, açıklama en fazla 500 karakter olmalı."},400);
      let assigned=null;
      if(body.assigned_to==="me") assigned=user.id;
      if(body.assigned_to==="partner") { const partner=await env.DB.prepare("SELECT id FROM users WHERE pair_id=? AND id!=? LIMIT 1").bind(user.pair_id,user.id).first(); assigned=partner?.id||null; }
      const id=randomId();
      await env.DB.prepare("INSERT INTO couple_tasks(id,pair_id,created_by,assigned_to,title,description,points) VALUES(?,?,?,?,?,?,?)").bind(id,user.pair_id,user.id,assigned,title,description,points).run();
      return jsonResponse({ok:true,id},201);
    }
    if (request.method === "POST" && url.pathname === "/api/couple/evidence") {
      if(!env.MEDIA) return jsonResponse({error:"R2 MEDIA bağlantısı bulunamadı."},503);
      const body=await json(request), task=await env.DB.prepare("SELECT id,status,assigned_to FROM couple_tasks WHERE id=? AND pair_id=?").bind(String(body.task_id||""),user.pair_id).first();
      if(!task||task.status!=="open"||(task.assigned_to&&task.assigned_to!==user.id)) return jsonResponse({error:"Görev bulunamadı, kapalı veya başka kişiye atanmış."},404);
      const mime=String(body.mime_type||""), name=String(body.file_name||"kanıt");
      if(!["image/jpeg","image/png","image/webp","video/mp4","video/quicktime"].includes(mime)) return jsonResponse({error:"JPG, PNG, WebP, MP4 veya MOV dosyası seç."},400);
      const b64=String(body.data_base64||"").replace(/^data:[^;]+;base64,/,"");
      if(!b64||b64.length>7_000_000) return jsonResponse({error:"Dosya boş veya 5 MB sınırını aşıyor."},413);
      let bytes; try{const bin=atob(b64);bytes=Uint8Array.from(bin,c=>c.charCodeAt(0));}catch{return jsonResponse({error:"Dosya okunamadı."},400);}
      if(bytes.byteLength>5*1024*1024)return jsonResponse({error:"Dosya en fazla 5 MB olabilir."},413);
      const key=`${user.pair_id}/${task.id}/${randomId()}`; await env.MEDIA.put(key,bytes,{httpMetadata:{contentType:mime}});
      const id=randomId(); await env.DB.prepare("INSERT INTO couple_evidence(id,task_id,pair_id,submitted_by,object_key,mime_type,file_name) VALUES(?,?,?,?,?,?,?)").bind(id,task.id,user.pair_id,user.id,key,mime,name.slice(0,120)).run();
      const partner=await env.DB.prepare("SELECT id FROM users WHERE pair_id=? AND id!=? LIMIT 1").bind(user.pair_id,user.id).first();
      if(partner)await env.DB.prepare("INSERT INTO notifications(id,sender_id,recipient_id,notification_type,message) VALUES(?,?,?,?,?)").bind(randomId(),user.id,partner.id,"task_evidence","Yeni görev kanıtı onayını bekliyor. 📸").run();
      return jsonResponse({ok:true,id,status:"pending"},201);
    }
    if (request.method === "POST" && url.pathname === "/api/couple/evidence/review") {
      const body=await json(request), evidence=await env.DB.prepare("SELECT e.*,t.points FROM couple_evidence e JOIN couple_tasks t ON t.id=e.task_id WHERE e.id=? AND e.pair_id=?").bind(String(body.evidence_id||""),user.pair_id).first();
      if(!evidence||evidence.status!=="pending"||evidence.submitted_by===user.id)return jsonResponse({error:"Bu kanıtı inceleme yetkin yok veya daha önce incelendi."},403);
      const approve=body.approve===true, status=approve?"approved":"rejected";
      await env.DB.prepare("UPDATE couple_evidence SET status=?,reviewed_at=CURRENT_TIMESTAMP WHERE id=? AND status='pending'").bind(status,evidence.id).run();
      if(approve){await env.DB.prepare("INSERT OR IGNORE INTO couple_score_events(id,pair_id,user_id,task_id,points) VALUES(?,?,?,?,?)").bind(randomId(),user.pair_id,evidence.submitted_by,evidence.task_id,evidence.points).run();await env.DB.prepare("UPDATE couple_tasks SET status='completed',approved_at=CURRENT_TIMESTAMP WHERE id=?").bind(evidence.task_id).run();}
      const partner=await env.DB.prepare("SELECT id FROM users WHERE pair_id=? AND id=?").bind(user.pair_id,evidence.submitted_by).first();
      if(partner)await env.DB.prepare("INSERT INTO notifications(id,sender_id,recipient_id,notification_type,message) VALUES(?,?,?,?,?)").bind(randomId(),user.id,partner.id,"task_review",approve?`Görevin onaylandı! +${evidence.points} puan 🏆`:"Görev kanıtın reddedildi; yeniden deneyebilirsin.").run();
      return jsonResponse({ok:true,status});
    }
    if (request.method === "GET" && url.pathname.startsWith("/api/couple/media/")) {
      if(!env.MEDIA)return jsonResponse({error:"R2 bağlantısı yok."},503);
      const id=url.pathname.split("/").pop(), item=await env.DB.prepare("SELECT object_key,mime_type,file_name FROM couple_evidence WHERE id=? AND pair_id=?").bind(id,user.pair_id).first();
      if(!item)return jsonResponse({error:"Dosya bulunamadı."},404); const object=await env.MEDIA.get(item.object_key); if(!object)return jsonResponse({error:"Dosya R2 üzerinde bulunamadı."},404);
      return new Response(object.body,{headers:{"Content-Type":item.mime_type,"Content-Disposition":`inline; filename*=UTF-8''${encodeURIComponent(item.file_name)}`,"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
    }

    // Private couple image storage for the shared wardrobe (R2).
    if (request.method === "POST" && url.pathname === "/api/couple/asset") {
      if(!env.MEDIA)return jsonResponse({error:"R2 MEDIA bağlantısı yok."},503);
      const mime=(request.headers.get("Content-Type")||"").split(";")[0].toLowerCase();
      if(!["image/jpeg","image/png","image/webp"].includes(mime))return jsonResponse({error:"Yalnızca JPG, PNG veya WebP fotoğraf yüklenebilir."},415);
      const bytes=await request.arrayBuffer();if(bytes.byteLength<1||bytes.byteLength>3*1024*1024)return jsonResponse({error:"Fotoğraf 3 MB sınırını aşmamalı."},413);
      const id=randomId(),ext=mime==="image/png"?"png":mime==="image/webp"?"webp":"jpg",key=`${user.pair_id}/wardrobe/${id}.${ext}`;
      await env.MEDIA.put(key,bytes,{httpMetadata:{contentType:mime,cacheControl:"private, no-store"}});
      await env.DB.prepare("INSERT INTO couple_assets(id,pair_id,created_by,object_key,mime_type,file_name) VALUES(?,?,?,?,?,?)").bind(id,user.pair_id,user.id,key,mime,`wardrobe-${id}.${ext}`).run();
      return jsonResponse({ok:true,id},201);
    }
    if (request.method === "GET" && url.pathname.startsWith("/api/couple/asset/")) {
      if(!env.MEDIA)return jsonResponse({error:"R2 bağlantısı yok."},503);
      const id=url.pathname.split("/").pop(),asset=await env.DB.prepare("SELECT object_key,mime_type FROM couple_assets WHERE id=? AND pair_id=?").bind(id,user.pair_id).first();
      if(!asset)return jsonResponse({error:"Fotoğraf bulunamadı."},404);const obj=await env.MEDIA.get(asset.object_key);if(!obj)return jsonResponse({error:"Fotoğraf bulunamadı."},404);
      return new Response(obj.body,{headers:{"Content-Type":asset.mime_type,"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
    }

    // Shared couple modules: letters, wardrobe, games, events, beauty profile and moods.
    if (url.pathname === "/api/couple/content" && request.method === "GET") {
      const kind=String(url.searchParams.get("kind")||"");
      const allowed=["letter","wardrobe","game","event","beauty","mood"];
      if(!allowed.includes(kind)) return jsonResponse({error:"Geçersiz bölüm."},400);
      const rows=await env.DB.prepare("SELECT id,created_by,kind,title,CASE WHEN kind='letter' AND unlock_at IS NOT NULL AND unlock_at>? THEN '' ELSE body END AS body,meta,unlock_at,created_at,updated_at FROM couple_content WHERE pair_id=? AND kind=? ORDER BY created_at DESC LIMIT 200").bind(new Date().toISOString(),user.pair_id,kind).all();
      const now=Date.now(); const items=(rows.results||[]).map(x=>({...x,locked:x.kind==="letter"&&x.unlock_at&&new Date(x.unlock_at).getTime()>now,meta:JSON.parse(x.meta||"{}")}));
      return jsonResponse({items});
    }
    if (url.pathname === "/api/couple/content" && request.method === "POST") {
      const b=await json(request),kind=String(b.kind||""),title=String(b.title||"").trim(),body=String(b.body||"").trim();
      if(!["letter","wardrobe","game","event","beauty","mood"].includes(kind))return jsonResponse({error:"Geçersiz bölüm."},400);
      if(title.length<1||title.length>120||body.length>12000)return jsonResponse({error:"Başlık veya içerik sınırı aşıldı."},400);
      let unlock=null;if(kind==="letter"){
        let envelope;try{envelope=JSON.parse(body);}catch{return jsonResponse({error:"Mektup yalnızca şifreli biçimde saklanabilir."},400);}
        if(envelope?.v!==1||typeof envelope.ciphertext!=="string"||typeof envelope.salt!=="string"||typeof envelope.iv!=="string"||envelope.ciphertext.length>10000)return jsonResponse({error:"Geçersiz şifreli mektup biçimi."},400);
        if(!b.unlock_at)return jsonResponse({error:"Mektup açılma tarihi zorunludur."},400);
        const d=new Date(b.unlock_at);if(!Number.isFinite(d.getTime()))return jsonResponse({error:"Açılma tarihi geçersiz."},400);if(d.getTime()<=Date.now())return jsonResponse({error:"Mektubun açılma tarihi gelecekte olmalı."},400);unlock=d.toISOString();
      }
      const id=randomId(),meta=JSON.stringify(b.meta&&typeof b.meta==="object"?b.meta:{});
      await env.DB.prepare("INSERT INTO couple_content(id,pair_id,created_by,kind,title,body,meta,unlock_at) VALUES(?,?,?,?,?,?,?,?)").bind(id,user.pair_id,user.id,kind,title,body,meta,unlock).run();
      const partner=await env.DB.prepare("SELECT id FROM users WHERE pair_id=? AND id!=? LIMIT 1").bind(user.pair_id,user.id).first();
      if(partner)await env.DB.prepare("INSERT INTO notifications(id,sender_id,recipient_id,notification_type,message) VALUES(?,?,?,?,?)").bind(randomId(),user.id,partner.id,"couple_content",kind==="letter"?"Sana geleceğe bırakılmış bir mektup var. 💌":`Ortak alanınıza yeni bir ${kind} kaydı eklendi. 💗`).run();
      return jsonResponse({ok:true,id},201);
    }
    if (url.pathname.startsWith("/api/couple/content/") && request.method === "DELETE") {
      const id=url.pathname.split("/").pop();const row=await env.DB.prepare("SELECT id FROM couple_content WHERE id=? AND pair_id=?").bind(id,user.pair_id).first();
      if(!row)return jsonResponse({error:"Kayıt bulunamadı."},404);
      await env.DB.prepare("DELETE FROM couple_content WHERE id=? AND pair_id=?").bind(id,user.pair_id).run();return jsonResponse({ok:true});
    }

    if (request.method === "GET" && url.pathname === "/api/world/news") {
      try {
        const feed = await fetch("https://www.aa.com.tr/tr/rss/default?cat=guncel", { headers: { "User-Agent": "BERFISTA/1.0" }, cf: { cacheTtl: 300, cacheEverything: true } });
        if (!feed.ok) throw new Error("Haber kaynağı yanıt vermedi");
        const xml = await feed.text();
        const decode = value => String(value || "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&amp;/g,"&").replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").replace(/&lt;/g,"<").replace(/&gt;/g,">").trim();
        const items = [...xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)].slice(0,12).map(match => {
          const part = match[1];
          const getTag = name => { const m = part.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)<\\/${name}>`, "i")); return m ? decode(m[1]) : ""; };
          return { title: getTag("title"), link: getTag("link"), date: getTag("pubDate"), description: getTag("description") };
        }).filter(x => x.title && /^https:\/\//i.test(x.link));
        return jsonResponse({ items, source: "Anadolu Ajansı", updated_at: new Date().toISOString() });
      } catch (error) { return jsonResponse({ error: "Haber akışı şu anda alınamıyor." }, 502); }
    }

    if (request.method === "GET" && url.pathname === "/api/world/trends") {
      const kind = url.searchParams.get("kind") === "makeup" ? "makeup" : "style";
      const queries = kind === "makeup"
        ? ["makyaj trendleri", "güzellik trendleri ruj renkleri", "2026 makyaj trendleri"]
        : ["moda trendleri kombin", "2026 sokak stili renk trendleri", "kadın giyim kombin trendleri"];
      const decode = value => String(value || "")
        .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
        .replace(/&amp;/g,"&").replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'")
        .replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&#(\d+);/g,(_,n)=>String.fromCodePoint(Number(n)))
        .replace(/&#x([\da-f]+);/gi,(_,n)=>String.fromCodePoint(parseInt(n,16))).trim();
      const parseFeed = (xml, fallbackSource) => {
        const blocks = [...xml.matchAll(/<(?:item|entry)\b[^>]*>([\s\S]*?)<\/(?:item|entry)>/gi)].map(m=>m[1]);
        return blocks.map(part => {
          const getTag = name => { const m=part.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${name}>`,"i")); return m?decode(m[1]):""; };
          const linkTag = part.match(/<link\b([^>]*)>([\s\S]*?)<\/link>/i) || part.match(/<link\b([^>]*)\/?\s*>/i);
          let link = linkTag ? (linkTag[1].match(/href=["']([^"']+)/i)?.[1] || decode(linkTag[2])) : getTag("guid");
          const description = getTag("description") || getTag("summary") || getTag("content:encoded");
          const imageTag = part.match(/<(?:media:content|media:thumbnail|enclosure)\b[^>]*url=["']([^"']+)["'][^>]*>/i);
          const img = description.match(/<img[^>]+src=["']([^"']+)["']/i);
          const sourceTag = getTag("source") || getTag("dc:creator") || fallbackSource;
          return { title:getTag("title"), link:decode(link), date:getTag("pubDate") || getTag("published") || getTag("updated"), source:decode(sourceTag.replace(/<[^>]*>/g,"")), image:(imageTag?.[1] || img?.[1] || "") };
        }).filter(x=>x.title && /^https:\/\//i.test(x.link));
      };
      const headers = { "User-Agent":"Mozilla/5.0 (compatible; BERFISTA/1.0)", "Accept":"application/rss+xml, application/atom+xml, application/xml, text/xml, */*" };
      const collected = [];
      let usedSource = "Moda ve güzellik yayınları";
      for (const query of queries) {
        const urls = [
          `https://news.google.com/rss/search?q=${encodeURIComponent(query + " when:30d")}&hl=tr&gl=TR&ceid=TR:tr`,
          `https://www.bing.com/news/search?q=${encodeURIComponent(query)}&format=rss&setlang=tr-tr`
        ];
        for (const feedUrl of urls) {
          try {
            const feed = await fetch(feedUrl,{headers,cf:{cacheTtl:300}});
            if (!feed.ok) continue;
            const xml = await feed.text();
            const found = parseFeed(xml, feedUrl.includes("bing.com") ? "Bing Haberler" : "Google Haberler");
            if (found.length) {
              collected.push(...found);
              usedSource = feedUrl.includes("bing.com") ? "Bing Haberler ve Google Haberler" : "Google Haberler";
            }
          } catch (_) { /* sıradaki güncel kaynak denenir */ }
          if (collected.length >= 12) break;
        }
        if (collected.length >= 12) break;
      }
      const seen = new Set();
      const items = collected.filter(x=>{const key=x.link;if(seen.has(key))return false;seen.add(key);return true;}).slice(0,12);
      return jsonResponse({ items, source:usedSource, updated_at:new Date().toISOString(), kind });
    }

    if (request.method === "POST" && url.pathname === "/api/invite") {
      if (user.username !== "mert") return jsonResponse({ error: "Davet kodunu yalnızca Mert oluşturabilir." }, 403);
      const code = randomId(6).replace(/[-_]/g, "X").toUpperCase().slice(0, 8);
      const id = randomId(), codeHash = b64u(await digest(code));
      const expires = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();
      await env.DB.prepare("INSERT INTO invitations (id, code_hash, created_by, expires_at) VALUES (?, ?, ?, ?)").bind(id, codeHash, user.id, expires).run();
      return jsonResponse({ code, registration_url: `${url.origin}/__register?code=${code}`, expires_at: expires });
    }

    if (request.method === "GET" && url.pathname === "/api/records") {
      const type = url.searchParams.get("type");
      const q = type
        ? env.DB.prepare("SELECT id, record_type, data, created_at, updated_at FROM private_records WHERE user_id = ? AND record_type = ? ORDER BY created_at DESC").bind(user.id, type)
        : env.DB.prepare("SELECT id, record_type, data, created_at, updated_at FROM private_records WHERE user_id = ? ORDER BY created_at DESC").bind(user.id);
      const result = await q.all();
      return jsonResponse(result.results || []);
    }
    if (request.method === "POST" && url.pathname === "/api/records") {
      const body = await json(request);
      const type = String(body.record_type || "");
      if (!/^[a-z_]{2,40}$/.test(type) || body.data === undefined) return jsonResponse({ error: "Geçersiz kayıt" }, 400);
      if ((type === "period" || type === "libido") && user.username !== "berfin") return jsonResponse({ error: "Bu alan yalnızca Berfin'e açıktır." }, 403);
      const id = randomId();
      await env.DB.prepare("INSERT INTO private_records (id, user_id, record_type, data) VALUES (?, ?, ?, ?)").bind(id, user.id, type, JSON.stringify(body.data)).run();
      return jsonResponse({ id, ok: true }, 201);
    }

    if (request.method === "GET" && url.pathname === "/api/counts") {
      const result = await env.DB.prepare("SELECT button_key, count, updated_at FROM button_counts WHERE pair_id = ? ORDER BY button_key").bind(user.pair_id).all();
      return jsonResponse(result.results || []);
    }
    if (request.method === "POST" && url.pathname === "/api/buttons") {
      const body = await json(request);
      const allowedButtons = ["firfir", "hasmetlim", "hug", "quick_love", "quick_slap", "mert_slap", "money", "bored"];
      if (!allowedButtons.includes(body.button_key)) return jsonResponse({ error: "Geçersiz buton" }, 400);
      await env.DB.prepare(`INSERT INTO button_counts (pair_id, button_key, count) VALUES (?, ?, 1) ON CONFLICT(pair_id, button_key) DO UPDATE SET count = count + 1, updated_at = CURRENT_TIMESTAMP`).bind(user.pair_id, body.button_key).run();
      const row = await env.DB.prepare("SELECT button_key, count, updated_at FROM button_counts WHERE pair_id = ? AND button_key = ?").bind(user.pair_id, body.button_key).first();
      const partner = await env.DB.prepare("SELECT id FROM users WHERE pair_id = ? AND id != ? LIMIT 1").bind(user.pair_id, user.id).first();
      if (partner) {
        const labels = { firfir: "Fırfırımı istiyorum 💗", hasmetlim: "Haşmetlimi istiyorum 🥰", hug: "Sana sarılmak istiyor 🫂", quick_love: "Sana sevgisini gönderdi ❤️", quick_slap: "Şakacı bir popo şaplağı istedi 🙈", mert_slap: "Sana şakacı bir şaplak gönderdi 😄", money: "Para lazım dedi 💸", bored: "Canı sıkıldı, birlikte vakit geçirmek istiyor 🥺" };
        await env.DB.prepare("INSERT INTO notifications (id, sender_id, recipient_id, notification_type, message) VALUES (?, ?, ?, ?, ?)").bind(randomId(), user.id, partner.id, body.button_key, labels[body.button_key]).run();
        const subs=await env.DB.prepare("SELECT endpoint,p256dh,auth FROM push_subscriptions WHERE user_id=?").bind(partner.id).all();
        for(const sub of (subs.results||[])) { try { const r=await sendPush(sub,{title:"BERFISTA ♡",body:labels[body.button_key],url:"/"},env); if(r.status===404||r.status===410) await env.DB.prepare("DELETE FROM push_subscriptions WHERE endpoint=?").bind(sub.endpoint).run(); } catch(e) { /* Push hatası sayaç işlemini geri almaz. */ } }
      }
      return jsonResponse(row, 201);
    }

    if (request.method === "GET" && url.pathname === "/api/notifications") {
      const result = await env.DB.prepare("SELECT id, sender_id, notification_type, message, created_at, read_at FROM notifications WHERE recipient_id = ? ORDER BY created_at DESC LIMIT 100").bind(user.id).all();
      return jsonResponse(result.results || []);
    }
    if (request.method === "POST" && url.pathname === "/api/notifications") {
      const body = await json(request);
      const allowed = ["love", "hug", "miss", "slap", "firfir", "hasmetlim", "quick_love", "quick_slap", "mert_slap", "money", "bored"];
      if (!allowed.includes(body.notification_type) || typeof body.message !== "string" || body.message.length > 240) return jsonResponse({ error: "Geçersiz bildirim" }, 400);
      const partner = await env.DB.prepare("SELECT id FROM users WHERE pair_id = ? AND id != ? LIMIT 1").bind(user.pair_id, user.id).first();
      if (!partner) return jsonResponse({ error: "Henüz eşleşmiş bir hesap yok." }, 409);
      const id = randomId();
      await env.DB.prepare("INSERT INTO notifications (id, sender_id, recipient_id, notification_type, message) VALUES (?, ?, ?, ?, ?)").bind(id, user.id, partner.id, body.notification_type, body.message).run();
      return jsonResponse({ id, ok: true }, 201);
    }

    const response = await env.ASSETS.fetch(request);
    const headers = new Headers(response.headers);
    headers.set("Cache-Control", "private, no-store");
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("Referrer-Policy", "same-origin");
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  }
};
