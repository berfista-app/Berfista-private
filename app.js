const DB_NAME="berfista-db", STORE="records";
let db, tab="home", worldPage="", calendarCursor=new Date(new Date().getFullYear(),new Date().getMonth(),1), selectedCalendarDay=today();
const $=s=>document.querySelector(s);
function today(){const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`}
const dateTR=d=>d?new Date(d+"T12:00:00").toLocaleDateString("tr-TR",{day:"numeric",month:"long",year:"numeric"}):"";
function openDB(){return new Promise((resolve,reject)=>{const r=indexedDB.open(DB_NAME,1);r.onupgradeneeded=()=>r.result.createObjectStore(STORE);r.onsuccess=()=>{db=r.result;resolve()};r.onerror=()=>reject(r.error)})}
function get(k){return new Promise((res,rej)=>{const r=db.transaction(STORE).objectStore(STORE).get(k);r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)})}
function set(k,v){return new Promise((res,rej)=>{const t=db.transaction(STORE,"readwrite");t.objectStore(STORE).put(v,k);t.oncomplete=()=>res();t.onerror=()=>rej(t.error)})}
function all(){return new Promise(res=>{const r=db.transaction(STORE).objectStore(STORE).getAllKeys();r.onsuccess=async()=>res(await Promise.all(r.result.map(async k=>[k,await get(k)])))})}
function toast(s){const t=$("#toast");t.textContent=s;t.classList.add("show");setTimeout(()=>t.classList.remove("show"),1900)}
function esc(s=""){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function photoHTML(src,emoji="🌷"){return `<div class="photo">${src?`<img src="${src}" alt="Profil fotoğrafı">`:emoji}</div>`}
function tile(icon,title,sub,action){return `<button class="tile" data-action="${action}"><span class="emoji">${icon}</span><strong>${title}</strong><small>${sub}</small></button>`}
function setTab(next){tab=next;document.querySelectorAll(".bottom-nav button").forEach(b=>b.classList.toggle("active",b.dataset.tab===next));render()}


// BERFISTA Web Push: subscription is created only after an explicit user tap.
const BERFISTA_VAPID_PUBLIC_KEY="BAmmsy6ZdRBLyh5mgoX-qG_MgdighoWBOXKA8jmv1ZAlScWc1w0vWVoFfT6ZY-gzBQruHIxwVoU883qdg6t-pIw";
function b64urlToBytes(s){const p="=".repeat((4-s.length%4)%4);return Uint8Array.from(atob((s+p).replace(/-/g,"+").replace(/_/g,"/")),c=>c.charCodeAt(0));}
async function enablePushNotifications(){
  if(!("serviceWorker" in navigator)||!("PushManager" in window)||!("Notification" in window)){toast("Bu iPhone/tarayıcı bildirim desteği sunmuyor.");return;}
  if(!window.matchMedia("(display-mode: standalone)").matches && !navigator.standalone){toast("Önce BERFISTA'yı Ana Ekran simgesinden aç.");return;}
  const permission=Notification.permission==="granted"?"granted":await Notification.requestPermission();
  if(permission!=="granted"){toast("iPhone Ayarlar bölümünden BERFISTA bildirim iznini açmalısın.");return;}
  const reg=await navigator.serviceWorker.ready;
  let sub=await reg.pushManager.getSubscription();
  if(!sub){const keyResponse=await api("/api/push/public-key");const key=keyResponse.publicKey||BERFISTA_VAPID_PUBLIC_KEY;sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:b64urlToBytes(key)});}
  await api("/api/push/subscribe",{method:"POST",body:JSON.stringify({subscription:sub.toJSON()})});
  const result=await api("/api/push/test",{method:"POST",body:"{}"});
  toast(result.sent?"Bildirim izni ve test bildirimi tamam! 💗":"Bildirim aboneliği kaydedildi. Eşleşme tamamlandığında karşılıklı bildirimler çalışacak. 💗");
}

// BERFISTA shared features: API-backed counters and in-app notifications.
async function api(path, options={}) {
  const response = await fetch(path, { credentials:"same-origin", cache:"no-store", ...options,
    headers:{"Content-Type":"application/json", ...(options.headers||{})} });
  const data = await response.json().catch(()=>({}));
  if(!response.ok) throw new Error(data.error || `İstek başarısız (${response.status})`);
  return data;
}
const sharedLabels={firfir:"Fırfırımı istiyorum 💗",hasmetlim:"Haşmetlimi istiyorum 🥰"};
async function refreshSharedPanel(){
  const panel=document.querySelector('#sharedPanel'); if(!panel) return;
  try {
    const counts=await api('/api/counts');
    for(const key of Object.keys(sharedLabels)){
      const node=document.querySelector(`[data-count="${key}"]`);
      if(node) node.textContent=String((counts.find(x=>x.button_key===key)||{}).count||0);
    }
  } catch(e){ const n=document.querySelector('#sharedStatus'); if(n)n.textContent='Ortak sayaçlar için bağlantıyı kontrol et.'; }
}
async function pollPartnerNotifications(){
  try {
    const items=await api('/api/notifications');
    const seen=JSON.parse(localStorage.getItem('berfista_seen_notifications')||'[]');
    const fresh=items.filter(x=>!seen.includes(x.id));
    if(fresh.length){
      fresh.slice(0,3).reverse().forEach(x=>toast(`💌 ${x.message}`));
      const ids=[...items.map(x=>x.id),...seen].slice(0,150);
      localStorage.setItem('berfista_seen_notifications',JSON.stringify(ids));
    }
  } catch(e) { /* oturum yoksa veya çevrimdışıysa sessiz kal */ }
}
async function createInviteCode(){
  try { const result=await api('/api/invite',{method:'POST',body:'{}'});
    const box=document.querySelector('#inviteResult'); if(box) box.innerHTML=`<b>Davet kodun:</b><div class="invite-code">${esc(result.code)}</div><small>48 saat geçerli. Berfin'e bu kodu gönder.</small>`;
  } catch(e){toast(e.message||'Davet kodu oluşturulamadı.');}
}

