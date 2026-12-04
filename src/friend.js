// 加好友連結的落地頁（/f/）：訪客看到好友碼＋開啟遊戲按鈕；沒有參數時顯示產生器。
import { $, findCode, cleanName, cleanRef, gameLink, pretty, copy, drawQR, inApp, initMaker } from "./friend-core.js";

const params = new URLSearchParams(location.search);
const LANDING = new URL("./", location.href).href.split("?")[0];
const vCode = findCode(params.get("c"));
if (vCode) {
  const name = cleanName(params.get("n"));
  const ref = cleanRef(params.get("r"));
  $("#visit").hidden = false;
  $("#make").hidden = true;
  $("#vName").textContent = name ? name + " 的好友碼" : "好友碼";
  $("#vCode").textContent = pretty(vCode);
  $("#vOpen").href = gameLink(vCode, ref);
  $("#vCopy").onclick = (e) => copy(vCode, e.currentTarget);
  if (inApp) $("#vInApp").hidden = false;
  drawQR($("#vQR"), location.href);
  document.title = (name ? name + "｜" : "") + "點一下加皮克敏好友";
} else {
  initMaker(LANDING);
}
