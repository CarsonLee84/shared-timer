// 加好友連結的落地頁（/f/）：顯示好友碼、揪打蘑菇資訊和「打開皮克敏」按鈕。
import { $, findCode, findReferral, cleanName, cleanNote, cleanRef, gameLink, landingLink, pretty, copy, drawQR, inApp,
  validSize, validType, mushLabel, mushColor, hhmm, TICKETS, validTicket } from "./friend-core.js";
import { initAnalytics, pageView, track } from "./analytics.js";

// 參數改放在 # 後面：網址列照樣可以複製分享，但使用統計自動抓網址時不會帶到好友碼、暱稱
const rawQ = location.search.length > 1 ? location.search.slice(1) : location.hash.slice(1);
if (location.search.length > 1) history.replaceState(null, "", location.pathname + "#" + rawQ);
const params = new URLSearchParams(rawQ);
initAnalytics();
const vCode = findCode(params.get("c"));
if (!vCode) {
  // 沒有好友碼：顯示「自己產生加好友連結」的表單
  initMakePage();
} else {
  const name = cleanName(params.get("n"));
  const ref = cleanRef(params.get("r"));
  const size = validSize(params.get("s")), type = validType(params.get("m"));
  const endSec = parseInt(params.get("e") || "", 10);
  const end = isFinite(endSec) && endSec > 1.6e9 && endSec < 4e9 ? endSec * 1000 : 0;
  const note = cleanNote(params.get("t"));
  $("#visit").hidden = false;
  $("#vName").textContent = name ? name + " 的好友碼" : "好友碼";
  $("#vCode").textContent = pretty(vCode);
  $("#vOpen").href = gameLink(vCode, ref);
  $("#vOpen").addEventListener("click", () => track("landing_add_friend", { method: "onelink", inapp: !!inApp, raid: !!(params.get("s") || params.get("m") || params.get("e")), warrior: params.get("w") === "1" }));
  $("#vMake").addEventListener("click", () => track("landing_make_own"));
  // FB／LINE 內建瀏覽器：官方 onelink 會被導去 App Store；iPhone 用 x-safari- 跳到 Safari（已實測可用），Android 用 intent 跳 Chrome
  const ua = navigator.userAgent;
  const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isAnd = /Android/i.test(ua);
  if (inApp || params.get("inapp") === "1") {
    const shareUrl = location.origin + location.pathname + "?" + rawQ.replace(/(^|&)inapp=1/, "");
    $("#vInApp").hidden = false;
    if (isAnd) {
      $("#vExt").href = "intent://" + shareUrl.replace(/^https:\/\//, "") + "#Intent;scheme=https;package=com.android.chrome;end";
      $("#vExt").textContent = "改用 Chrome 打開這一頁";
    } else {
      $("#vExt").href = "x-safari-" + shareUrl;
    }
    $("#vExt").addEventListener("click", () => track("landing_open_external", { os: isIOS ? "ios" : isAnd ? "android" : "other" }));
  }
  drawQR($("#vQR"), location.href);
  let title = "點一下加皮克敏好友";
  const isWarrior = params.get("w") === "1";
  const pw = parseInt(params.get("p") || "", 10), power = isFinite(pw) && pw > 0 && pw <= 99999 ? pw : 0;
  const mega = params.get("b") === "1", canTicket = params.get("q") === "1", freeFirst = params.get("f") === "1";
  if (isWarrior) {
    // 要幫打蘑菇的人：主揪點進來看到戰力、大聲公、在線時間，加好友後邀請他
    $("#vMush").hidden = false;
    $("#vMush").style.borderColor = "#f2a93b";
    $("#vDot").style.background = "#f2a93b";
    $("#vMushLabel").textContent = "⚔️ 我要幫打" + (power ? "・戰力 " + power.toLocaleString("en-US") : "") + (freeFirst ? "・🆓 免券優先" : "") + (canTicket ? "・🎫 可券入" : "") + (mega ? "・📣 有大聲公" : "");
    $("#vNote").textContent = "主揪加好友後，在遊戲裡邀請" + (name ? " " + name + " " : "他") + "進蘑菇吧！";
    $("#vOpen").textContent = "🌱 加好友，邀他打蘑菇";
    title = "幫打蘑菇";
    const tick = () => {
      if (!end) { $("#vLeft").textContent = ""; return; }
      const left = end - Date.now();
      if (left > 0) {
        const m = Math.floor(left / 60000), s = Math.floor((left % 60000) / 1000);
        $("#vLeft").textContent = "⏰ 在線還剩約 " + m + " 分 " + String(s).padStart(2, "0") + " 秒（到 " + hhmm(end) + "）";
      } else {
        $("#vLeft").textContent = "可能已經下線了（" + hhmm(end) + "），還是可以加好友。";
        $("#vLeft").classList.add("over");
      }
    };
    tick(); setInterval(tick, 1000);
  } else if (size || type || end || note) {
    const label = mushLabel(size, type) || "蘑菇";
    const kStars = parseInt(params.get("k") || "", 10), tk = validTicket(params.get("q"));
    const starTxt = (tk ? "・" + TICKETS[tk] : "") + (kStars >= 1 && kStars <= 4 ? "・目前 " + kStars + " 星" : "");
    $("#vMush").hidden = false;
    $("#vMush").style.borderColor = mushColor(type);
    $("#vDot").style.background = mushColor(type);
    $("#vMushLabel").textContent = "揪打：" + label + starTxt;
    $("#vNote").textContent = note;
    $("#vOpen").textContent = "🍄 加好友，一起打蘑菇";
    title = "揪打" + label;
    const tick = () => {
      if (!end) { $("#vLeft").textContent = ""; return; }
      const left = end - Date.now();
      if (left > 0) {
        const m = Math.floor(left / 60000), s = Math.floor((left % 60000) / 1000);
        $("#vLeft").textContent = "⏰ 還剩約 " + m + " 分 " + String(s).padStart(2, "0") + " 秒（到 " + hhmm(end) + "）";
      } else {
        $("#vLeft").textContent = "這場蘑菇可能已經結束了（" + hhmm(end) + "），還是可以加好友。";
        $("#vLeft").classList.add("over");
      }
    };
    tick(); setInterval(tick, 1000);
  }
  // 標題不放暱稱：網頁標題會被瀏覽器記錄、也會進到使用統計
  document.title = title + "｜蘑菇達人";
  pageView(isWarrior ? "加好友落地頁（幫打）" : size || type || end || note ? "加好友落地頁（揪團）" : "加好友落地頁");
}

function initMakePage() {
  $("#make").hidden = false;
  document.title = "做一個加好友連結｜蘑菇達人";
  pageView("加好友連結產生器");
  let madeOnce = false;
  const inp = $("#mInput"), nm = $("#mName"), err = $("#mErr");
  const base = new URL("./", location.href).href;
  try { const s = JSON.parse(localStorage.getItem("fc-make") || "null"); if (s) { inp.value = s.c || ""; nm.value = s.n || ""; } } catch (e) {}
  let text = "", link = "";
  function build() {
    const code = findCode(inp.value), ref = findReferral(inp.value), name = cleanName(nm.value);
    const raw = inp.value.trim();
    if (!code) {
      $("#mOut").hidden = true;
      err.textContent = raw && raw.replace(/\D/g, "").length >= 6 ? "好友碼要是 12 位數字，請再檢查一次。" : "";
      return;
    }
    err.textContent = "";
    link = landingLink(base, { code, name, ref });
    text = "🌱 手機點連結，直接打開皮克敏加" + (name ? " " + name + " " : "我") + "好友：\n" + link + "\n（好友碼 " + pretty(code) + "）";
    $("#mShow").textContent = pretty(code);
    $("#mLink").value = link;
    $("#mText").value = text;
    $("#mTry").href = link;
    $("#mOut").hidden = false;
    if (!madeOnce) { madeOnce = true; track("make_link"); }
    try { localStorage.setItem("fc-make", JSON.stringify({ c: code, n: name })); } catch (e) {}
  }
  inp.addEventListener("input", build); nm.addEventListener("input", build);
  $("#mPaste").onclick = async () => {
    try { inp.value = await navigator.clipboard.readText(); build(); }
    catch (e) { err.textContent = "瀏覽器不讓讀剪貼簿，請長按輸入框手動貼上。"; }
  };
  $("#mCopy").onclick = (e) => { copy(link, e.currentTarget); track("make_copy", { what: "link" }); };
  $("#mCopyText").onclick = (e) => { copy(text, e.currentTarget); track("make_copy", { what: "text" }); };
  $("#mShare").onclick = async (e) => {
    track("make_copy", { what: "share" });
    if (navigator.share) { try { await navigator.share({ text }); } catch (x) {} }
    else copy(text, e.currentTarget);
  };
  $("#mLink").onfocus = (e) => e.target.select();
  build();
}
