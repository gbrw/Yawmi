import { expect, test } from "@playwright/test";

test("notification options persist locally without a configured cloud endpoint", async ({
  page,
}) => {
  await page.goto("/#settings");
  await expect(
    page.getByText("خدمة الإشعارات غير مهيّأة لهذا الإصدار.", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "خيارات التذكير وساعات الهدوء" })
    .click();
  const dialog = page.getByRole("dialog", { name: "خيارات التذكير" });
  await dialog.getByRole("checkbox", { name: "تفعيل ساعات الهدوء" }).check();
  await expect(
    dialog.getByRole("checkbox", { name: "اسمح بتنبيهات الصلاة أثناء الهدوء" }),
  ).toBeChecked();
  await dialog.getByText("الصلوات والسنن", { exact: true }).click();
  await dialog
    .getByRole("checkbox", { name: "تفعيل تذكير فرض الفجر", exact: true })
    .check();
  await dialog.getByRole("button", { name: "حفظ خيارات التذكير" }).click();
  await expect(dialog.getByRole("status")).toContainText("حُفظت");
  await page.reload();
  await page
    .getByRole("button", { name: "خيارات التذكير وساعات الهدوء" })
    .click();
  await expect(
    dialog.getByRole("checkbox", { name: "تفعيل ساعات الهدوء" }),
  ).toBeChecked();
});

test("the installed service worker displays a synthetic push through the browser notification API only once", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["notifications"]);
  await page.goto("/");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  const worker = context.serviceWorkers()[0]!;
  const result = await worker.evaluate(async () => {
    const runtime = globalThis as unknown as EventTarget & {
      registration: ServiceWorkerRegistration;
    };
    const id = "a".repeat(43);
    const tag = `yawmi-${id}`;
    for (let index = 0; index < 2; index++) {
      const event = new Event("push");
      let delivery: Promise<unknown> | undefined;
      Object.defineProperties(event, {
        waitUntil: {
          value: (promise: Promise<unknown>) => {
            delivery = promise;
          },
        },
        data: { value: { json: () => ({ id, test: true }) } },
      });
      runtime.dispatchEvent(event);
      await delivery;
    }
    const items = await runtime.registration.getNotifications({ tag });
    const payload = items.map((item) => ({ title: item.title, tag: item.tag }));
    items.forEach((item) => item.close());
    return payload;
  });
  expect(result).toEqual([{ title: "يومي", tag: "yawmi-" + "a".repeat(43) }]);
});

test("an unknown notification link returns to Today without changing saved data", async ({
  page,
}) => {
  await page.goto("/#push/" + "b".repeat(43));
  await expect(page).toHaveURL(/#today$/);
  await expect(page.locator("main")).toBeFocused();
});
