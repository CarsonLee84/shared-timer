// 📌 FB 社團精選：排程每 30 分鐘（只挑當下 10 分鐘內的貼文）從 FB 皮克敏台灣討論區挑出好的蘑菇與幫打手，寫進 picks/latest。
// 這裡只負責顯示；只有管理員的瀏覽器能寫入（見 firestore.rules）。
import { doc, onSnapshot } from "firebase/firestore";
import { track } from "./analytics.js";
import { $, mushLabel, mushColor, validSize, validType, findCode, pretty, gameLink, hhmm, TICKETS, validTicket } from "./friend-core.js";

const SHOW_FOR = 30 * 60000; // 寫進蘑菇達人（pickedAt）後顯示 30 分鐘
const POST_RE = /^https:\/\/www\.facebook\.com\/groups\/405727347718435\/posts\/\d+\/?(\?comment_id=\d+)?$/;
const txt = (s, n) => String(s || "").replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
const num = (v) => (typeof v === "number" && isFinite(v) ? v : 0);

function cleanRaid(r) {
  const code = findCode(r && r.code);
  if (!code) return null;
  return { code, size: validSize(r.size), type: validType(r.type), stars: Number.isInteger(r.stars) && r.stars >= 1 && r.stars <= 4 ? r.stars : 0,
    ticket: validTicket(r.ticket), note: txt(r.note, 80), postedAt: num(r.postedAt), pickedAt: num(r.pickedAt) || num(r.postedAt), url: POST_RE.test(r.url || "") ? r.url : "" };
}
function cleanHelper(h) {
  const code = findCode(h && h.code);
  if (!code) return null;
  const power = Number.isInteger(h.power) && h.power > 0 && h.power < 100000 ? h.power : 0;
  return { code, power, ticket: h.ticket === true, free: h.free === true, note: txt(h.note, 60), postedAt: num(h.postedAt), pickedAt: num(h.pickedAt) || num(h.postedAt), url: POST_RE.test(h.url || "") ? h.url : "" };
}
function ago(ms, now) {
  const m = Math.max(0, Math.round((now - ms) / 60000));
  return m < 1 ? "剛剛" : m + " 分鐘前";
}
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

function card(kind, d, now) {
  const c = el("article", "rcard pcard tap");
  const head = el("div", "rhead");
  if (kind === "raid") {
    const dot = el("i", "rdot"); dot.style.background = mushColor(d.type); head.append(dot);
    head.append(el("h3", "rtitle", mushLabel(d.size, d.type) || "蘑菇"));
    if (d.ticket) head.append(el("span", "wmega", "🎫 " + TICKETS[d.ticket]));
    if (d.stars) head.append(el("span", "wmega", "★".repeat(d.stars) + " 目前 " + d.stars + " 星"));
  } else {
    head.append(el("h3", "rtitle", d.power ? "⚔️ 戰力 " + d.power.toLocaleString("en-US") : "⚔️ 幫打"));
    if (d.ticket) head.append(el("span", "wmega", "🎫 可券入"));
    if (d.free) head.append(el("span", "wmega", "🆓 免券"));
  }
  head.append(el("span", "pbadge", "📌 FB 精選"));
  c.append(head);
  c.append(el("p", "pwhen", (kind === "raid" ? "FB 發文 " : "FB 留言 ") + hhmm(d.postedAt) + "（" + ago(d.postedAt, now) + "）"));
  if (d.note) c.append(el("p", "rnote", "「" + d.note + "」"));
  c.append(el("p", "rwho", "好友碼 " + pretty(d.code)));
  const btns = el("div", "rbtns");
  const join = el("a", "rjoin", kind === "raid" ? "🌱 打開皮克敏加好友" : "🌱 加好友，邀他打蘑菇");
  join.href = gameLink(d.code, "");
  join.addEventListener("click", (e) => { if (e.isTrusted) track("pick_add_friend", { kind, from: "button" }); });
  btns.append(join);
  if (d.url) { const o = el("a", "rcopy porig", "FB 原文"); o.href = d.url; o.target = "_blank"; o.rel = "noopener"; btns.append(o); }
  c.append(btns);
  c.addEventListener("click", (e) => {
    if (e.target.closest("button, a")) return;
    track("pick_add_friend", { kind, from: "card" });
    join.click();
  });
  return c;
}

export function initPicks(db) {
  let data = null, unsub = null, authed = false, active = false, lastKey = "";
  function render(force) {
    const now = Date.now();
    const raids = data ? (data.raids || []).map(cleanRaid).filter((r) => r && now - r.pickedAt < SHOW_FOR).slice(0, 2) : [];
    const helpers = data ? (data.helpers || []).map(cleanHelper).filter((h) => h && now - h.pickedAt < SHOW_FOR).slice(0, 2) : [];
    const key = JSON.stringify([raids, helpers, Math.floor(now / 60000)]);
    if (!force && key === lastKey) return;
    lastKey = key;
    for (const [box, list, kind] of [[$("#pRaids"), raids, "raid"], [$("#pHelpers"), helpers, "helper"]]) {
      box.hidden = list.length === 0;
      box.querySelector(".plist").replaceChildren(...list.map((d) => card(kind, d, now)));
    }
  }
  function sync() {
    const want = authed && active && document.visibilityState === "visible";
    if (want && !unsub) {
      unsub = onSnapshot(doc(db, "picks", "latest"), (s) => { data = s.exists() ? s.data() : null; render(true); }, (e) => { console.warn("picks", e); });
    } else if (!want && unsub) { unsub(); unsub = null; }
  }
  document.addEventListener("visibilitychange", sync);
  setInterval(() => { if (active) render(); }, 15000);
  return {
    subscribe() { authed = true; sync(); },
    setActive(on) { active = on; sync(); if (on) render(true); },
  };
}
