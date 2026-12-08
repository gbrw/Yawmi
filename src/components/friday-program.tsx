import { useState } from "react";
import { ArrowRight, BookOpen, CalendarDays } from "lucide-react";
import {
  arabicNumber,
  baghdadDate,
  clockLabel,
  isFriday,
  isCivilDay,
} from "../domain/dates";
import { fridaySchedule } from "../domain/devotion-schedule";
import { devotion } from "../domain/storage";
import { useLiveValue } from "./devotion-data";
import { useClock } from "./use-prayer-day";

const loadFriday = async (day: string) => {
  const [history, current] = await Promise.all([
    devotion.fridayHistory(day),
    devotion.overview(day),
  ]);
  return { history, ...current };
};
const loadHistoricalFriday = async (day: string) =>
  day ? ((await devotion.fridayHistory(day))[0] ?? null) : null;
const dateText = (day: string) =>
  baghdadDate(new Date(`${day}T12:00:00Z`)).gregorian;

export function FridayProgram({
  initialDay,
}: {
  initialDay?: string | undefined;
}) {
  const now = useClock(15_000);
  const day = baghdadDate(new Date(now)).key;
  const data = useLiveValue(day, loadFriday);
  const [selectedDay, setSelected] = useState(
    initialDay &&
      isCivilDay(initialDay) &&
      isFriday(initialDay) &&
      initialDay <= day
      ? initialDay
      : "",
  );
  const [message, setMessage] = useState("");
  const [dateMessage, setDateMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const historical = useLiveValue(selectedDay, loadHistoricalFriday);
  const state = selectedDay
    ? historical === "failed"
      ? undefined
      : (historical ?? undefined)
    : data && data !== "failed"
      ? data.history[0]
      : undefined;
  const schedule =
    state && data && data !== "failed"
      ? fridaySchedule(state.day, data.prayer, data.preferences)
      : undefined;

  async function mark(activity: "kahfAt" | "supplicationAt", enabled: boolean) {
    if (!state) return;
    setBusy(true);
    setMessage("");
    try {
      await devotion.markFriday(state.day, activity, enabled);
    } catch {
      setMessage("تعذّر حفظ سجل الجمعة. حاول مرة أخرى.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="surface devotional-card">
      <a className="text-link" href="#worship">
        <ArrowRight size={17} aria-hidden /> العبادات
      </a>
      <div className="devotional-heading">
        <h2>برنامج الجمعة</h2>
        {isFriday(day) && (
          <span className="inline-confirmation">
            <CalendarDays size={17} aria-hidden /> اليوم الجمعة
          </span>
        )}
      </div>
      <label className="date-field">
        تاريخ الجمعة
        <input
          type="date"
          value={
            selectedDay ||
            (data && data !== "failed" ? data.history[0]?.day : "") ||
            ""
          }
          max={day}
          onChange={(event) => {
            const value = event.target.value;
            if (!isCivilDay(value) || !isFriday(value) || value > day) {
              setDateMessage("اختر تاريخ جمعة من اليوم أو من أيام مضت.");
              return;
            }
            setSelected(value);
            setDateMessage("");
            setMessage("");
          }}
        />
      </label>
      {dateMessage && <p role="alert">{dateMessage}</p>}
      {data === "failed" || historical === "failed" ? (
        <p role="alert">تعذّر فتح سجل الجمعة.</p>
      ) : !data || !schedule || !state ? (
        <p role="status">جارٍ فتح سجل الجمعة…</p>
      ) : (
        <>
          <p className="text-muted">
            في آخر ٨ جمعات حتى اليوم، سُجّلت قراءة الكهف في{" "}
            {arabicNumber.format(
              data.history.filter(
                (entry) => entry.kahfAt !== null || entry.kahfFromReading,
              ).length,
            )}
            ، والدعاء في{" "}
            {arabicNumber.format(
              data.history.filter((entry) => entry.supplicationAt !== null)
                .length,
            )}
            .
          </p>
          <div className="friday-activities">
            <div>
              <h3>قراءة سورة الكهف</h3>
              <p className="text-muted">
                {state.kahfAt !== null || state.kahfFromReading
                  ? "قراءة مسجّلة"
                  : "لا توجد قراءة مسجّلة"}
              </p>
              <a className="text-link" href="#worship/quran/kahf">
                <BookOpen size={17} aria-hidden /> افتح سورة الكهف
              </a>
              {state.kahfFromReading && (
                <p className="text-muted">
                  اكتملت قراءة السورة في سجل المصحف لهذا اليوم.
                </p>
              )}
              {!state.kahfFromReading && (
                <button
                  className="secondary-button"
                  disabled={busy}
                  onClick={() => void mark("kahfAt", state.kahfAt === null)}
                >
                  {state.kahfAt === null
                    ? "سجّل أنني قرأت الكهف"
                    : "إلغاء تسجيل قراءة الكهف"}
                </button>
              )}
            </div>
            <div>
              <h3>الدعاء من العصر إلى المغرب</h3>
              <p className="text-muted">
                {schedule.asr !== undefined && schedule.maghrib !== undefined
                  ? `${clockLabel(schedule.asr)} – ${clockLabel(schedule.maghrib)}`
                  : "المواقيت غير متاحة لهذا اليوم."}
              </p>
              <p>هذا وقت للتذكير بالدعاء. يمكنك الدعاء في أي جزء منه.</p>
              {state.supplicationAt !== null && (
                <p className="inline-confirmation">الدعاء مسجّل</p>
              )}
              <button
                className="secondary-button"
                disabled={busy}
                onClick={() =>
                  void mark("supplicationAt", state.supplicationAt === null)
                }
              >
                {state.supplicationAt === null
                  ? "تسجيل الدعاء"
                  : "إلغاء تسجيل الدعاء"}
              </button>
            </div>
          </div>
          {message && <p role="alert">{message}</p>}
          <details className="devotional-details" open>
            <summary>مواعيد التذكير</summary>
            <p className="text-muted">
              تُعرض المواعيد هنا. إرسال الإشعارات متاح عند اكتمال مرحلة
              الإشعارات.
            </p>
            <ul className="reminder-list">
              {schedule.reminders.map(({ title, at, enabled }) => (
                <li key={title}>
                  <span>{title}</span>
                  <strong>
                    {!enabled
                      ? "متوقّف"
                      : at === null
                        ? "الوقت غير متاح ضمن النافذة"
                        : clockLabel(at)}
                  </strong>
                </li>
              ))}
            </ul>
            <a className="text-link" href="#settings">
              ضبط مواعيد التذكير
            </a>
          </details>
          <details className="devotional-details">
            <summary>سجل الجمعات</summary>
            <ul className="reminder-list">
              {data.history.map((entry) => (
                <li key={entry.day}>
                  <button
                    className="text-link"
                    onClick={() => {
                      setSelected(entry.day);
                      setDateMessage("");
                      setMessage("");
                    }}
                  >
                    <time dateTime={entry.day}>{dateText(entry.day)}</time>
                  </button>
                  <span>
                    الكهف:{" "}
                    {entry.kahfAt !== null || entry.kahfFromReading
                      ? "مسجّلة"
                      : "غير مسجّلة"}{" "}
                    · الدعاء:{" "}
                    {entry.supplicationAt !== null ? "مسجّل" : "غير مسجّل"}
                  </span>
                </li>
              ))}
            </ul>
          </details>
        </>
      )}
    </section>
  );
}
