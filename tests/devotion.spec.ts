import { expect, test } from "@playwright/test";

test("Azkar counter resumes, advances, and undoes a repetition across reloads", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-04T08:00:00Z"));
  await page.goto("/");
  await page.getByRole("link", { name: /أذكار الصباح/ }).click();
  await expect(
    page.getByRole("heading", { name: "سورة الإخلاص", exact: true }),
  ).toBeVisible();
  const counter = page.getByRole("button", { name: /تسجيل تكرار/ });
  await counter.click();
  await expect(counter).toContainText("١ / ٣");
  await page.reload();
  await expect(counter).toContainText("١ / ٣");
  await counter.click();
  await expect(counter).toContainText("٢ / ٣");
  await counter.click();
  await expect(
    page.getByRole("progressbar", { name: "تقدّم الأذكار" }),
  ).toHaveAttribute("value", "1");
  await expect(counter).toContainText("٠ / ١");
  await page.getByRole("button", { name: "تراجع" }).click();
  await expect(counter).toContainText("٢ / ٣");
});

test("Quran text, reading progress, bookmarks and resume work offline", async ({
  page,
  context,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-04T08:00:00Z"));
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
  await page.getByRole("link", { name: /ورد القرآن/ }).click();
  await expect(
    page.getByText("بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ", { exact: false }).first(),
  ).toBeVisible();
  const marker = page.getByRole("button", {
    name: "علامة الآية ١ من سورة الفاتحة",
  });
  await marker.click();
  await expect(marker).toHaveAttribute("aria-pressed", "true");
  await page
    .getByRole("combobox", { name: "قرأت حتى", exact: true })
    .selectOption("5");
  await page.getByRole("button", { name: "حفظ القراءة", exact: true }).click();
  await expect(
    page.getByRole("progressbar", { name: "هدف القرآن اليومي" }),
  ).toHaveAttribute("value", "5");
  await page.reload();
  await expect(
    page.getByRole("button", { name: "علامة الآية ٦ من سورة الفاتحة" }),
  ).toBeVisible();
  await page.getByText("علامات القراءة", { exact: true }).click();
  await page.getByRole("button", { name: "الفاتحة · ١" }).click();
  await expect(marker).toHaveAttribute("aria-pressed", "true");
});

test("Friday program opens Al-Kahf, saves supplication, and applies reminder preferences", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-04T14:00:00Z"));
  await page.goto("/");
  await page.getByRole("link", { name: /برنامج الجمعة/ }).click();
  await expect(page.getByText("اليوم الجمعة", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "تسجيل الدعاء", exact: true }).click();
  await expect(page.getByText("الدعاء مسجّل", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: /افتح سورة الكهف/ }).click();
  await expect(
    page.getByRole("heading", { name: "سورة الكهف", exact: true, level: 2 }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "علامة الآية ١ من سورة الكهف" }),
  ).toBeVisible();
  await page
    .getByRole("navigation")
    .getByRole("link", { name: "الإعدادات" })
    .click();
  await page.getByRole("button", { name: "الورد ومواعيد الجمعة" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("checkbox", { name: "الدعاء عند العصر" }).uncheck();
  await dialog
    .getByRole("button", { name: "حفظ إعدادات الأذكار والورد" })
    .click();
  await expect(dialog.getByRole("status")).toContainText("حُفظت الإعدادات");
  await dialog.getByRole("button", { name: "إغلاق" }).click();
  await page.goto("/#worship/friday");
  await expect(page.getByText("الدعاء مسجّل", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("listitem").filter({ hasText: "بداية وقت التذكير بالدعاء" }),
  ).toContainText("متوقّف");
});

test("Today checks and unchecks Azkar, Quran and Friday worship without opening a reader", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-04T12:00:00Z"));
  await page.goto("/#today");
  for (const title of [
    "أذكار الصباح",
    "أذكار المساء",
    "أذكار النوم",
    "ورد القرآن",
    "قراءة سورة الكهف",
    "الدعاء من العصر إلى المغرب",
  ]) {
    const checkbox = page.getByRole("checkbox", {
      name: `إنجاز ${title}`,
      exact: true,
    });
    await checkbox.click();
    await expect(checkbox).toHaveAttribute("aria-checked", "true");
    await page.reload();
    await expect(checkbox).toHaveAttribute("aria-checked", "true");
    await checkbox.click();
    await expect(checkbox).toHaveAttribute("aria-checked", "false");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
});

test("reads all source Azkar groups offline without changing verified progress", async ({
  page,
  context,
}) => {
  await page.goto("/#worship/azkar/source/evening");
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  await expect(
    page.getByRole("heading", { name: "مكتبة الأذكار" }),
  ).toBeVisible();
  const group = page.getByRole("combobox", { name: "مجموعة الأذكار" });
  await expect(group.locator("option")).toHaveCount(8);
  await expect(group).toHaveValue("evening");
  const entries = page.locator(".azkar-library-list li");
  await expect(entries).toHaveCount(25);
  await group.selectOption("morning");
  await expect(entries).toHaveCount(25);
  await expect(entries.filter({ hasText: /^stop$/ })).toHaveCount(0);
  await group.selectOption("waking");
  await expect(entries).toHaveCount(3);
  const increase = page.getByRole("button", {
    name: "زيادة عدّ النص ١",
    exact: true,
  });
  const decrease = page.getByRole("button", {
    name: "إنقاص عدّ النص ١",
    exact: true,
  });
  const tally = page.getByLabel("عدّ النص ١", { exact: true });
  await expect(tally).toHaveText("٠ / ١");
  await increase.click();
  await expect(tally).toHaveText("١ / ١");
  await expect(increase).toBeDisabled();
  await page.reload();
  await group.selectOption("waking");
  await expect(tally).toHaveText("١ / ١");
  await decrease.click();
  await expect(tally).toHaveText("٠ / ١");
  await group.selectOption("morning");
  const increaseThird = page.getByRole("button", {
    name: "زيادة عدّ النص ٣",
    exact: true,
  });
  const third = page.getByLabel("عدّ النص ٣", { exact: true });
  await expect(third).toHaveText("٠ / ٣");
  for (let index = 0; index < 3; index += 1) await increaseThird.click();
  await expect(third).toHaveText("٣ / ٣");
  await expect(increaseThird).toBeDisabled();
});

test("Today and Worship open the verified reader with source counters on the same page", async ({
  page,
}) => {
  await page.goto("/#today");
  await page.getByRole("link", { name: /أذكار المساء/ }).click();
  await expect(page).toHaveURL(/#worship\/azkar\/evening$/);
  await expect(page.getByRole("button", { name: /تسجيل تكرار/ })).toBeVisible();
  await page.getByText("كل أذكار المجموعة والعدّاد", { exact: true }).click();
  await expect(page.locator(".azkar-library-list:visible li")).toHaveCount(25);
  await page
    .getByRole("navigation")
    .getByRole("link", { name: "العبادات" })
    .click();
  await page.getByRole("link", { name: /أذكار الصباح/ }).click();
  await expect(page).toHaveURL(/#worship\/azkar\/morning$/);
  await page.getByText("أذكار الاستيقاظ", { exact: true }).click();
  await expect(page.locator(".azkar-library-list:visible li")).toHaveCount(3);
});

test("post-prayer counters follow each obligatory prayer and are kept separately", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-07T12:00:00Z"));
  await page.goto("/#today");
  const fajr = page.getByRole("link", { name: /أذكار بعد فرض الفجر/ });
  const row = fajr.locator("xpath=ancestor::li");
  await expect(row.locator("xpath=preceding-sibling::li[1]")).toContainText(
    "فرض الفجر",
  );
  await fajr.click();
  await page
    .getByRole("button", { name: "زيادة عدّ النص ١", exact: true })
    .click();
  const tally = page.getByLabel("عدّ النص ١", { exact: true });
  await expect(tally).toHaveText("١ / ١");
  await page
    .getByRole("navigation")
    .getByRole("link", { name: "اليوم", exact: true })
    .click();
  await page.getByRole("link", { name: /أذكار بعد فرض العصر/ }).click();
  await expect(tally).toHaveText("٠ / ١");
});
