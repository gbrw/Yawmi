import { useEffect, useState, type FormEvent } from "react";
import { BookOpen, ChevronLeft } from "lucide-react";
import { addDays, baghdadDate, parseClock } from "../domain/dates";
import type { DevotionPreferences } from "../domain/devotion-schedule";
import {
  goalLimits,
  readingUnits,
  type ReadingGoal,
  type ReadingUnit,
} from "../domain/quran";
import { devotion } from "../domain/storage";
import { Sheet } from "./sheet";

const inputTimeValue = (minute: number) =>
  `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;

function DevotionSettingsForm() {
  const [data, setData] = useState<{
    preferences: DevotionPreferences;
    goal: ReadingGoal;
  }>();
  const [unit, setUnit] = useState<ReadingUnit>("verses");
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ error: boolean; message: string }>();

  useEffect(() => {
    let active = true;
    const next = addDays(baghdadDate(new Date()).key, 1);
    void Promise.all([devotion.preferences(), devotion.readingGoal(next)]).then(
      ([preferences, goal]) => {
        if (active) {
          setUnit(goal.unit);
          setData({ preferences, goal });
        }
      },
      () => {
        if (active)
          setStatus({
            error: true,
            message: "تعذّر فتح إعدادات الأذكار والورد.",
          });
      },
    );
    return () => {
      active = false;
    };
  }, []);

  if (!data)
    return (
      <p role={status?.error ? "alert" : "status"}>
        {status?.message ?? "جارٍ فتح الإعدادات…"}
      </p>
    );
  const { preferences, goal } = data;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    setSaving(true);
    setStatus(undefined);
    try {
      await devotion.saveWorshipSetup(
        {
          id: "devotion",
          azkarTextSize: values.get(
            "size",
          ) as DevotionPreferences["azkarTextSize"],
          azkarHaptics: values.has("haptics"),
          bedtimeMinute: parseClock(String(values.get("bedtime"))),
          fridayMorning: parseClock(String(values.get("morning"))),
          fridayOffsets: [
            Number(values.get("early")),
            Number(values.get("late")),
          ],
          fridayEnabled: ["kahf", "asr", "beforeEarly", "beforeLate"].map(
            (key) => values.has(key),
          ) as DevotionPreferences["fridayEnabled"],
        },
        { unit, target: Number(values.get("target")) },
      );
      setStatus({
        error: false,
        message: "حُفظت الإعدادات. يسري هدف القراءة الجديد من يوم بغداد التالي.",
      });
    } catch {
      setStatus({
        error: true,
        message:
          "تعذّر الحفظ. تأكد أن وقت الكهف صباحًا وأن التذكير الأول يسبق الثاني.",
      });
    } finally {
      setSaving(false);
    }
  }

  const flags = [
    ["kahf", "قراءة الكهف صباحًا"],
    ["asr", "الدعاء عند العصر"],
    ["beforeEarly", "التذكير الأول قبل المغرب"],
    ["beforeLate", "التذكير الثاني قبل المغرب"],
  ] as const;

  return (
    <form className="prayer-form" onSubmit={(event) => void save(event)}>
      <fieldset>
        <legend>الأذكار</legend>
        <label>
          خط الأذكار
          <select name="size" defaultValue={preferences.azkarTextSize}>
            <option value="standard">عادي</option>
            <option value="large">كبير</option>
            <option value="extra">كبير جدًا</option>
          </select>
        </label>
        <label>
          موعد الذهاب للنوم
          <input
            name="bedtime"
            type="time"
            required
            defaultValue={inputTimeValue(preferences.bedtimeMinute)}
          />
        </label>
        <label className="checkbox-row">
          <input
            type="checkbox"
            name="haptics"
            defaultChecked={preferences.azkarHaptics}
          />{" "}
          اهتزاز عند العدّ إذا كان الجهاز يدعمه
        </label>
      </fieldset>
      <fieldset>
        <legend>هدف قراءة القرآن</legend>
        <div className="prayer-fields">
          <label>
            وحدة الهدف
            <select
              value={unit}
              onChange={(event) => setUnit(event.target.value as ReadingUnit)}
            >
              {Object.entries(readingUnits).map(([key, name]) => (
                <option key={key} value={key}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label>
            الهدف الشخصي
            <input
              name="target"
              type="number"
              min={1}
              max={goalLimits[unit]}
              step={1}
              required
              defaultValue={goal.target}
            />
          </label>
        </div>
        <p className="text-muted">
          تُحسب الصفحات التي اكتمل تسجيل كل آياتها في اليوم نفسه. تُسجَّل دقائق
          القراءة يدويًا.
        </p>
      </fieldset>
      <fieldset>
        <legend>مواعيد التذكير يوم الجمعة</legend>
        <label>
          وقت تذكير الكهف صباحًا
          <input
            name="morning"
            type="time"
            required
            max="11:59"
            defaultValue={inputTimeValue(preferences.fridayMorning)}
          />
        </label>
        <div className="prayer-fields">
          <label>
            التذكير الأول قبل المغرب بالدقائق
            <input
              name="early"
              type="number"
              required
              min={1}
              max={120}
              step={1}
              defaultValue={preferences.fridayOffsets[0]}
            />
          </label>
          <label>
            التذكير الثاني قبل المغرب بالدقائق
            <input
              name="late"
              type="number"
              required
              min={1}
              max={120}
              step={1}
              defaultValue={preferences.fridayOffsets[1]}
            />
          </label>
        </div>
        {flags.map(([key, name], i) => (
          <label className="checkbox-row" key={key}>
            <input
              type="checkbox"
              name={key}
              defaultChecked={preferences.fridayEnabled[i]}
            />{" "}
            {name}
          </label>
        ))}
      </fieldset>
      {status && (
        <p role={status.error ? "alert" : "status"}>{status.message}</p>
      )}
      <button type="submit" className="primary-button" disabled={saving}>
        حفظ إعدادات الأذكار والورد
      </button>
    </form>
  );
}

export function DevotionSettings() {
  return (
    <div className="surface settings-card">
      <h2>الأذكار والورد</h2>
      <Sheet
        title="إعدادات الأذكار والورد"
        description="اضبط العرض والهدف اليومي ومواعيد برنامج الجمعة."
        trigger={
          <button className="activity-link" type="button">
            <BookOpen size={19} aria-hidden />
            <span>الورد ومواعيد الجمعة</span>
            <ChevronLeft size={18} aria-hidden />
          </button>
        }
      >
        <DevotionSettingsForm />
      </Sheet>
    </div>
  );
}
