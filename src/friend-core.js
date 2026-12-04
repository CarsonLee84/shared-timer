// 好友碼 → 加好友連結（可附揪打蘑菇資訊）。純前端，不存任何資料：所有內容只放在連結本身。
import QRCode from "qrcode";

const $ = (s) => document.querySelector(s);
export { $ };

/* ---------- 蘑菇選項（依官方說明：4 種大小；顏色、元素、活動蘑菇） ---------- */
export const SIZES = [["giant", "巨大"], ["large", "大"], ["normal", "一般"], ["small", "小"]];
export const TYPE_GROUPS = [
  ["活動", [["event", "當月活動", "#2fa36b"], ["postcard", "美片", "#f59e0b"]]],
  ["顏色", [["red", "紅", "#e5322d"], ["yellow", "黃", "#f2c200"], ["blue", "藍", "#2f6fe0"], ["purple", "紫", "#7a3fc0"],
            ["white", "白", "#ffffff"], ["gray", "灰（岩石）", "#8a8f98"], ["pink", "粉紅（羽翅）", "#ff7fb6"], ["ice", "冰藍", "#7fd6f0"]]],
  ["元素", [["fire", "火", "#ff6a00"], ["water", "水", "#1e88e5"], ["crystal", "水晶", "#9fdcff"], ["electric", "電", "#ffd400"], ["poison", "毒", "#8e44ad"]]],
];
const TYPE_MAP = Object.fromEntries(TYPE_GROUPS.flatMap(([, list]) => list.map(([k, label, color]) => [k, { label, color }])));
const SIZE_MAP = Object.fromEntries(SIZES);
export function mushLabel(size, type) {
  const t = TYPE_MAP[type], s = SIZE_MAP[size];
  if (!t && !s) return "";
  const tl = t ? (type === "event" ? "當月活動蘑菇" : type === "postcard" ? "美片蘑菇" : t.label.replace(/（.*）/, "") + "色蘑菇") : "蘑菇";
  const tl2 = t && ["fire", "water", "crystal", "electric", "poison"].includes(type) ? t.label + "蘑菇" : tl;
  return (s ? s + "・" : "") + tl2;
}
export const mushColor = (type) => (TYPE_MAP[type] ? TYPE_MAP[type].color : "#2fa36b");
export const validSize = (s) => (SIZE_MAP[s] ? s : "");
export const validType = (t) => (TYPE_MAP[t] ? t : "");

