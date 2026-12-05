// 公開揪團板：主揪發布揪打蘑菇，其他玩家看到列表、點一下加好友。
// 每個裝置（匿名帳號）同時只有一則揪團：文件 ID = 使用者 uid，再發一次會覆蓋。
import { collection, doc, onSnapshot, setDoc, deleteDoc, query, where, orderBy, limit } from "firebase/firestore";
import { track } from "./analytics.js";
import { $, SIZES, TYPE_GROUPS, mushLabel, mushColor, validSize, validType, findCode, findReferral, pretty, gameLink,
  landingLink, cleanName, cleanNote, copy, hhmm, shareText, TICKETS, validTicket } from "./friend-core.js";

const LANDING = new URL("f/", location.href.split("#")[0].split("?")[0]).href;

const MINS = [10, 20, 30, 45, 60];
// 標題後面的補充：・要券・目前 2 星
const extras = (stars, ticket) => (ticket ? "・" + TICKETS[ticket] : "") + (stars ? "・目前 " + stars + " 星" : "");
const GRACE = 2 * 60000; // 結束後再顯示 2 分鐘

export function initRaids(db, auth, note, onPublished) {
  const raids = collection(db, "raids");
  const R = new Map(); // id -> { el, d, p }
  const st = { size: "", type: "", mins: 30, stars: 0, ticket: "" }; // stars：目前已幾星（選填，1–4，不記在手機上）
  let loaded = false, unsub = null, lastEnd = 0; // lastEnd：已發布揪團的結束時間，FB 貼文要跟它一致

  /* ---------- 篩選與排序（記在這支手機上） ---------- */
  const CAT = { event: "event", postcard: "postcard", red: "color", yellow: "color", blue: "color", purple: "color", white: "color",
    gray: "color", pink: "color", ice: "color", fire: "element", water: "element", crystal: "element", electric: "element", poison: "element" };
  const FS = { sort: [["new", "最新發佈"], ["old", "最早發佈"], ["soon", "快結束"]],
    size: [["all", "全部"], ["giant", "巨大"], ["large", "大"], ["normal", "一般"], ["small", "小"]],
    cat: [["all", "全部"], ["event", "當月活動"], ["postcard", "美片"], ["color", "顏色"], ["element", "元素"]] };
  const fs = { sort: "new", size: "all", cat: "all" };
  try { const s = JSON.parse(localStorage.getItem("raid-filter") || "null"); if (s) for (const k of Object.keys(fs)) if (FS[k].some(([v]) => v === s[k])) fs[k] = s[k]; } catch (e) {}
  const fbox = { sort: "#fSort", size: "#fSize", cat: "#fCat" };
  for (const [k, sel] of Object.entries(fbox)) for (const [v, label] of FS[k]) {
    const b = document.createElement("button"); b.type = "button"; b.className = "mchip"; b.dataset.k = k; b.dataset.v = v; b.textContent = label; $(sel).appendChild(b);
  }
  function syncFilters() {
    document.querySelectorAll("#rFilters .mchip").forEach((b) => { const on = fs[b.dataset.k] === b.dataset.v; b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); });
  }
  $("#rFilters").addEventListener("click", (e) => {
    const b = e.target.closest(".mchip"); if (!b) return;
    fs[b.dataset.k] = b.dataset.v; syncFilters();
    try { localStorage.setItem("raid-filter", JSON.stringify(fs)); } catch (e2) {}
    render(true);
  });
  syncFilters();

  /* ---------- 表單 ---------- */
  const inp = $("#rInput"), nm = $("#rName"), nt = $("#rNote");
  try {
    const s = JSON.parse(localStorage.getItem("raid-form") || "null");
    if (s) { inp.value = s.c || ""; nm.value = s.n || ""; st.size = validSize(s.size); st.type = validType(s.type); }
  } catch (e) {}
  const chip = (label, val, group, color) => {
    const b = document.createElement("button"); b.type = "button"; b.className = "mchip"; b.dataset.v = val; b.dataset.g = group;
    if (color) { const dot = document.createElement("i"); dot.style.background = color; b.appendChild(dot); }
    b.appendChild(document.createTextNode(label)); return b;
  };
  for (const [k, label] of SIZES) $("#rSize").appendChild(chip(label, k, "size"));
  for (const [gname, list] of TYPE_GROUPS) {
    const row = document.createElement("div"); row.className = "mgroup";
    const h = document.createElement("span"); h.textContent = gname; row.appendChild(h);
    const wrap = document.createElement("div"); wrap.className = "mchips";
    for (const [k, label, color] of list) wrap.appendChild(chip(label, k, "type", color));
    row.appendChild(wrap); $("#rType").appendChild(row);
  }
  for (const m of MINS) $("#rLeft").appendChild(chip(m + " 分", String(m), "mins"));
  for (let k = 1; k <= 4; k++) $("#rStars").appendChild(chip("★".repeat(k) + " " + k + " 星", String(k), "stars"));
  for (const [k, label] of Object.entries(TICKETS)) $("#rTicket").appendChild(chip("🎫 " + label, k, "ticket"));
  function syncChips() {
    document.querySelectorAll("#rForm .mchip").forEach((b) => {
      const on = (b.dataset.g === "size" && b.dataset.v === st.size) || (b.dataset.g === "type" && b.dataset.v === st.type) || (b.dataset.g === "mins" && b.dataset.v === String(st.mins)) || (b.dataset.g === "stars" && b.dataset.v === String(st.stars)) || (b.dataset.g === "ticket" && b.dataset.v === st.ticket);
      b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on));
    });
  }
  $("#rForm").addEventListener("click", (e) => {
    const b = e.target.closest(".mchip"); if (!b) return;
    if (b.dataset.g === "size") st.size = st.size === b.dataset.v ? "" : b.dataset.v;
    if (b.dataset.g === "type") st.type = st.type === b.dataset.v ? "" : b.dataset.v;
    if (b.dataset.g === "mins") st.mins = +b.dataset.v;
    if (b.dataset.g === "stars") st.stars = st.stars === +b.dataset.v ? 0 : +b.dataset.v;
    if (b.dataset.g === "ticket") st.ticket = st.ticket === b.dataset.v ? "" : b.dataset.v;
    syncChips(); saveForm(); $("#rFbOut").hidden = true; lastEnd = 0;
  });
  function saveForm() {
    try { localStorage.setItem("raid-form", JSON.stringify({ c: inp.value.trim().slice(0, 400), n: cleanName(nm.value), size: st.size, type: st.type, mins: st.mins })); } catch (e) {}
  }
  function showCode() {
    const c = findCode(inp.value);
    $("#rCodeShow").textContent = c ? "✓ " + pretty(c) : "";
    return c;
  }
  const stale = () => { $("#rFbOut").hidden = true; lastEnd = 0; };
  inp.addEventListener("input", () => { showCode(); saveForm(); stale(); }); nm.addEventListener("input", () => { saveForm(); stale(); }); nt.addEventListener("input", stale);
  $("#rPaste").onclick = async () => {
    try { const t = await navigator.clipboard.readText(); if (t) { inp.value = t; showCode(); saveForm(); } }
    catch (e) { inp.focus(); $("#rErr").textContent = "瀏覽器不允許直接讀取剪貼簿，請長按輸入框貼上。"; }
  };
  function check() {
    const err = $("#rErr"); err.textContent = "";
    const code = showCode();
    if (!code) { err.textContent = "請先貼上 12 位數的好友碼。"; inp.focus(); return ""; }
    if (!st.size && !st.type) { err.textContent = "請至少選擇蘑菇大小或種類，大家才知道要打什麼。"; return ""; }
    return code;
  }
  // FB 貼文：連結裡帶著蘑菇資訊，點進去的人會看到倒數和加好友按鈕
  function fbPost() {
    const code = check(); if (!code) return false;
    const ref = findReferral(inp.value), name = cleanName(nm.value), n = cleanNote(nt.value);
    const end = lastEnd || Date.now() + st.mins * 60000;
    const land = landingLink(LANDING, { code, name, ref, size: st.size, type: st.type, end, note: n, stars: st.stars, ticket: st.ticket });
    const who = name ? " " + name + " " : "我";
    $("#rPost").value = "🍄 揪打蘑菇：" + (mushLabel(st.size, st.type) || "蘑菇") + extras(st.stars, st.ticket) +
      "\n⏰ 到 " + hhmm(end) + " 結束（還剩約 " + Math.max(1, Math.round((end - Date.now()) / 60000)) + " 分鐘）" + (n ? "\n📝 " + n : "") +
      "\n👉 手機點連結，直接打開皮克敏加" + who + "好友，加完我邀你進蘑菇：\n" + land + "\n（好友碼 " + pretty(code) + "）";
    $("#rFbOut").hidden = false;
    return true;
  }
  $("#rGoBoard").onclick = () => { if (onPublished) onPublished(); };
  // 複製前重新產生，讓「還剩幾分鐘」以按下複製的時間計算
  $("#rCopyPost").onclick = (e) => { if (fbPost()) { copy($("#rPost").value, e.currentTarget); track("raid_copy_post"); } };
  $("#rShare").onclick = async () => {
    if (!fbPost()) return;
    if (navigator.share) { try { await navigator.share({ text: $("#rPost").value }); } catch (e) {} }
    else copy($("#rPost").value, $("#rShare"));
  };
  $("#rSubmit").onclick = async () => {
    const err = $("#rErr");
    const code = check(); if (!code) return;
    if (!auth.currentUser) { err.textContent = "還在連線中，請稍等一下再按。"; return; }
    const now = Date.now(), endAt = now + st.mins * 60000;
    const data = { code, name: cleanName(nm.value), size: st.size, type: st.type, note: cleanNote(nt.value),
      endAt, createdAt: now, expireAt: new Date(endAt + 60 * 60000) };
    if (st.stars) data.stars = st.stars;
    if (st.ticket) data.ticket = st.ticket;
    const btn = $("#rSubmit"); btn.disabled = true; btn.textContent = "發布中…";
    try {
      await setDoc(doc(raids, auth.currentUser.uid), data);
      saveForm(); lastEnd = endAt; track("raid_publish", { size: st.size || "none", mushroom: st.type || "none", minutes: st.mins, stars: st.stars, ticket: st.ticket || "none" });
      note("你的揪團已上架，記得回遊戲邀請加你好友的人。");
      setTimeout(() => note(""), 10000);
      fbPost(); // 同時產生 FB 貼文
      $("#rFbOut").scrollIntoView({ behavior: "smooth", block: "center" });
    } catch (e) {
      console.error(e);
      err.textContent = e && e.code === "permission-denied" ? "發布失敗：內容不符合規則，請檢查好友碼和備註長度。" : "發布失敗，請檢查網路後再試一次。";
    } finally { btn.disabled = false; btn.textContent = "發布揪團"; }
  };
  syncChips(); showCode();

  /* ---------- 列表 ---------- */
  function mk(id) {
    const el = $("#raidTpl").content.firstElementChild.cloneNode(true);
    const q = (s) => el.querySelector(s);
    const r = { id, el, d: null, p: { dot: q(".rdot"), title: q(".rtitle"), mine: q(".rmine"), left: q(".rleft"), note: q(".rnote"), stars: q(".rstars"), ticket: q(".rticket"), who: q(".rwho"), join: q(".rjoin"), self: q(".rself"), cp: q(".rcopy"), del: q(".rdel") }, delArm: 0 };
    r.p.cp.onclick = async () => {
      const d = r.d; if (!d) return;
      const link = landingLink(LANDING, { code: d.code, name: d.name, ref: "", size: d.size, type: d.type, end: d.endAt, note: d.note, stars: d.stars, ticket: d.ticket });
      const text = "🍄 揪打蘑菇：" + (mushLabel(d.size, d.type) || "蘑菇") + extras(d.stars, d.ticket) + "\n⏰ 到 " + hhmm(d.endAt) + " 結束" + (d.note ? "\n📝 " + d.note : "") +
        "\n👉 手機點連結，直接打開皮克敏加主揪好友：\n" + link + "\n（好友碼 " + pretty(d.code) + "）";
      track("raid_share", { via: await shareText(text, r.p.cp) });
    };
    r.p.join.addEventListener("click", (e) => { if (e.isTrusted) track("raid_add_friend", { from: "button" }); });
    // 點卡片任何地方（按鈕以外）也會打開皮克敏加好友
    el.addEventListener("click", (e) => {
      if (e.target.closest("button, a") || !r.d || (auth.currentUser && r.id === auth.currentUser.uid)) return;
      track("raid_add_friend", { from: "card" });
      // 用「點連結」的方式開，跟綠色按鈕一樣（FB 內建瀏覽器對程式跳轉比較容易導去 App Store）
      r.p.join.href = gameLink(r.d.code, "");
      r.p.join.click();
    });
    r.p.del.onclick = async () => {
      const now = Date.now();
      if (!r.delArm || now > r.delArm) { r.delArm = now + 3000; r.p.del.textContent = "確定結束？"; r.p.del.classList.add("warn"); return; }
      try { await deleteDoc(doc(raids, id)); note(""); } catch (e) { note("結束失敗，請再試一次。"); }
    };
    return r;
  }
  function clean(d) {
    return { code: findCode(d.code), name: cleanName(d.name), size: validSize(d.size), type: validType(d.type), note: cleanNote(d.note), stars: Number.isInteger(d.stars) && d.stars >= 1 && d.stars <= 4 ? d.stars : 0, ticket: validTicket(d.ticket),
      endAt: typeof d.endAt === "number" ? d.endAt : 0, createdAt: typeof d.createdAt === "number" ? d.createdAt : 0 };
  }
  function draw(r, now) {
    const d = r.d, p = r.p, left = d.endAt - now, mine = auth.currentUser && r.id === auth.currentUser.uid;
    p.dot.style.background = mushColor(d.type);
    r.el.style.borderColor = mine ? "var(--red)" : "";
    p.title.textContent = mushLabel(d.size, d.type) || "蘑菇";
    p.stars.textContent = d.stars ? "★".repeat(d.stars) + " 目前 " + d.stars + " 星" : ""; p.stars.hidden = !d.stars;
    p.ticket.textContent = d.ticket ? "🎫 " + TICKETS[d.ticket] : ""; p.ticket.hidden = !d.ticket;
    p.mine.hidden = !mine; p.del.hidden = !mine;
    if (r.delArm && now > r.delArm) { r.delArm = 0; p.del.textContent = "結束揪團"; p.del.classList.remove("warn"); }
    if (left > 0) {
      const m = Math.floor(left / 60000), s = Math.floor((left % 60000) / 1000);
      p.left.textContent = "⏰ 還剩 " + m + " 分 " + String(s).padStart(2, "0") + " 秒（到 " + hhmm(d.endAt) + "）";
      p.left.classList.remove("over");
    } else { p.left.textContent = "已結束"; p.left.classList.add("over"); }
    p.note.textContent = d.note; p.note.hidden = !d.note;
    p.who.textContent = (d.name ? d.name + "・" : "") + "好友碼 " + pretty(d.code);
    p.join.href = gameLink(d.code, "");
    p.join.hidden = mine; p.self.hidden = !mine;
    r.el.classList.toggle("tap", !mine);
  }
  function render(force) {
    if (!loaded) return;
    const now = Date.now();
    const all = [...R.values()].filter((r) => r.d.code && r.d.endAt + GRACE > now);
    const match = (r) => (fs.size === "all" || r.d.size === fs.size) && (fs.cat === "all" || CAT[r.d.type] === fs.cat);
    const cmp = { new: (a, b) => b.d.createdAt - a.d.createdAt, old: (a, b) => a.d.createdAt - b.d.createdAt, soon: (a, b) => a.d.endAt - b.d.endAt }[fs.sort];
    const list = all.filter(match).sort((a, b) => (a.d.endAt <= now) - (b.d.endAt <= now) || cmp(a, b));
    const box = $("#rList");
    const ids = list.map((r) => r.id).join(",");
    if (force || box.dataset.ids !== ids) { box.dataset.ids = ids; box.replaceChildren(...list.map((r) => r.el)); }
    for (const r of list) draw(r, now);
    $("#rLoading").hidden = true;
    $("#rEmpty").hidden = all.length > 0;
    $("#rNoMatch").hidden = !(all.length > 0 && list.length === 0);
    const live = all.filter((r) => r.d.endAt > now).length;
    const shown = list.filter((r) => r.d.endAt > now).length;
    $("#rCount").textContent = all.length ? (shown === live ? live + " 團進行中" : "顯示 " + shown + "／共 " + live + " 團") : "";
  }
  // 只在「揪團列表」分頁、而且畫面在前景時才即時監聽，省 Firestore 讀取量
  let authed = false, active = false;
  function sync() {
    const want = authed && active && document.visibilityState === "visible";
    if (want) start();
    else if (unsub) { unsub(); unsub = null; }
  }
  document.addEventListener("visibilitychange", sync);
  function start() {
    if (unsub) return;
    const q = query(raids, where("endAt", ">", Date.now() - GRACE), orderBy("endAt"), limit(200));
    unsub = onSnapshot(q, (snap) => {
      const seen = new Set();
      for (const ds of snap.docs) { seen.add(ds.id); let r = R.get(ds.id); if (!r) { r = mk(ds.id); R.set(ds.id, r); } r.d = clean(ds.data()); }
      for (const id of [...R.keys()]) if (!seen.has(id)) R.delete(id);
      loaded = true; render();
    }, (e) => { console.error(e); loaded = true; render(); $("#rEmpty").hidden = true; $("#rNoMatch").hidden = true; note("揪團列表同步中斷了，請重新整理頁面。"); });
  }
  setInterval(render, 1000);
  return {
    subscribe() { authed = true; sync(); },
    setActive(on) { active = on; sync(); },
  };
}
