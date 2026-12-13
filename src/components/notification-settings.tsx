import { useState, type FormEvent } from "react";
import { Bell, ChevronLeft } from "lucide-react";
import {
  currentDevice,
  disablePush,
  enablePush,
  getPushPreferences,
  pushSupport,
  PushError,
  rotatePushCredential,
  savePushPreferences,
  syncPush,
  testPush,
} from "../domain/push-client";
import {
  devotionChannels,
  prayerChannels,
  defaultRule,
  type ReminderRule,
} from "../domain/push-preferences";
import { pushPlan } from "../domain/push-planner";
import { database } from "../domain/storage";
import { baghdadDate, clockLabel, parseClock } from "../domain/dates";
import { useLiveValue } from "./devotion-data";
import { Sheet } from "./sheet";

const clock = (minute: number) =>
  `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
const reason = {
  unconfigured: "خدمة الإشعارات غير مهيّأة لهذا الإصدار.",
  install:
    "على الآيفون، افتح يومي في سفاري وأضفه إلى الشاشة الرئيسية. شغّله من أيقونته على iOS 16.4 أو أحدث.",
  unsupported: "هذا المتصفح أو وضع التشغيل لا يدعم إشعارات الويب.",
  available: "",
};

const dailyPrayerKeys = [
  "prayer:fajr",
  "prayer:midday",
  "prayer:jumuah",
  "prayer:asr",
  "prayer:maghrib",
  "prayer:isha",
];
const dailyDevotionKeys = [
  "azkar:morning",
  "azkar:evening",
  "azkar:bedtime",
  "quran",
];

async function enableDailyReminders(keys: string[]) {
  await database.transaction(
    "rw",
    database.notificationPreferences,
    async () => {
      const prefs = await getPushPreferences();
      const rules = { ...prefs.rules };
      for (const key of keys) {
        const rule = rules[key] ?? defaultRule;
        rules[key] = {
          ...rule,
          enabled: true,
          atTime: rule.atTime || rule.before === null,
        };
      }
      await savePushPreferences({ ...prefs, rules });
    },
  );
  if (!navigator.onLine)
    throw new PushError(
      503,
      "حُفظت الخيارات. افتح يومي عند توفر الإنترنت لمزامنتها.",
    );
  await syncPush((await pushPlan(database)).items);
}

function Rules() {
  const prefs = useLiveValue("push", getPushPreferences);
  const [message, setMessage] = useState<{ ok: boolean; text: string }>();
  const [busy, setBusy] = useState(false);
  if (!prefs || prefs === "failed")
    return (
      <p role={prefs ? "alert" : "status"}>
        {prefs ? "تعذّر فتح التفضيلات." : "جارٍ فتح التفضيلات…"}
      </p>
    );
  const { quiet, rules } = prefs;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    setBusy(true);
    setMessage(undefined);
    const updated = Object.fromEntries(
      [...prayerChannels, ...devotionChannels].map(({ key }) => {
        const minutes = String(values.get(`${key}:before`) ?? "");
        return [
          key,
          {
            enabled: values.has(key),
            atTime: values.has(`${key}:at`),
            before: minutes ? Number(minutes) : null,
          } satisfies ReminderRule,
        ];
      }),
    );
    try {
      await savePushPreferences({
        id: "push",
        rules: updated,
        quiet: {
          enabled: values.has("quiet"),
          from: parseClock(String(values.get("from"))),
          to: parseClock(String(values.get("to"))),
          allowPrayers: values.has("allowPrayers"),
        },
      });
      setMessage({ ok: true, text: "حُفظت إعدادات الإشعارات." });
    } catch (error) {
      setMessage({
        ok: false,
        text:
          error instanceof PushError ? error.message : "تعذّر حفظ الإعدادات.",
      });
    } finally {
      setBusy(false);
    }
  }

  const controls = (items: typeof prayerChannels) =>
    items.map(({ key, label }) => {
      const rule = rules[key] ?? defaultRule;
      return (
        <fieldset key={key} className="push-rule">
          <legend>{label}</legend>
          <label className="checkbox-row">
            <input type="checkbox" name={key} defaultChecked={rule.enabled} />{" "}
            تفعيل تذكير {label}
          </label>
          <label className="checkbox-row">
            <input
              type="checkbox"
              name={`${key}:at`}
              defaultChecked={rule.atTime}
            />{" "}
            عند الموعد
          </label>
          <label>
            التذكير مسبقًا بالدقائق
            <input
              type="number"
              name={`${key}:before`}
              min={1}
              max={1440}
              step={1}
              defaultValue={rule.before ?? ""}
            />
          </label>
        </fieldset>
      );
    });

  return (
    <form className="prayer-form" onSubmit={(event) => void submit(event)}>
      <fieldset>
        <legend>ساعات الهدوء بتوقيت بغداد</legend>
        <label className="checkbox-row">
          <input name="quiet" type="checkbox" defaultChecked={quiet.enabled} />{" "}
          تفعيل ساعات الهدوء
        </label>
        <div className="prayer-fields">
          <label>
            من
            <input
              name="from"
              type="time"
              required
              defaultValue={clock(quiet.from)}
            />
          </label>
          <label>
            إلى
            <input
              name="to"
              type="time"
              required
              defaultValue={clock(quiet.to)}
            />
          </label>
        </div>
        <label className="checkbox-row">
          <input
            name="allowPrayers"
            type="checkbox"
            defaultChecked={quiet.allowPrayers}
          />{" "}
          اسمح بتنبيهات الصلاة أثناء الهدوء
        </label>
      </fieldset>
      <details className="devotional-details">
        <summary>الصلوات والسنن</summary>
        {controls(prayerChannels)}
      </details>
      <details className="devotional-details">
        <summary>الأذكار والقرآن والمراجعة</summary>
        {controls(devotionChannels)}
      </details>
      <p className="text-muted">
        تُضبط تنبيهات الجمعة من «الورد ومواعيد الجمعة»، وتذكير كل مهمة أو عادة من
        محرّرها.
      </p>
      {message && <p role={message.ok ? "status" : "alert"}>{message.text}</p>}
      <button className="primary-button" type="submit" disabled={busy}>
        حفظ خيارات التذكير
      </button>
    </form>
  );
}

export function NotificationSettings() {
  const device = useLiveValue("device", currentDevice);
  const prefs = useLiveValue("push", getPushPreferences);
  const support = pushSupport();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string }>();
  const [permission, setPermission] = useState<
    NotificationPermission | undefined
  >(() => ("Notification" in window ? Notification.permission : undefined));
  const connected =
    device &&
    device !== "failed" &&
    device.enabled &&
    !device.pendingRegistration;
  const pending = device && device !== "failed" && !device.enabled;

  async function run(action: () => Promise<void>, success: string) {
    if (busy) return;
    setBusy(true);
    setMessage(undefined);
    try {
      await action();
      setMessage({ ok: true, text: success });
    } catch (error) {
      setMessage({
        ok: false,
        text:
          error instanceof PushError
            ? error.message
            : "تعذّر إتمام طلب الإشعارات.",
      });
    } finally {
      if ("Notification" in window) setPermission(Notification.permission);
      setBusy(false);
    }
  }
  const permissionLabel =
    permission === "granted"
      ? "مسموح"
      : permission === "denied"
        ? "محظور من إعدادات الجهاز"
        : "لم يُطلب بعد";

  return (
    <div className="surface settings-card">
      <h2>الإشعارات</h2>
      <p className="record-note">
        {reason[support] || `إذن النظام: ${permissionLabel}`}
      </p>
      {support === "available" && (
        <>
          <button
            className="activity-link"
            type="button"
            disabled={busy || permission === "denied"}
            onClick={() =>
              void run(async () => {
                await enablePush();
                await syncPush((await pushPlan(database)).items);
              }, "فُعّلت الإشعارات وحُفظ الجدول.")
            }
          >
            <Bell size={19} aria-hidden />
            <span>
              {connected ? "إعادة ربط هذا الجهاز" : "تفعيل إشعارات هذا الجهاز"}
            </span>
          </button>
          {permission === "granted" && (
            <button
              className="activity-link"
              type="button"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  const registration =
                    await navigator.serviceWorker.getRegistration();
                  if (!registration?.active)
                    throw new PushError(
                      503,
                      "أغلق يومي وافتحه مجددًا ثم أعد الاختبار.",
                    );
                  await registration.showNotification("اختبار العرض", {
                    body: "هذا إشعار محلي لاختبار عرض التنبيهات على جهازك.",
                    tag: "yawmi-local-test",
                  });
                }, "طُلب عرض إشعار محلي على هذا الجهاز.")
              }
            >
              اختبار العرض على هذا الجهاز
            </button>
          )}
          {connected && (
            <>
              {prefs && prefs !== "failed" && (
                <>
                  {dailyPrayerKeys.some(
                    (key) => !prefs.rules[key]?.enabled,
                  ) && (
                    <button
                      className="activity-link"
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void run(
                          () => enableDailyReminders(dailyPrayerKeys),
                          "حُفظت تذكيرات الصلوات وأُرسل الجدول للمزامنة.",
                        )
                      }
                    >
                      تفعيل تذكيرات الصلوات الخمس
                    </button>
                  )}
                  {dailyDevotionKeys.some(
                    (key) => !prefs.rules[key]?.enabled,
                  ) && (
                    <button
                      className="activity-link"
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void run(
                          () => enableDailyReminders(dailyDevotionKeys),
                          "حُفظت تذكيرات الأذكار والورد وأُرسل الجدول للمزامنة.",
                        )
                      }
                    >
                      تفعيل تذكيرات الأذكار والورد
                    </button>
                  )}
                </>
              )}
              <button
                className="activity-link"
                type="button"
                disabled={busy}
                onClick={() =>
                  void run(testPush, "أُضيف إشعار الاختبار إلى قائمة الإرسال.")
                }
              >
                إرسال إشعار اختبار
              </button>
              <button
                className="activity-link"
                type="button"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    const plan = await pushPlan(database);
                    await syncPush(plan.items);
                    if (plan.clipped)
                      throw new PushError(
                        400,
                        "حُفظ جدول الصلاة وأقرب المواعيد. تجاوزت الأنشطة الأخرى سعة الجدول الحالي.",
                      );
                  }, "الجدول محدّث.")
                }
              >
                تحديث جدول الإشعارات
              </button>
              <button
                className="activity-link"
                type="button"
                disabled={busy}
                onClick={() =>
                  void run(rotatePushCredential, "جُدّد مفتاح ربط الجهاز.")
                }
              >
                تجديد مفتاح ربط الجهاز
              </button>
              {device.lastSynced !== null && (
                <p className="record-note">
                  آخر مزامنة{" "}
                  {baghdadDate(new Date(device.lastSynced)).gregorian} عند{" "}
                  {clockLabel(device.lastSynced)}.
                </p>
              )}
            </>
          )}
          {(connected || pending) && (
            <button
              className="activity-link"
              type="button"
              disabled={busy}
              onClick={() => void run(disablePush, "أُوقفت إشعارات هذا الجهاز.")}
            >
              {pending ? "إكمال إيقاف الإشعارات" : "إيقاف إشعارات هذا الجهاز"}
            </button>
          )}
        </>
      )}
      <Sheet
        title="خيارات التذكير"
        description="اضبط كل موعد واختر إرسال تذكير عنده أو قبله."
        trigger={
          <button className="activity-link" type="button">
            <Bell size={19} aria-hidden />
            <span>خيارات التذكير وساعات الهدوء</span>
            <ChevronLeft size={18} aria-hidden />
          </button>
        }
      >
        <Rules />
      </Sheet>
      <p className="record-note">
        يتطلب التسليم اتصالًا بالإنترنت. افتح يومي دوريًا لتجديد الجدول الذي يغطي
        حتى ١٤ يومًا. قد يتأخر الإشعار بحسب اتصال الجهاز وإعدادات النظام.
      </p>
      {message && (
        <p className="record-note" role={message.ok ? "status" : "alert"}>
          {message.text}
        </p>
      )}
    </div>
  );
}
