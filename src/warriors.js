// 蘑菇戰士：想幫人打蘑菇的人登記（好友碼、戰力、有沒有大聲公、在線多久），主揪在「幫打列表」看到後加好友、邀請進蘑菇。
// 每個裝置（匿名帳號）同時只有一則幫打登記：文件 ID = 使用者 uid，再報一次會覆蓋。
import { collection, doc, onSnapshot, setDoc, deleteDoc, query, where, orderBy, limit } from "firebase/firestore";
import { track } from "./analytics.js";
import { $, findCode, findReferral, pretty, gameLink, cleanName, copy, hhmm, shareText } from "./friend-core.js";

const LANDING = new URL("f/", location.href.split("#")[0].split("?")[0]).href;
const MINS = [5, 10, 15, 20, 25, 30];
const GRACE = 2 * 60000;
const MAX_POWER = 99999;

export const cleanPower = (v) => {
  const n = parseInt(String(v == null ? "" : v).replace(/[^\d]/g, ""), 10);
  return isFinite(n) && n > 0 && n <= MAX_POWER ? n : 0;
};
const fmtPower = (n) => n.toLocaleString("en-US");

// 加好友頁連結：w=1 代表幫打，p 戰力、b 大聲公、e 在線到幾點（秒）
export function warriorLink(o) {
  const u = new URL(LANDING);
  u.searchParams.set("c", o.code);
  if (o.name) u.searchParams.set("n", o.name);
  u.searchParams.set("w", "1");
  if (o.power) u.searchParams.set("p", String(o.power));
  u.searchParams.set("b", o.mega ? "1" : "0");
  if (o.end) u.searchParams.set("e", String(Math.floor(o.end / 1000)));
  if (o.ticket) u.searchParams.set("q", "1");
  if (o.free) u.searchParams.set("f", "1");
  return u.toString();
}

// 貼文標題後面的標籤：希望免券優先／可券入／有大聲公可邀
const tags = (free, ticket, mega) => (free ? "・希望免券優先 🆓" : "") + (ticket ? "・可券入 🎫" : "") + (mega ? "・有大聲公可邀 📣" : "");

