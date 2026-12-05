import { initializeApp } from "firebase/app";
import { getAuth, signInAnonymously, onAuthStateChanged } from "firebase/auth";
import { getFirestore, collection, doc, onSnapshot, setDoc, deleteDoc, query, limit } from "firebase/firestore";
import { getMessaging, getToken, deleteToken, isSupported } from "firebase/messaging";
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from "firebase/app-check";
import { firebaseConfig, vapidPublicKey, appCheckSiteKey } from "./firebase-config.js";
import { initRaids } from "./raids.js";
import { initWarriors } from "./warriors.js";
import { initPicks } from "./picks.js";
import { initAnalytics, pageView, track } from "./analytics.js";
initAnalytics();

const fbApp = initializeApp(firebaseConfig);
// App Check：目前只監測、不強制（Firebase 主控台未開啟強制執行），權杖效期在主控台設為 7 天
try {
  if (location.hostname === "carsonlee84.github.io") initializeAppCheck(fbApp, { provider: new ReCaptchaEnterpriseProvider(appCheckSiteKey), isTokenAutoRefreshEnabled: true });
} catch (e) { console.warn("App Check", e); }
const auth = getAuth(fbApp);
const db = getFirestore(fbApp);
const picksUI = initPicks(db);

const $ = (s) => document.querySelector(s);
const pad = (n) => String(n).padStart(2, "0");
function fmt(ms) {
  let t = Math.ceil(Math.max(0, ms) / 1000);
  const d = Math.floor(t / 86400); t %= 86400;
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
  if (d) return d + "天 " + pad(h) + ":" + pad(m) + ":" + pad(s);
  if (h) return h + ":" + pad(m) + ":" + pad(s);
  return pad(m) + ":" + pad(s);
}
function clock(ms) {
  const d = new Date(ms), n = new Date();
  const t = pad(d.getHours()) + ":" + pad(d.getMinutes()) + ":" + pad(d.getSeconds());
  return d.toDateString() === n.toDateString() ? t : d.getMonth() + 1 + "/" + d.getDate() + " " + t;
}
const note = (t) => { $("#note").textContent = t; };
function clean(d) {
  const num = (v, f) => (typeof v === "number" && isFinite(v) ? v : f);
  return {
    label: String(d.label || "").slice(0, 60) || "未命名地點",
    total: Math.max(0, num(d.total, 0)),
    remaining: Math.max(0, num(d.remaining, 0)),
    endAt: typeof d.endAt === "number" && isFinite(d.endAt) ? d.endAt : null,
    running: d.running === true,
    createdAt: num(d.createdAt, 0),
    updatedAt: num(d.updatedAt, 0),
  };
}
const left = (d, now) => (d.running && d.endAt ? d.endAt - now : d.remaining);
const isDone = (d, now) => d.running && d.endAt != null && d.endAt <= now;
const ls = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} },
};