/* ---------- 好友碼 ---------- */
// 從任何貼上的文字抓出 12 位好友碼（允許空格、破折號，或整段官方連結）
export function findCode(text) {
  const s = String(text || "");
  const m = s.match(/FRIEND_CODE(?:%3D|=)(\d{12})/i);
  if (m) return m[1];
  const run = s.match(/(?:\d[\s\-　.]?){11}\d/);
  if (!run) return "";
  const d = run[0].replace(/\D/g, "");
  return d.length === 12 ? d : "";
}
export function findReferral(text) {
  const m = String(text || "").match(/REFERRAL_INVITE_CODE(?:%3D|=)([A-Za-z0-9]{4,20})/);
  return m ? m[1] : "";
}
export const pretty = (c) => c.replace(/(\d{4})(\d{4})(\d{4})/, "$1 $2 $3");
export function gameLink(code, ref) {
  const deep = "pikminbloom:///ADD_FRIEND?FRIEND_CODE=" + code + (ref ? "&REFERRAL_INVITE_CODE=" + ref : "");
  return "https://pikminbloom.onelink.me/pWSt?pid=friend_code&deep_link_value=" + encodeURIComponent(deep);
}
export function landingLink(base, o) {
  const u = new URL(base);
  u.searchParams.set("c", o.code);
  if (o.name) u.searchParams.set("n", o.name);
  if (o.ref) u.searchParams.set("r", o.ref);
  if (o.size) u.searchParams.set("s", o.size);
  if (o.type) u.searchParams.set("m", o.type);
  if (o.end) u.searchParams.set("e", String(Math.floor(o.end / 1000)));
  if (o.note) u.searchParams.set("t", o.note);
  if (o.stars) u.searchParams.set("k", String(o.stars));
  if (o.ticket) u.searchParams.set("q", o.ticket);
  return u.href;
}
// 要券／免券：need＝要券、free＝免券
export const TICKETS = { need: "要券", free: "免券" };
export const validTicket = (v) => (v === "need" || v === "free" ? v : "");
export const cleanName = (s) => String(s || "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 20);
export const cleanNote = (s) => String(s || "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 40);
export const cleanRef = (s) => (/^[A-Za-z0-9]{4,20}$/.test(s || "") ? s : "");
const pad = (n) => String(n).padStart(2, "0");
export const hhmm = (ms) => { const d = new Date(ms); return pad(d.getHours()) + ":" + pad(d.getMinutes()); };

export async function copy(text, btn) {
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
export async function drawQR(el, text) {
  try { el.innerHTML = await QRCode.toString(text, { type: "svg", margin: 1, errorCorrectionLevel: "M" }); }
  catch (e) { el.textContent = ""; }
}
export const inApp = /FBAN|FBAV|FB_IAB|FBIOS|Instagram|Line\/|Messenger/i.test(navigator.userAgent);

/* ---------- 主揪：產生自己的連結 ---------- */
export function initMaker(landingBase) {
  const inp = $("#mInput"), nm = $("#mName"), note = $("#mNote");
  const st = { size: "", type: "", mins: 0 };
  try {
    const s = JSON.parse(localStorage.getItem("fc-last") || "null");
    if (s) { inp.value = s.c || ""; nm.value = s.n || ""; st.size = validSize(s.size); st.type = validType(s.type); }
  } catch (e) {}

  // chips
  const chip = (label, val, group, color) => {
    const b = document.createElement("button"); b.type = "button"; b.className = "mchip"; b.dataset.v = val; b.dataset.g = group;
    if (color) { const dot = document.createElement("i"); dot.style.background = color; b.appendChild(dot); }
    b.appendChild(document.createTextNode(label)); return b;
  };
  for (const [k, label] of SIZES) $("#mSize").appendChild(chip(label, k, "size"));
  for (const [gname, list] of TYPE_GROUPS) {
    const row = document.createElement("div"); row.className = "mgroup";
    const h = document.createElement("span"); h.textContent = gname; row.appendChild(h);
    const wrap = document.createElement("div"); wrap.className = "mchips";
    for (const [k, label, color] of list) wrap.appendChild(chip(label, k, "type", color));
    row.appendChild(wrap); $("#mType").appendChild(row);
  }
  for (const m of [0, 10, 20, 30, 45, 60]) $("#mLeft").appendChild(chip(m ? m + " 分" : "不設定", String(m), "mins"));
  function syncChips() {
    document.querySelectorAll("#tab-friend .mchip, #make .mchip").forEach((b) => {
      const on = (b.dataset.g === "size" && b.dataset.v === st.size) || (b.dataset.g === "type" && b.dataset.v === st.type) || (b.dataset.g === "mins" && b.dataset.v === String(st.mins));
      b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on));
    });
  }
  document.querySelectorAll("#mSize, #mType, #mLeft").forEach((box) => box.addEventListener("click", (e) => {
    const b = e.target.closest(".mchip"); if (!b) return;
    if (b.dataset.g === "size") st.size = st.size === b.dataset.v ? "" : b.dataset.v;
    if (b.dataset.g === "type") st.type = st.type === b.dataset.v ? "" : b.dataset.v;
    if (b.dataset.g === "mins") st.mins = +b.dataset.v;
    syncChips(); build();
  }));

  function build() {
    const code = findCode(inp.value);
    const ref = findReferral(inp.value);
    const name = cleanName(nm.value);
    $("#mErr").textContent = "";
    if (!code) { $("#mOut").hidden = true; if (inp.value.trim()) $("#mErr").textContent = "找不到 12 位數的好友碼，請確認有完整貼上。"; save(name); return; }
    const mush = true;
    const end = mush && st.mins ? Date.now() + st.mins * 60000 : 0;
    const n = mush ? cleanNote(note.value) : "";
    const land = landingLink(landingBase, { code, name, ref, size: mush ? st.size : "", type: mush ? st.type : "", end, note: n });
    const who = name ? " " + name + " " : "我";
    let post;
    if (mush) {
      const ml = mushLabel(st.size, st.type) || "蘑菇";
      post = "🍄 揪打蘑菇：" + ml +
        (end ? "\n⏰ 還剩約 " + st.mins + " 分鐘（到 " + hhmm(end) + "）" : "") +
        (n ? "\n📝 " + n : "") +
        "\n👉 手機點連結，直接打開皮克敏加" + who + "好友，加完我邀你進蘑菇：\n" + land +
        "\n（好友碼 " + pretty(code) + "）";
    } else {
      post = "🌱 皮克敏好友碼：" + pretty(code) + "\n👉 手機點連結，直接打開皮克敏加" + who + "好友：\n" + land;
    }
    $("#mCodeShow").textContent = pretty(code) + (ref ? "（含推薦碼）" : "");
    $("#mLink").value = land;
    $("#mPost").value = post;
    $("#mTest").href = gameLink(code, ref);
    $("#mOut").hidden = false;
    drawQR($("#mQR"), land);
    save(name);
  }
  function save(name) {
    try { localStorage.setItem("fc-last", JSON.stringify({ c: inp.value.trim().slice(0, 400), n: name, size: st.size, type: st.type })); } catch (e) {}
  }
  inp.addEventListener("input", build); nm.addEventListener("input", build); note.addEventListener("input", build);
  $("#mPaste").onclick = async () => {
    try { const t = await navigator.clipboard.readText(); if (t) { inp.value = t; build(); } }
    catch (e) { inp.focus(); $("#mErr").textContent = "瀏覽器不允許直接讀取剪貼簿，請長按輸入框貼上。"; }
  };
  // 複製前重新產生一次，讓「還剩幾分鐘」以按下複製的時間計算
  $("#mCopyPost").onclick = (e) => { build(); copy($("#mPost").value, e.currentTarget); };
  $("#mCopyLink").onclick = (e) => { build(); copy($("#mLink").value, e.currentTarget); };
  $("#mShare").onclick = async () => {
    build();
    if (navigator.share) { try { await navigator.share({ text: $("#mPost").value }); } catch (e) {} }
    else copy($("#mPost").value, $("#mShare"));
  };
  syncChips(); build();
}

// 卡片上的「分享」：手機叫出系統分享選單（LINE、Messenger…），電腦或不支援時改成複製文字
export async function shareText(text, btn) {
  if (navigator.share) {
    try { await navigator.share({ text }); return "share"; }
    catch (e) { if (e && e.name === "AbortError") return "cancel"; }
  }
  await copy(text, btn);
  setTimeout(() => { btn.textContent = "分享"; }, 2000);
  return "copy";
}
