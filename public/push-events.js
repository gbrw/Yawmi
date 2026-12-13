/* global self, URL, indexedDB */
const pushId = /^[A-Za-z0-9_-]{43}$/;

function reminderTitle(id) {
  return new Promise((resolve) => {
    const open = indexedDB.open("yawmi-push-private");
    open.onupgradeneeded = () => open.transaction.abort();
    open.onerror = open.onblocked = () => resolve(undefined);
    open.onsuccess = () => {
      const database = open.result;
      if (!database.objectStoreNames.contains("routes")) {
        database.close();
        resolve(undefined);
        return;
      }
      const request = database
        .transaction("routes")
        .objectStore("routes")
        .get(id);
      request.onsuccess = () => {
        const entry = request.result;
        database.close();
        resolve(
          entry?.expires > Date.now() && typeof entry.title === "string"
            ? entry.title.trim().slice(0, 100) || undefined
            : undefined,
        );
      };
      request.onerror = () => {
        database.close();
        resolve(undefined);
      };
    };
  });
}

self.addEventListener("push", (event) => {
  event.waitUntil(
    (async () => {
      let data;
      try {
        data = event.data?.json();
      } catch {
        return;
      }
      if (
        !data ||
        typeof data.id !== "string" ||
        !pushId.test(data.id) ||
        typeof data.test !== "boolean"
      )
        return;
      const tag = `yawmi-${data.id}`;
      const existing = await self.registration
        .getNotifications?.({ tag })
        .catch(() => []);
      if (existing?.length) return;
      const title = data.test
        ? undefined
        : await reminderTitle(data.id).catch(() => undefined);
      await self.registration.showNotification(title ?? "يومي", {
        body: data.test
          ? "وصل إشعار الاختبار من يومي."
          : title
            ? "تذكير من يومي."
            : "حان وقت تذكير مجدول في يومي.",
        icon: "/icon-192.png",
        tag,
        data: { id: data.id },
      });
    })(),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const id = event.notification.data?.id;
  if (typeof id !== "string" || !pushId.test(id)) return;
  event.waitUntil(
    (async () => {
      const target = new URL(`/#push/${id}`, self.location.origin).href;
      const clients = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      const client = clients.find(
        (entry) => new URL(entry.url).origin === self.location.origin,
      );
      if (client) {
        try {
          const navigated = await client.navigate(target);
          if (navigated) return navigated.focus();
        } catch {
          // A client can close while the notification is being opened.
        }
      }
      return self.clients.openWindow(target);
    })(),
  );
});
