import { expect, test } from "@playwright/test";

test("logs just one Friday midday prayer and preserves a historical correction", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-04T13:15:00Z"));
  await page.goto("/");
  await expect(
    page.getByRole("region", { name: "مواقيت الصلاة اليوم" }),
  ).toBeVisible();
  await page
    .getByRole("navigation")
    .getByRole("link", { name: "العبادات" })
    .click();
  await page.getByLabel("صلاة وقت الظهر يوم الجمعة").selectOption("jumuah");
  const friday = page.getByRole("button", { name: "تسجيل صلاة الجمعة" });
  await expect(friday).toBeVisible();
  await expect(
    page.getByRole("button", { name: /تسجيل سنة الظهر/ }),
  ).toHaveCount(0);
  await friday.click();
  const dialog = page.getByRole("dialog", { name: "صلاة الجمعة" });
  await dialog.getByLabel("ملاحظة شخصية").fill("تسجيل الجمعة");
  await dialog.getByRole("button", { name: "حفظ التسجيل" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(
    page.getByRole("progressbar", { name: "الصلوات المفروضة" }),
  ).toHaveAttribute("value", "1");
  await page.clock.setFixedTime(new Date("2026-12-05T13:15:00Z"));
  await page.reload();
  await page.getByRole("button", { name: "اليوم السابق" }).click();
  await expect(page.getByLabel("تاريخ سجل الصلوات")).toHaveValue("2026-12-04");
  await friday.click();
  await expect(dialog.getByLabel("ملاحظة شخصية")).toHaveValue("تسجيل الجمعة");
  await dialog.getByLabel("حالة الصلاة").selectOption("partial");
  await dialog.getByRole("button", { name: "حفظ التسجيل" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText("تمّت جزئيًا", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("progressbar", { name: "الصلوات المفروضة" }),
  ).toHaveAttribute("value", "0");
});

test("explicit leap-day fallback and next-day Duha target survive a reload", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2024-02-29T08:00:00Z"));
  await page.goto("/");
  await expect(page.getByText(/اختر القاعدة من الإعدادات/)).toBeVisible();
  await expect(
    page.getByRole("region", { name: "مواقيت الصلاة اليوم" }),
  ).toHaveCount(0);
  await page
    .getByRole("navigation")
    .getByRole("link", { name: "الإعدادات" })
    .click();
  await page.getByRole("button", { name: "المواقيت والأهداف" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("قاعدة ٢٩ شباط").selectOption("02-28");
  await dialog
    .getByRole("combobox", { name: "ركعات الضحى", exact: true })
    .selectOption("4");
  await dialog.getByRole("button", { name: "حفظ إعدادات الصلاة" }).click();
  await expect(dialog.getByRole("status")).toContainText("حُفظت الإعدادات");
  await dialog.getByRole("button", { name: "إغلاق" }).click();
  await page
    .getByRole("navigation")
    .getByRole("link", { name: "اليوم", exact: true })
    .click();
  await expect(
    page.getByRole("region", { name: "مواقيت الصلاة اليوم" }),
  ).toBeVisible();
  const duha = page.getByRole("button", { name: "تسجيل صلاة الضحى" });
  await duha.click();
  await expect(dialog.getByLabel("الركعات التي أديتها")).toHaveValue("2");
  await dialog.getByRole("button", { name: "إغلاق" }).click();
  await page.clock.setFixedTime(new Date("2024-03-01T08:00:00Z"));
  await page.reload();
  await duha.click();
  await expect(dialog.getByLabel("الركعات التي أديتها")).toHaveValue("4");
});

test("offers the previous worship day when recording Witr after midnight", async ({
  page,
  context,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-04T22:10:00Z"));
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
  await page.getByRole("link", { name: "تسجيل وتر الليلة الماضية" }).click();
  await expect(page.getByLabel("تاريخ سجل الصلوات")).toHaveValue("2026-12-04");
  await page.getByRole("button", { name: "تسجيل الشفع والوتر" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("يوم أداء الوتر")).toHaveValue("2026-12-05");
  await dialog.getByRole("button", { name: "حفظ التسجيل" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText("تمّت", { exact: true })).toBeVisible();
});
