import { expect, test } from "@playwright/test";

test("Arabic RTL layout, routes and minimum tab targets", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.locator("html")).toHaveAttribute("lang", "ar");
  const nav = page.getByRole("navigation", { name: "التنقل الرئيسي" });
  const today = nav.getByRole("link", { name: "اليوم", exact: true });
  await expect(today).toHaveAttribute("aria-current", "page");
  for (const label of ["العبادات", "المهام", "التقارير", "الإعدادات"]) {
    const link = nav.getByRole("link", { name: label, exact: true });
    await link.click();
    await expect(link).toHaveAttribute("aria-current", "page");
    await expect(
      page.getByRole("heading", { level: 1, name: label }),
    ).toBeVisible();
    expect((await link.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(await page.evaluate(() => window.innerWidth));
  }
  await page.goBack();
  await expect(
    page.getByRole("heading", { level: 1, name: "التقارير" }),
  ).toBeVisible();
});

test("appearance persists and installation dialog supports keyboard dismissal", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.goto("/#settings");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.getByText("فاتح", { exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.getByText("كبير", { exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-text-size", "large");
  await page.reload();
  await expect(page.getByRole("radio", { name: "فاتح" })).toBeChecked();
  await expect(page.getByRole("radio", { name: "كبير" })).toBeChecked();

  const trigger = page.getByRole("button", { name: "طريقة التثبيت" });
  await trigger.focus();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("dialog", { name: "تثبيت يومي على الآيفون" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

test("production shell and local preferences are usable offline", async ({
  page,
  context,
  request,
}) => {
  await page.goto("/");
  const manifest = await (await request.get("/manifest.webmanifest")).json();
  expect(manifest).toMatchObject({
    display: "standalone",
    start_url: "/",
    lang: "ar",
    dir: "rtl",
  });
  for (const icon of manifest.icons as { src: string }[]) {
    expect((await request.get(icon.src)).headers()["content-type"]).toContain(
      "image/png",
    );
  }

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
  await expect(page.getByRole("heading", { name: "جدول اليوم" })).toBeVisible();
  expect(
    await page.evaluate(async () => {
      const faces = await document.fonts.load(
        '600 18px "IBM Plex Sans Arabic"',
        "يومي",
      );
      return faces.some((face) => face.status === "loaded");
    }),
  ).toBe(true);
  await page.getByRole("link", { name: "الإعدادات" }).click();
  await page.getByText("داكن", { exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(page.getByRole("radio", { name: "داكن" })).toBeChecked();
});

test("production preview enforces the Pages CSP and the skip link moves keyboard focus", async ({
  page,
}) => {
  const response = await page.goto("/");
  const policy = response?.headers()["content-security-policy"];
  expect(policy).toContain("script-src 'self';");
  expect(policy).toContain("frame-ancestors 'none'");
  expect(response?.headers()["x-content-type-options"]).toBe("nosniff");
  await expect(page.locator("main")).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("link", { name: "الانتقال إلى المحتوى" }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("main")).toBeFocused();
  await expect(page.getByRole("timer")).toHaveAccessibleName("الوقت المتبقي");
});

test("mobile navigation fits the screen with large text and keeps touch targets", async ({
  page,
}) => {
  await page.goto("/#today");
  await expect(page.locator("main")).toBeVisible();
  await page.locator("html").evaluate((root) => {
    root.setAttribute("data-text-size", "large");
  });
  const navigation = page.getByRole("navigation", { name: "التنقل الرئيسي" });
  const links = await navigation.getByRole("link").all();
  expect(links).toHaveLength(5);
  for (const link of links) {
    await expect(link).toBeVisible();
    expect((await link.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  }
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(page.viewportSize()!.width);
});

test("today groups six prayer times in three columns on iPhone", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-10T05:00:00Z"));
  await page.goto("/#today");
  const timetable = page.getByRole("region", { name: "مواقيت الصلاة اليوم" });
  await expect(timetable.locator("time")).toHaveCount(6);
  await expect(timetable.locator('[aria-current="time"]')).toContainText(
    "الظهر",
  );
  expect(
    await timetable
      .locator(".timetable-grid")
      .evaluate(
        (grid) => getComputedStyle(grid).gridTemplateColumns.split(" ").length,
      ),
  ).toBe(3);
});

test("shared sheets keep time fields and save controls inside a short mobile viewport", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/#settings");
  await page.getByRole("button", { name: "الورد ومواعيد الجمعة" }).click();
  const sheet = page.getByRole("dialog", { name: "إعدادات الأذكار والورد" });
  const close = sheet.getByRole("button", { name: "إغلاق" });
  const save = sheet.getByRole("button", {
    name: "حفظ إعدادات الأذكار والورد",
  });
  await expect(save).toBeInViewport();
  for (const input of await sheet.locator('input[type="time"]').all()) {
    const { left, right } = await input.evaluate((element) =>
      element.getBoundingClientRect().toJSON(),
    );
    expect(left).toBeGreaterThanOrEqual(16);
    expect(right).toBeLessThanOrEqual(304);
  }
  await sheet.locator(".sheet-body").evaluate((body) => {
    body.scrollTop = body.scrollHeight;
  });
  await expect(close).toBeInViewport();
  await expect(save).toBeInViewport();
  await close.click();
  await expect(sheet).toBeHidden();
});