/* ---------- in-app sound: beeps, then the timer's name read aloud ---------- */
let soundOn = ls.get("cd-sound") === "1", unlocked = false, el = null, actx = null, playing = false;
function wav() {
  const sr = 22050, dur = 2.4, n = Math.ceil(sr * dur), b = new ArrayBuffer(44 + n * 2), v = new DataView(b);
  const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); str(8, "WAVE"); str(12, "fmt "); v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true);
  v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, "data"); v.setUint32(40, n * 2, true);
  const starts = []; for (let k = 0; k < 2; k++) for (let i = 0; i < 3; i++) starts.push(k * 1.2 + i * 0.22);
  for (let i = 0; i < n; i++) {
    const t = i / sr; let a = 0;
    for (const s of starts) if (t >= s && t < s + 0.16) { const e = Math.min(1, (t - s) / 0.01, (s + 0.16 - t) / 0.02); a = 0.7 * e * Math.sin(2 * Math.PI * 880 * (t - s)); break; }
    v.setInt16(44 + i * 2, Math.round(a * 32767), true);
  }
  return b;
}
function unlock() {
  try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch (e) {}
  try {
    if (!el) { el = new Audio(URL.createObjectURL(new Blob([wav()], { type: "audio/wav" }))); el.preload = "auto"; }
    const p = el.play();
    if (p && p.then) p.then(() => { unlocked = true; setTimeout(() => { if (!playing) { el.pause(); el.currentTime = 0; } }, 190); updSnd(); }).catch(() => {});
  } catch (e) {}
  try { if (!actx) { const C = window.AudioContext || window.webkitAudioContext; if (C) actx = new C(); } if (actx) actx.resume(); } catch (e) {}
  try { if (window.speechSynthesis) { const u = new SpeechSynthesisUtterance(" "); u.volume = 0; speechSynthesis.speak(u); } } catch (e) {}
}
function synthBeeps() {
  if (!actx) return;
  try {
    actx.resume();
    for (let k = 0; k < 2; k++) for (let i = 0; i < 3; i++) {
      const o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime + k * 1.2 + i * 0.22;
      o.frequency.value = 880; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.35, t + 0.01); g.gain.linearRampToValueAtTime(0, t + 0.16);
      o.connect(g).connect(actx.destination); o.start(t); o.stop(t + 0.2);
    }
  } catch (e) {}
}
const queue = [];
function ring(label) {
  try { if (navigator.vibrate) navigator.vibrate([300, 150, 300, 150, 300]); } catch (e) {}
  if (!soundOn) return; queue.push(label); if (!playing) playNext();
}
function playNext() {
  const label = queue.shift(); if (label == null) { playing = false; return; }
  playing = true;
  if (el && unlocked) { el.currentTime = 0; const p = el.play(); if (p && p.catch) p.catch(synthBeeps); } else synthBeeps();
  setTimeout(() => speak(label + "，時間到"), 2500);
}
function speak(text) {
  let moved = false; const go = () => { if (!moved) { moved = true; setTimeout(playNext, 400); } };
  try {
    if (window.speechSynthesis && soundOn) {
      const u = new SpeechSynthesisUtterance(text); u.lang = "zh-TW"; u.onend = go; u.onerror = go;
      speechSynthesis.speak(u); setTimeout(go, 7000); return;
    }
  } catch (e) {}
  go();
}
function stopAll() { queue.length = 0; playing = false; try { if (el) { el.pause(); el.currentTime = 0; } } catch (e) {} try { window.speechSynthesis && speechSynthesis.cancel(); } catch (e) {} }
let wake = null;
async function keepAwake() {
  try { if (soundOn && navigator.wakeLock && !wake && document.visibilityState === "visible") { wake = await navigator.wakeLock.request("screen"); wake.addEventListener("release", () => { wake = null; }); } } catch (e) {}
}
function updSnd() {
  const b = $("#snd"); b.classList.toggle("on", soundOn); b.setAttribute("aria-pressed", String(soundOn));
  b.textContent = soundOn ? (unlocked ? "提示音：開" : "提示音：點畫面啟用") : "提示音：關";
}
$("#snd").onclick = () => {
  soundOn = !soundOn; ls.set("cd-sound", soundOn ? "1" : "0");
  if (soundOn) { unlock(); keepAwake(); } else { stopAll(); if (wake) { wake.release().catch(() => {}); wake = null; } }
  updSnd();
};
document.addEventListener("pointerdown", (e) => { if (soundOn && !unlocked && e.target.id !== "snd") { unlock(); keepAwake(); } }, true);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { try { actx && actx.resume(); } catch (e) {} keepAwake(); tick(true); } });
updSnd();

