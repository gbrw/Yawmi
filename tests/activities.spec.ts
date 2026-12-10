import { expect, test } from "@playwright/test";

test("quick add and record a scheduled task with a checklist offline", async ({
  page,
  context,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-07T12:00:00Z"));
  await page.goto("/");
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
  await page.getByRole("button", { name: "إضافة مهمة", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("اسم النشاط").fill("مراجعة الدرس");
  await dialog.getByText("الموعد والتذكير", { exact: true }).click();
  await dialog
    .getByRole("combobox", { name: "الوقت المفضّل أو بداية النافذة" })
    .selectOption("fajr");
  await dialog.getByLabel("فرق الدقائق عن الموعد").fill("15");
  await dialog.getByText("الهدف والبنود الفرعية", { exact: true }).click();
  await dialog
    .getByLabel("البنود الفرعية، بند في كل سطر")
    .fill("مراجعة الملاحظات");
  await dialog.getByRole("button", { name: "حفظ النشاط", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  const row = page.getByRole("listitem").filter({ hasText: "مراجعة الدرس" });
  await expect(row).toContainText("غير مسجّل");
  await page.getByRole("button", { name: "تسجيل النشاط مراجعة الدرس" }).click();
  await dialog.getByRole("checkbox", { name: "مراجعة الملاحظات" }).check();
  await dialog.getByRole("button", { name: "حفظ تسجيل النشاط" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(
    page.getByRole("progressbar", { name: "المهام", exact: true }),
  ).toHaveAttribute("value", "1");
  await page
    .getByRole("navigation")
    .getByRole("link", { name: "المهام", exact: true })
    .click();
  await page.reload();
  await expect(
    page.getByRole("listitem").filter({ hasText: "مراجعة الدرس" }),
  ).toContainText("١ من ١ بنود");
});

test("reschedules once and preserves the origin in the weekly view", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-07T12:00:00Z"));
  await page.goto("/#tasks");
  await page.getByRole("button", { name: "إضافة مهمة", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("اسم النشاط").fill("اتصال");
  await dialog.getByRole("button", { name: "حفظ النشاط", exact: true }).click();
  await page.getByRole("button", { name: "تسجيل النشاط اتصال" }).click();
  await dialog.getByRole("button", { name: "إعادة الجدولة" }).click();
  await dialog.getByLabel("التاريخ الجديد").fill("2026-12-08");
  await dialog.getByLabel("وقت جديد (اختياري)").fill("10:30");
  await dialog.getByRole("button", { name: "حفظ الموعد الجديد" }).click();
  await expect(page.getByText(/أُعيدت الجدولة إلى/)).toBeVisible();
  await page.getByRole("button", { name: "أسبوعي", exact: true }).click();
  await expect(
    page.getByRole("listitem").filter({ hasText: "اتصال" }),
  ).toHaveCount(2);
  await expect(
    page.getByRole("button", { name: "تسجيل النشاط اتصال" }),
  ).toHaveCount(1);
});

test("optional deeds start disabled and leave the daily agenda when paused", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-07T12:00:00Z"));
  await page.goto("/");
  await expect(
    page.getByText("صيام الاثنين والخميس", { exact: true }),
  ).toHaveCount(0);
  await page.getByRole("link", { name: "مكتبة الأعمال الصالحة" }).click();
  await page
    .getByRole("button", { name: "تفعيل صيام الاثنين والخميس" })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "تفعيل العمل الصالح" })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page
    .getByRole("navigation")
    .getByRole("link", { name: "اليوم", exact: true })
    .click();
  await expect(
    page.getByText("صيام الاثنين والخميس", { exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: "مكتبة الأعمال الصالحة" }).click();
  await page.getByText("إدارة أعمالي", { exact: true }).click();
  await page.getByRole("button", { name: "إيقاف مؤقت" }).click();
  await expect(page.getByRole("button", { name: "استئناف" })).toBeVisible();
  await page
    .getByRole("navigation")
    .getByRole("link", { name: "اليوم", exact: true })
    .click();
  await expect(
    page.getByText("صيام الاثنين والخميس", { exact: true }),
  ).toHaveCount(0);
});

test("checks and unchecks prayer and task directly from Today offline", async ({
  page,
  context,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-07T12:00:00Z"));
  await page.goto("/#today");
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);

  const prayer = page.getByRole("checkbox", { name: "إنجاز فرض الفجر" });
  await prayer.click();
  await expect(prayer).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.reload();
  await expect(prayer).toHaveAttribute("aria-checked", "true");
  await prayer.click();
  await expect(prayer).toHaveAttribute("aria-checked", "false");

  await page.getByRole("button", { name: "إضافة مهمة", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("اسم النشاط").fill("ترتيب المكتب");
  await dialog.getByRole("button", { name: "حفظ النشاط", exact: true }).click();
  const task = page.getByRole("checkbox", { name: "إنجاز ترتيب المكتب" });
  await task.click();
  await expect(task).toHaveAttribute("aria-checked", "true");
  const progress = page.getByRole("progressbar", {
    name: "المهام",
    exact: true,
  });
  await expect(progress).toHaveAttribute("value", "1");
  await task.click();
  await expect(task).toHaveAttribute("aria-checked", "false");
  await expect(progress).toHaveAttribute("value", "0");
  await expect(dialog).toHaveCount(0);
});

test("Remaining hides completed rows and All brings them back for undo", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-07T12:00:00Z"));
  await page.goto("/#today");
  const all = page.getByRole("button", { name: "الكل", exact: true });
  const remaining = page.getByRole("button", { name: "المتبقّي", exact: true });
  const prayer = page.getByRole("checkbox", { name: "إنجاز فرض الفجر" });
  const quran = page.getByRole("checkbox", { name: "إنجاز ورد القرآن" });
  await remaining.click();
  await expect(remaining).toHaveAttribute("aria-pressed", "true");
  await prayer.click();
  await expect(prayer).toHaveCount(0);
  await expect(quran).toBeVisible();
  await quran.click();
  await expect(quran).toHaveCount(0);
  await all.click();
  await expect(prayer).toHaveAttribute("aria-checked", "true");
  await expect(quran).toHaveAttribute("aria-checked", "true");
  await prayer.click();
  await remaining.click();
  await expect(prayer).toHaveAttribute("aria-checked", "false");
});
