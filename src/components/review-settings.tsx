import { useState, type FormEvent } from "react";
import { CalendarDays, ChevronLeft } from "lucide-react";
import { type Difficulty, type GrowthSettings } from "../domain/consistency";
import { parseClock } from "../domain/dates";
import { ReviewError } from "../domain/review-repository";
import { reviews } from "../domain/storage";
import { useReviewSnapshot } from "./review-data";
import { Sheet } from "./sheet";
import { useClock } from "./use-prayer-day";

const week = [
  "الأحد",
  "الاثنين",
  "الثلاثاء",
  "الأربعاء",
  "الخميس",
  "الجمعة",
  "السبت",
];
const clock = (minute: number) =>
  `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;

function ReviewSettingsForm() {
  const snapshot = useReviewSnapshot(useClock(30_000));
  const [message, setMessage] = useState<{ error: boolean; text: string }>();
  const [saving, setSaving] = useState(false);
  if (!snapshot) return <p role="status">جارٍ فتح إعدادات المراجعة…</p>;
  if (snapshot === "failed") return <p role="alert">تعذّر فتح الإعدادات.</p>;
  const { settings, profiles, series } = snapshot;
  const options = new Map([
    ["prayer:duha", "الضحى"],
    ["prayer:witr", "الوتر"],
    ["quran", "ورد القرآن"],
  ]);
  for (const item of series) {
    if (
      item.activity &&
      item.activity.kind !== "task" &&
      item.activity.lifecycle !== "archived"
    )
      options.set(item.id, item.title);
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    const data = new FormData(event.currentTarget as HTMLFormElement);
    setSaving(true);
    setMessage(undefined);
    try {
      await reviews.saveSettings({
        id: "growth",
        eligibleDays: Number(data.get("days")),
        percent: Number(data.get("percent")),
        cooldownDays: Number(data.get("cooldown")),
        maxCommitments: Number(data.get("limit")),
        capacity: data.get("capacity") as GrowthSettings["capacity"],
        motivation: data.has("motivation"),
        charityGrowth: data.has("charity"),
        reviewDay: Number(data.get("reviewDay")),
        reviewMinute: parseClock(String(data.get("reviewTime"))),
      });
      setMessage({ error: false, text: "حُفظت إعدادات المراجعة." });
    } catch (error) {
      setMessage({
        error: true,
        text:
          error instanceof ReviewError ? error.message : "تعذّر حفظ الإعدادات.",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <form className="prayer-form" onSubmit={(event) => void save(event)}>
        <fieldset>
          <legend>التوصيات والاستمرارية</legend>
          <div className="prayer-fields">
            <label>
              عدد الأيام المجدولة قبل اقتراح الزيادة
              <input
                name="days"
                type="number"
                min={7}
                max={60}
                defaultValue={settings.eligibleDays}
                required
              />
            </label>
            <label>
              نسبة الاكتمال المطلوبة (%)
              <input
                name="percent"
                type="number"
                min={70}
                max={100}
                defaultValue={settings.percent}
                required
              />
            </label>
            <label>
              الفاصل بين التغييرات بالأيام
              <input
                name="cooldown"
                type="number"
                min={7}
                max={90}
                defaultValue={settings.cooldownDays}
                required
              />
            </label>
            <label>
              عدد الالتزامات الذي يناسبني
              <input
                name="limit"
                type="number"
                min={1}
                max={30}
                defaultValue={settings.maxCommitments}
                required
              />
            </label>
          </div>
          <label>
            الوقت المتاح للأهداف الاختيارية
            <select name="capacity" defaultValue={settings.capacity}>
              <option value="limited">محدود حاليًا</option>
              <option value="usual">كالمعتاد</option>
              <option value="open">لديّ متّسع</option>
            </select>
          </label>
          <label className="checkbox-row">
            <input
              name="motivation"
              type="checkbox"
              defaultChecked={settings.motivation}
            />{" "}
            عرض رسائل التشجيع في يومي
          </label>
          <label className="checkbox-row">
            <input
              name="charity"
              type="checkbox"
              defaultChecked={settings.charityGrowth}
            />{" "}
            اقترح تكرار الصدقة إذا سمحت استطاعتي
          </label>
        </fieldset>
        <fieldset>
          <legend>موعد المراجعة الأسبوعية</legend>
          <div className="prayer-fields">
            <label>
              يوم المراجعة
              <select name="reviewDay" defaultValue={settings.reviewDay}>
                {week.map((day, i) => (
                  <option key={day} value={i}>
                    {day}
                  </option>
                ))}
              </select>
            </label>
            <label>
              وقت المراجعة
              <input
                name="reviewTime"
                type="time"
                defaultValue={clock(settings.reviewMinute)}
                required
              />
            </label>
          </div>
        </fieldset>
        {message && (
          <p role={message.error ? "alert" : "status"}>{message.text}</p>
        )}
        <button className="primary-button" type="submit" disabled={saving}>
          حفظ إعدادات المراجعة
        </button>
      </form>
      <details className="devotional-details">
        <summary>صعوبة الأهداف الاختيارية</summary>
        <div className="prayer-form">
          {[...options].map(([id, title]) => (
            <label key={id}>
              {title}
              <select
                value={
                  profiles.find((item) => item.id === id)?.difficulty ?? ""
                }
                onChange={(event) => {
                  const value = event.target.value;
                  void reviews
                    .difficulty(id, value ? (value as Difficulty) : null)
                    .then(
                      () =>
                        setMessage({
                          error: false,
                          text: "حُفظ اختيار الصعوبة.",
                        }),
                      () =>
                        setMessage({
                          error: true,
                          text: "تعذّر حفظ درجة الصعوبة.",
                        }),
                    );
                }}
              >
                <option value="">غير محدّدة</option>
                <option value="easy">سهلة</option>
                <option value="manageable">مناسبة</option>
                <option value="difficult">صعبة حاليًا</option>
              </select>
            </label>
          ))}
        </div>
      </details>
    </>
  );
}

export function ReviewSettings() {
  return (
    <div className="surface settings-card">
      <h2>المراجعة والاستمرارية</h2>
      <Sheet
        title="إعدادات المراجعة"
        description="اضبط موعد المراجعة والوقت المتاح للأهداف الاختيارية."
        trigger={
          <button className="activity-link" type="button">
            <CalendarDays size={18} aria-hidden />
            <span>التوصيات وموعد المراجعة</span>
            <ChevronLeft size={18} aria-hidden />
          </button>
        }
      >
        <ReviewSettingsForm />
      </Sheet>
    </div>
  );
}
