// 好友碼 → 加好友連結。純前端，不存任何資料：好友碼只放在連結本身。
import QRCode from "qrcode";

const $ = (s) => document.querySelector(s);
const params = new URLSearchParams(location.search);
const LANDING = new URL("./", location.href).href.split("?")[0];

// 從任何貼上的文字抓出 12 位好友碼（允許空格、破折號，或整段官方連結）
function findCode(text) {
  const s = String(text || "");
  const m = s.match(/FRIEND_CODE(?:%3D|=)(\d{12})/i);
  if (m) return m[1];
  const run = s.match(/(?:\d[\s\-　.]?){11}\d/);
  if (!run) return "";
  const d = run[0].replace(/\D/g, "");
  return d.length === 12 ? d : "";
}
function findReferral(text) {
  const m = String(text || "").match(/REFERRAL_INVITE_CODE(?:%3D|=)([A-Za-z0-9]{4,20})/);
  return m ? m[1] : "";
}
const pretty = (c) => c.replace(/(\d{4})(\d{4})(\d{4})/, "$1 $2 $3");
function gameLink(code, ref) {
  const deep = "pikminbloom:///ADD_FRIEND?FRIEND_CODE=" + code + (ref ? "&REFERRAL_INVITE_CODE=" + ref : "");
  return "https://pikminbloom.onelink.me/pWSt?pid=friend_code&deep_link_value=" + encodeURIComponent(deep);
}
function landingLink(code, name, ref) {
  const u = new URL(LANDING);
  u.searchParams.set("c", code);
  if (name) u.searchParams.set("n", name);
  if (ref) u.searchParams.set("r", ref);
  return u.href;
}
const cleanName = (s) => String(s || "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 20);
const cleanRef = (s) => (/^[A-Za-z0-9]{4,20}$/.test(s || "") ? s : "");

async function copy(text, btn) {
  const old = btn.textContent;
  try { await navigator.clipboard.writeText(text); btn.textContent = "已複製 ✓"; }
  catch (e) {
    const ta = document.createElement("textarea"); ta.value = text; ta.setAttribute("readonly", "");
    ta.style.position = "fixed"; ta.style.opacity = "0"; document.body.appendChild(ta); ta.select();
    try { document.execCommand("copy"); btn.textContent = "已複製 ✓"; } catch (e2) { btn.textContent = "請手動複製"; }
    ta.remove();
  }
  setTimeout(() => { btn.textContent = old; }, 1800);
}
async function drawQR(el, text) {
  try { el.innerHTML = await QRCode.toString(text, { type: "svg", margin: 1, errorCorrectionLevel: "M" }); }
  catch (e) { el.textContent = ""; }
}
const inApp = /FBAN|FBAV|FB_IAB|FBIOS|Instagram|Line\/|Messenger/i.test(navigator.userAgent);

/* ---------- 訪客：從別人的連結進來 ---------- */
const vCode = findCode(params.get("c"));
if (vCode) {
  const name = cleanName(params.get("n"));
  const ref = cleanRef(params.get("r"));
  const link = gameLink(vCode, ref);
  $("#visit").hidden = false;
  $("#make").hidden = true;
  $("#vName").textContent = name ? name + " 的好友碼" : "好友碼";
  $("#vCode").textContent = pretty(vCode);
  $("#vOpen").href = link;
  $("#vCopy").onclick = (e) => copy(vCode, e.currentTarget);
  if (inApp) $("#vInApp").hidden = false;
  drawQR($("#vQR"), location.href);
  document.title = (name ? name + "｜" : "") + "點一下加皮克敏好友";
} else {
  /* ---------- 主揪：產生自己的連結 ---------- */
  const inp = $("#mInput"), nm = $("#mName");
  try { const s = JSON.parse(localStorage.getItem("fc-last") || "null"); if (s) { inp.value = s.c; nm.value = s.n || ""; } } catch (e) {}
  function build() {
    const code = findCode(inp.value);
    const ref = findReferral(inp.value);
    const name = cleanName(nm.value);
    $("#mErr").textContent = "";
    if (!code) { $("#mOut").hidden = true; if (inp.value.trim()) $("#mErr").textContent = "找不到 12 位數的好友碼，請確認有完整貼上。"; return; }
    const land = landingLink(code, name, ref);
    const post = "🌱 皮克敏好友碼：" + pretty(code) + "\n👉 手機點連結，直接打開皮克敏加" + (name ? " " + name + " " : "我") + "好友：\n" + land;
    $("#mCodeShow").textContent = pretty(code) + (ref ? "（含推薦碼）" : "");
    $("#mLink").value = land;
    $("#mPost").value = post;
    $("#mTest").href = gameLink(code, ref);
    $("#mOut").hidden = false;
    drawQR($("#mQR"), land);
    try { localStorage.setItem("fc-last", JSON.stringify({ c: inp.value.trim().slice(0, 400), n: name })); } catch (e) {}
  }
  inp.addEventListener("input", build); nm.addEventListener("input", build);
  $("#mPaste").onclick = async () => {
    try { const t = await navigator.clipboard.readText(); if (t) { inp.value = t; build(); } }
    catch (e) { inp.focus(); $("#mErr").textContent = "瀏覽器不允許直接讀取剪貼簿，請長按輸入框貼上。"; }
  };
  $("#mCopyPost").onclick = (e) => copy($("#mPost").value, e.currentTarget);
  $("#mCopyLink").onclick = (e) => copy($("#mLink").value, e.currentTarget);
  $("#mShare").onclick = async () => {
    if (navigator.share) { try { await navigator.share({ text: $("#mPost").value }); } catch (e) {} }
    else copy($("#mPost").value, $("#mShare"));
  };
  build();
}
