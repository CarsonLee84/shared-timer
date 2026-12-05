// 管理員專用：排程任務在這頁呼叫 window.writePicks() 更新「📌 FB 社團精選」。
// 只有規則裡指定的 uid 寫得進去；其他人打開這頁也只能看，不能寫。
import { initializeApp } from "firebase/app";
import { getAuth, signInAnonymously, onAuthStateChanged } from "firebase/auth";
import { getFirestore, doc, setDoc, getDoc } from "firebase/firestore";
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from "firebase/app-check";
import { firebaseConfig, appCheckSiteKey } from "./firebase-config.js";

const app = initializeApp(firebaseConfig);
try {
  if (location.hostname === "carsonlee84.github.io") initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(appCheckSiteKey), isTokenAutoRefreshEnabled: true });
} catch (e) { console.warn(e); }
const auth = getAuth(app), db = getFirestore(app);
const out = document.getElementById("st");
const ready = new Promise((res) => onAuthStateChanged(auth, (u) => { if (u) { out.textContent = "uid: " + u.uid; res(u); } }));
signInAnonymously(auth).catch((e) => { out.textContent = "登入失敗 " + e.message; });

const ref = doc(db, "picks", "latest");
const isCode = (c) => /^\d{12}$/.test(String(c || "").replace(/\D/g, ""));

// writePicks({ raids?: [...], helpers?: [...] })：只更新有給的那一類；沒給就保留上一次的。
window.writePicks = async (p) => {
  await ready;
  const now = Date.now();
  const patch = { scannedAt: now };
  if (Array.isArray(p.raids)) patch.raids = p.raids.filter((r) => isCode(r.code)).slice(0, 2).map((r) => ({ ...r, code: String(r.code).replace(/\D/g, ""), pickedAt: now }));
  if (Array.isArray(p.helpers)) patch.helpers = p.helpers.filter((h) => isCode(h.code)).slice(0, 2).map((h) => ({ ...h, code: String(h.code).replace(/\D/g, ""), pickedAt: now }));
  await setDoc(ref, patch, { merge: true });
  return JSON.stringify({ ok: true, raids: (patch.raids || []).length, helpers: (patch.helpers || []).length });
};
window.readPicks = async () => { await ready; const s = await getDoc(ref); return JSON.stringify(s.exists() ? s.data() : null); };
window.whoAmI = async () => (await ready).uid;