/* ---------- push notifications (lock screen) ---------- */
const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
// 自動更新：主畫面 App 切回前景時不會重新載入，所以回到畫面時檢查網站有沒有新版（比對 app.js 的版本號），有就重新整理
{
  const mine = (document.querySelector('script[src*="app.js?v="]') || {}).src || "";
  const curV = (mine.match(/app\.js\?v=([0-9a-f]+)/) || [])[1] || "";
  let lastCheck = 0, reloading = false;
  async function checkUpdate() {
    if (!curV || reloading || Date.now() - lastCheck < 60000) return;
    lastCheck = Date.now();
    try {
      const html = await (await fetch(location.pathname + "?vcheck=" + Date.now(), { cache: "no-store" })).text();
      const v = (html.match(/app\.js\?v=([0-9a-f]+)/) || [])[1];
      if (v && v !== curV) {
        const typing = document.activeElement && /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName) && document.activeElement.value;
        if (typing) return; // 正在打字就先不打擾，下次回來再更新
        reloading = true;
        // 帶新版號當網址參數重新載入，避免瀏覽器又拿快取裡的舊頁面；載入後會把參數拿掉
        location.replace(location.pathname + "?u=" + v + location.hash);
      }
    } catch (e) {}
  }
  { const sp = new URLSearchParams(location.search); if (sp.has("u") && !sp.has("g")) history.replaceState(null, "", location.pathname + location.hash); }
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") checkUpdate(); });
  setInterval(() => { if (document.visibilityState === "visible") checkUpdate(); }, 30 * 60000);
}