async function render(){
 const view=$("#view");
 if(tab==="home"){
  const p=await get("profile")||{},water=await get("water")||{count:0,goal:8},mood=await get("mood")||{};
  view.innerHTML=`<section class="hero"><div class="date-line">${dateTR(today())}</div><h2>Merhaba ${esc(p.name||"Berfin")} ♡</h2><p>Bugün kendin için güzel bir şey yap.</p></section>
  <section class="love-note"><span class="love-note-heart">♡</span><strong>Mert seni çok seviyor. ❤️</strong><small>Her gün, her koşulda...</small></section>
  <section class="slap-card hug-card"><div class="slap-copy"><strong>Sana sımsıkı sarılıyorum 🫂</strong><small>Bu buton yalnızca bu telefonda tatlı bir sarılma animasyonu oynatır.</small></div><button class="slap-button hug-button" data-action="hug">Sarıl bana 🫂</button><div class="slap-fx" id="slapFX" aria-live="polite"><span class="slap-hand">🫂</span><strong class="slap-message"></strong></div></section>
  <div class="section-head"><div><h3>Mert'e söylemek istediklerim 💌</h3><p class="muted">İçinden geçeni seç, küçük bir mesajın olsun.</p></div><span class="pill">Kısayollar</span></div>
  <section class="quick-love-panel"><button class="quick-love-button quick-slap" data-action="quickMessage" data-message="Bir popo şaplağı istiyorum 🙈" data-emoji="🙈"><span>🙈</span><b>Popoma şaplak at</b><small>Şakacı bir istek</small></button><button class="quick-love-button quick-mert-slap" data-action="mertSlap"><span>🖐️</span><b>Mert'e şaplak at</b><small>Şakacı bir tepki ver 😄</small></button><button class="quick-love-button quick-love" data-action="quickMessage" data-message="Beni sev, biraz ilgi istiyorum ❤️" data-emoji="❤️"><span>❤️</span><b>Beni sev</b><small>Biraz sevgi gönder</small></button><button class="quick-love-button quick-money" data-action="quickMessage" data-message="Para lazım 💸" data-emoji="💸"><span>💸</span><b>Para lazım</b><small>Küçük bir destek isteği</small></button><button class="quick-love-button quick-bored" data-action="quickMessage" data-message="Canım sıkıldı, benimle ilgilenir misin? 🥺" data-emoji="🥺"><span>🥺</span><b>Canım sıkıldı</b><small>Birlikte vakit geçirelim</small></button></section>
  <div class="mert-slap-fx" id="mertSlapFX" aria-live="polite"><span class="mert-slap-emoji">🖐️</span><strong class="mert-slap-message"></strong></div><p class="quick-love-note">Bu kısayollar seçtiğin isteği karşı telefona bildirim olarak gönderir. 💗</p>
  <div class="section-head"><h3>Bugünün küçük hedefleri</h3><span class="pill">my day</span></div><div class="grid">${tile("💧","Su takibim",`${water.count}/${water.goal} bardak`,`water`)}${tile("🌸","Ruh halim",mood[today()]||"Bugün nasıl hissediyorsun?","mood")}${tile("💗","Mert'e puanım","Bugünü değerlendir","love")}${tile("🌙","Uyku takibim","Uyku saatlerini kaydet","sleep")}${tile("🩷","Regl takvimim","Tarih ve tahmini sonraki dönem","period")}${tile("🌷","Kendime özel","Libido günlüğüm · 1–5 seviye","libido")}${tile("🐱","Evcil hayvanım","Kedini sev, besle ve oyun oyna","cat")}</div>
  <div class="section-head"><h3>Benim dünyam</h3><span class="pill">explore</span></div><div class="grid">${tile("🎬","Film & diziler","İzleme listem","watch")}${tile("📚","Kitaplarım","Okuma takibi","books")}${tile("📔","Günlüğüm","Anılarını sakla","journal")}${tile("🗓️","Takvimim","Özel günler ve notlar","calendar")}${tile("🧴","Bakım rutinim","Cilt & makyaj","care")}${tile("👗","Kombinlerim","Kıyafet arşivi","outfits")}</div><button class="world-portal-entry" data-action="openBerfinWorld"><span class="portal-orbit">✦</span><span class="portal-entry-copy"><small>YENİ BİR EVREN</small><strong>Berfin'in Dünyası</strong><em>Gökyüzü, güzellik, stil ve küçük sürprizler seni bekliyor.</em></span><span class="portal-arrow">↗</span></button><button class="world-portal-entry couple-portal" data-action="openCoupleSpace"><span class="portal-orbit">♡</span><span class="portal-entry-copy"><small>MERT & BERFİN</small><strong>Bizim Dünyamız</strong><em>Canlı geri sayım, iki avatar ve ortak görev alanı.</em></span><span class="portal-arrow">↗</span></button>`;

  view.insertAdjacentHTML('beforeend', `<div class="section-head"><div><h3>Birbirimize özel 💞</h3><p class="muted">Butonlara basınca diğer telefona uygulama içi bildirim gider.</p></div><span class="pill">Ortak</span></div><section class="shared-panel" id="sharedPanel"><button class="shared-button shared-banana" data-action="sharedButton" data-key="firfir"><span class="shared-fruit">🍌</span><b>Fırfırımı istiyorum</b><small>Toplam: <strong data-count="firfir">…</strong></small></button><button class="shared-button shared-peach" data-action="sharedButton" data-key="hasmetlim"><span class="shared-fruit">🍑</span><b>Haşmetlimi istiyorum</b><small>Toplam: <strong data-count="hasmetlim">…</strong></small></button><p id="sharedStatus" class="muted">Sayaçlar iki telefonda ortaktır. Uygulama açıkken bildirimler kontrol edilir.</p></section>`);
  refreshSharedPanel();

 }else if(tab==="profile"){
  const p=await get("profile")||{},m=await get("mert")||{};view.innerHTML=`<h2>Benim profillerim ♡</h2><p class="muted">Bu küçük dünya sizin için.</p><section class="panel"><div class="profile-row">${photoHTML(p.photo)}<div><b>${esc(p.name||"Berfin")}</b><div class="muted">Benim profilim</div></div><button class="secondary" data-action="editProfile">Düzenle</button></div><div class="profile-row">${photoHTML(m.photo,"💗")}<div><b>${esc(m.name||"Mert")}</b><div class="muted">Sevgilim</div></div><button class="secondary" data-action="editMert">Düzenle</button></div></section><div class="section-head"><h3>Berfista ayarları</h3></div><section class="panel"><div class="backup-actions"><button class="primary" data-action="export">Yedek oluştur ↓</button><button class="secondary" data-action="import">Yedeği geri yükle ↑</button></div><p class="muted">Yedek dosyası yalnızca bu iPhone'da oluşturulur. Fotoğraflar ve kayıtlar da dosyaya dahil edilir. Yedekleme için internet gerekmez.</p></section>`;

  view.insertAdjacentHTML('beforeend', `<div class="section-head"><h3>Hesap eşleştirme ♡</h3></div><section class="panel"><p class="muted">Mert, Berfin için tek kullanımlık davet kodu oluşturabilir.</p><button class="primary full" data-action="makeInvite">Davet kodu oluştur</button><div id="inviteResult" class="invite-result"></div><button class="primary full" data-action="enablePush">🔔 Kapalıyken bildirimleri aç</button><p class="muted">iPhone bildirim izni verirsen buton istekleri uygulama kapalıyken de gelebilir.</p><form method="post" action="/__logout"><button class="secondary full" type="submit">Oturumu kapat</button></form></section>`);

 }else if(tab==="world"){ await renderBerfinWorld();
 }else if(tab==="lists"){
  view.innerHTML=`<h2>Listelerim ♡</h2><div class="grid">${tile("🎬","Film & diziler","İzleme listesi","watch")}${tile("📚","Kitaplarım","Okuma listesi","books")}${tile("👗","Kombinlerim","Fotoğraflı arşiv","outfits")}${tile("🛍️","İstek listem","Favori ve istekler","wishlist")}${tile("🧴","Bakım rutinim","Cilt ve makyaj","care")}${tile("🌱","Alışkanlıklarım","Günlük rutinler","habits")}${tile("🐱","Evcil hayvanım","Kedi dostunla ilgilen","cat")}</div>`;
 }else if(tab==="notes"||tab==="journal") await renderJournal();
 else if(tab==="calendar") await renderCalendar();
}
const berfinWorldFeatures=[
 {id:"weather",icon:"🌦️",title:"Hava & Kombin",sub:"Denizli hava durumu ve güne uygun giyim",tag:"HER GÜN"},
 {id:"horoscope",icon:"♈",title:"Burç Köşesi",sub:"Günlük ve haftalık burç yorumları",tag:"GÜNLÜK · HAFTALIK"},
 {id:"news",icon:"🗞️",title:"Dünyadan Haberler",sub:"Günün önemli gelişmeleri",tag:"GÜNCEL"},
 {id:"gold",icon:"✨",title:"Altın Dünyası",sub:"Gramdan Cumhuriyet altınına fiyatlar",tag:"CANLI FİYAT"},
 {id:"style",icon:"👗",title:"Stil Laboratuvarı",sub:"Spor, klasik, şık ve günlük kombinler",tag:"İLHAM"},
 {id:"fortune",icon:"🔮",title:"Günlük Falın",sub:"Bugüne özel eğlenceli fal",tag:"HER GÜN YENİ"},
 {id:"quote",icon:"💌",title:"Günün Sözü",sub:"İçini ısıtacak anlamlı bir cümle",tag:"GÜNLÜK"},
 {id:"hair",icon:"💇🏻‍♀️",title:"Saç Stüdyosu",sub:"Saç modelleri ve şekillendirme fikirleri",tag:"GÜZELLİK"},
 {id:"makeup",icon:"💄",title:"Makyaj Odası",sub:"Doğal, günlük ve özel gün makyajları",tag:"GÜZELLİK"},
 {id:"letters",icon:"💌",title:"Geleceğe Mektuplar",sub:"Belirlediğiniz tarihte açılacak mektuplar",tag:"ZAMANA EMANET"},
 {id:"wardrobe",icon:"👚",title:"Sanal Gardırop",sub:"Kıyafetlerini ve kombinlerini sakla",tag:"KOMBİN"},
 {id:"games",icon:"🎲",title:"Birlikte Oyunlar",sub:"Çiftlere özel sorular ve mini oyunlar",tag:"BİRLİKTE"},
 {id:"events",icon:"🗓️",title:"Bizim Takvimimiz",sub:"Yıl dönümü ve özel günler",tag:"ÖZEL GÜNLER"},
 {id:"beautyProfile",icon:"💄",title:"Güzellik Profilim",sub:"Saç, makyaj ve stil tercihleri",tag:"SANA ÖZEL"},
 {id:"moodJournal",icon:"🌷",title:"Ruh Hâli Günlüğü",sub:"Bugün nasıl hissediyorsun?",tag:"İÇ DÜNYAN"}
];
const bwSigns=["Koç","Boğa","İkizler","Yengeç","Aslan","Başak","Terazi","Akrep","Yay","Oğlak","Kova","Balık"];
const bwQuotes=["Kendine iyi davranmak, hayatına verebileceğin en güzel hediyedir.","Küçük adımlar da seni hayallerine götürür.","Işığın, başkasının onayına ihtiyaç duymaz.","Bugün kendin için güzel bir şey yapmayı unutma.","Güzellik, kendin olduğun yerde başlar.","Kalbinin sesini dinle; o çoğu zaman yolu bilir.","Her yeni gün, kendine yeniden başlama fırsatıdır."];
const bwFortunes=["Bugün beklemediğin küçük bir haber yüzünü güldürebilir. Güzel ihtimallere açık ol. ✨","Aklındaki bir konu yavaş yavaş netleşiyor. Acele etmeden kendine zaman tanı. 🌙","Bugün kendine ayıracağın kısa bir zaman, bütün gününü güzelleştirebilir. 🌷","Yakın zamanda tatlı bir buluşma veya güzel bir konuşma gündeme gelebilir. 💌","İçinden geçen bir dileği küçümseme; ona yaklaşmak için minicik bir adım at. ⭐","Bugünün şansı, kendine güvenmende saklı. İçindeki gücü hatırla. 🦋"];
const bwDaily=[
 {love:"İlişkilerinde bugün küçük bir ilgi gösterisi büyük bir mutluluk yaratabilir. Aklından geçenleri içine atmak yerine nazikçe anlat; karşı tarafın ne hissettiğini de dinle. Bekârsan bir konuşma veya tesadüfi karşılaşma hoş bir merak uyandırabilir.",work:"İş ve sorumluluklarında tek seferde her şeyi bitirmeye çalışma. Önceliklerini sırala; özellikle yarım kalan bir işi tamamlamak kendine güvenini artıracak. Bir fikir paylaşman gerekiyorsa çekinme, sade ve net anlatımın etkili olabilir.",self:"Bugün kendine ayıracağın kısa bir mola düşündüğünden daha iyi gelecek. Su içmek, biraz yürümek veya sevdiğin müziği dinlemek zihnini toparlayabilir.",advice:"Günün anahtarı: acele etmeden, kendine karşı nazik kalarak ilerlemek."},
 {love:"Duygusal konularda hassasiyetin artabilir. Bir mesajın tonunu gereğinden fazla yorumlamamaya çalış; emin olmadığın yerde varsayım yapmak yerine sor. Sevdiğin biriyle paylaşacağın samimi bir sohbet aranızdaki bağı güçlendirebilir.",work:"Bugün ayrıntılar önemli. Bir karar vermeden önce küçük noktaları kontrol et ve mümkünse işlerini sırayla tamamla. Planını değiştiren bir gelişme olursa bunu başarısızlık gibi görme; esnek davranmak avantaj sağlayacak.",self:"Kendini başkalarıyla kıyaslamak yerine kendi ilerlemene bak. Küçük bir başarıyı fark etmek motivasyonunu yükseltecek.",advice:"Günün anahtarı: açık iletişim ve dengeli beklentiler."},
 {love:"Sosyal enerjin yükseliyor; bir arkadaşınla veya sevdiğin kişiyle yapacağın plan gününü güzelleştirebilir. İlişkinde uzun zamandır konuşmadığın bir konuyu yumuşak bir dille açmak için uygun bir atmosfer oluşabilir.",work:"Yeni bir fikir veya farklı bir yöntem dikkatini çekebilir. Hemen büyük bir değişiklik yapmak yerine önce küçük bir deneme yap. Bugün kurduğun bir bağlantı ilerleyen günlerde işine yarayabilir.",self:"Yaratıcılığını besleyen bir şey seç: kıyafet kombinlemek, not almak, fotoğraf çekmek veya yeni bir tarif denemek.",advice:"Günün anahtarı: merakını canlı tut ve fırsatlara açık ol."},
 {love:"Bugün güven ve huzur arayışın öne çıkabilir. Sevdiğin insanlardan beklentini netleştirmek, kırgınlıkların büyümesini önler. Kendine de aynı şefkati göster; her şeyi tek başına çözmek zorunda değilsin.",work:"Yoğunluk hissedersen işlerini küçük parçalara böl. Özellikle maddi konularda ani karar vermek yerine seçenekleri karşılaştırmak daha sağlıklı olacak.",self:"Dinlenmek için kendine izin ver. Biraz sessizlik, düzenli bir ortam ve sevdiğin bir içecek günün ritmini değiştirebilir.",advice:"Günün anahtarı: sınırlarını korumak ve iç huzurunu önemsemek."}
];
const bwWeekly=[
 {love:"Haftanın başında duygularını ve beklentilerini netleştirmek iyi gelecek. Ortalara doğru iletişim hızlanabilir; planlar, davetler veya beklenen bir konuşma gündeme gelebilir. Hafta sonuna yaklaşırken sevdiğin insanlarla sakin ve kaliteli zaman geçirmek isteyeceksin.",work:"Bu hafta işleri sıraya koymak ve uzun süredir ertelediğin bir konuyu ele almak için elverişli. Çarşamba-perşembe civarı yeni bir fikir üzerinde düşünmek isteyebilirsin. Maddi konularda küçük harcamaları takip etmek, haftanın sonunda daha rahat hissetmeni sağlar.",well:"Enerjini tek bir güne yükleme. Haftaya hafif bir planla başla, ortasında kısa molalar ver ve hafta sonu kendine gerçekten dinleneceğin bir alan aç.",focus:"Haftanın tavsiyesi: Her şeye yetişmek değil, senin için önemli olana yer açmak."},
 {love:"Hafta boyunca ilişkilerde sabır ve karşılıklı anlayış öne çıkıyor. Küçük bir yanlış anlaşılma yaşanırsa hemen sonuç çıkarmak yerine konuşmayı seç. Hafta sonu daha sıcak ve romantik bir atmosfer yakalayabilirsin.",work:"Düzen kurmak, eksikleri tamamlamak ve planlarını gözden geçirmek sana avantaj sağlayacak. Bir konuda destek istemek gerekirse bunu erteleme. Harcamalarda ihtiyaç ve istek ayrımını yapmak bütçeni korur.",well:"Bedeninin verdiği sinyalleri dinle. Uyku düzeni, su tüketimi ve kısa yürüyüşler enerjini dengelemene yardımcı olabilir.",focus:"Haftanın tavsiyesi: İstikrar küçük adımların tekrarından doğar."},
 {love:"Sosyal çevrende hareketlilik olabilir. Yeni bir sohbet, eski bir arkadaşla haberleşme veya sevdiğin kişiyle spontane bir plan haftana renk katabilir. Duygularını ifade ederken hem içten hem de net olmaya çalış.",work:"Yaratıcı düşünmen gereken konularda ilhamın artabilir. Fikirlerini not al ve uygulanabilir olanı seç. Haftanın ortasında önceliklerini yeniden düzenlemek, son günlerde gereksiz telaşı azaltır.",well:"Kendine keyif veren küçük bir uğraş belirle. Sürekli üretmek zorunda değilsin; bazen sadece keyif almak da yeterlidir.",focus:"Haftanın tavsiyesi: Yeni olasılıklara açık ol ama kendi ritmini koru."}
];
function bwHoroscope(sign,period,seed){const x=bwPick(period,sign+seed);return `<div class="bw-horo-block"><h4>💗 Aşk & ilişkiler</h4><p>${x.love}</p><h4>✨ İş, okul & hedefler</h4><p>${x.work}</p><h4>🌿 Kendine iyi bak</h4><p>${x.well||x.self}</p><div class="bw-horo-advice"><b>Bu ${period===bwDaily?"günün":"haftanın"} mesajı</b><p>${x.advice||x.focus}</p></div><small class="bw-source">${period===bwDaily?new Date().toLocaleDateString("tr-TR",{day:"numeric",month:"long",year:"numeric"}):"Bu haftanın yorumu"} · Eğlence ve kişisel farkındalık amaçlıdır.</small></div>`}
function weekKey(){const d=new Date(),n=new Date(Date.UTC(d.getFullYear(),d.getMonth(),d.getDate()));n.setUTCDate(n.getUTCDate()+4-(n.getUTCDay()||7));const y=n.getUTCFullYear(),y0=new Date(Date.UTC(y,0,1));return `${y}-W${String(Math.ceil((((n-y0)/86400000)+1)/7)).padStart(2,"0")}`}
function bwPick(arr,seed){let n=0;for(const c of seed)n=(n*31+c.charCodeAt(0))>>>0;return arr[n%arr.length]}
function bwCard(title,body,icon="✦"){return `<section class="bw-content-card"><div class="bw-content-label">${icon} BERFİN'E ÖZEL</div><h3>${title}</h3><p>${body}</p></section>`}
function bwShellHead(f){return `<button class="bw-back" data-action="worldBack">← Berfin'in Dünyası</button><div class="bw-detail-hero"><span>${f.icon}</span><div class="bw-kicker">BERFİN'İN KİŞİSEL EVRENİ</div><h2>${f.title}</h2><p>${f.sub}</p></div>`}
function weatherLabel(code){if(code===0)return "Açık";if([1,2].includes(code))return "Az bulutlu";if(code===3)return "Kapalı";if([45,48].includes(code))return "Sisli";if([51,53,55,56,57].includes(code))return "Çisenti";if([61,63,65,66,67,80,81,82].includes(code))return "Yağmurlu";if([71,73,75,77,85,86].includes(code))return "Karlı";if([95,96,99].includes(code))return "Gök gürültülü";return "Değişken"}
function outfitAdvice(t,code){const rain=[51,53,55,56,57,61,63,65,66,67,80,81,82,95,96,99].includes(code);if(t<5)return "Kalın kaban, boğazlı kazak, sıcak tutan pantolon ve bot. Atkı ve eldivenini unutma.";if(t<13)return "Triko kazak, orta kalınlıkta mont, jean ve kapalı ayakkabı iyi gider.";if(t<20)return "Katmanlı giyin: ince kazak veya gömlek, trençkot ve rahat sneaker.";if(t<27)return "Hafif gömlek/bluz, kumaş pantolon veya jean ve rahat ayakkabı tercih edebilirsin.";return "Nefes alan pamuklu parçalar, açık renkler, rahat elbise veya keten kombinler seç."}
function b64u(bytes){let bin="";for(const b of new Uint8Array(bytes))bin+=String.fromCharCode(b);return btoa(bin).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"");}
function unb64u(value){const v=value.replace(/-/g,"+").replace(/_/g,"/");return Uint8Array.from(atob(v+"=".repeat((4-v.length%4)%4)),c=>c.charCodeAt(0));}
async function letterKey(secret,salt){const material=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),"PBKDF2",false,["deriveKey"]);return crypto.subtle.deriveKey({name:"PBKDF2",salt,iterations:310000,hash:"SHA-256"},material,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);}
async function encryptBerfistaLetter(plain,secret){const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12)),key=await letterKey(secret,salt),cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv},key,new TextEncoder().encode(plain));return JSON.stringify({v:1,alg:"A256GCM",kdf:"PBKDF2-SHA256",iterations:310000,salt:b64u(salt),iv:b64u(iv),ciphertext:b64u(cipher)});}
async function decryptBerfistaLetter(envelope,secret){const e=JSON.parse(envelope);if(e.v!==1||e.alg!=="A256GCM"||e.kdf!=="PBKDF2-SHA256"||e.iterations!==310000)throw Error("Desteklenmeyen mektup biçimi.");const key=await letterKey(secret,unb64u(e.salt));const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:unb64u(e.iv)},key,unb64u(e.ciphertext));return new TextDecoder().decode(plain);}
async function renderSharedModule(f,kind){
 const host=$("#view");let items=[];try{items=(await api(`/api/couple/content?kind=${kind}`)).items||[];}catch(e){host.innerHTML=bwShellHead(f)+`<section class="bw-content-card">${esc(e.message)}</section>`;return;}
 const fields=kind==="letter"?`<label>Başlık</label><input name="title" required maxlength="120" placeholder="Sana gelecekte söylemek istediklerim"><label>Mektubum</label><textarea name="body" required maxlength="5000" placeholder="Sevgilim..."></textarea><label>Ortak mektup parolası</label><input name="letter_secret" type="password" minlength="8" required autocomplete="new-password" placeholder="İkinizin de bileceği en az 8 karakter"><small class="bw-note">Parolayı ayrı bir güvenli kanaldan paylaşın. Sunucu mektubun açık metnini saklamaz.</small><label>Açılacağı tarih</label><input name="unlock" type="datetime-local" required>`:
 kind==="wardrobe"?`<label>Parça / kombin adı</label><input name="title" required maxlength="120" placeholder="Pudra pembe elbise"><label>Kategori</label><select name="category"><option>Üst giyim</option><option>Alt giyim</option><option>Elbise</option><option>Ayakkabı</option><option>Aksesuar</option><option>Kombin</option></select><label>Fotoğraf (JPG, PNG veya WebP · en fazla 3 MB)</label><input name="wardrobe_photo" type="file" accept="image/jpeg,image/png,image/webp"><label>Notlar</label><textarea name="body" maxlength="5000" placeholder="Renk, marka, kombin fikri..."></textarea>`:
 kind==="game"?`<label>Oyun / soru</label><input name="title" required maxlength="120" placeholder="Birbirimizi ne kadar tanıyoruz?"><label>Soru veya görev</label><textarea name="body" maxlength="5000" placeholder="İlk buluşmamızda en çok neye gülmüştük?"></textarea>`:
 kind==="event"?`<label>Özel gün</label><input name="title" required maxlength="120" placeholder="Tanışma yıl dönümümüz"><label>Tarih</label><input name="when" type="date" required><label>Not</label><textarea name="body" maxlength="5000"></textarea>`:
 kind==="beauty"?`<label>Tercih başlığı</label><input name="title" required maxlength="120" placeholder="Cilt / saç / makyaj / renk"><label>Tercihler</label><textarea name="body" maxlength="5000" placeholder="Sevdiğim renkler, ürünler, saç modelleri..."></textarea>`:
 ` <label>Bugünkü ruh hâlim</label><select name="title"><option>Mutlu</option><option>Huzurlu</option><option>Heyecanlı</option><option>Yorgun</option><option>Üzgün</option><option>Stresli</option><option>Özlemli</option></select><label>Bugün neler hissediyorum?</label><textarea name="body" maxlength="5000" placeholder="İçinden geçenleri yaz..."></textarea>`;
 const card=items.length?items.map(x=>`<article class="bw-content-card"><div class="bw-content-label">${kind==="letter"?"💌 MEKTUP":kind==="wardrobe"?"👚 GARDIROP":kind==="game"?"🎲 OYUN":kind==="event"?"🗓️ ÖZEL GÜN":kind==="beauty"?"💄 PROFİL":"🌷 GÜNLÜK"}</div><h3>${esc(x.title)}</h3>${kind==="wardrobe"&&x.meta?.photo_id?`<img class="bw-wardrobe-photo" src="/api/couple/asset/${encodeURIComponent(x.meta.photo_id)}" alt="${esc(x.title)}" loading="lazy">`:""}${x.locked?`<p>🔒 Bu mektup ${new Date(x.unlock_at).toLocaleString("tr-TR")} tarihinde açılacak. Açılma tarihinden önce sunucudan içerik alınamaz.</p>`:kind==="letter"?`<div class="letter-open"><p>🔐 Şifreli mektup</p><input type="password" id="letterSecret-${esc(x.id)}" placeholder="Ortak mektup parolası" autocomplete="off"><button type="button" class="primary full" data-open-letter="${esc(x.id)}">Mektubu çöz ve oku ♡</button><p id="letterResult-${esc(x.id)}" aria-live="polite"></p><textarea hidden id="letterCipher-${esc(x.id)}">${esc(x.body||"")}</textarea></div>`:`<p>${esc(x.body||"")}</p>`}${kind==="event"&&x.meta?.when?`<p class="bw-event-date">📅 ${new Date(x.meta.when+"T12:00:00").toLocaleDateString("tr-TR")} · ${Math.ceil((new Date(x.meta.when+"T23:59:59").getTime()-Date.now())/86400000)} gün kaldı</p>`:""}<small>${new Date(x.created_at).toLocaleDateString("tr-TR")}</small><button class="danger full" data-shared-delete="${esc(x.id)}" data-kind="${kind}">Sil</button></article>`).join(""):`<section class="bw-content-card"><p>Henüz kayıt yok. İlk kaydı birlikte oluşturalım. ♡</p></section>`;
 const gameDeck=kind==="game"?`<section class="bw-content-card"><div class="bw-content-label">🎲 BERFISTA ÇİFT OYUNU</div><h3>Birbirimizi ne kadar tanıyoruz?</h3><p>İkiniz de sırayla cevap verin. Birbirinizin cevaplarını karşılaştırın ve sohbet edin!</p><div id="bwQuiz"><p id="bwGameQuestion">Başlamak için hazır mısınız?</p><button type="button" class="primary full" id="bwNextQuestion">Oyuna başla ♡</button></div><p class="bw-note">Bu mini oyun aynı telefonda sırayla oynanabilir. Sonuçlar oyun oturumu boyunca tutulur.</p></section>`:"";
 host.innerHTML=bwShellHead(f)+gameDeck+`<section class="bw-content-card"><form id="sharedModuleForm">${fields}<button class="primary full" type="submit">Kaydet ♡</button></form></section>${card}`;
 if(kind==="game"){
  const questions=["Birlikte gitmek istediğimiz şehir hangisi?","Berfin’in en sevdiği küçük mutluluk nedir?","Mert’in en sevdiği birlikte aktivite hangisi?","İlk buluşmamızda en çok neye gülmüştük?","Hayalimizdeki hafta sonu nasıl olurdu?","Birbirimize hangi şarkıyı armağan ederdik?","Birlikte denemek istediğimiz yeni şey ne?"];
  let qi=0,score=0,started=false;
  const quiz=document.querySelector("#bwQuiz");
  const draw=()=>{quiz.innerHTML=qi>=questions.length?`<h3>Tur tamamlandı! 💗</h3><p>Birbirinizin cevaplarını karşılaştırdınız.</p><b>${score}/${questions.length} cevap turu tamamlandı</b><button type="button" class="primary full" data-quiz="restart">Yeniden oyna</button>`:!started?`<p>7 soruluk bir sohbet turu. Her soruda ikiniz de sırayla cevap verin.</p><button type="button" class="primary full" data-quiz="start">Oyuna başla ♡</button>`:`<small>SORU ${qi+1}/${questions.length} · TAMAMLANAN ${score}</small><h3>${questions[qi]}</h3><textarea id="bwAnswer" placeholder="Cevabınızı yazın..."></textarea><button type="button" class="primary full" data-quiz="next">Cevabı kaydet ve devam et</button>`};
  draw();quiz.addEventListener("click",e=>{const b=e.target.closest("[data-quiz]");if(!b)return;const act=b.dataset.quiz;if(act==="restart"){qi=0;score=0;started=false;}else if(act==="start"){started=true;}else if(act==="next"){if((document.querySelector("#bwAnswer")?.value||"").trim().length<2){toast("Önce cevabınızı yazın.");return;}score++;qi++;}draw();});
 }
 const form=$("#sharedModuleForm");form.onsubmit=async e=>{e.preventDefault();try{const fd=new FormData(form);let storedBody=fd.get("body")||"";if(kind==="letter"){const secret=String(fd.get("letter_secret")||"");if(secret.length<8){toast("Ortak parola en az 8 karakter olmalı.");return;}storedBody=await encryptBerfistaLetter(storedBody,secret);}let photoId=null;if(kind==="wardrobe"){const file=fd.get("wardrobe_photo");if(file&&file.size){if(file.size>3*1024*1024)throw Error("Fotoğraf 3 MB sınırını aşmamalı.");const up=await fetch("/api/couple/asset",{method:"POST",credentials:"same-origin",cache:"no-store",headers:{"Content-Type":file.type},body:file});const ud=await up.json().catch(()=>({}));if(!up.ok)throw Error(ud.error||"Fotoğraf yüklenemedi.");photoId=ud.id;}}const payload={kind,title:fd.get("title")||"",body:storedBody,meta:{category:fd.get("category")||"",when:fd.get("when")||"",photo_id:photoId},unlock_at:fd.get("unlock")?new Date(fd.get("unlock")).toISOString():null};await api("/api/couple/content",{method:"POST",body:JSON.stringify(payload)});toast("İkinizin alanına kaydedildi ♡");await renderSharedModule(f,kind);}catch(err){toast(err.message||"Kaydedilemedi.");}};
}
async function renderWorldDetail(f){
 const view=$("#view"),date=today(),p=await get("profile")||{};let body="";
 const sharedKinds={letters:"letter",wardrobe:"wardrobe",games:"game",events:"event",beautyProfile:"beauty",moodJournal:"mood"};
 if(sharedKinds[f.id]){await renderSharedModule(f,sharedKinds[f.id]);return;}
 if(f.id==="weather"){
  body=`<div id="bwWeather" class="bw-content-card"><p>Denizli'nin güncel hava durumu yükleniyor…</p></div>`;
 }else if(f.id==="horoscope"){
  const sign=await get("worldZodiac")||"";body=`<section class="bw-content-card"><label class="bw-form-label" for="bwSign">Burfin'in burcu</label><select id="bwSign" class="bw-select"><option value="">Burcunu seç…</option>${bwSigns.map(x=>`<option ${x===sign?"selected":""}>${x}</option>`).join("")}</select><p class="bw-note">Burç seçimini bir kez yapman yeterli. Günlük yorum her gün, haftalık yorum her pazartesi yeni dönem için değişir. Doğum tarihini daha sonra profile ekleyerek otomatik seçimi açabiliriz.</p></section>${sign?`<section class="bw-content-card"><div class="bw-content-label">☀️ GÜNLÜK GÖKYÜZÜ</div><h3>${sign} · Günlük yorum</h3>${bwHoroscope(sign,bwDaily,date)}</section><section class="bw-content-card"><div class="bw-content-label">🌙 HAFTALIK GÖKYÜZÜ</div><h3>${sign} · Haftalık yorum</h3>${bwHoroscope(sign,bwWeekly,weekKey())}</section>`:bwCard("Burç yorumunu hazırlayalım","Yukarıdan burcunu seçtiğinde aşk, iş/okul, kişisel enerji ve haftanın tavsiyesiyle birlikte uzun yorumun burada görünecek.","♈")}`;
 }else if(f.id==="news"){
  body=`<div id="bwNews" class="bw-content-card"><p>Günün haberleri yükleniyor…</p></div><p class="bw-note">Haber başlıkları Anadolu Ajansı RSS akışından alınır. Ayrıntılar için haber kaynağına yönlendirilirsin.</p>`;
 }else if(f.id==="gold"){
  body=`<div id="bwGold" class="bw-content-card"><p>Altın ve döviz verileri yükleniyor…</p></div><p class="bw-note">Gösterilenler uluslararası spot altın ve döviz kurundan hesaplanan yaklaşık değerlerdir; kuyumcu alış/satış fiyatı ve işçilik farklı olabilir.</p>`;
 }else if(f.id==="style"){
  const looks=[
   {n:"Günlük rahat",img:"https://images.unsplash.com/photo-1483985988355-763728e1935b?w=900&auto=format&fit=crop",pieces:"Beyaz basic tişört, açık mavi düz jean, beyaz sneaker ve küçük çapraz çanta.",colors:"Beyaz + açık mavi + bej",why:"Açık mavi ve beyaz temiz, ferah bir görünüm verir. Bej çanta kombini yumuşatır.",extra:"Gümüş halka küpe ve ince saat ekleyebilirsin."},
   {n:"Sportif",img:"https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?w=900&auto=format&fit=crop",pieces:"Antrasit tayt, oversize gri sweatshirt, beyaz sneaker ve spor çanta.",colors:"Antrasit + gri + beyaz",why:"Aynı renk ailesindeki tonlar kombini dengeli gösterir; beyaz ayakkabı görünümü aydınlatır.",extra:"Beyaz çorap, sade şapka ve küçük sırt çantası."},
   {n:"Klasik ofis",img:"https://images.unsplash.com/photo-1487222477894-8943e31ef7b2?w=900&auto=format&fit=crop",pieces:"Ekru gömlek, siyah veya lacivert kumaş pantolon, blazer ve loafer.",colors:"Ekru + lacivert + taba",why:"Ekru lacivertin sertliğini dengeler; taba kemer ve ayakkabı sıcak bir vurgu oluşturur.",extra:"İnce zincir kolye, yapılandırılmış çanta ve sade saat."},
   {n:"Şık akşam",img:"https://images.unsplash.com/photo-1566174053879-31528523f8ae?w=900&auto=format&fit=crop",pieces:"Siyah midi elbise, zarif topuklu ayakkabı ve küçük omuz çantası.",colors:"Siyah + şampanya + altın",why:"Siyah ana parçayı öne çıkarır; şampanya ve altın tonları sofistike bir ışıltı katar.",extra:"Tek belirgin aksesuar seç; küpe veya bileklik yeterli."},
   {n:"Soft girl",img:"https://images.unsplash.com/photo-1529139574466-a303027c1d8b?w=900&auto=format&fit=crop",pieces:"Pudra pembe hırka, beyaz üst, açık renk pileli etek ve babet.",colors:"Pudra + beyaz + açık gri",why:"Pastel pembe ve beyaz yumuşak bir bütünlük kurar; açık gri görünümü sakinleştirir.",extra:"İnci küpe, minik toka ve açık renk çanta."},
   {n:"Old money",img:"https://images.unsplash.com/photo-1539109136881-3be0616acf4b".replace(" ",""),pieces:"Krem triko, bej veya taş rengi kumaş pantolon, kahverengi kemer ve loafer.",colors:"Krem + taş + kahve",why:"Nötr tonlar birbiriyle doğal geçiş yapar. Kahverengi aksesuar kombine derinlik verir.",extra:"Minimal altın takılar ve kaliteli dokulu bir çanta."}
  ];
  body=`<p class="bw-note">Bir stile dokunmadan da tüm fikirleri inceleyebilirsin. Her kartta parçalar, renk paleti ve uyum nedeni var. Berfin'in tarzına göre dilediğini karıştır. ♡</p><div class="bw-style-grid">${looks.map((x,i)=>`<article class="bw-style-card"><img src="${x.img}" alt="${x.n} kombin ilhamı" loading="lazy"><div class="bw-style-copy"><span class="bw-style-number">LOOK 0${i+1}</span><h3>${x.n}</h3><p><b>Kombin:</b> ${x.pieces}</p><div class="bw-palette"><b>Renk uyumu</b><span>${x.colors}</span></div><p><b>Neden uyumlu?</b> ${x.why}</p><p><b>Son dokunuş:</b> ${x.extra}</p></div></article>`).join("")}</div><section id="bwStyleTrends" class="bw-content-card bw-live-trends"><h3>🌐 İnternetten güncel kombin trendleri</h3><p>Moda yayınlarından yeni kombin ve renk fikirleri alınıyor…</p></section>`;
 }else if(f.id==="fortune"){
  const f=bwPick(bwFortunes,date),n=bwPick(["Bir süredir aklının bir köşesinde duran konu, bugünlerde daha anlaşılır hâle gelebilir. Hemen karar vermek zorunda değilsin; seçeneklerini sakince tartmak sana iyi gelecek.","Yakın çevrenden gelecek küçük bir jest veya içten bir konuşma moralini yükseltebilir. Bazen beklediğin büyük işaret, günlük hayatın içindeki sade bir ayrıntıdır.","Önümüzdeki günlerde yeni bir plan fikri doğabilir. Önce küçük bir adım belirle; büyük hedefleri parçalara ayırdığında ilerlemek daha kolay hissedilir."],date+"a"),l=bwPick(["Kalp konularında kendini ifade etmekten çekinme. İçten ama yumuşak bir cümle, uzun süredir içinde tuttuğun duyguyu anlatmana yardımcı olabilir.","Sevgi bazen büyük sözlerden çok düzenli ilgiyle anlaşılır. Hem kendine hem sevdiklerine zaman ayırmayı unutma.","Geçmişte yaşanan bir konuyu bugünün güzelliklerinin önüne koyma. Ne hissettiğini fark et, ama kendine yeni bir sayfa açma hakkı da ver."],date+"b"),m=bwPick(["Para konusunda küçük harcamaları fark etmek ve ihtiyaçlarını önceliklendirmek iyi bir fikir. Bu falı finansal kararların yerine değil, kendine düşünme molası olarak gör.","İş veya okul tarafında tamamladığın küçük bir görev sana düşündüğünden fazla rahatlık verebilir. Önce en önemli işi bitir.","Birinden destek istemek zayıflık değildir. Güvendiğin biriyle fikir alışverişi yapmak bakış açını genişletebilir."],date+"c");
  body=`<section class="bw-content-card bw-fortune-card"><div class="bw-content-label">🔮 BUGÜNE ÖZEL · ${new Date(date+"T12:00:00").toLocaleDateString("tr-TR",{day:"numeric",month:"long"}).toLocaleUpperCase("tr-TR")}</div><h3>Günün enerjisi</h3><p>${f} ${n}</p><h4>💗 Kalp ve ilişkiler</h4><p>${l}</p><h4>🌟 İş, okul ve fırsatlar</h4><p>${m}</p><h4>🦋 Kendine küçük bir mesaj</h4><p>Bugün kendini aceleye getirme. İçinden geçenleri fark et, güzel ihtimallere açık ol ve sana iyi gelmeyen yükleri biraz hafiflet. Günün sonunda kendin için yaptığın küçük bir şeyi hatırla.</p><div class="bw-horo-advice"><b>Bugünün minik ritüeli</b><p>Sevdiğin bir içeceği hazırla, üç derin nefes al ve bugün seni mutlu edebilecek tek bir küçük şey seç.</p></div></section><p class="bw-note">Fal eğlence ve iyi hissetme amaçlıdır; geleceği bildiği iddiası taşımaz. Her gün otomatik değişir, manuel yenileme düğmesi yoktur. ♡</p>`;
 }else if(f.id==="quote"){
  body=`<section class="bw-quote-card"><span>“</span><blockquote>${bwPick(bwQuotes,date)}</blockquote><small>BUGÜNÜN KÜÇÜK HATIRLATMASI ♡</small></section>`;
 }else if(f.id==="hair"){
  const looks=[{n:"Yumuşak dalgalar",d:"Gevşek bukleleri geniş dişli tarakla aç; hafif sabitleyici kullan.",img:"https://images.unsplash.com/photo-1524250502761-1ac6f2e30d43?w=800&auto=format&fit=crop"},{n:"Sleek topuz",d:"Saçı düşük topuzda topla; önlerden iki ince tutam bırak.",img:"https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=800&auto=format&fit=crop"},{n:"Doğal fön",d:"Isı koruyucu uygula, dipleri hacim vererek kurut.",img:"https://images.unsplash.com/photo-1524504388940-b1c1722653e1?w=800&auto=format&fit=crop"}];
  body=`<div class="bw-beauty-grid">${looks.map(x=>`<article class="bw-beauty"><img src="${x.img}" alt="Saç stili örneği" loading="lazy"><div><b>${x.n}</b><p>${x.d}</p></div></article>`).join("")}</div><p class="bw-note">Görseller ilham amaçlıdır; saç tipine ve uzunluğuna göre uyarlayabilirsin.</p>`;
 }else if(f.id==="makeup"){
  const looks=[
   {n:"Şeftali günlük makyaj",img:"https://images.unsplash.com/photo-1522335789203-aabd1fc54bc9?w=900&auto=format&fit=crop",lip:"Şeftali nude / sıcak pembe",eyes:"Açık kahve far, kahverengi maskara",cheek:"Şeftali krem allık",match:"Sıcak alt tonlu ciltlerde canlı ve doğal görünür. Krem allıkla aynı şeftali ailesini seçersen dudak ve yanak uyumlu olur.",outfit:"Ekru, bej, açık kahve ve sıcak tonlu kıyafetlerle çok güzel tamamlanır."},
   {n:"Rose soft glam",img:"https://images.unsplash.com/photo-1487412720507-e7ab37603c6f?w=900&auto=format&fit=crop",lip:"Gül kurusu / dusty rose",eyes:"Taupe ve pembe-kahve far",cheek:"Soğuk pembe allık",match:"Soğuk veya nötr alt tonlarda romantik ve dengeli durur. Gözlerdeki taupe tonunu dudak rengiyle aynı yoğunlukta tut.",outfit:"Gri, lacivert, siyah, mürdüm ve pudra tonlarıyla uyumlu."},
   {n:"Klasik kırmızı dudak",img:"https://images.unsplash.com/photo-1512496015851-a90fb38ba796?w=900&auto=format&fit=crop",lip:"Mavi alt tonlu kırmızı",eyes:"İnce eyeliner ve nötr bej far",cheek:"Hafif gül kurusu",match:"Kırmızı ruj odak noktası olur. Göz ve allığı sade tutarsan görünüm dengeli ve zarif kalır.",outfit:"Siyah, beyaz, denim ve lacivert parçalarla güçlü bir uyum yakalar."},
   {n:"Bronze glow",img:"https://images.unsplash.com/photo-1508214751196-bcfd4ca60f91?w=900&auto=format&fit=crop",lip:"Karamel nude / tarçın",eyes:"Bronz ve bakır ışıltı",cheek:"Bronzer ve sıcak bronz allık",match:"Sıcak alt tonlu ürünler yüzü güneş görmüş gibi gösterir. Dudak kalemini rujdan bir ton koyu seçerek yumuşak geçiş oluştur.",outfit:"Kahve, haki, krem, hardal ve toprak tonlarıyla tamamlanır."},
   {n:"Fresh pink",img:"https://images.unsplash.com/photo-1524504388940-b1c1722653e1?w=900&auto=format&fit=crop",lip:"Şeffaf pembe gloss",eyes:"Açık pembe ve inci ışıltı",cheek:"Bebek pembesi",match:"Hafif ve aydınlık bir görünüm verir. Dudak parlatıcısını merkezde kullanmak daha dolgun bir etki yaratır.",outfit:"Beyaz, pastel mavi, lila ve açık griyle çok uyumlu."},
   {n:"Gece mürdüm",img:"https://images.unsplash.com/photo-1517841905240-472988babdf9?w=900&auto=format&fit=crop",lip:"Mürdüm / böğürtlen",eyes:"Dumanlı kahve-mürdüm far",cheek:"Nötr gül kurusu",match:"Daha iddialı bir akşam görünümü. Koyu ruj kullanırken dudak çevresini temiz ve net çiz; gözleri aynı anda aşırı koyulaştırma.",outfit:"Siyah, füme, koyu yeşil ve gece mavisiyle şık durur."}
  ];
  body=`<p class="bw-note">Bir makyaj görünümünü seç: ruj, göz, allık, renk uyumu ve kıyafet eşleşmesini birlikte düşün. Alt ton önerileri genel rehberdir; cilt tonunda deneyerek karar ver. ♡</p><div class="bw-makeup-grid">${looks.map((x,i)=>`<article class="bw-makeup-card"><img src="${x.img}" alt="${x.n} makyaj ilhamı" loading="lazy"><div class="bw-style-copy"><span class="bw-style-number">MAKEUP 0${i+1}</span><h3>${x.n}</h3><p><b>💄 Ruj:</b> ${x.lip}</p><p><b>👁️ Göz:</b> ${x.eyes}</p><p><b>🌸 Allık:</b> ${x.cheek}</p><div class="bw-palette"><b>Nasıl bir uyum verir?</b><span>${x.match}</span></div><p><b>👗 Kıyafet uyumu:</b> ${x.outfit}</p></div></article>`).join("")}</div><section id="bwMakeupTrends" class="bw-content-card bw-live-trends"><h3>🌐 İnternetten güncel makyaj trendleri</h3><p>Güzellik yayınlarından yeni makyaj ve renk fikirleri alınıyor…</p></section><p class="bw-note">Yeni ürünleri önce küçük bir bölgede dene; hassasiyet olursa kullanmayı bırak.</p>`;
 }
 const canRefresh=["weather","news","gold","style","makeup"].includes(f.id);
 view.innerHTML=`<div class="bw-shell">${bwShellHead(f)}<div class="bw-detail-body">${body}${canRefresh?`<button class="bw-refresh" data-action="worldRefresh">↻ Verileri yenile</button>`:""}</div></div>`;
 if(f.id==="weather")loadWorldWeather();if(f.id==="news")loadWorldNews();if(f.id==="gold")loadWorldGold();if(f.id==="style")loadWorldTrends("style");if(f.id==="makeup")loadWorldTrends("makeup");
}
async function loadWorldWeather(){const el=$("#bwWeather");if(!el)return;try{const u="https://api.open-meteo.com/v1/forecast?latitude=37.7765&longitude=29.0864&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code&timezone=Europe%2FIstanbul&forecast_days=5";const r=await fetch(u);if(!r.ok)throw Error("Hava verisi alınamadı");const d=await r.json(),c=d.current,days=d.daily;const code=c.weather_code,t=Math.round(c.temperature_2m);el.innerHTML=`<div class="bw-weather-main"><div><small>DENİZLİ · ŞU AN</small><strong>${t}°</strong><span>${weatherLabel(code)}</span></div><div class="bw-weather-icon">${code===0?"☀️":code>=61?"🌧️":code>=71?"❄️":"⛅"}</div></div><div class="bw-weather-stats"><span>Hissedilen <b>${Math.round(c.apparent_temperature)}°</b></span><span>Nem <b>%${c.relative_humidity_2m}</b></span><span>Rüzgâr <b>${Math.round(c.wind_speed_10m)} km/s</b></span></div><div class="bw-outfit"><b>Bugünün kombin önerisi</b><p>${outfitAdvice(t,code)}${[51,53,55,56,57,61,63,65,66,67,80,81,82,95,96,99].includes(code)?" Yağmurluk veya şemsiye al.":""}</p></div><div class="bw-forecast">${days.time.map((day,i)=>`<div><small>${new Date(day+"T12:00:00").toLocaleDateString("tr-TR",{weekday:"short"})}</small><span>${days.weather_code[i]===0?"☀️":days.weather_code[i]>=61?"🌧️":days.weather_code[i]>=71?"❄️":"⛅"}</span><b>${Math.round(days.temperature_2m_max[i])}° / ${Math.round(days.temperature_2m_min[i])}°</b><small>Yağış %${days.precipitation_probability_max[i]??0}</small></div>`).join("")}</div><small class="bw-source">Kaynak: Open-Meteo · Güncel tahmin</small>`}catch(e){el.innerHTML=`<p>Hava durumu şu an alınamadı. İnternet bağlantını kontrol edip Yenile'ye dokun.</p>`}}
async function loadWorldNews(){const el=$("#bwNews");if(!el)return;try{const r=await api("/api/world/news");if(!r.items?.length)throw Error("Haber bulunamadı");el.innerHTML=`<div class="bw-news-list">${r.items.slice(0,10).map(x=>`<a class="bw-news-item" href="${esc(x.link)}" target="_blank" rel="noopener"><b>${esc(x.title)}</b><small>${esc(x.date||"Güncel")} · Anadolu Ajansı ↗</small></a>`).join("")}</div><small class="bw-source">Son kontrol: ${new Date().toLocaleTimeString("tr-TR",{hour:"2-digit",minute:"2-digit"})}</small>`}catch(e){el.innerHTML=`<p>Haber akışı şu an alınamadı. Biraz sonra yeniden deneyebilirsin.</p>`}}
async function loadWorldTrends(kind){
 const el=$(kind==="style"?"#bwStyleTrends":"#bwMakeupTrends");if(!el)return false;
 el.innerHTML=`<h3>${kind==="style"?"🌐 Güncel moda ve kombin trendleri":"🌐 Güncel makyaj trendleri"}</h3><p>Güncel yayınlar kontrol ediliyor…</p>`;
 try{const r=await api(`/api/world/trends?kind=${encodeURIComponent(kind)}&t=${Date.now()}`);if(!r.items?.length)throw Error("Kaynaklar şu an sonuç döndürmedi");
 const cards=r.items.slice(0,8).map(x=>`<a class="bw-trend-item" href="${esc(x.link)}" target="_blank" rel="noopener">${x.image?`<img src="${esc(x.image)}" alt="Trend görseli" loading="lazy">`:""}<span><small>${esc(x.source||"Moda & güzellik")}${x.date?" · "+esc(x.date):""}</small><b>${esc(x.title)}</b><em>${kind==="style"?"Kombin ve renk fikrini incele ↗":"Makyaj ve renk fikrini incele ↗"}</em></span></a>`).join("");
 el.innerHTML=`<div class="bw-trend-heading"><h3>${kind==="style"?"🌐 İnternetten güncel kombin trendleri":"🌐 İnternetten güncel makyaj trendleri"}</h3><small>Canlı yayın akışı · Son kontrol: ${new Date(r.updated_at||Date.now()).toLocaleString("tr-TR")}</small></div><div class="bw-trend-list">${cards}</div><small class="bw-source">Kaynak: ${esc(r.source||"Güncel yayınlar")}</small>`;return true;
 }catch(e){el.innerHTML=`<h3>${kind==="style"?"🌐 Güncel moda trendleri":"🌐 Güncel makyaj trendleri"}</h3><p>Canlı yayınlara şu an ulaşılamadı. Görselli ilham kartları yukarıda kullanılabilir. Biraz sonra yeniden dene.</p><small class="bw-source">Bağlantı kontrolü başarısız · ${esc(e.message||"Kaynak hatası")}</small>`;return false;}
}
async function loadWorldGold(){const el=$("#bwGold");if(!el)return;try{const [g,fx]=await Promise.all([fetch("https://api.gold-api.com/price/XAU").then(r=>{if(!r.ok)throw Error();return r.json()}),fetch("https://open.er-api.com/v6/latest/USD").then(r=>{if(!r.ok)throw Error();return r.json()})]);const usdOunce=Number(g.price),usdtry=Number(fx.rates?.TRY);if(!usdOunce||!usdtry)throw Error();const gram24=usdOunce/31.1034768*usdtry;const fmt=n=>n.toLocaleString("tr-TR",{style:"currency",currency:"TRY",maximumFractionDigits:0});const items=[ ["Gram altın (24 ayar)",gram24], ["Çeyrek altın (yaklaşık)",gram24*1.608], ["Yarım altın (yaklaşık)",gram24*3.216], ["Tam altın (yaklaşık)",gram24*6.432], ["Cumhuriyet altını (yaklaşık)",gram24*6.608] ];el.innerHTML=`<div class="bw-gold-top"><small>ULUSLARARASI SPOT ALTIN · USD/TRY</small><strong>${fmt(gram24)}</strong><span>1 gram saf altın teorik karşılığı</span></div>${items.map(x=>`<div class="bw-gold-row"><span>${x[0]}</span><b>${fmt(x[1])}</b></div>`).join("")}<small class="bw-source">Veri zamanı: ${esc(g.updatedAt||g.updated_at||"API güncellemesi")} · Spot bazlı yaklaşık hesap</small>`}catch(e){el.innerHTML=`<p>Canlı altın verisi şu an alınamadı. Daha sonra Yenile'ye dokun.</p>`}}
async function renderBerfinWorld(){
 const view=$("#view");
 if(worldPage==="couple-space"){await renderCoupleSpace();return;} if(worldPage){const f=berfinWorldFeatures.find(x=>x.id===worldPage);if(!f){worldPage="";return renderBerfinWorld()}return renderWorldDetail(f)}
 view.innerHTML=`<div class="bw-shell"><div class="bw-sky"><div class="bw-topline"><button class="bw-back" data-action="worldBackHome">← BERFISTA'ya dön</button><span>✦ ÖZEL EVREN ✦</span></div><div class="bw-moon">☾</div><div class="bw-kicker">JUST FOR BERFİN</div><h1>Berfin'in<br><i>Dünyası</i></h1><p>Kendine ayırdığın küçük, büyülü bir köşe.</p><div class="bw-orbit orbit-one"></div><div class="bw-orbit orbit-two"></div><span class="bw-spark spark-one">✦</span><span class="bw-spark spark-two">✧</span><span class="bw-spark spark-three">·</span></div><div class="bw-welcome"><span>♡</span><div><b>Merhaba Berfin</b><small>Bugün kendin için güzel bir şey seç.</small></div></div><div class="bw-section-title"><div><small>KEŞFET</small><h2>Senin evrenin</h2></div><span>9 özel köşe</span></div><div class="bw-feature-grid">${berfinWorldFeatures.map(f=>`<button class="bw-feature" data-world-page="${f.id}"><span class="bw-feature-icon">${f.icon}</span><span class="bw-feature-tag">${f.tag}</span><b>${f.title}</b><small>${f.sub}</small><i>Keşfet ↗</i></button>`).join("")}</div><div class="bw-footer">Biraz gökyüzü, biraz güzellik, bolca sen. ♡</div></div>`;
}
async function renderCoupleSpace(){
 let data;
 try{data=await api('/api/couple-space')}catch(e){data={target_title:'Bir sonraki güzel günümüz',target_at:'',mert_avatar:'🧑🏻‍🚀',berfin_avatar:'👩🏻‍🚀'};toast('Ortak alan sunucuya bağlanamadı.');}
 const target=data.target_at?new Date(data.target_at):null;
 const remaining=target?Math.max(0,target.getTime()-Date.now()):null;
 const days=remaining===null?'—':Math.floor(remaining/86400000),hours=remaining===null?'—':Math.floor(remaining%86400000/3600000),mins=remaining===null?'—':Math.floor(remaining%3600000/60000),secs=remaining===null?'—':Math.floor(remaining%60000/1000);
 const stamp=target?target.toLocaleString('tr-TR',{dateStyle:'long',timeStyle:'short'}):'Henüz tarih belirlenmedi';
 $('#view').innerHTML=`<div class="couple-space"><div class="couple-space-head"><button class="bw-back" data-action="worldBackHome">← Ana sayfa</button><div class="couple-stars">✦　☾　✧</div><small>OUR LITTLE UNIVERSE</small><h2>Bizim Dünyamız</h2><p>İki kalp, tek küçük evren. ♡</p></div>
 <section class="couple-countdown"><div class="couple-count-title">${esc(data.target_title||'Bir sonraki güzel günümüz')}</div><div class="countdown-grid"><div><b>${days}</b><small>GÜN</small></div><div><b>${hours}</b><small>SAAT</small></div><div><b>${mins}</b><small>DAKİKA</small></div><div><b>${secs}</b><small>SANİYE</small></div></div><p>${esc(stamp)}</p><button class="primary full" data-action="editCoupleSpace">Geri sayımı ve avatarları düzenle</button></section>
 <section class="couple-avatars"><div class="couple-avatar-card"><span>${esc(data.mert_avatar||'🧑🏻‍🚀')}</span><b>Mert</b><small>Evrenin bir yarısı</small></div><div class="couple-heart">♡</div><div class="couple-avatar-card"><span>${esc(data.berfin_avatar||'👩🏻‍🚀')}</span><b>Berfin</b><small>Evrenin diğer yarısı</small></div></section>
 <section class="couple-task-preview"><div class="section-head"><div><h3>Görevlerimiz 🏆</h3><p class="muted">Kanıt gönder, partnerin onaylasın, puan kazan.</p></div><button class="primary" data-action="newCoupleTask">+ Görev</button></div><div id="coupleTasksArea"><div class="task-lock">Görevler yükleniyor…</div></div></section></div>`;
 await loadCoupleTasks();
 if(window.berfistaCountdownTimer)clearInterval(window.berfistaCountdownTimer);
 window.berfistaCountdownTimer=setInterval(()=>{if(tab==='world'&&worldPage==='couple-space')renderCoupleCountdownOnly(target,data)},1000);
}
function renderCoupleCountdownOnly(target,data){const node=document.querySelector('.countdown-grid');if(!node)return;const rem=target?Math.max(0,target.getTime()-Date.now()):null;const vals=rem===null?['—','—','—','—']:[Math.floor(rem/86400000),Math.floor(rem%86400000/3600000),Math.floor(rem%3600000/60000),Math.floor(rem%60000/1000)];node.innerHTML=vals.map((v,i)=>`<div><b>${v}</b><small>${['GÜN','SAAT','DAKİKA','SANİYE'][i]}</small></div>`).join('')}

