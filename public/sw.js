// 특별실 현황 알림용 서비스 워커.
// 휴대폰 브라우저는 페이지에서 바로 알림을 띄우지 못해서, 이 워커를 통해 띄워요.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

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