// FB／LINE 內建瀏覽器：提示跳到 Safari／Chrome（加好友連結在內建瀏覽器會被導去 App Store）
{
  const inAppUA = /FBAN|FBAV|FB_IAB|FBIOS|Instagram|Line\/|Messenger/i.test(navigator.userAgent);
  if (inAppUA) {
    const isAnd = /Android/i.test(navigator.userAgent), here = location.href;
    const go = document.getElementById("inAppGo");
    if (isAnd) { go.href = "intent://" + here.replace(/^https:\/\//, "") + "#Intent;scheme=https;package=com.android.chrome;end"; document.getElementById("inAppBrowser").textContent = "Chrome"; }
    else go.href = "x-safari-" + here;
    document.getElementById("inAppBar").hidden = false;
  }
}
const standalone = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
let messaging = null, swReg = null;
const pushReady = (async () => {
  try {
    if (!(await isSupported())) return false;
    swReg = await navigator.serviceWorker.register("./sw.js", { scope: "./" });
    messaging = getMessaging(fbApp);
    return true;
  } catch (e) { return false; }
})();
function pushState(t, on) { const b = $("#push"); b.textContent = t; b.classList.toggle("on", !!on); b.setAttribute("aria-pressed", String(!!on)); }
async function saveToken() {
  const token = await getToken(messaging, { vapidKey: vapidPublicKey, serviceWorkerRegistration: swReg });
  if (!token) throw new Error("no token");
  await setDoc(doc(db, "devices", token), { token, uid: auth.currentUser.uid, group: group || "", updatedAt: Date.now(), ua: navigator.userAgent.slice(0, 200) });
  ls.set("cd-push-token", token);
  return token;
}
async function initPush() {
  const ok = await pushReady;
  if (!ok) {
    if (isIOS && !standalone) { pushState("鎖屏通知：需加入主畫面"); }
    else { pushState("鎖屏通知：不支援"); }
    return;
  }
  if (Notification.permission === "denied") { pushState("鎖屏通知：已封鎖"); return; }
  if (Notification.permission === "granted" && ls.get("cd-push") === "1") {
    pushState("鎖屏通知：開", true);
    try { await saveToken(); } catch (e) { /* will retry next open */ }
  } else pushState("鎖屏通知：關");
}
$("#push").onclick = async () => {
  const ok = await pushReady;
  if (!ok) { $("#installHelp").hidden = false; $("#installHelp").scrollIntoView({ behavior: "smooth", block: "center" }); return; }
  if (ls.get("cd-push") === "1" && Notification.permission === "granted") {
    // turn off on this device
    ls.del("cd-push");
    const t = ls.get("cd-push-token");
    try { if (t) await deleteDoc(doc(db, "devices", t)); await deleteToken(messaging); } catch (e) {}
    ls.del("cd-push-token"); pushState("鎖屏通知：關"); return;
  }
  const perm = await Notification.requestPermission();
  if (perm !== "granted") { pushState(perm === "denied" ? "鎖屏通知：已封鎖" : "鎖屏通知：關"); note("沒有取得通知權限。要開啟的話，請到手機的 設定 → 通知，找到這個 App 打開。"); return; }
  pushState("鎖屏通知：設定中…", true);
  try { await saveToken(); ls.set("cd-push", "1"); track("push_enable"); pushState("鎖屏通知：開", true); note("鎖屏通知已開啟：這個群組的計時器時間到，這支裝置都會收到通知。"); }
  catch (e) { pushState("鎖屏通知：關"); note("通知設定失敗，請稍後再試一次。"); console.error(e); }
};

/* ---------- cards ---------- */
const T = new Map(), busy = new Set(), rang = new Set();
let loaded = false, lastOrder = "";
function mk(id) {
  const card = document.createElement("article"); card.className = "card";
  card.appendChild($("#cardTpl").content.cloneNode(true));
  const q = (s) => card.querySelector(s);
  const t = { id, el: card, d: null, delArm: 0, p: { lbl: q(".clabel"), num: q(".cnum"), sub: q(".csub"), arc: q(".carc"), go: q("[data-a=go]"), pz: q("[data-a=pz]"), del: q("[data-a=del]") } };
  card.addEventListener("click", (e) => { const b = e.target.closest("button[data-a]"); if (b) act(t, b.dataset.a); });
  return t;
}
function upsert(id, d) { let t = T.get(id); if (!t) { t = mk(id); T.set(id, t); } t.d = d; return t; }
function drop(id) { const t = T.get(id); if (t) { t.el.remove(); T.delete(id); } }
function setTxt(n, v) { if (n.textContent !== v) n.textContent = v; }
function draw(t, now) {
  const d = t.d, p = t.p, r = left(d, now), done = isDone(d, now), paused = !d.running && d.remaining > 0 && d.remaining < d.total;
  const alarm = done && now - d.endAt < 300000;
  setTxt(p.lbl, d.label); setTxt(p.num, done ? "時間到" : fmt(r));
  setTxt(p.sub, done ? clock(d.endAt) + " 已結束" : d.running ? "預計 " + clock(d.endAt) + " 結束" : paused ? "已暫停・共 " + fmt(d.total) : "尚未開始・共 " + fmt(d.total));
  const frac = d.total > 0 ? Math.min(1, Math.max(0, r / d.total)) : 0;
  p.arc.style.strokeDashoffset = String(1000 * (1 - frac)); p.arc.style.opacity = frac <= 0 && !done ? "0" : "1";
  t.el.classList.toggle("done", done); t.el.classList.toggle("alarm", alarm); t.el.classList.toggle("old", done && !alarm); t.el.classList.toggle("paused", paused);
  p.go.hidden = d.running && !done; setTxt(p.go, paused ? "繼續" : done ? "再來一次" : "開始"); p.pz.hidden = !d.running || done;
  if (t.delArm && now > t.delArm) { t.delArm = 0; p.del.classList.remove("warn"); setTxt(p.del, "刪除"); }
  const key = t.id + ":" + d.endAt;
  if (done && !rang.has(key)) { rang.add(key); if (now - d.endAt < 60000) ring(d.label); }
  return done ? (alarm ? [0, -d.endAt] : [3, -d.endAt]) : d.running ? [1, d.endAt] : [2, -d.createdAt];
}
function tick(force) {
  if (!loaded) return;
  const now = Date.now(), list = []; let ringing = null, run = 0, anyDone = false;
  for (const t of T.values()) { const k = draw(t, now); list.push([k, t]); if (k[0] === 0 && !ringing) ringing = t.d.label; if (k[0] === 1) run++; if (k[0] === 0 || k[0] === 3) anyDone = true; }
  list.sort((a, b) => a[0][0] - b[0][0] || a[0][1] - b[0][1]);
  const order = list.map((x) => x[1].id).join(",");
  if (force || order !== lastOrder) { lastOrder = order; const g = $("#grid"); for (const [, t] of list) g.appendChild(t.el); }
  $("#loading").hidden = true; $("#empty").hidden = T.size > 0; $("#clr").hidden = !anyDone;
  setTxt($("#count"), T.size ? run + " 個倒數中・共 " + T.size + " 個" : "");
  document.title = ringing ? "時間到・" + ringing : run ? run + " 個倒數中・蘑菇達人" : "蘑菇達人";
}

/* ---------- group (計時群組代碼) ---------- */
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const normCode = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const validCode = (s) => /^[A-Z0-9]{4,12}$/.test(s);
function newCode() { let s = ""; const a = new Uint32Array(6); crypto.getRandomValues(a); for (const n of a) s += CODE_CHARS[n % CODE_CHARS.length]; return s; }
let group = "";
let timers = null;
function inviteLink() { const u = new URL(location.href.split("#")[0].split("?")[0]); u.searchParams.set("g", group); return u.href + "#timers"; }
function showGroupUI() {
  const has = !!group;
  $("#gJoin").hidden = has; $("#gBar").hidden = !has;
  $("#timersBody").hidden = !has; $("#setupBody").hidden = !has;
  if (has) $("#gCode").textContent = group;
}
function setGroup(code) {
  code = validCode(code) ? code : "";
  if (code === group && (timers || !code)) { showGroupUI(); return; }
  if (unsub) { unsub(); unsub = null; }
  for (const id of [...T.keys()]) drop(id);
  loaded = false; lastOrder = "";
  group = code; timers = code ? collection(db, "groups", code, "timers") : null;
  if (code) ls.set("cd-group", code); else ls.del("cd-group");
  showGroupUI(); tick(true);
  if (auth.currentUser) subscribeTimers();
  // 鎖屏通知跟著群組走
  if (ls.get("cd-push") === "1" && messaging && Notification.permission === "granted") saveToken().catch(() => {});
}
$("#gGo").onclick = () => {
  const c = normCode($("#gInput").value);
  if (!validCode(c)) { $("#gErr").textContent = "代碼要 4–12 個英文字母或數字。"; return; }
  $("#gErr").textContent = ""; setGroup(c); track("group_join", { method: "code" });
};
$("#gInput").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); $("#gGo").click(); } });
$("#gNew").onclick = () => { setGroup(newCode()); track("group_create"); note("已建立新群組，按「複製邀請連結」傳給要一起計時的人。"); };
$("#gInvite").onclick = (e) => copyText("一起用「蘑菇達人」計時！點連結加入群組（代碼 " + group + "）：\n" + inviteLink(), e.currentTarget);
$("#gCopyCode").onclick = (e) => copyText(group, e.currentTarget);
let gLeaveArm = 0;
$("#gLeave").onclick = () => {
  const now = Date.now();
  if (!gLeaveArm || now > gLeaveArm) { gLeaveArm = now + 3000; $("#gLeave").textContent = "確定換群組？"; setTimeout(() => { $("#gLeave").textContent = "換群組"; }, 3000); return; }
  gLeaveArm = 0; $("#gLeave").textContent = "換群組"; $("#gInput").value = ""; setGroup("");
};
async function copyText(text, btn) {
  const old = btn.textContent;
  try { await navigator.clipboard.writeText(text); btn.textContent = "已複製 ✓"; } catch (e) { btn.textContent = "請手動複製"; }
  setTimeout(() => { btn.textContent = old; }, 1800);
}

