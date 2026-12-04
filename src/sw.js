// Service worker: receives push messages from Firebase Cloud Messaging while the app is
// closed or the phone is locked. Messages carry a `notification` payload, which the
// Firebase SDK shows automatically; tapping it opens the app (fcmOptions.link).
import { initializeApp } from "firebase/app";
import { getMessaging } from "firebase/messaging/sw";
import { firebaseConfig } from "./firebase-config.js";

getMessaging(initializeApp(firebaseConfig));

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