async function loadCoupleTasks(){
 const host=document.querySelector('#coupleTasksArea'); if(!host)return;
 try{
  const data=await api('/api/couple/tasks');
  const tasks=data.tasks||[], evidence=data.evidence||[], scores=data.scores||[];
  const monthly=data.monthly||[],archive=data.archive||[];const badgeLevels=[{p:10,n:"İlk Adım",i:"🌱"},{p:25,n:"Uyumlu İkili",i:"💞"},{p:50,n:"Gümüş Kalp",i:"🥈"},{p:100,n:"Altın Kalp",i:"🥇"},{p:250,n:"Efsane Çift",i:"👑"}];const scoreHtml=scores.length?`<div class="task-score-row">${scores.map(x=>{const pts=Number(x.points)||0,earned=badgeLevels.filter(b=>pts>=b.p),next=badgeLevels.find(b=>pts<b.p);return `<div class="task-score"><b>${esc(x.username)}</b><strong>⭐ ${pts}</strong><small>${earned.length?earned.map(b=>`${b.i} ${b.n}`).join(" · "):"Henüz rozet kazanılmadı"}</small>${next?`<small class="bw-note">Sonraki rozet: ${next.n} · ${Math.max(0,next.p-pts)} puan kaldı</small>`:`<small class="bw-note">Tüm mevcut rozetler kazanıldı! ✨</small>`}</div>`}).join('')}</div>`:'<p class="muted">Puan tablosu için henüz kayıt yok.</p>';const champ=monthly[0]&&Number(monthly[0].points)>0?`<div class="task-champion">👑 Ayın şampiyonu: <b>${esc(monthly[0].username)}</b> · ${Number(monthly[0].points)} puan</div>`:`<div class="task-champion">👑 Aylık şampiyonluk için ilk puanınızı kazanın.</div>`;
  const cards=tasks.length?tasks.map(t=>{
   const ev=evidence.filter(x=>x.task_id===t.id);
   const myPending=ev.filter(x=>x.status==='pending'&&x.username!==currentUserName());
   return `<article class="task-card"><div class="task-card-top"><b>${esc(t.title)}</b><span class="pill">${Number(t.points)} puan</span></div>${t.description?`<p>${esc(t.description)}</p>`:''}<small>${t.status==='completed'?'Tamamlandı ✓':'Açık görev'}</small>${t.status==='open'?`<button class="secondary full" data-action="submitTaskEvidence" data-task="${esc(t.id)}">📸 Kanıt gönder</button>`:''}${ev.map(x=>`<div class="task-evidence-row"><span>${esc(x.username)} · ${esc(x.file_name)} · ${esc(x.status==='pending'?'Onay bekliyor':x.status==='approved'?'Onaylandı':'Reddedildi')}</span><a href="/api/couple/media/${encodeURIComponent(x.id)}" target="_blank" rel="noopener">Görüntüle</a>${x.status==='pending'&&x.username!==currentUserName()?`<button class="primary" data-action="reviewTaskEvidence" data-evidence="${esc(x.id)}" data-approve="yes">Onayla</button><button class="danger" data-action="reviewTaskEvidence" data-evidence="${esc(x.id)}" data-approve="no">Reddet</button>`:''}</div>`).join('')}</article>`;
  }).join(''):'<div class="task-lock"><span>🌙</span><b>İlk görevinizi oluşturun</b><p>Birlikte yapacağınız küçük bir görev belirleyin ve tamamlayınca kanıt gönderin.</p></div>';
  host.innerHTML=`<div class="task-score-board"><b>🏆 Puan tablosu</b>${scoreHtml}${champ}${archive.length?`<details class="task-archive"><summary>📚 Geçmiş aylar ve şampiyonlar</summary>${[...new Set(archive.map(x=>x.month))].map(m=>{const rows=archive.filter(x=>x.month===m),winner=rows[0];return `<div class="task-archive-row"><b>${esc(m)}</b><span>👑 ${esc(winner.username)} · ${Number(winner.points)} puan</span></div>`}).join("")}</details>`:""}</div>${cards}`;
 }catch(e){host.innerHTML=`<div class="task-lock"><b>Görevler yüklenemedi</b><p>${esc(e.message)}</p><small>R2 MEDIA bağlantısı ve Worker dağıtımını kontrol edin.</small></div>`;}
}
let cachedCurrentUser='';
function currentUserName(){return cachedCurrentUser;}
api('/api/me').then(x=>{cachedCurrentUser=x.username||''}).catch(()=>{});
function fileToDataURL(file){return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result));r.onerror=()=>reject(r.error);r.readAsDataURL(file);});}