/* ---------- shared data ---------- */
function fail(e) { console.error(e); note(e && e.code === "permission-denied" ? "沒有權限修改，請重新整理頁面再試。" : "沒有同步成功，請檢查網路後再試一次。"); }
// 後端自動刪除：expireAt 到了 Firestore TTL 會刪掉（跑中的：結束後 1 天；暫停的：最後修改後 1 天）
const DAY = 86400000;
const withExpiry = (d) => ({ ...d, expireAt: new Date((d.running && d.endAt ? d.endAt : Date.now()) + DAY) });
async function save(t, next) {
  if (busy.has(t.id)) return; busy.add(t.id);
  const prev = t.d; next.updatedAt = Date.now(); t.d = clean(next); tick(true);
  try { await setDoc(doc(timers, t.id), withExpiry(t.d)); } catch (e) { t.d = prev; tick(true); fail(e); } finally { busy.delete(t.id); }
}
async function remove(t) { drop(t.id); tick(true); try { await deleteDoc(doc(timers, t.id)); } catch (e) { fail(e); } }
// 結束 10 分鐘後自動從列表移除：群組裡任何一台開著的裝置看到就順手刪（各裝置錯開 0–20 秒，減少重複刪除）
const PURGE_AFTER = 10 * 60000, purgeJitter = Math.random() * 20000;
function autoPurge(now) {
  if (!timers) return;
  for (const t of [...T.values()]) {
    if (busy.has(t.id) || !isDone(t.d, now) || now - t.d.endAt < PURGE_AFTER + purgeJitter) continue;
    drop(t.id); tick(true);
    deleteDoc(doc(timers, t.id)).catch((e) => console.warn("auto purge", e));
  }
}
setInterval(() => autoPurge(Date.now()), 5000);
async function create(d) {
  if (!timers) return;
  const now = Date.now(); d.createdAt = now; d.updatedAt = now; const c = clean(d);
  const ref = doc(timers); upsert(ref.id, c); tick(true); busy.add(ref.id);
  try { await setDoc(ref, withExpiry(c)); track("timer_create"); } catch (e) { drop(ref.id); tick(true); fail(e); } finally { busy.delete(ref.id); }
}
function act(t, a) {
  const d = t.d, now = Date.now();
  if (a === "go") { const r = isDone(d, now) || d.remaining <= 0 ? d.total : d.remaining; if (r > 0) save(t, { ...d, running: true, endAt: now + r, remaining: r }); }
  else if (a === "pz") { if (d.running) save(t, { ...d, running: false, remaining: Math.max(0, d.endAt - now), endAt: null }); }
  else if (a === "rst") save(t, { ...d, running: false, endAt: null, remaining: d.total });
  else if (a === "plus") {
    if (d.running) { if (d.endAt <= now) save(t, { ...d, endAt: now + 60000, total: 60000, remaining: 60000 }); else save(t, { ...d, endAt: d.endAt + 60000, total: d.total + 60000 }); }
    else save(t, { ...d, remaining: d.remaining + 60000, total: d.total + 60000 });
  } else if (a === "del") {
    if (t.delArm && now <= t.delArm) remove(t);
    else { t.delArm = now + 3000; t.p.del.classList.add("warn"); t.p.del.textContent = "確定刪除？"; }
  }
}
let clrArm = 0;
$("#clr").onclick = async () => {
  const now = Date.now();
  if (!clrArm || now > clrArm) { clrArm = now + 3000; $("#clr").classList.add("warn"); $("#clr").textContent = "確定清除？"; setTimeout(() => { $("#clr").classList.remove("warn"); $("#clr").textContent = "清除已結束"; }, 3000); return; }
  clrArm = 0; for (const t of [...T.values()]) if (isDone(t.d, Date.now())) await remove(t);
};