export function initWarriors(db, auth, note, onPublished) {
  const col = collection(db, "warriors");
  const W = new Map();
  const st = { mega: null, mins: 15 };
  let loaded = false, unsub = null, lastEnd = 0;

  /* ---------- 表單 ---------- */
  const inp = $("#wInput"), nm = $("#wName"), pw = $("#wPower"), tk = $("#wTicket"), fr = $("#wFree");
  try {
    const s = JSON.parse(localStorage.getItem("warrior-form") || "null");
    if (s) { inp.value = s.c || ""; nm.value = s.n || ""; pw.value = s.p || ""; if (typeof s.m === "boolean") st.mega = s.m; tk.checked = s.t === true; fr.checked = s.f === true; }
  } catch (e) {}
  const chip = (label, val, group) => {
    const b = document.createElement("button"); b.type = "button"; b.className = "mchip"; b.dataset.v = val; b.dataset.g = group; b.textContent = label; return b;
  };
  $("#wMega").append(chip("📣 有大聲公", "1", "mega"), chip("沒有", "0", "mega"));
  for (const m of MINS) $("#wLeft").appendChild(chip(m + " 分", String(m), "mins"));
  function syncChips() {
    document.querySelectorAll("#wForm .mchip").forEach((b) => {
      const on = (b.dataset.g === "mega" && st.mega !== null && b.dataset.v === (st.mega ? "1" : "0")) || (b.dataset.g === "mins" && b.dataset.v === String(st.mins));
      b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on));
    });
  }
  const stale = () => { $("#wFbOut").hidden = true; lastEnd = 0; };
  function saveForm() {
    try { localStorage.setItem("warrior-form", JSON.stringify({ c: inp.value.trim().slice(0, 400), n: cleanName(nm.value), p: pw.value.trim().slice(0, 8), m: st.mega, t: tk.checked, f: fr.checked })); } catch (e) {}
  }
  $("#wForm").addEventListener("click", (e) => {
    const b = e.target.closest(".mchip"); if (!b) return;
    if (b.dataset.g === "mega") { const v = b.dataset.v === "1"; st.mega = st.mega === v ? null : v; } // 再點一次取消（選填）
    if (b.dataset.g === "mins") st.mins = +b.dataset.v;
    syncChips(); saveForm(); stale();
  });
  function showCode() {
    const c = findCode(inp.value);
    $("#wCodeShow").textContent = c ? "✓ " + pretty(c) : "";
    return c;
  }
  inp.addEventListener("input", () => { showCode(); saveForm(); stale(); });
  nm.addEventListener("input", () => { saveForm(); stale(); });
  pw.addEventListener("input", () => { saveForm(); stale(); });
  tk.addEventListener("change", () => { saveForm(); stale(); });
  fr.addEventListener("change", () => { saveForm(); stale(); });
  $("#wPaste").onclick = async () => {
    try { const t = await navigator.clipboard.readText(); if (t) { inp.value = t; showCode(); saveForm(); stale(); } }
    catch (e) { inp.focus(); $("#wErr").textContent = "瀏覽器不允許直接讀取剪貼簿，請長按輸入框貼上。"; }
  };
  function check() {
    const err = $("#wErr"); err.textContent = "";
    const code = showCode();
    if (!code) { err.textContent = "請先貼上 12 位數的好友碼。"; inp.focus(); return null; }
    const power = cleanPower(pw.value);
    if (!power) { err.textContent = "請輸入目前戰力（數字，例如 3700）。"; pw.focus(); return null; }
    return { code, power };
  }
  function fbPost() {
    const ok = check(); if (!ok) return false;
    const name = cleanName(nm.value);
    const end = lastEnd || Date.now() + st.mins * 60000;
    const link = warriorLink({ code: ok.code, name, power: ok.power, mega: st.mega, end, ticket: tk.checked, free: fr.checked });
    $("#wPost").value = "⚔️ 我要幫打蘑菇！戰力 " + fmtPower(ok.power) + tags(fr.checked, tk.checked, st.mega) +
      (name ? "\nID: " + name : "") + "\n" +
      "\n⏰ 到 " + hhmm(end) + " 前都在線（還有約 " + Math.max(1, Math.round((end - Date.now()) / 60000)) + " 分鐘）" +
      "\n👉 主揪點連結，直接打開皮克敏加好友：\n" + link +
      "\n（好友碼 " + pretty(ok.code) + "）";
    $("#wFbOut").hidden = false;
    return true;
  }
  $("#wGoBoard").onclick = () => { if (onPublished) onPublished(); };
  $("#wCopyPost").onclick = (e) => { if (fbPost()) { copy($("#wPost").value, e.currentTarget); track("warrior_copy_post"); } };
  $("#wShare").onclick = async () => {
    if (!fbPost()) return;
    if (navigator.share) { try { await navigator.share({ text: $("#wPost").value }); } catch (e) {} }
    else copy($("#wPost").value, $("#wShare"));
  };
  $("#wSubmit").onclick = async () => {
    const ok = check(); if (!ok) return;
    const err = $("#wErr");
    if (!auth.currentUser) { err.textContent = "還在連線中，請稍等一下再按。"; return; }
    const now = Date.now(), endAt = now + st.mins * 60000;
    const data = { code: ok.code, name: cleanName(nm.value), power: ok.power, mega: st.mega === true, ticket: tk.checked === true, freeFirst: fr.checked === true, endAt, createdAt: now, expireAt: new Date(endAt + 60 * 60000) };
    const btn = $("#wSubmit"); btn.disabled = true; btn.textContent = "登記中…";
    try {
      await setDoc(doc(col, auth.currentUser.uid), data);
      saveForm(); lastEnd = endAt;
      track("warrior_publish", { minutes: st.mins, mega: st.mega === true, ticket: tk.checked === true, free_first: fr.checked === true });
      fbPost();
      $("#wFbOut").scrollIntoView({ behavior: "smooth", block: "center" });
    } catch (e) {
      console.error(e);
      err.textContent = e && e.code === "permission-denied" ? "登記失敗：內容不符合規則，請檢查好友碼和戰力。" : "登記失敗，請檢查網路後再試一次。";
    } finally { btn.disabled = false; btn.textContent = "我要幫打"; }
  };
  syncChips(); showCode();

  /* ---------- 幫打列表：排序與篩選 ---------- */
  const FS = { sort: [["new", "最新登記"], ["soon", "快下線"], ["power", "戰力高"]], mega: [["all", "全部"], ["yes", "有大聲公"]] };
  const fs = { sort: "new", mega: "all" };
  try { const s = JSON.parse(localStorage.getItem("warrior-filter") || "null"); if (s) for (const k of Object.keys(fs)) if (FS[k].some(([v]) => v === s[k])) fs[k] = s[k]; } catch (e) {}
  for (const [k, sel] of Object.entries({ sort: "#wfSort", mega: "#wfMega" })) for (const [v, label] of FS[k]) {
    const b = document.createElement("button"); b.type = "button"; b.className = "mchip"; b.dataset.k = k; b.dataset.v = v; b.textContent = label; $(sel).appendChild(b);
  }
  function syncFilters() {
    document.querySelectorAll("#wFilters .mchip").forEach((b) => { const on = fs[b.dataset.k] === b.dataset.v; b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); });
  }
  $("#wFilters").addEventListener("click", (e) => {
    const b = e.target.closest(".mchip"); if (!b) return;
    fs[b.dataset.k] = b.dataset.v; syncFilters();
    try { localStorage.setItem("warrior-filter", JSON.stringify(fs)); } catch (e2) {}
    render(true);
  });
  syncFilters();

  function mk(id) {
    const el = $("#warriorTpl").content.firstElementChild.cloneNode(true);
    const q = (s) => el.querySelector(s);
    const r = { id, el, d: null, p: { title: q(".rtitle"), ticket: q(".wticket"), free: q(".wfree"), mega: q(".wmega:not(.wticket):not(.wfree)"), mine: q(".rmine"), left: q(".rleft"), who: q(".rwho"), join: q(".rjoin"), self: q(".rself"), cp: q(".rcopy"), del: q(".rdel") }, delArm: 0 };
    r.p.cp.onclick = async () => {
      const d = r.d; if (!d) return;
      const link = warriorLink({ code: d.code, name: d.name, power: d.power, mega: d.mega, end: d.endAt, ticket: d.ticket, free: d.freeFirst });
      const text = "⚔️ 有人要幫打蘑菇！戰力 " + fmtPower(d.power) + tags(d.freeFirst, d.ticket, d.mega) +
        (d.name ? "\nID: " + d.name : "") + "\n" +
        "\n⏰ 到 " + hhmm(d.endAt) + " 前都在線" +
        "\n👉 主揪點連結，直接打開皮克敏加好友：\n" + link + "\n（好友碼 " + pretty(d.code) + "）";
      track("warrior_share", { via: await shareText(text, r.p.cp) });
    };
    r.p.join.addEventListener("click", (e) => { if (e.isTrusted) track("warrior_add_friend", { from: "button" }); });
    el.addEventListener("click", (e) => {
      if (e.target.closest("button, a") || !r.d || (auth.currentUser && r.id === auth.currentUser.uid)) return;
      track("warrior_add_friend", { from: "card" });
      r.p.join.href = gameLink(r.d.code, "");
      r.p.join.click();
    });
    r.p.del.onclick = async () => {
      const now = Date.now();
      if (!r.delArm || now > r.delArm) { r.delArm = now + 3000; r.p.del.textContent = "確定取消？"; r.p.del.classList.add("warn"); return; }
      try { await deleteDoc(doc(col, id)); note(""); } catch (e) { note("取消失敗，請再試一次。"); }
    };
    return r;
  }
  function clean(d) {
    return { code: findCode(d.code), name: cleanName(d.name), power: cleanPower(d.power), mega: d.mega === true, ticket: d.ticket === true, freeFirst: d.freeFirst === true,
      endAt: typeof d.endAt === "number" ? d.endAt : 0, createdAt: typeof d.createdAt === "number" ? d.createdAt : 0 };
  }
  function draw(r, now) {
    const d = r.d, p = r.p, left = d.endAt - now, mine = auth.currentUser && r.id === auth.currentUser.uid;
    r.el.style.borderColor = mine ? "var(--red)" : "";
    p.title.textContent = "⚔️ 戰力 " + (d.power ? fmtPower(d.power) : "—");
    p.mega.hidden = !d.mega; p.ticket.hidden = !d.ticket; p.free.hidden = !d.freeFirst;
    p.mine.hidden = !mine; p.del.hidden = !mine;
    if (r.delArm && now > r.delArm) { r.delArm = 0; p.del.textContent = "取消幫打"; p.del.classList.remove("warn"); }
    if (left > 0) {
      const m = Math.floor(left / 60000), s = Math.floor((left % 60000) / 1000);
      p.left.textContent = "⏰ 在線還剩 " + m + " 分 " + String(s).padStart(2, "0") + " 秒（到 " + hhmm(d.endAt) + "）";
      p.left.classList.remove("over");
    } else { p.left.textContent = "已下線"; p.left.classList.add("over"); }
    p.who.textContent = (d.name ? d.name + "・" : "") + "好友碼 " + pretty(d.code);
    p.join.href = gameLink(d.code, "");
    p.join.hidden = mine; p.self.hidden = !mine;
    r.el.classList.toggle("tap", !mine);
  }
  function render(force) {
    if (!loaded) return;
    const now = Date.now();
    const all = [...W.values()].filter((r) => r.d.code && r.d.endAt + GRACE > now);
    const match = (r) => fs.mega === "all" || r.d.mega;
    const cmp = { new: (a, b) => b.d.createdAt - a.d.createdAt, soon: (a, b) => a.d.endAt - b.d.endAt, power: (a, b) => b.d.power - a.d.power }[fs.sort];
    const list = all.filter(match).sort((a, b) => (a.d.endAt <= now) - (b.d.endAt <= now) || cmp(a, b));
    const box = $("#wList");
    const ids = list.map((r) => r.id).join(",");
    if (force || box.dataset.ids !== ids) { box.dataset.ids = ids; box.replaceChildren(...list.map((r) => r.el)); }
    for (const r of list) draw(r, now);
    $("#wLoading").hidden = true;
    $("#wEmpty").hidden = all.length > 0;
    $("#wNoMatch").hidden = !(all.length > 0 && list.length === 0);
    const live = all.filter((r) => r.d.endAt > now).length;
    const shown = list.filter((r) => r.d.endAt > now).length;
    $("#wCount").textContent = all.length ? (shown === live ? live + " 位在線" : "顯示 " + shown + "／共 " + live + " 位") : "";
  }
  // 只在看「幫打列表」而且畫面在前景時才即時監聽
  let authed = false, active = false;
  function sync() {
    const want = authed && active && document.visibilityState === "visible";
    if (want) start();
    else if (unsub) { unsub(); unsub = null; }
  }
  document.addEventListener("visibilitychange", sync);
  function start() {
    if (unsub) return;
    const q = query(col, where("endAt", ">", Date.now() - GRACE), orderBy("endAt"), limit(200));
    unsub = onSnapshot(q, (snap) => {
      const seen = new Set();
      for (const ds of snap.docs) { seen.add(ds.id); let r = W.get(ds.id); if (!r) { r = mk(ds.id); W.set(ds.id, r); } r.d = clean(ds.data()); }
      for (const id of [...W.keys()]) if (!seen.has(id)) W.delete(id);
      loaded = true; render();
    }, (e) => { console.error(e); loaded = true; render(); $("#wEmpty").hidden = true; $("#wNoMatch").hidden = true; note("幫打列表同步中斷了，請重新整理頁面。"); });
  }
  setInterval(() => { if (active) render(); }, 1000);
  return {
    subscribe() { authed = true; sync(); },
    setActive(on) { active = on; sync(); },
  };
}