async function renderJournal(){
 const arr=await get("notes")||[];
 const content=arr.length?arr.map((x,i)=>`<article class="journal-card">${x.photo?`<img class="journal-photo" src="${x.photo}" alt="Günlük fotoğrafı">`:``}<div class="journal-content"><div class="item-sub">📅 ${esc(dateTR(x.date)||dateTR(today()))}</div><div class="item-title">${esc(x.title||"Günlüğüm")}</div><p>${esc(x.body||"")}</p><div class="journal-actions"><button class="secondary" data-edit-note="${i}">Düzenle</button><button class="danger" data-delete="notes" data-index="${i}">Sil</button></div></div></article>`).join(""):`<div class="empty">📔🌷 Günlüğün henüz boş. İlk güzel anını kaydet!</div>`;
 $("#view").innerHTML=`<div class="section-head"><div><h2>Günlüğüm ♡</h2><p class="muted">Küçük anılar, büyük mutluluklar.</p></div><button class="primary" data-action="add" data-key="notes">+ Yeni yazı</button></div><section class="panel collection-panel">${content}</section>`;
}
async function renderCollection(key,title,button,emoji){
 const arr=await get(key)||[];
 const content=arr.length?arr.map((x,i)=>key==="outfits"?`<article class="outfit-card">${x.photo?`<img class="outfit-photo" src="${x.photo}" alt="${esc(x.title)} kombini">`:`<div class="outfit-placeholder">👗🌷</div>`}<div class="outfit-info"><div class="item-title">${esc(x.title)}</div><div class="item-sub">📅 ${esc(dateTR(x.date)||x.date||"")}</div>${x.body?`<p>${esc(x.body)}</p>`:""}</div><button class="danger" data-delete="${key}" data-index="${i}">Sil</button></article>`:`<div class="item"><div><div class="item-title">${esc(x.title)} ${key==="watch"&&x.score!==undefined?`<span class="pill">⭐ ${x.score}/10</span>`:""}</div><div class="item-sub">${esc(x.kind||"")} ${esc(x.date||"")} ${esc(x.body||x.status||"")}</div></div><button class="danger" data-delete="${key}" data-index="${i}">Sil</button></div>`).join(""):`<div class="empty">${emoji} Henüz kayıt yok. İlk kaydını ekle!</div>`;
 $("#view").innerHTML=`<div class="section-head"><h2>${title}</h2><button class="primary" data-action="add" data-key="${key}">+ ${button}</button></div><section class="panel collection-panel">${content}</section>`;
}
async function renderCalendar(){
 const ratings=await get("ratings")||{},events=await get("calendarEvents")||{};
 const y=calendarCursor.getFullYear(),m=calendarCursor.getMonth(),first=new Date(y,m,1).getDay(),days=new Date(y,m+1,0).getDate(),offset=(first+6)%7;
 let cells=["P","S","Ç","P","C","C","P"].map(x=>`<span class="dow">${x}</span>`).join("");
 for(let i=0;i<offset;i++)cells+="<span></span>";
 for(let n=1;n<=days;n++){const key=`${y}-${String(m+1).padStart(2,"0")}-${String(n).padStart(2,"0")}`,hasEvent=(events[key]||[]).length,marked=!!ratings[key];cells+=`<button class="${marked?"marked":""} ${hasEvent?"has-event":""} ${selectedCalendarDay===key?"selected-day":""}" data-day="${key}">${n}${marked?`<br>♥`:hasEvent?`<br>•`:``}</button>`}
 const dayEvents=events[selectedCalendarDay]||[];
 const eventHTML=dayEvents.length?dayEvents.map((ev,i)=>`<div class="item"><div><div class="item-title">${esc(ev.title)}</div><div class="item-sub">${esc(ev.time||"")} ${esc(ev.body||"")}</div></div><button class="danger" data-delete-event="${i}" data-date="${selectedCalendarDay}">Sil</button></div>`).join(""):`<div class="empty">Bu gün için henüz bir plan yok. 🌷</div>`;
 const rating=ratings[selectedCalendarDay];
 $("#view").innerHTML=`<h2>Takvimim ♡</h2><section class="panel calendar-panel"><div class="calendar-month"><button class="secondary" data-month="-1" aria-label="Önceki ay">‹</button><strong>${calendarCursor.toLocaleDateString("tr-TR",{month:"long",year:"numeric"})}</strong><button class="secondary" data-month="1" aria-label="Sonraki ay">›</button></div><div class="calendar-grid">${cells}</div><div class="calendar-legend"><span>♥ Mert'e puan verdiğin gün</span><span>• Etkinlik olan gün</span></div></section><div class="section-head"><h3>${dateTR(selectedCalendarDay)}</h3><button class="primary" data-action="addEvent">+ Etkinlik ekle</button></div><section class="panel">${eventHTML}${rating?`<div class="rating-summary">💗 Mert'e puanın: <b>${rating.score}/10</b>${rating.note?`<p>${esc(rating.note)}</p>`:""}</div>`:""}</section><div class="section-head"><h3>Sevgilimi Seviyorum</h3><span class="pill">0–10</span></div><section class="panel"><p class="muted">Seçili günü puanlayabilir, eski puanlarını takvimden görebilirsin.</p><button class="primary full" data-action="love" data-date="${selectedCalendarDay}">${rating?"Bu günü düzenle ♡":"Bu günü puanla ♡"}</button></section>`;
}
function openModal(html,onSubmit){const modal=$("#modal"),form=$("#modalForm");$("#modalContent").innerHTML=html;modal.showModal();form.onsubmit=async e=>{e.preventDefault();try{await onSubmit(new FormData(form));modal.close();await render();toast("Kaydedildi ♡")}catch(err){console.error(err);toast("Kaydedilemedi. Bir kez daha dene.")}}}
$("#modal").addEventListener("click",e=>{if(e.target.id==="modal")$("#modal").close()});
$(".modal-close").addEventListener("click",e=>{e.preventDefault();e.stopPropagation();$("#modal").close()});
function resizeImage(file,maxSide=1100,quality=.78){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onerror=()=>reject(reader.error);reader.onload=()=>{const img=new Image();img.onerror=()=>reject(new Error("Fotoğraf açılamadı"));img.onload=()=>{const scale=Math.min(1,maxSide/Math.max(img.width,img.height));const canvas=document.createElement("canvas");canvas.width=Math.round(img.width*scale);canvas.height=Math.round(img.height*scale);canvas.getContext("2d").drawImage(img,0,0,canvas.width,canvas.height);resolve(canvas.toDataURL("image/jpeg",quality))};img.src=reader.result};reader.readAsDataURL(file)})}
async function renderPeriod(){
 const data=await get("periodData")||{cycle:28,duration:5,starts:[]};
 const starts=[...(data.starts||[])].sort(); const last=starts[starts.length-1]||"";
 let next=""; if(last){const d=new Date(last+"T12:00:00");d.setDate(d.getDate()+(Number(data.cycle)||28));next=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`}
 const history=starts.slice().reverse().map((d,i)=>`<div class="item"><div><b>${esc(dateTR(d))}</b><div class="item-sub">Başlangıç tarihi</div></div><button class="danger" data-delete-period="${d}">Sil</button></div>`).join("")||'<div class="empty">Henüz regl başlangıç tarihi eklenmedi. 🌷</div>';
 $("#view").innerHTML=`<h2>Regl takvimim ♡</h2><p class="muted">Kayıtlar yalnızca bu cihazda saklanır. Tahmini tarihler kesin değildir.</p><section class="panel period-highlight"><div class="item-sub">SONRAKİ REGL İÇİN TAHMİN</div><div class="period-date">${next?esc(dateTR(next)):"Henüz hesaplanmadı"}</div><div class="item-sub">${last?`Son başlangıç: ${esc(dateTR(last))} · Döngü: ${Number(data.cycle)||28} gün` : "Hesaplama için ilk başlangıç tarihini ekle."}</div></section><section class="panel"><h3>Yeni kayıt</h3><label>Regl başlangıç tarihi</label><input id="periodStart" type="date" value="${today()}"/><label>Ortalama döngü uzunluğu (gün)</label><input id="periodCycle" type="number" min="20" max="45" value="${Number(data.cycle)||28}"/><label>Regl süresi (gün)</label><input id="periodDuration" type="number" min="1" max="10" value="${Number(data.duration)||5}"/><button class="primary full" data-action="savePeriod">Tarihi kaydet ♡</button></section><div class="section-head"><h3>Geçmiş kayıtlar</h3></div><section class="panel">${history}</section>`;
}
async function renderCat(){
 const c=await get("berfistaCat")||{name:"",color:"cream",happiness:65,energy:75,hunger:35,actions:0,lastAction:""};
 const names={cream:"🐈",gray:"🐈‍⬛",orange:"🐈",calico:"🐱",black:"🐈‍⬛"};
 const face=names[c.color]||"🐈";
 const mood=c.happiness>=75?"Çok mutlu! Mırıl mırıl. 💗":c.happiness>=45?"Keyfi yerinde, biraz ilgi istiyor. 🌷":"Biraz ilgiye ihtiyacı var. 🥺";
 const name=esc(c.name||"Minik");
 $("#view").innerHTML=`<div class="section-head"><div><h2>Minik dostum 🐾</h2><p class="muted">Kendi kedini sahiplen, isim ver ve onunla ilgilen.</p></div><span class="pill">Evcil hayvan</span></div>
 <section class="cat-stage"><div class="cat-sparkles">✦　♡　✦</div><div class="cat-face" aria-label="Sevimli kedi">${face}</div><h2>${name}</h2><p class="cat-mood" id="catMood">${mood}</p><div class="cat-hearts">${"♥".repeat(Math.max(1,Math.min(5,Math.round(c.happiness/20))))}</div></section>
 <section class="panel cat-panel"><div class="section-head"><h3>Durumu</h3><button class="secondary" data-action="catRename">İsim ver / değiştir</button></div>
 <div class="cat-stat"><span>💗 Mutluluk</span><b>${c.happiness}/100</b></div><div class="cat-meter"><i style="width:${c.happiness}%"></i></div>
 <div class="cat-stat"><span>🍗 Tokluk</span><b>${100-c.hunger}/100</b></div><div class="cat-meter"><i style="width:${100-c.hunger}%"></i></div>
 <div class="cat-stat"><span>⚡ Enerji</span><b>${c.energy}/100</b></div><div class="cat-meter"><i style="width:${c.energy}%"></i></div>
 <div class="cat-actions"><button class="primary" data-action="catPet">♡ Sev</button><button class="primary" data-action="catFeed">🍗 Besle</button><button class="primary" data-action="catPlay">🧶 Oyna</button></div><p class="muted cat-footnote">Bu sevimli sanal kedi oyundur; gerçek hayvan bakımı yerine geçmez. İlerleme yalnızca bu cihazda saklanır.</p></section>`;
}
async function renderLibido(){
 const arr=await get("libidoEntries")||[];
 const items=arr.slice().sort((a,b)=>b.date.localeCompare(a.date)).map((x,i)=>`<div class="item"><div><b>${esc(dateTR(x.date))}</b><div class="item-sub">Seviye: ${x.level}/5 ${x.note?`· ${esc(x.note)}`:""}</div></div><button class="danger" data-delete-libido="${i}">Sil</button></div>`).join("")||'<div class="empty">Henüz kayıt yok. Bu alan tamamen isteğe bağlı. 🌷</div>';
 $("#view").innerHTML=`<h2>Kendime özel 🌷</h2><p class="muted">Libido günlüğü: İsteğe bağlı kişisel kayıt. Yalnızca bu cihazda saklanır.</p><section class="panel"><label>Tarih</label><input id="libidoDate" type="date" value="${today()}"/><label>Seviye (1–5)</label><select id="libidoLevel"><option value="1">1 · Çok düşük</option><option value="2">2 · Düşük</option><option value="3" selected>3 · Orta</option><option value="4">4 · Yüksek</option><option value="5">5 · Çok yüksek</option></select><label>İsteğe bağlı not</label><textarea id="libidoNote" placeholder="Not eklemek istersen..."></textarea><button class="primary full" data-action="saveLibido">Kaydet ♡</button></section><div class="section-head"><h3>Geçmişim</h3></div><section class="panel">${items}</section>`;
}
async function action(a,el){
 if(a==="openBerfinWorld"){worldPage="";setTab("world");return;}
 if(a==="openCoupleSpace"){worldPage="couple-space";setTab("world");return;}
 if(a==="editCoupleSpace"){let d={};try{d=await api("/api/couple-space")}catch(e){};openModal(`<h2>Bizim Dünyamız ✨</h2><label>Geri sayımın adı</label><input name="title" maxlength="80" value="${esc(d.target_title||"Bir sonraki güzel günümüz")}" required><label>Hedef tarih ve saat</label><input name="target" type="datetime-local" value="${esc(d.target_at||"")}"><label>Mert avatarı</label><select name="mert"><option>🧑🏻‍🚀</option><option>🧑🏻</option><option>🦊</option><option>🐻</option><option>🦁</option><option>🐼</option></select><label>Berfin avatarı</label><select name="berfin"><option>👩🏻‍🚀</option><option>👩🏻</option><option>🦋</option><option>🐰</option><option>🐱</option><option>🐼</option></select><button class="primary full">İkimizin dünyasına kaydet ♡</button>`,async f=>{await api("/api/couple-space",{method:"POST",body:JSON.stringify({target_title:f.get("title"),target_at:f.get("target"),mert_avatar:f.get("mert"),berfin_avatar:f.get("berfin")})});worldPage="couple-space";await renderCoupleSpace();toast("Ortak dünyanız güncellendi ♡")});return;}
 if(a==="newCoupleTask"){
  openModal(`<h2>Yeni ortak görev ✨</h2><label>Görev</label><input name="title" maxlength="100" required placeholder="Örn. Birlikte film izleyin"><label>Açıklama</label><textarea name="description" maxlength="500" placeholder="Görev detayları..."></textarea><label>Kime atanacak?</label><select name="assigned"><option value="both">İkimize</option><option value="me">Bana</option><option value="partner">Partnerime</option></select><label>Puan</label><input name="points" type="number" min="5" max="100" value="20"><button class="primary full">Görevi oluştur ♡</button>`,async f=>{await api('/api/couple/tasks',{method:'POST',body:JSON.stringify({title:f.get('title'),description:f.get('description'),assigned_to:f.get('assigned'),points:Number(f.get('points'))})});await renderCoupleSpace();toast('Görev oluşturuldu ♡')});return;
 }
 if(a==="submitTaskEvidence"){
  const taskId=el.dataset.task;
  openModal(`<h2>Görev kanıtı 📸</h2><p class="muted">JPG, PNG, WebP, MP4 veya MOV · En fazla 5 MB.</p><input name="evidence" type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime" required><button class="primary full">Kanıtı gönder</button>`,async f=>{const file=f.get('evidence');if(!file||!file.size)throw new Error('Bir dosya seç.');if(file.size>5*1024*1024)throw new Error('Dosya en fazla 5 MB olabilir.');const data=await fileToDataURL(file);await api('/api/couple/evidence',{method:'POST',body:JSON.stringify({task_id:taskId,file_name:file.name,mime_type:file.type,data_base64:data})});await renderCoupleSpace();toast('Kanıt partnerine gönderildi ♡')});return;
 }
 if(a==="reviewTaskEvidence"){
  try{await api('/api/couple/evidence/review',{method:'POST',body:JSON.stringify({evidence_id:el.dataset.evidence,approve:el.dataset.approve==='yes'})});await renderCoupleSpace();toast(el.dataset.approve==='yes'?'Görev onaylandı, puan eklendi! 🏆':'Kanıt reddedildi.');}catch(e){toast(e.message||'İşlem yapılamadı.');}return;
 }
 if(a==="worldBackHome"){worldPage="";setTab("home");return;}
 if(a==="worldBack"){worldPage="";await renderBerfinWorld();return;}
 if(a==="worldRefresh"){const b=el;b.disabled=true;b.textContent="↻ Güncelleniyor…";try{let refreshed=true;if(worldPage==="weather")await loadWorldWeather();else if(worldPage==="news")await loadWorldNews();else if(worldPage==="gold")await loadWorldGold();else if(worldPage==="style")refreshed=await loadWorldTrends("style");else if(worldPage==="makeup")refreshed=await loadWorldTrends("makeup");if(refreshed)toast("Bilgiler yenilendi ♡");else toast("Canlı kaynak şu an yanıt vermedi.");}catch(err){toast("Şu an yenilenemedi; biraz sonra tekrar dene.");}finally{b.disabled=false;b.textContent="↻ Verileri yenile";}return;}
 if(a==="enablePush"){
  try { await enablePushNotifications(); }
  catch(e) { console.error("BERFISTA push setup:",e); toast(e.message||"Bildirim kurulumu başarısız oldu."); }
  return;
 }
 if(a==="makeInvite"){await createInviteCode();return;}
 if(a==="sharedButton"){
   const key=el.dataset.key;
   try { const row=await api('/api/buttons',{method:'POST',body:JSON.stringify({button_key:key})});
     const node=document.querySelector(`[data-count="${key}"]`); if(node)node.textContent=String(row.count||0);
     const sounds={firfir:660,hasmetlim:880};
     try{const C=window.AudioContext||window.webkitAudioContext;if(C){const c=new C(),o=c.createOscillator(),g=c.createGain();o.type='sine';o.frequency.value=sounds[key]||740;g.gain.setValueAtTime(.0001,c.currentTime);g.gain.exponentialRampToValueAtTime(.12,c.currentTime+.02);g.gain.exponentialRampToValueAtTime(.0001,c.currentTime+.22);o.connect(g);g.connect(c.destination);o.start();o.stop(c.currentTime+.23);}}catch(_){ }
     toast(key==="firfir"?"🎀 İsteğin gönderildi!":"💗 Haşmetlim çağrıldı!");
   } catch(e){toast(e.message||'Gönderilemedi. Eşleşmeyi ve interneti kontrol et.');}
   return;
 }

 if(a==="hug"){
  try { await api('/api/buttons',{method:'POST',body:JSON.stringify({button_key:'hug'})}); }
  catch(e){toast(e.message||'Bildirim gönderilemedi. İnternet ve eşleşmeyi kontrol et.');}
  const fx=$("#slapFX"),messages=["Sana kocaman sarıldım! 💗","Sımsıkı, hiç bırakmadan... 🥹","Kalpten kalbe bir sarılma. ♡","Biraz daha sarılalım mı? 🌷"];
  if(fx){const msg=fx.querySelector(".slap-message");msg.textContent=messages[Math.floor(Math.random()*messages.length)];fx.classList.remove("play");void fx.offsetWidth;fx.classList.add("play");}
  if(navigator.vibrate)navigator.vibrate([35,45,35]);
  return;
 }
 if(a==="mertSlap"){
  try { await api('/api/buttons',{method:'POST',body:JSON.stringify({button_key:'mert_slap'})}); }
  catch(e){toast(e.message||'Bildirim gönderilemedi. İnternet ve eşleşmeyi kontrol et.');}
  const fx=$("#mertSlapFX"),messages=["Mert şaşkınlıkla arkasına baktı! 😳","Şaplak efekti geldi: pat! 🙈","Mert gülerek kaçtı! 😂","Bir tane de kahkaha eşliğinde! 💗","Mert: Tamam tamam, barışalım mı? 🥹"];
  if(fx){const msg=fx.querySelector(".mert-slap-message");msg.textContent=messages[Math.floor(Math.random()*messages.length)];fx.classList.remove("play");void fx.offsetWidth;fx.classList.add("play");}
  const log=await get("quickMessageLog")||[];log.unshift({message:"Mert'e şakacı şaplak atıldı 🙈",emoji:"🖐️",at:new Date().toISOString()});await set("quickMessageLog",log.slice(0,100));
  if(navigator.vibrate)navigator.vibrate([25,35,25]);return;
 }
 if(a==="quickMessage"){
  const message=el.dataset.message||"Sana küçük bir mesajım var ♡",emoji=el.dataset.emoji||"💌";
  const key=message.includes("Bir popo")?"quick_slap":message.includes("Beni sev")?"quick_love":message.includes("Para lazım")?"money":"bored";
  try { await api('/api/buttons',{method:'POST',body:JSON.stringify({button_key:key})}); }
  catch(e){toast(e.message||'Bildirim gönderilemedi. İnternet ve eşleşmeyi kontrol et.');}
  const reactions = message.includes("Bir popo")
   ? ["Mert utangaçça gülümsedi 🙈💗","Mert: Şakacı seni! 😂","Kocaman bir kahkaha ve kalp gönderildi 💞"]
   : message.includes("Beni sev")
   ? ["Mert kollarını açtı: Gel, sana sarılayım! 🫂❤️","Mert: Seni çok seviyorum! 💗","Kalpler uçuşuyor... 💕✨"]
   : message.includes("Para lazım")
   ? ["Mert cüzdanını kontrol ediyor 💸😅","Mert: Ne kadar lazım acaba? 💰","Minik bir para yağmuru! 💸💗"]
   : ["Mert: Hadi birlikte bir şey yapalım! 🎬🍿","Mert sana komik bir video gönderdiğini hayal et 😂","Mert: Canın sıkılmasın, buradayım! 🫶"];
  const reaction=reactions[Math.floor(Math.random()*reactions.length)];
  const log=await get("quickMessageLog")||[];log.unshift({message,emoji,reaction,at:new Date().toISOString()});await set("quickMessageLog",log.slice(0,100));
  toast(`${emoji} ${reaction}`);if(navigator.vibrate)navigator.vibrate([25,35,25]);return;
 }
 if(a==="period"){await renderPeriod();return}
 if(a==="cat"){await renderCat();return}
 if(a==="catRename"){
  const c=await get("berfistaCat")||{happiness:65,energy:75,hunger:35,actions:0,color:"cream"};
  openModal(`<h2>Kedine isim ver 🐱</h2><label>İsmi</label><input name="name" maxlength="20" required value="${esc(c.name||"")}" placeholder="Örn. Pamuk"><label>Tüy rengi</label><select name="color"><option value="cream" ${c.color==="cream"?"selected":""}>Krem</option><option value="gray" ${c.color==="gray"?"selected":""}>Gri</option><option value="orange" ${c.color==="orange"?"selected":""}>Turuncu</option><option value="calico" ${c.color==="calico"?"selected":""}>Alacalı</option><option value="black" ${c.color==="black"?"selected":""}>Siyah</option></select><button class="primary full">Sahiplen ♡</button>`,async f=>{c.name=f.get("name").trim();c.color=f.get("color");await set("berfistaCat",c)});return;
 }
 if(["catPet","catFeed","catPlay"].includes(a)){
  const c=await get("berfistaCat")||{name:"Pamuk",color:"cream",happiness:65,energy:75,hunger:35,actions:0};
  const say={catPet:["Miyav! Daha çok sev beni. 💗","Kediciğin mırıldıyor... Prrrr!","Başını eline sürttü. ♡"],catFeed:["Mama zamanı! Çok mutlu oldu. 🍗","Nom nom... Teşekkürler!","Karnı doydu, keyfi yerine geldi. 🐾"],catPlay:["İpin peşinden koşturdu! 🧶","Zıpladı, yuvarlandı, çok eğlendi!","Oyun zamanı en sevdiği şey! 😻"]};
  if(a==="catPet")c.happiness=Math.min(100,c.happiness+12);
  if(a==="catFeed"){c.hunger=Math.max(0,c.hunger-28);c.happiness=Math.min(100,c.happiness+5)}
  if(a==="catPlay"){c.happiness=Math.min(100,c.happiness+15);c.energy=Math.max(0,c.energy-12);c.hunger=Math.min(100,c.hunger+8)}
  c.actions=(c.actions||0)+1;c.lastAction=a;await set("berfistaCat",c);await renderCat();
  const msg=say[a][Math.floor(Math.random()*say[a].length)];const mood=$("#catMood");if(mood)mood.textContent=msg;toast(msg);return;
 }
 if(a==="libido"){await renderLibido();return}
 if(a==="savePeriod"){
  const start=$("#periodStart").value,cycle=Number($("#periodCycle").value),duration=Number($("#periodDuration").value);
  if(!start||cycle<20||cycle>45||duration<1||duration>10){toast("Tarih veya döngü değerini kontrol et.");return}
  const d=await get("periodData")||{starts:[]};d.starts=[...new Set([...(d.starts||[]),start])].sort();d.cycle=cycle;d.duration=duration;await set("periodData",d);await renderPeriod();toast("Regl kaydı saklandı ♡");return;
 }
 if(a==="saveLibido"){
  const date=$("#libidoDate").value,level=Number($("#libidoLevel").value),note=$("#libidoNote").value.trim();if(!date)return;
  const arr=await get("libidoEntries")||[];arr.push({date,level,note});await set("libidoEntries",arr);await renderLibido();toast("Kişisel kayıt saklandı ♡");return;
 }
 if(a==="journal"){setTab("notes");return}
 if(a==="calendar"){setTab("calendar");return}
 if(a==="editProfile"||a==="editMert"){const key=a==="editProfile"?"profile":"mert",v=await get(key)||{},title=key==="profile"?"Berfin'in profili":"Mert'in profili";openModal(`<h2>${title}</h2><label>İsim</label><input name="name" value="${esc(v.name||(key==="mert"?"Mert":"Berfin"))}" required><label>Doğum tarihi</label><input type="date" name="birthday" value="${v.birthday||""}"><label>Profil fotoğrafı</label><input type="file" name="photo" accept="image/*"><button class="primary full">Kaydet</button>`,async f=>{let photo=v.photo||"";const file=f.get("photo");if(file&&file.size)photo=await resizeImage(file,700,.78);await set(key,{name:f.get("name"),birthday:f.get("birthday"),photo})});return}
 if(a==="water"){const v=await get("water")||{count:0,goal:8};openModal(`<h2>Su takibim 💧</h2><label>İçilen bardak</label><input name="count" type="number" min="0" value="${v.count}"><label>Günlük hedef</label><input name="goal" type="number" min="1" value="${v.goal}"><button class="primary full">Kaydet</button>`,async f=>set("water",{count:+f.get("count"),goal:+f.get("goal")}));return}
 if(a==="mood"){const v=await get("mood")||{};openModal(`<h2>Bugün nasıl hissediyorsun? 🌸</h2><select name="mood">${["Harika 😍","Mutlu 😊","Sakin 🌿","Yorgun 😴","Üzgün 🥺","Stresli 🫧"].map(x=>`<option ${v[today()]===x?"selected":""}>${x}</option>`)}</select><button class="primary full">Kaydet</button>`,async f=>{v[today()]=f.get("mood");await set("mood",v)});return}
 if(a==="love"){const r=await get("ratings")||{},day=el.dataset.date||today(),v=r[day]||{};openModal(`<h2>Sevgilimi Seviyorum ♡</h2><p class="muted">${dateTR(day)} · Mert'e bugün kaç puan?</p><label>Puan (0–10)</label><input name="score" type="range" min="0" max="10" value="${v.score??10}" oninput="this.nextElementSibling.textContent=this.value+'/10'"><b>${v.score??10}/10</b><label>Bugünün notu</label><textarea name="note" placeholder="Bugün Mert'i neden seviyorum?">${esc(v.note||"")}</textarea><button class="primary full">Günü kaydet ♡</button>`,async f=>{r[day]={score:+f.get("score"),note:f.get("note")};await set("ratings",r)});return}
 if(a==="addEvent"){const day=selectedCalendarDay;openModal(`<h2>Takvime ekle 🌷</h2><p class="muted">${dateTR(day)}</p><label>Etkinlik / özel gün</label><input name="title" required placeholder="Örn. Berfin'in doğum günü"><label>Saat (isteğe bağlı)</label><input type="time" name="time"><label>Not</label><textarea name="body" placeholder="Küçük bir hatırlatma..."></textarea><button class="primary full">Takvime kaydet</button>`,async f=>{const allEvents=await get("calendarEvents")||{};allEvents[day]=allEvents[day]||[];allEvents[day].push({title:f.get("title"),time:f.get("time"),body:f.get("body")});await set("calendarEvents",allEvents)});return}
 if(a==="add"){
  const key=el.dataset.key,labels={notes:"Günlük yazısı",watch:"Film veya dizi",books:"Kitap",outfits:"Kombin",wishlist:"İstek",care:"Bakım rutini",habits:"Alışkanlık"};
  const isJournal=key==="notes",isOutfit=key==="outfits";
  const isWatch=key==="watch";
  const extra=(isJournal||isOutfit||isWatch)?`<label>Tarih</label><input name="date" type="date" value="${today()}" required>${isWatch?`<label>Tür</label><select name="kind"><option>Film</option><option>Dizi</option></select><label>10 üzerinden puanın</label><input name="score" type="number" min="0" max="10" step="0.5" value="8" required>`:""}${isJournal||isOutfit?`<label>Fotoğraf ekle</label><input name="photo" type="file" accept="image/*"><p class="muted">Fotoğraf bu iPhone'da saklanır.</p>`:""}`:"";
  openModal(`<h2>${isJournal?"Günlüğüme yaz 📔":isOutfit?"Yeni kombinim 🎀":"Yeni kayıt ♡"}</h2><label>${isJournal?"Başlık":"Başlık"}</label><input name="title" required placeholder="${labels[key]||"Başlık"}">${extra}<label>${isJournal?"Bugün neler oldu?":"Açıklama"}</label><textarea name="body" placeholder="${isJournal?"Aklından geçenleri, güzel anılarını yaz...":isOutfit?"Kombin detayları, marka veya nerede giydin...":"Detay ekle..."}"></textarea><button class="primary full">Kaydet ♡</button>`,async f=>{const arr=await get(key)||[];let photo="";const file=f.get("photo");if(file&&file.size)photo=await resizeImage(file,isJournal?1200:1000,.76);arr.unshift({title:f.get("title"),body:f.get("body"),date:(isJournal||isOutfit||isWatch)?f.get("date"):today(),kind:isWatch?f.get("kind"):"",score:isWatch?Number(f.get("score")):undefined,photo});await set(key,arr)});return;
 }
 if(a==="editNote"){const i=+el.dataset.index,arr=await get("notes")||[],v=arr[i];if(!v)return;openModal(`<h2>Günlüğü düzenle 📔</h2><label>Başlık</label><input name="title" value="${esc(v.title)}" required><label>Tarih</label><input name="date" type="date" value="${v.date||today()}" required><label>Fotoğrafı değiştir</label><input name="photo" type="file" accept="image/*"><label>Yazın</label><textarea name="body">${esc(v.body||"")}</textarea><button class="primary full">Değişiklikleri kaydet</button>`,async f=>{const file=f.get("photo");if(file&&file.size)v.photo=await resizeImage(file,1200,.76);v.title=f.get("title");v.date=f.get("date");v.body=f.get("body");arr[i]=v;await set("notes",arr)});return}
 if(["watch","books","outfits","wishlist","care","habits"].includes(a)){await renderCollection(a,{watch:"Film & diziler",books:"Kitaplarım",outfits:"Kombinlerim",wishlist:"İstek listem",care:"Bakım rutinim",habits:"Alışkanlıklarım"}[a],"Ekle","♡");return}
 if(a==="sleep"){openModal(`<h2>Uyku takibim 🌙</h2><label>Uykuya dalış</label><input type="time" name="start" required><label>Uyanış</label><input type="time" name="end" required><button class="primary full">Kaydet</button>`,async f=>set("sleep:"+today(),{start:f.get("start"),end:f.get("end")}));return}
 if(a==="export"){
  const records=Object.fromEntries(await all());
  const backup={app:"BERFISTA",formatVersion:1,exportedAt:new Date().toISOString(),records};
  const blob=new Blob([JSON.stringify(backup)],{type:"application/json"});
  const url=URL.createObjectURL(blob),link=document.createElement("a");
  link.href=url;link.download=`berfista-yedek-${today()}.json`;document.body.appendChild(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1500);toast("Yedek dosyası hazır ♡");return
 }
 if(a==="import"){
  const picker=document.createElement("input");picker.type="file";picker.accept=".json,application/json";
  picker.onchange=async()=>{
   const file=picker.files&&picker.files[0];if(!file)return;
   try{
    const parsed=JSON.parse(await file.text());
    const records=parsed&&parsed.app==="BERFISTA"?parsed.records:parsed;
    if(!records||typeof records!=="object"||Array.isArray(records)||Object.keys(records).length===0)throw new Error("Geçersiz yedek dosyası");
    if(!confirm("Bu iPhone'daki mevcut BERFISTA kayıtları seçtiğin yedekle değiştirilecek. Önce mevcut verilerini yedeklediğinden emin ol. Devam edilsin mi?"))return;
    await new Promise((resolve,reject)=>{const tx=db.transaction(STORE,"readwrite"),store=tx.objectStore(STORE);store.clear();for(const [key,value] of Object.entries(records))store.put(value,key);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||new Error("Yedek geri yüklenemedi"))});
    await render();toast("Yedek başarıyla geri yüklendi ♡");
   }catch(err){console.error(err);alert("Yedek açılamadı. BERFISTA yedek JSON dosyasını seçtiğinden emin ol.")}
  };
  picker.click();return
 }
}
document.addEventListener("click",async e=>{
 const worldCard=e.target.closest("[data-world-page]");if(worldCard){worldPage=worldCard.dataset.worldPage;await renderBerfinWorld();return;}
 const openLetter=e.target.closest("[data-open-letter]");if(openLetter){const id=openLetter.dataset.openLetter,secret=document.querySelector(`#letterSecret-${CSS.escape(id)}`)?.value||"",cipher=document.querySelector(`#letterCipher-${CSS.escape(id)}`)?.value||"",result=document.querySelector(`#letterResult-${CSS.escape(id)}`);try{if(secret.length<8)throw Error("Ortak parolayı girin.");const plain=await decryptBerfistaLetter(cipher,secret);result.textContent=plain;result.style.whiteSpace="pre-wrap";result.classList.add("letter-plain");}catch(err){result.textContent=err.name==="OperationError"?"Parola yanlış veya mektup bozulmuş.":err.message;}return;}const sharedDelete=e.target.closest("[data-shared-delete]");if(sharedDelete){if(confirm("Bu ortak kaydı silmek istiyor musun?")){try{await api(`/api/couple/content/${encodeURIComponent(sharedDelete.dataset.sharedDelete)}`,{method:"DELETE"});const f=berfinWorldFeatures.find(x=>x.id===( {letter:"letters",wardrobe:"wardrobe",game:"games",event:"events",beauty:"beautyProfile",mood:"moodJournal"}[sharedDelete.dataset.kind]));if(f)await renderSharedModule(f,sharedDelete.dataset.kind);toast("Kayıt silindi.");}catch(err){toast(err.message);}}return;}
 const nav=e.target.closest("[data-tab]");if(nav){setTab(nav.dataset.tab);return}
 const month=e.target.closest("[data-month]");if(month){calendarCursor.setMonth(calendarCursor.getMonth()+Number(month.dataset.month));await renderCalendar();return}
 const act=e.target.closest("[data-action]");if(act){await action(act.dataset.action,act);return}
 const edit=e.target.closest("[data-edit-note]");if(edit){await action("editNote",{dataset:{index:edit.dataset.editNote}});return}
 const delEvent=e.target.closest("[data-delete-event]");if(delEvent){const events=await get("calendarEvents")||{},day=delEvent.dataset.date;events[day].splice(+delEvent.dataset.deleteEvent,1);if(!events[day].length)delete events[day];await set("calendarEvents",events);await renderCalendar();toast("Etkinlik silindi");return}
 const del=e.target.closest("[data-delete]");if(del){const arr=await get(del.dataset.delete)||[];arr.splice(+del.dataset.index,1);await set(del.dataset.delete,arr);await render();toast("Kayıt silindi");return}
 const dp=e.target.closest("[data-delete-period]");if(dp){const d=await get("periodData")||{starts:[]};d.starts=(d.starts||[]).filter(x=>x!==dp.dataset.deletePeriod);await set("periodData",d);await renderPeriod();toast("Kayıt silindi");return}
 const dl=e.target.closest("[data-delete-libido]");if(dl){const a=await get("libidoEntries")||[];a.splice(+dl.dataset.deleteLibido,1);await set("libidoEntries",a);await renderLibido();toast("Kayıt silindi");return}
 const day=e.target.closest("[data-day]");if(day){selectedCalendarDay=day.dataset.day;await renderCalendar();return}
});
document.addEventListener("change",async e=>{if(e.target.id==="bwSign"){await set("worldZodiac",e.target.value);await renderBerfinWorld();}});
$("#profileShortcut").onclick=()=>setTab("profile");
if("serviceWorker" in navigator){navigator.serviceWorker.register("./sw.js?v=14").catch(()=>{});}
openDB().then(async()=>{await render();pollPartnerNotifications();setInterval(pollPartnerNotifications,12000);}).catch(err=>{$("#view").innerHTML='<div class="panel">Bu tarayıcıda yerel kayıt açılamadı. Lütfen Safari kullanın.</div>';console.error(err)});