let unsub = null, authed = false;
const loadTimer = setTimeout(() => { if (!loaded && group) note("還連不到伺服器，請檢查網路。"); }, 10000);
function subscribeTimers() {
  if (unsub || !timers) return;
  const myGroup = group;
  unsub = onSnapshot(query(timers, limit(200)), (snap) => {
    if (myGroup !== group) return;
    clearTimeout(loadTimer); if (/連不到/.test($("#note").textContent)) note("");
    const seen = new Set(), now = Date.now();
    for (const ds of snap.docs) {
      seen.add(ds.id); const d = clean(ds.data());
      if (!loaded && isDone(d, now) && now - d.endAt >= 60000) rang.add(ds.id + ":" + d.endAt);
      if (!busy.has(ds.id)) upsert(ds.id, d);
    }
    for (const id of [...T.keys()]) if (!seen.has(id) && !busy.has(id)) drop(id);
    loaded = true; tick(true);
  }, (e) => { console.error(e); loaded = true; tick(true); note("同步中斷了，請重新整理頁面。"); });
}
onAuthStateChanged(auth, (user) => {
  if (!user || authed) return;
  authed = true;
  subscribeTimers();
  initPush();
  raidsUI.subscribe();
  warriorsUI.subscribe();
  picksUI.subscribe();
});
signInAnonymously(auth).catch((e) => { console.error(e); note("登入失敗，請重新整理頁面。"); });

