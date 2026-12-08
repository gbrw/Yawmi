import { useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import {
  analyze,
  groups,
  type ReviewGroup,
  type Series,
} from "../domain/consistency";
import { arabicNumber, isCivilDay, timeZone } from "../domain/dates";
import { defaultPrayerTargets } from "../domain/prayer-times";
import { defaultReadingGoal, readingUnits } from "../domain/quran";
import {
  calendarPeriods,
  periodBounds,
  reportPeriods,
  stepPeriod,
  summarize,
  trendPeriods,
  type DomainFilter,
  type ReportPeriod,
} from "../domain/reports";
import { reviews } from "../domain/storage";
import { useLiveValue } from "./devotion-data";
import { HistoricalDay } from "./historical-day";
import { reviewDate } from "./review-data";
import { useClock } from "./use-prayer-day";

const load = () => reviews.report();
const number = (value: number) => arabicNumber.format(value);
const month = new Intl.DateTimeFormat("ar-IQ-u-ca-gregory", {
  timeZone,
  month: "short",
});
type Data = Awaited<ReturnType<typeof reviews.report>>;

type Summary = ReturnType<typeof summarize>;

function exclusions(value: Summary) {
  const { paused, exempt, notApplicable } = value.excluded;
  return [
    paused ? `${number(paused)} متوقّف` : "",
    exempt ? `${number(exempt)} معفى` : "",
    notApplicable ? `${number(notApplicable)} غير منطبق` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

function completionLabel(value: Summary) {
  return value.eligible > 0
    ? `${number(value.completed)} من ${number(value.eligible)} مكتمل`
    : exclusions(value) || "خارج السجل أو غير مجدول";
}

function StatusBreakdown({ value }: { value: Summary }) {
  const rows = [
    ["مكتمل", value.completed],
    ["جزئي", value.partial],
    ["فات", value.missed],
    ["مؤجّل أو أُعيدت جدولته", value.postponed],
    ["غير مسجّل", value.unrecorded],
    ["متوقّف", value.excluded.paused],
    ["معفى", value.excluded.exempt],
    ["غير منطبق", value.excluded.notApplicable],
  ] as const;
  return (
    <dl className="report-status-breakdown">
      {rows.map(([label, amount]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{number(amount)}</dd>
        </div>
      ))}
    </dl>
  );
}

function Goals({
  data,
  series,
  start,
  last,
}: {
  data: Data;
  series: Series;
  start: string;
  last: string;
}) {
  const versions = data.targetVersions;
  let changes: { day: string | null; label: string }[] = [];
  if (series.id === "quran") {
    const { unit, target } = defaultReadingGoal;
    changes = [
      { day: null, label: `${number(target)} · ${readingUnits[unit]}` },
      ...versions.quranGoals.map((item) => ({
        day: item.effectiveDay,
        label: `${number(item.target)} · ${readingUnits[item.unit]}`,
      })),
    ];
  } else if (series.id === "prayer:duha" || series.id === "prayer:witr") {
    const field = series.id === "prayer:duha" ? "duha" : "witr";
    changes = [
      { day: null, label: `${number(defaultPrayerTargets[field])} ركعات` },
      ...versions.prayerTargets.map((item) => ({
        day: item.effectiveDay,
        label: `${number(item[field])} ركعات`,
      })),
    ];
  } else if (series.activity) {
    changes = versions.activityVersions
      .filter((item) => item.id === series.id)
      .map((item) => ({
        day: item.effectiveDay,
        label: `${number(item.target)} ${item.unit}${item.recurrence.type === "interval" ? ` · كل ${number(item.recurrence.interval)} أيام` : ""}`,
      }));
  }
  changes = changes.filter(
    (item, i) => i === 0 || item.label !== changes[i - 1]?.label,
  );
  const baseline = changes.findLast((item) => !item.day || item.day < start);
  const shown = [
    ...(baseline ? [baseline] : []),
    ...changes.filter(
      (item) => item.day && item.day >= start && item.day <= last,
    ),
  ];
  if (!shown.length) return null;
  return (
    <details className="devotional-details">
      <summary>تطوّر الهدف</summary>
      <ul className="review-note-list">
        {shown.map((item) => (
          <li key={item.day ?? "default"}>
            {item.day ? reviewDate(item.day) : "الهدف الافتراضي"} · {item.label}
          </li>
        ))}
      </ul>
    </details>
  );
}

function ActivitySummary({
  data,
  items,
  start,
  last,
  through,
}: {
  data: Data;
  items: Series[];
  start: string;
  last: string;
  through: string;
}) {
  return (
    <section className="surface devotional-card review-card">
      <h2>الهدف والاستمرارية حسب النشاط</h2>
      {items.length ? (
        <ul className="definition-list">
          {items.map((item) => {
            const amount = summarize([item], start, through);
            const stats = analyze({
              ...item,
              days: item.days.filter(
                (entry) => entry.day < data.today && entry.day <= through,
              ),
            });
            const badges = data.milestones
              .filter(
                (entry) =>
                  entry.series === item.id &&
                  entry.day >= start &&
                  entry.day <= through,
              )
              .sort((a, b) => a.length - b.length);
            const latest = item.days.findLast(
              (entry) =>
                entry.day >= start &&
                entry.day <= through &&
                entry.actual !== undefined &&
                entry.target !== undefined,
            );
            return (
              <li className="report-activity-summary" key={item.id}>
                <h3>{item.title}</h3>
                <p>
                  {completionLabel(amount)} · السلسلة الحالية حتى الفترة{" "}
                  {number(stats.current)} · الأطول {number(stats.longest)} ·
                  مجموع الأيام المكتملة {number(stats.lifetime.completed)}
                </p>
                {latest?.actual !== undefined && (
                  <p className="text-muted">
                    آخر قياس في الفترة {number(latest.actual)} من{" "}
                    {number(latest.target ?? 0)} {latest.unit}
                  </p>
                )}
                {amount.achievement !== null && (
                  <p className="text-muted">
                    متوسط الكمية المسجّلة قياسًا بأهدافها الأصلية{" "}
                    {number(Math.round(amount.achievement * 100))}٪.
                  </p>
                )}
                <Goals data={data} series={item} start={start} last={last} />
                {badges.length > 0 && (
                  <p className="inline-confirmation">
                    المحطات في الفترة:{" "}
                    {badges
                      .map((badge) => `${number(badge.length)} يومًا`)
                      .join(" · ")}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-muted">تظهر تفاصيل النشاط عندما يتوفر له سجل.</p>
      )}
    </section>
  );
}

function CalendarAndTrend({
  period,
  start,
  last,
  through,
  day,
  selectDay,
  items,
}: {
  period: ReportPeriod;
  start: string;
  last: string;
  through: string;
  day: string;
  selectDay: (day: string) => void;
  items: Series[];
}) {
  return (
    <section className="surface devotional-card review-card">
      <h2>{period === "week" ? "شبكة الأسبوع" : "تقويم الاكتمال"}</h2>
      <ul className={`consistency-calendar period-calendar calendar-${period}`}>
        {calendarPeriods(period, start, last).map((block) => {
          const end = block.last > through ? through : block.last;
          const value = summarize(items, block.start, end);
          const rate = value.rate;
          const label =
            period === "year"
              ? month.format(new Date(`${block.start}T12:00:00Z`))
              : number(Number(block.start.slice(8)));
          return (
            <li key={block.start}>
              <button
                type="button"
                className="calendar-cell period-cell"
                aria-label={`${reviewDate(block.start)}، ${block.start > through ? "لم يحِن بعد" : completionLabel(value)}${value.unrecorded ? `، ${number(value.unrecorded)} غير مسجّل` : ""}`}
                aria-pressed={day >= block.start && day <= block.last}
                disabled={block.start > through}
                data-level={
                  rate === null
                    ? "empty"
                    : rate === 0
                      ? "none"
                      : rate < 0.75
                        ? "some"
                        : rate === 1
                          ? "all"
                          : "most"
                }
                onClick={() => selectDay(block.start)}
              >
                <span>{label}</span>
                <small>
                  {rate === null
                    ? exclusions(value)
                      ? "○"
                      : "—"
                    : `${number(Math.round(rate * 100))}٪`}
                </small>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="text-muted">
        كل خانة تعرض نسبة الاكتمال المسجّل في تاريخها. الرمز «—» يعني خارج السجل
        أو غير مجدول. الرمز «○» يعني خارج نسبة الاكتمال بسبب التوقف أو الإعفاء
        أو عدم الانطباق.
      </p>
      <h3>اتجاه الاكتمال المسجّل</h3>
      <ul className="report-trend">
        {trendPeriods(period, start, through).map((block) => {
          const value = summarize(items, block.start, block.last);
          const label =
            period === "year"
              ? month.format(new Date(`${block.start}T12:00:00Z`))
              : block.start === block.last
                ? reviewDate(block.start)
                : `${reviewDate(block.start)} – ${reviewDate(block.last)}`;
          return (
            <li key={block.start}>
              <div>
                <span>{label}</span>
                <small>{completionLabel(value)}</small>
              </div>
              {value.eligible > 0 && (
                <progress
                  aria-label={`اكتمال ${label}`}
                  value={value.completed}
                  max={value.eligible}
                />
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function PeriodReports({
  initialDay,
}: {
  initialDay?: string | undefined;
}) {
  const now = useClock(30_000);
  const data = useLiveValue(Math.floor(now / 900_000), load);
  const [period, setPeriod] = useState<ReportPeriod>(
    initialDay && isCivilDay(initialDay) ? "day" : "week",
  );
  const [selected, setSelected] = useState(
    initialDay && isCivilDay(initialDay) ? initialDay : "",
  );
  const [filter, setFilter] = useState<DomainFilter>("all");
  const [specific, setSpecific] = useState("");
  const [detail, setDetail] = useState("");
  if (!data) return <p role="status">جارٍ فتح التقارير والسجل…</p>;
  if (data === "failed") return <p role="alert">تعذّر فتح التقارير المحلية.</p>;

  const reference = selected && selected <= data.today ? selected : data.today;
  const here = detail && detail <= data.today ? detail : reference;
  const { start, last } = periodBounds(
    reference,
    period,
    data.settings.reviewDay,
  );
  const through = last < data.today ? last : data.today;
  const dataset = data.series.filter(
    (item) => filter === "all" || item.group === filter,
  );
  const choices = dataset.filter((item) => item.days.length || item.activity);
  const filtered = dataset.filter((item) => !specific || item.id === specific);
  const next = stepPeriod(reference, period, 1, data.settings.reviewDay);
  const setDate = (value: string) => {
    if (isCivilDay(value) && value <= data.today) {
      setSelected(value);
      setDetail("");
    }
  };
  return (
    <>
      <section
        className="surface devotional-card review-card"
        aria-label="فترات التقارير"
      >
        <div className="devotional-heading">
          <h2>التقارير والسجل التاريخي</h2>
          <CalendarDays size={21} aria-hidden />
        </div>
        <div className="devotional-actions">
          {Object.entries(reportPeriods).map(([key, label]) => (
            <button
              type="button"
              className="secondary-button"
              key={key}
              aria-pressed={period === key}
              onClick={() => {
                setPeriod(key as ReportPeriod);
                setDetail("");
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="review-range">
          <button
            type="button"
            className="icon-button"
            aria-label="الفترة السابقة"
            onClick={() =>
              setDate(
                stepPeriod(reference, period, -1, data.settings.reviewDay),
              )
            }
          >
            <ChevronRight size={19} aria-hidden />
          </button>
          <div>
            <p>
              {reviewDate(start)}
              {start !== last && ` – ${reviewDate(last)}`}
            </p>
            {last >= data.today && (
              <small className="text-muted">فترة جارية حتى اليوم</small>
            )}
          </div>
          <button
            type="button"
            className="icon-button"
            aria-label="الفترة التالية"
            disabled={next > data.today}
            onClick={() => setDate(next)}
          >
            <ChevronLeft size={19} aria-hidden />
          </button>
        </div>
        <div className="prayer-fields">
          <label className="date-field">
            التاريخ المرجعي
            <input
              type="date"
              value={reference}
              max={data.today}
              onChange={(event) => setDate(event.target.value)}
            />
          </label>
          <label className="date-field">
            التصنيف
            <select
              value={filter}
              onChange={(event) => {
                setFilter(event.target.value as DomainFilter);
                setSpecific("");
              }}
            >
              <option value="all">جميع التصنيفات</option>
              {Object.entries(groups).map(([key, label]) => (
                <option value={key} key={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
        {filter !== "all" && (
          <label className="date-field">
            النشاط
            <select
              value={specific}
              onChange={(event) => setSpecific(event.target.value)}
            >
              <option value="">كل أنشطة التصنيف</option>
              {choices.map((item) => (
                <option value={item.id} key={item.id}>
                  {item.title}
                  {item.activity ? ` · ${item.activity.category}` : ""}
                </option>
              ))}
            </select>
          </label>
        )}
        {filter === "all" ? (
          <div className="review-table-wrap">
            <table className="review-table">
              <caption>الاكتمال المسجّل حسب التصنيف</caption>
              <thead>
                <tr>
                  <th scope="col">التصنيف</th>
                  <th scope="col">مكتمل</th>
                  <th scope="col">غير مسجّل</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(groups).map(([key, label]) => {
                  const value = summarize(
                    dataset.filter((item) => item.group === key),
                    start,
                    through,
                  );
                  return (
                    <tr key={key}>
                      <th scope="row">
                        <button
                          type="button"
                          className="text-link"
                          onClick={() => setFilter(key as ReviewGroup)}
                        >
                          {label}
                        </button>
                      </th>
                      <td>{completionLabel(value)}</td>
                      <td>{number(value.unrecorded)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <StatusBreakdown value={summarize(filtered, start, through)} />
        )}
      </section>
      {filter !== "all" && (
        <>
          <CalendarAndTrend
            period={period}
            start={start}
            last={last}
            through={through}
            day={here}
            selectDay={setDetail}
            items={filtered}
          />
          <ActivitySummary
            data={data}
            items={filtered}
            start={start}
            last={last}
            through={through}
          />
        </>
      )}
      <label className="date-field report-day-field">
        اليوم المعروض في السجل
        <input
          type="date"
          value={here}
          max={data.today}
          onChange={(event) => {
            const value = event.target.value;
            if (isCivilDay(value) && value <= data.today) setDetail(value);
          }}
        />
      </label>
      <HistoricalDay day={here} filter={filter} specific={specific} />
    </>
  );
}
