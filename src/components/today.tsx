import { MoonStar, Sunrise } from "lucide-react";
import { addDays, baghdadDate, clockLabel } from "../domain/dates";
import {
  eventLabels,
  events,
  nextPrayer,
  prayerTimes,
} from "../domain/prayer-times";
import { DayTimeline } from "./day-timeline";
import { useLiveValue } from "./devotion-data";
import { adjustedHijri } from "../domain/activities";
import { activities } from "../domain/storage";
import { useClock, usePrayerDay } from "./use-prayer-day";

function remainingTime(milliseconds: number) {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000));
  return [
    Math.floor(seconds / 3600),
    Math.floor(seconds / 60) % 60,
    seconds % 60,
  ]
    .map((value) =>
      value.toLocaleString("ar-IQ-u-nu-arab", {
        minimumIntegerDigits: 2,
        useGrouping: false,
      }),
    )
    .join(":");
}

function Countdown({ at }: { at: number }) {
  const now = useClock(1000);
  return (
    <bdi className="countdown" role="timer" aria-label="الوقت المتبقي">
      {remainingTime(at - now)}
    </bdi>
  );
}

const loadPlanner = () => activities.settings();

export function Today() {
  const now = useClock(15_000);
  const date = baghdadDate(new Date(now));
  const data = usePrayerDay(date.key);
  const planner = useLiveValue("planner", loadPlanner);
  const hijri =
    planner && planner !== "failed"
      ? adjustedHijri(date.key, planner.hijriAdjustment).label
      : date.hijri;
  const ready = data && data !== "failed" ? data : undefined;
  const times = ready && prayerTimes(date.key, ready.settings, ready.friday);
  const next = ready && nextPrayer(now, date.key, ready.settings, ready.friday);
  const previousDay = addDays(date.key, -1);
  const previousHasTimes =
    ready && prayerTimes(previousDay, ready.settings, "dhuhr");
  const showOvernight = previousHasTimes && times && now < times.fajr;

  return (
    <>
      <section className="day-header" aria-labelledby="page-title">
        <div>
          <h1 id="page-title">{date.weekday}</h1>
          <div className="date-line">
            <time dateTime={date.key}>{date.gregorian}</time>
            <span className="date-dot" aria-hidden />
            <span>{hijri}</span>
          </div>
        </div>
      </section>
      <section className="hero" aria-labelledby="prayer-heading">
        <div className="hero-art" aria-hidden>
          <MoonStar size={116} strokeWidth={0.65} />
        </div>
        <div className="hero-content">
          <p className="hero-label">
            <Sunrise size={17} aria-hidden />{" "}
            {next ? "الصلاة القادمة" : "مواقيت الصلاة"}
          </p>
          <h2 id="prayer-heading">{next?.name ?? "جدول الرمادي"}</h2>
          {next ? (
            <div className="next-prayer">
              <Countdown key={next.at} at={next.at} />
              <span className="next-time">عند {clockLabel(next.at)}</span>
            </div>
          ) : (
            <p>
              {data === "failed"
                ? "تعذّر فتح إعدادات المواقيت."
                : ready
                  ? "لا تتوفر المواقيت المطلوبة ليوم ٢٩ شباط. اختر القاعدة من الإعدادات."
                  : "جارٍ فتح المواقيت…"}
            </p>
          )}
        </div>
      </section>
      {times && (
        <section aria-label="مواقيت الصلاة اليوم" className="surface timetable">
          <h2 className="timetable-title">مواقيت اليوم</h2>
          <div className="timetable-grid">
            {events.map((event) => {
              const at = event === "dhuhr" ? times.midday : times[event];
              return (
                <div
                  key={event}
                  className="timetable-entry"
                  aria-current={at === next?.at ? "time" : undefined}
                >
                  <span>
                    {event === "dhuhr" && times.jumuah
                      ? "الجمعة"
                      : eventLabels[event]}
                  </span>
                  <time dateTime={new Date(at).toISOString()}>
                    {clockLabel(at)}
                  </time>
                </div>
              );
            })}
          </div>
        </section>
      )}
      {showOvernight && (
        <a
          className="text-link overnight-link"
          href={`#worship/${previousDay}`}
        >
          تسجيل وتر الليلة الماضية
        </a>
      )}
      <DayTimeline
        day={date.key}
        now={now}
        prayerItems={ready?.items ?? []}
        prayerRecords={ready?.records ?? []}
      />
    </>
  );
}