$("#fs").onclick = () => {
  const st = $(".timers");
  if (document.fullscreenElement) { document.exitFullscreen().catch(() => {}); return; }
  if (st.requestFullscreen) st.requestFullscreen().catch(() => note("這個瀏覽器不允許全螢幕。"));
  else note("這個瀏覽器不支援頁面全螢幕，手機可以橫放觀看。");
};
if (isIOS && !standalone) $("#installHelp").hidden = false;

/* ---------- form ---------- */
const f = $("#f"), modeVal = () => f.querySelector("input[name=mode]:checked").value;
// presets: 4:30 to 11:30 in 30-second steps (15 buttons)
$("#chips").innerHTML = Array.from({ length: 15 }, (_, i) => 270 + i * 30)
  .map((s) => '<button type="button" data-s="' + s + '">' + Math.floor(s / 60) + (s % 60 ? " 分 30 秒" : " 分") + "</button>").join("");
function syncMode() { const at = modeVal() === "at"; $("#durBox").hidden = at; $("#atBox").hidden = !at; }
f.querySelectorAll("input[name=mode]").forEach((r) => (r.onchange = () => { syncMode(); saveDraft(); }));
f.querySelectorAll("#chips button").forEach((b) => (b.onclick = () => {
  const s = +b.dataset.s; $("#ih").value = Math.floor(s / 3600); $("#im").value = Math.floor((s % 3600) / 60); $("#is").value = s % 60;
  f.querySelectorAll("#chips button").forEach((x) => x.classList.toggle("on", x === b)); saveDraft();
}));
["ih", "im", "is"].forEach((id) => $("#" + id).addEventListener("input", () => f.querySelectorAll("#chips button").forEach((x) => x.classList.remove("on"))));
function localInput(ms) { const d = new Date(ms); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + "T" + pad(d.getHours()) + ":" + pad(d.getMinutes()) + ":" + pad(d.getSeconds()); }
function saveDraft() { try { sessionStorage.setItem("cd-draft2", JSON.stringify({ n: $("#iname").value, h: $("#ih").value, m: $("#im").value, s: $("#is").value, mode: modeVal(), at: $("#iat").value })); } catch (e) {} }
f.addEventListener("input", saveDraft);
(function fill() {
  let d = null; try { d = JSON.parse(sessionStorage.getItem("cd-draft2") || "null"); } catch (e) {}
  if (d) { $("#iname").value = d.n || ""; $("#ih").value = d.h; $("#im").value = d.m; $("#is").value = d.s; }
  $("#iat").value = d && d.at ? d.at : localInput(Math.ceil((Date.now() + 3600000) / 300000) * 300000);
  if (d && d.mode === "at") f.querySelector("input[value=at]").checked = true;
  syncMode();
})();
function apply(start) {
  const err = $("#err"); err.textContent = "";
  const label = $("#iname").value.trim() || "未命名地點", now = Date.now();
  let d;
  if (modeVal() === "at") {
    const end = new Date($("#iat").value).getTime();
    if (!isFinite(end)) { err.textContent = "請選擇結束時間。"; return; }
    if (end <= now) { err.textContent = "結束時間要晚於現在。"; return; }
    d = { label, total: end - now, remaining: end - now, endAt: end, running: true };
  } else {
    const h = +$("#ih").value || 0, m = +$("#im").value || 0, s = +$("#is").value || 0;
    if (h < 0 || m < 0 || s < 0) { err.textContent = "時間不能是負數。"; return; }
    const ms = ((h * 60 + m) * 60 + s) * 1000;
    if (ms <= 0) { err.textContent = "請輸入大於 0 的倒數時間。"; return; }
    d = { label, total: ms, remaining: ms, endAt: now + ms, running: true };
  }
  if (!auth.currentUser) { err.textContent = "還在連線中，請稍等一下再按。"; return; }
  if (!group) { err.textContent = "請先加入或建立一個群組。"; return; }
  create(d); $("#iname").value = ""; saveDraft();
  window.scrollTo({ top: 0, behavior: "smooth" });
}
f.addEventListener("submit", (e) => { e.preventDefault(); apply(true); });

