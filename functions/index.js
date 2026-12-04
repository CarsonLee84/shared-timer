// Cloud Functions for the shared countdown timer.
//
// Timers live in groups: groups/{g}/timers/{id}. Everyone who entered the same group code
// sees the same timers, and only that group's devices get the push.
// scheduleGroupTimer: whenever a timer starts (or its end time changes), queue a Cloud Task
//                     that fires exactly at the timer's end time.
// timerAlarm:         the task handler. If the timer is still running with the same end time,
//                     push to every device currently in that group.

const { setGlobalOptions } = require("firebase-functions/v2");
const { onDocumentWritten } = require("firebase-functions/v2/firestore");
const { onTaskDispatched } = require("firebase-functions/v2/tasks");
const logger = require("firebase-functions/logger");
const { initializeApp } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
const { getMessaging } = require("firebase-admin/messaging");
const { getFunctions } = require("firebase-admin/functions");

const REGION = "asia-east1"; // same region as the Firestore database
const APP_URL = "https://carsonlee84.github.io/shared-timer/";

initializeApp();
setGlobalOptions({ region: REGION, maxInstances: 5 });
const db = getFirestore();

exports.scheduleGroupTimer = onDocumentWritten("groups/{g}/timers/{id}", async (event) => {
  const before = event.data && event.data.before.exists ? event.data.before.data() : null;
  const after = event.data && event.data.after.exists ? event.data.after.data() : null;
  if (!after || after.running !== true || typeof after.endAt !== "number") return;
  // Nothing new to schedule (e.g. our own notifiedEndAt write, or an unrelated edit).
  if (before && before.running === true && before.endAt === after.endAt) return;
  if (after.endAt < Date.now() - 60_000) return; // already long past

  const queue = getFunctions().taskQueue(`locations/${REGION}/functions/timerAlarm`);
  await queue.enqueue(
    { g: event.params.g, id: event.params.id, endAt: after.endAt },
    { scheduleTime: new Date(Math.max(Date.now(), after.endAt)) }
  );
  logger.info("scheduled", { g: event.params.g, id: event.params.id, endAt: after.endAt });
});

exports.timerAlarm = onTaskDispatched(
  {
    retryConfig: { maxAttempts: 3, minBackoffSeconds: 5 },
    rateLimits: { maxConcurrentDispatches: 20 },
  },
  async (req) => {
    const { g, id, endAt } = req.data || {};
    if (typeof g !== "string" || !/^[A-Z0-9]{4,12}$/.test(g) || typeof id !== "string" || typeof endAt !== "number") return;
    const ref = db.doc(`groups/${g}/timers/${id}`);

    // Claim this alarm once: skip if the timer changed, was paused/deleted, or was already notified.
    const timer = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return null;
      const t = snap.data();
      if (t.running !== true || t.endAt !== endAt || t.notifiedEndAt === endAt) return null;
      tx.update(ref, { notifiedEndAt: endAt });
      return t;
    });
    if (!timer) return;

    const devices = (await db.collection("devices").where("group", "==", g).get()).docs.filter((d) => typeof d.get("token") === "string");
    const tokens = devices.map((d) => d.get("token"));
    if (!tokens.length) return;

    const label = String(timer.label || "計時器").slice(0, 60);
    const res = await getMessaging().sendEachForMulticast({
      tokens,
      data: { group: g, timerId: id, endAt: String(endAt) },
      webpush: {
        headers: { Urgency: "high", TTL: "600" },
        notification: {
          title: `${label}・時間到`,
          body: "點一下打開計時器",
          tag: `timer-${id}`,
          renotify: true,
          requireInteraction: true,
          icon: APP_URL + "icon-192.png",
          badge: APP_URL + "icon-192.png",
        },
        fcmOptions: { link: APP_URL + "?g=" + g + "#timers" },
      },
    });

    // Drop tokens that are no longer valid (app removed, permission revoked, etc.).
    const dead = [];
    res.responses.forEach((r, i) => {
      const code = r.error && r.error.code;
      if (code === "messaging/registration-token-not-registered" || code === "messaging/invalid-registration-token") {
        dead.push(devices[i].ref);
      }
    });
    await Promise.all(dead.map((r) => r.delete()));
    logger.info("alarm sent", { g, id, ok: res.successCount, failed: res.failureCount, removed: dead.length });
  }
);
