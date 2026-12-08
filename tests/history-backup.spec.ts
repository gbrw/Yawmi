import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

test("exports, previews, restores, and resets local data only after the matching confirmation", async ({
  page,
}) => {
  await page.goto("/#settings");
  await page.getByText("داكن", { exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  const downloadable = page.waitForEvent("download");
  await page.getByRole("button", { name: "تصدير نسخة JSON" }).click();
  const exported = await downloadable;
  expect(exported.suggestedFilename()).toMatch(/^yawmi-backup-.*\.json$/);
  const content = await readFile(await exported.path(), "utf-8");
  const payload = JSON.parse(content);
  expect(payload).toMatchObject({
    version: 1,
    databaseVersion: 7,
    data: { preferences: [{ theme: "dark" }] },
  });

  await page.getByText("فاتح", { exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.getByRole("button", { name: "معاينة نسخة واستعادتها" }).click();
  let dialog = page.getByRole("dialog", { name: "معاينة نسخة احتياطية" });
  const picker = dialog.getByLabel("ملف النسخة الاحتياطية");
  await picker.setInputFiles({
    name: "invalid.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ ...payload, version: 99 })),
  });
  await expect(dialog.getByRole("alert")).toContainText("غير متوافقة");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");

  await picker.setInputFiles({
    name: "yawmi-backup.json",
    mimeType: "application/json",
    buffer: Buffer.from(content),
  });
  await expect(
    dialog.getByRole("region", { name: "معاينة النسخة الاحتياطية" }),
  ).toContainText("yawmi-backup.json");
  const restore = dialog.getByRole("button", {
    name: "استعادة النسخة",
    exact: true,
  });
  await expect(restore).toBeDisabled();
  await dialog
    .getByRole("checkbox", {
      name: "أوافق على استبدال كل بيانات يومي الحالية بهذه النسخة",
    })
    .check();
  await restore.click();
  await expect(dialog.getByRole("status")).toContainText("استُعيدت البيانات");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await dialog.getByRole("button", { name: "إغلاق" }).click();

  await page
    .getByRole("button", { name: "حذف البيانات المحلية", exact: true })
    .click();
  dialog = page.getByRole("dialog", { name: "حذف البيانات المحلية" });
  const reset = dialog.getByRole("button", { name: "حذف البيانات نهائيًا" });
  await expect(reset).toBeDisabled();
  await dialog.getByLabel("اكتب «حذف بيانات يومي»").fill("حذف بيانات يومي");
  await reset.click();
  await expect(dialog.getByRole("status")).toContainText(
    "حُذفت البيانات المحلية",
  );
  await dialog.getByRole("button", { name: "إغلاق" }).click();
  await expect(
    page.getByRole("radio", { name: "النظام", exact: true }),
  ).toBeChecked();
});

test("opens a real history editor from daily reports and shows saved corrections in yearly trends", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-07T10:00:00Z"));
  await page.goto("/#reports");
  await page.getByRole("link", { name: "الفترات والسجل" }).click();
  await page.getByRole("button", { name: "يومي", exact: true }).click();
  await page.getByLabel("التاريخ المرجعي").fill("2026-12-06");
  await page
    .getByRole("combobox", { name: "التصنيف", exact: true })
    .selectOption("obligatory");
  await page
    .getByRole("link", { name: "فتح سجل فرض الفجر", exact: true })
    .click();
  await expect(page.getByLabel("تاريخ سجل الصلوات")).toHaveValue("2026-12-06");
  await page.getByRole("button", { name: "تسجيل فرض الفجر" }).click();
  const dialog = page.getByRole("dialog", { name: "فرض الفجر" });
  await dialog.getByLabel("وقت الأداء").fill("06:10");
  await dialog.getByRole("button", { name: "حفظ التسجيل" }).click();
  await expect(dialog).toHaveCount(0);
  await page.goto("/#reports/periods/2026-12-06");
  await page
    .getByRole("combobox", { name: "التصنيف", exact: true })
    .selectOption("obligatory");
  await page
    .getByRole("combobox", { name: "النشاط", exact: true })
    .selectOption("prayer:fajr");
  const history = page.getByRole("region", { name: "تفاصيل اليوم" });
  await expect(history.getByRole("listitem")).toHaveCount(1);
  await expect(history.getByRole("listitem")).toContainText("مكتمل");
  await page.getByRole("button", { name: "سنوي", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "تقويم الاكتمال" }),
  ).toBeVisible();
  await expect(page.locator(".period-cell")).toHaveCount(12);
  await expect(
    page.getByRole("heading", { name: "اتجاه الاكتمال المسجّل" }),
  ).toBeVisible();
});

test("corrects a prior Quran session without moving the selected day", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-07T10:00:00Z"));
  await page.goto("/#worship/quran/history/2026-12-06");
  await expect(page.getByLabel("تاريخ القراءة", { exact: true })).toHaveValue(
    "2026-12-06",
  );
  await page.getByRole("button", { name: "إضافة جلسة قراءة" }).click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByRole("group", { name: "الآية الأخيرة" })
    .getByRole("spinbutton", { name: "الآية" })
    .fill("3");
  await dialog.getByLabel("مدة القراءة الفعلية بالدقائق").fill("9");
  await dialog.getByRole("button", { name: "إضافة القراءة إلى السجل" }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole("button", { name: "تصحيح الجلسة" }).click();
  await dialog.getByLabel("مدة القراءة الفعلية بالدقائق").fill("5");
  await dialog.getByRole("button", { name: "حفظ تصحيح القراءة" }).click();
  await expect(dialog).toHaveCount(0);
  await page.reload();
  await expect(
    page.getByRole("listitem").filter({ hasText: "٥ دقائق" }),
  ).toBeVisible();
});