/* ---------- tabs ---------- */
const TABS = { timers: { pane: "#tab-timers", title: "蘑菇計時器" }, board: { pane: "#tab-board", title: "揪團列表" }, raid: { pane: "#tab-raid", title: "我要揪團" }, join: { pane: "#tab-join", title: "我要幫打" } };
// 揪團列表裡的兩種清單：蘑菇列表（揪團）／幫打列表（要幫打的人）
let boardMode = ls.get("board-mode") === "warriors" ? "warriors" : "raids";
function syncBoardListeners() {
  if (raidsUI) raidsUI.setActive(curTab === "board" && boardMode === "raids");
  if (warriorsUI) warriorsUI.setActive(curTab === "board" && boardMode === "warriors");
  picksUI.setActive(curTab === "board");
}
function setBoardMode(m) {
  boardMode = m === "warriors" ? "warriors" : "raids";
  ls.set("board-mode", boardMode);
  $("#boardRaids").hidden = boardMode !== "raids";
  $("#boardWarriors").hidden = boardMode !== "warriors";
  document.querySelectorAll(".bseg [data-bm]").forEach((b) => { const on = b.dataset.bm === boardMode; b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); });
  syncBoardListeners();
}
document.querySelectorAll(".bseg [data-bm]").forEach((b) => (b.onclick = () => { setBoardMode(b.dataset.bm); pageView("蘑菇達人・" + (boardMode === "warriors" ? "幫打列表" : "蘑菇列表"), "board-" + boardMode); }));
let curTab = "";
function showTab(name) {
  if (name === "friend") name = "raid"; // 舊連結
  if (name === "warriors") { setBoardMode("warriors"); name = "board"; }
  if (!TABS[name]) name = "timers";
  if (name === curTab) return;
  curTab = name;
  for (const [k, v] of Object.entries(TABS)) {
    $(v.pane).hidden = k !== name;
    const b = $("#tabbtn-" + k);
    b.setAttribute("aria-selected", String(k === name)); b.classList.toggle("on", k === name);
  }
  $(".tools").hidden = name !== "timers";
  $("#tabTitle").textContent = "・" + TABS[name].title;
  syncBoardListeners();
  pageView("蘑菇達人・" + TABS[name].title, name);
  ls.set("cd-tab", name);
  window.scrollTo(0, 0);
}
document.querySelectorAll(".tabbar [data-tab]").forEach((b) => (b.onclick = () => {
  history.replaceState(null, "", "#" + b.dataset.tab); showTab(b.dataset.tab);
}));
window.addEventListener("hashchange", () => showTab(location.hash.slice(1)));
{
  const qp = new URLSearchParams(location.search), g = normCode(qp.get("g"));
  if (validCode(g)) {
    setGroup(g);
    history.replaceState(null, "", location.pathname + "#timers");
    note("已加入群組 " + g + "。"); track("group_join", { method: "invite" });
  } else setGroup(normCode(ls.get("cd-group")));
}
let raidsUI = null, warriorsUI = null;
showTab(location.hash.slice(1) || (new URLSearchParams(location.search).get("g") ? "timers" : ls.get("cd-tab")) || "timers");
raidsUI = initRaids(db, auth, (t) => { $("#rMsg").textContent = t; }, () => { setBoardMode("raids"); history.replaceState(null, "", "#board"); showTab("board"); });
warriorsUI = initWarriors(db, auth, (t) => { $("#rMsg").textContent = t; }, () => { setBoardMode("warriors"); history.replaceState(null, "", "#board"); showTab("board"); });
setBoardMode(boardMode);

setInterval(() => tick(false), 250);
