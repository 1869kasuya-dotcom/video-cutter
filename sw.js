// 動画の切り分け：「終わったら知らせる」の通知を出し、押されたら画面に戻すためだけのファイル
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(
    (async () => {
      const here = self.registration.scope;
      const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const page = list.find((c) => c.url.startsWith(here));
      return page ? page.focus() : self.clients.openWindow(here);
    })(),
  );
});
