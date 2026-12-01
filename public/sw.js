// 특별실 현황 서비스 워커.
// 1) 휴대폰에 앱으로 설치할 수 있게 해 주고
// 2) 알림을 띄우고 (휴대폰 브라우저는 페이지에서 바로 알림을 못 띄워요)
// 3) 인터넷이 끊겼을 때 "연결 없음" 안내 화면을 보여 줘요.
//
// 예약·시간표 같은 데이터는 절대 저장(캐시)하지 않아요. 늘 서버에서 최신 내용을 받아요.
// 저장하는 것은 바뀌지 않는 앱 껍데기(아이콘, 글꼴·스타일·스크립트 파일)뿐이에요.

const CACHE = "sr-shell-v1";
const OFFLINE_URL = "/offline.html";
const PRECACHE = [OFFLINE_URL, "/icon-192.png", "/icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(PRECACHE))
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("sr-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // 다른 서버(데이터베이스 등)는 건드리지 않음

  // 화면 이동: 항상 인터넷으로 받고, 끊겼을 때만 안내 화면
  if (req.mode === "navigate") {
    event.respondWith(fetch(req).catch(() => caches.match(OFFLINE_URL)));
    return;
  }

  // 파일 이름에 버전이 붙어 절대 안 바뀌는 파일만 저장해 두고 재사용
  if (url.pathname.startsWith("/_next/static/") || PRECACHE.includes(url.pathname)) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(CACHE).then((c) => c.put(req, copy));
            }
            return res;
          }),
      ),
    );
  }
  // 나머지(데이터, API)는 그냥 인터넷으로
});

// 알림을 누르면 열려 있는 특별실 현황 창으로 가거나 새로 열어요.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if ("focus" in c) return c.focus();
      }
      return self.clients.openWindow(url);
    }),
  );
});
