import { useEffect, useState, type FormEvent } from "react";
import { ChevronLeft, Clock3 } from "lucide-react";
import { addDays, baghdadDate, parseClock } from "../domain/dates";
import {
  duhaTargets,
  eventLabels,
  events,
  fridayTargets,
  witrTargets,
  type Event,
  type PrayerSettings as Settings,
  type PrayerTargets,
} from "../domain/prayer-times";
import { PrayerInputError } from "../domain/prayer-repository";
import { prayers } from "../domain/storage";
import { Sheet } from "./sheet";

function clockValue(minute: number | null) {
  if (minute === null) return "";
  return `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
}

function PrayerSettingsForm() {
  const [data, setData] = useState<{
    settings: Settings;
    targets: PrayerTargets;
  }>();
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    const tomorrow = addDays(baghdadDate(new Date()).key, 1);
    void Promise.all([prayers.settings(), prayers.targets(tomorrow)]).then(
      ([settings, targets]) => {
        if (active) setData({ settings, targets });
      },
      () => {
        if (active) setMessage("تعذّر فتح إعدادات الصلاة.");
      },
    );
    return () => {
      active = false;
    };
  }, []);

  if (!data)
    return (
      <p role={message ? "alert" : "status"}>
        {message || "جارٍ فتح الإعدادات…"}
      </p>
    );

  const { settings, targets } = data;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const adjustment = (key: Event) => Number(form.get(key));
    const fridayTime = String(form.get("fridayTime"));
    setSaving(true);
    setMessage("");
    setSuccess("");
    try {
      const effectiveDay = await prayers.saveSettings(
        {
          adjustments: {
            fajr: adjustment("fajr"),
            sunrise: adjustment("sunrise"),
            dhuhr: adjustment("dhuhr"),
            asr: adjustment("asr"),
            maghrib: adjustment("maghrib"),
            isha: adjustment("isha"),
          },
          leapFallback: (form.get("leapFallback") ||
            null) as Settings["leapFallback"],
          fridayMinute: fridayTime ? parseClock(fridayTime) : null,
          duhaAfterSunrise: Number(form.get("duhaAfterSunrise")),
          duhaBeforeDhuhr: Number(form.get("duhaBeforeDhuhr")),
        },
        {
          duha: Number(form.get("duha")) as PrayerTargets["duha"],
          witr: Number(form.get("witr")) as PrayerTargets["witr"],
          fridayBefore: Number(
            form.get("fridayBefore"),
          ) as PrayerTargets["fridayBefore"],
          fridayAfter: Number(
            form.get("fridayAfter"),
          ) as PrayerTargets["fridayAfter"],
        },
      );
      setSuccess(
        `حُفظت الإعدادات. تسري أهداف الركعات الجديدة من ${baghdadDate(new Date(`${effectiveDay}T12:00:00Z`)).gregorian}.`,
      );
    } catch (error) {
      setMessage(
        error instanceof PrayerInputError
          ? error.message
          : "تعذّر حفظ إعدادات الصلاة.",
      );
    } finally {
      setSaving(false);
    }
  }

  const targetFields = [
    { key: "duha", label: "ركعات الضحى", options: duhaTargets },
    { key: "witr", label: "ركعات الوتر", options: witrTargets },
    {
      key: "fridayBefore",
      label: "ركعات النافلة قبل الجمعة",
      options: fridayTargets,
    },
    {
      key: "fridayAfter",
      label: "ركعات السنة بعد الجمعة",
      options: fridayTargets,
    },
  ] as const;

  return (
    <form className="prayer-form" onSubmit={(event) => void submit(event)}>
      <fieldset>
        <legend>تعديل المواقيت بالدقائق</legend>
        <div className="prayer-fields">
          {events.map((event) => (
            <label key={event}>
              {eventLabels[event]}
              <input
                name={event}
                type="number"
                min={-60}
                max={60}
                step={1}
                defaultValue={settings.adjustments[event]}
                required
              />
            </label>
          ))}
        </div>
      </fieldset>
      <label>
        وقت صلاة الجمعة
        <input
          name="fridayTime"
          type="time"
          defaultValue={clockValue(settings.fridayMinute)}
          aria-describedby="friday-help"
        />
      </label>
      <p id="friday-help" className="text-muted">
        اتركه فارغًا لاستخدام وقت الظهر عندما تختار صلاة الجمعة في السجل.
      </p>
      <label>
        قاعدة ٢٩ شباط
        <select name="leapFallback" defaultValue={settings.leapFallback ?? ""}>
          <option value="">عدم عرض مواقيت ٢٩ شباط</option>
          <option value="02-28">استخدام مواقيت ٢٨ شباط</option>
          <option value="03-01">استخدام مواقيت ١ آذار</option>
        </select>
      </label>
      <p className="text-muted">
        خانة ٢٩ شباط في جدول ٢٠٢١ مكرّرة من ٢٨ شباط. اختر أيّ يوم مرجعي تريد
        استخدامه.
      </p>
      <fieldset>
        <legend>هوامش وقت الضحى بالدقائق</legend>
        <div className="prayer-fields">
          <label>
            بعد الشروق
            <input
              name="duhaAfterSunrise"
              type="number"
              min={15}
              max={180}
              defaultValue={settings.duhaAfterSunrise}
              required
            />
          </label>
          <label>
            قبل الظهر
            <input
              name="duhaBeforeDhuhr"
              type="number"
              min={10}
              max={180}
              defaultValue={settings.duhaBeforeDhuhr}
              required
            />
          </label>
        </div>
      </fieldset>
      <fieldset>
        <legend>أهداف الركعات الشخصية</legend>
        <div className="prayer-fields">
          {targetFields.map(({ key, label, options }) => (
            <label key={key}>
              {label}
              <select name={key} defaultValue={targets[key]}>
                {options.map((value) => (
                  <option key={value} value={value}>
                    {value === 0 ? "دون هدف" : value.toLocaleString("ar-IQ")}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      </fieldset>
      {message && <p role="alert">{message}</p>}
      {success && <p role="status">{success}</p>}
      <button type="submit" className="primary-button" disabled={saving}>
        حفظ إعدادات الصلاة
      </button>
    </form>
  );
}

export function PrayerSettings() {
  return (
    <div className="surface settings-card">
      <h2>الصلاة</h2>
      <Sheet
        title="إعدادات الصلاة"
        description="تُطبّق تعديلات الوقت فورًا، وتسري أهداف الركعات الجديدة من اليوم التالي."
        trigger={
          <button type="button" className="activity-link">
            <Clock3 size={19} aria-hidden />
            <span>المواقيت والأهداف</span>
            <ChevronLeft size={18} aria-hidden />
          </button>
        }
      >
        <PrayerSettingsForm />
      </Sheet>
      <div className="settings-detail">
        <span>المصدر: الرمادي ٢٠٢١ · توقيت بغداد</span>
      </div>
    </div>
  );
}
