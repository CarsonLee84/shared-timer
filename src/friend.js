// 加好友連結的落地頁（/f/）：顯示好友碼、揪打蘑菇資訊和「打開皮克敏」按鈕。
import { $, findCode, cleanName, cleanNote, cleanRef, gameLink, pretty, copy, drawQR, inApp,
  validSize, validType, mushLabel, mushColor, hhmm } from "./friend-core.js";

const params = new URLSearchParams(location.search);
const vCode = findCode(params.get("c"));
if (!vCode) {
  location.replace(new URL("../#friend", location.href).href); // 沒有好友碼：導到主 App 的產生器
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
  $("#vCopy").onclick = (e) => copy(vCode, e.currentTarget);
  if (inApp) $("#vInApp").hidden = false;
  drawQR($("#vQR"), location.href);
  let title = "點一下加皮克敏好友";
  if (size || type || end || note) {
    const label = mushLabel(size, type) || "蘑菇";
    $("#vMush").hidden = false;
    $("#vMush").style.borderColor = mushColor(type);
    $("#vDot").style.background = mushColor(type);
    $("#vMushLabel").textContent = "揪打：" + label;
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
  document.title = (name ? name + "｜" : "") + title;
}
