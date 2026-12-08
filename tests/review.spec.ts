import { expect, test } from "@playwright/test";

test("shows one sourced recommendation and applies it from the next Baghdad day", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-07T10:00:00Z"));
  await page.goto("/");
  await expect(
    page.getByRole("link", { name: /المراجعة الأسبوعية/ }),
  ).toBeVisible();
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("yawmi");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      await new Promise<void>((resolve, reject) => {
        const transaction = db.transaction("prayerRecords", "readwrite");
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error);
        const store = transaction.objectStore("prayerRecords");
        for (let offset = 1; offset <= 14; offset++) {
          const value = new Date(Date.UTC(2026, 11, 7 - offset, 18));
          const day = value.toISOString().slice(0, 10);
          for (const [slot, target] of [
            ["fajr", 2],
            ["midday", 4],
            ["asr", 4],
            ["maghrib", 3],
            ["isha", 4],
            ["duha", 2],
          ] as const) {
            store.put({
              day,
              slot,
              target,
              actual: target,
              status: "completed",
              notes: "",
              performedAt: +value,
              updatedAt: +value,
            });
          }
        }
      });
    } finally {
      db.close();
    }
  });
  await page.reload();
  const recommendation = page.getByRole("region", { name: "التوصية الحالية" });
  await expect(recommendation).toHaveCount(1);
  await expect(recommendation).toContainText("صلاة الضحى على ٤ ركعات");
  await expect(recommendation).toContainText("١٤ من ١٤");
  await recommendation
    .getByRole("button", { name: "اعتماد", exact: true })
    .click();
  await expect(recommendation.getByRole("status")).toContainText(
    "سيسري التغيير",
  );
  await page.getByRole("button", { name: "تسجيل صلاة الضحى" }).click();
  let dialog = page.getByRole("dialog", { name: "صلاة الضحى" });
  await expect(dialog.getByLabel("الركعات التي أديتها")).toHaveValue("2");
  await page.clock.setFixedTime(new Date("2026-12-08T10:00:00Z"));
  await page.reload();
  await page.getByRole("button", { name: "تسجيل صلاة الضحى" }).click();
  dialog = page.getByRole("dialog", { name: "صلاة الضحى" });
  await expect(dialog.getByLabel("الركعات التي أديتها")).toHaveValue("4");
});

test("weekly review compares elapsed days and keeps private reflection notes offline", async ({
  page,
  context,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-07T10:00:00Z"));
  await page.goto("/#reports");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await expect
    .poll(() =>
      page.evaluate(() => Boolean(navigator.serviceWorker.controller)),
    )
    .toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "المراجعة الأسبوعية" }),
  ).toBeVisible();
  await expect(
    page.getByText("أسبوع جارٍ · ١ من ٧ أيام انقضت", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("table", {
      name: "الاكتمال المسجّل في فترات متساوية من الأسبوعين",
    }),
  ).toBeVisible();
  const notes = page.getByRole("textbox", { name: "تأمّل الأسبوع" });
  await notes.fill("سأرتّب أسبوعي بحسب وقتي.");
  await page.getByRole("button", { name: "حفظ التأمّل" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "حُفظ تأمّل هذا الأسبوع" }),
  ).toBeVisible();
  await page.reload();
  await expect(notes).toHaveValue("سأرتّب أسبوعي بحسب وقتي.");
  await page.getByRole("button", { name: "الأسبوع السابق" }).click();
  await expect(page.getByText("أسبوع منتهٍ", { exact: true })).toBeVisible();
  await expect(notes).toHaveValue("");
});
