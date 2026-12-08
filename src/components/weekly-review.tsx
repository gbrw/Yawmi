import { useState, type FormEvent } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import {
  analyze,
  comparison,
  evidenceNames,
  groups,
  reviewDue,
  reviewPeriod,
  type Counts,
  type EvidenceStatus,
  type Reflection,
  type ReviewGroup,
  type Series,
} from "../domain/consistency";
import { addDays, arabicNumber, clockLabel } from "../domain/dates";
import { ReviewError } from "../domain/review-repository";
import { reviews } from "../domain/storage";
import { RecommendationCard } from "./recommendation-card";
import { reviewDate, useReviewSnapshot } from "./review-data";
import { useClock } from "./use-prayer-day";

const num = (value: number) => arabicNumber.format(value);

function Ratio({ data }: { data: Counts }) {
  if (!data.eligible)
    return <span className="text-muted">لا أيام ضمن السجل</span>;
  return (
    <span>
      <b>
        {num(data.completed)} من {num(data.eligible)}
      </b>
      {data.unrecorded > 0 && (
        <small className="text-muted"> {num(data.unrecorded)} بلا تسجيل</small>
      )}
    </span>
  );
}

function ReflectionForm({
  week,
  previous,
}: {
  week: string;
  previous: Reflection | undefined;
}) {
  const [notes, setNotes] = useState(previous?.notes ?? "");
  const [message, setMessage] = useState<{ text: string; error: boolean }>();
  const [busy, setBusy] = useState(false);
  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage(undefined);
    try {
      await reviews.reflect(week, notes);
      setMessage({ error: false, text: "حُفظ تأمّل هذا الأسبوع على الجهاز." });
    } catch (error) {
      setMessage({
        error: true,
        text: error instanceof ReviewError ? error.message : "تعذّر حفظ التأمّل.",
      });
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="prayer-form" onSubmit={(event) => void save(event)}>
      <label>
        تأمّل الأسبوع
        <textarea
          rows={4}
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          maxLength={5000}
        />
      </label>
      {message && (
        <p role={message.error ? "alert" : "status"}>{message.text}</p>
      )}
      <button className="primary-button" type="submit" disabled={busy}>
        حفظ التأمّل
      </button>
    </form>
  );
}

const mark: Record<EvidenceStatus, string> = {
  completed: "✓",
  partial: "◐",
  missed: "×",
  postponed: "↶",
  unrecorded: "·",
  paused: "–",
  exempt: "○",
  notApplicable: "–",
};

function ConsistencyDetails({
  series,
  today,
  milestones,
}: {
  series: Series[];
  today: string;
  milestones: { id: string; series: string; length: number; day: string }[];
}) {
  const [selected, setSelected] = useState("");
  const list = series.filter((item) => item.days.length > 0);
  const item = list.find((item) => item.id === selected) ?? list[0];
  if (!item)
    return (
      <section className="surface devotional-card review-card">
        <h2>الاستمرارية</h2>
        <p className="text-muted">تظهر استمرارية كل نشاط عند توفر سجله.</p>
      </section>
    );
  const stats = analyze(item);
  const calendar = new Map(
    item.days.slice(-60).map((entry) => [entry.day, entry.status]),
  );
  const badges = milestones
    .filter((badge) => badge.series === item.id)
    .sort((a, b) => a.length - b.length);
  const lastMeasured = item.days.findLast(
    (entry) => entry.actual !== undefined && entry.target !== undefined,
  );
  return (
    <section className="surface devotional-card review-card">
      <h2>الاستمرارية</h2>
      <label className="date-field">
        اختر نشاطًا
        <select
          value={item.id}
          onChange={(event) => setSelected(event.target.value)}
        >
          {list.map((series) => (
            <option key={series.id} value={series.id}>
              {series.title} · {groups[series.group]}
            </option>
          ))}
        </select>
      </label>
      <dl className="consistency-streaks">
        <div>
          <dt>السلسلة الحالية</dt>
          <dd>{num(stats.current)}</dd>
        </div>
        <div>
          <dt>أطول سلسلة</dt>
          <dd>{num(stats.longest)}</dd>
        </div>
        <div>
          <dt>إجمالي الأيام المكتملة</dt>
          <dd>{num(stats.lifetime.completed)}</dd>
        </div>
      </dl>
      {stats.recovering && (
        <p className="inline-confirmation">سجّلت عودة بعد فترة انقطاع.</p>
      )}
      <div className="review-table-wrap">
        <table className="review-table">
          <caption>آخر الأيام المجدولة للنشاط</caption>
          <thead>
            <tr>
              <th scope="col">الفترة</th>
              <th scope="col">اكتمال مسجّل</th>
              <th scope="col">الفوات</th>
              <th scope="col">التأجيل</th>
            </tr>
          </thead>
          <tbody>
            {(
              [
                [7, stats.recent],
                [14, stats.middle],
                [30, stats.long],
              ] as const
            ).map(([size, summary]) => (
              <tr key={size}>
                <th scope="row">{num(size)} أيام</th>
                <td>
                  <Ratio data={summary} />
                  {summary.rate !== null && (
                    <small className="text-muted">
                      {num(Math.round(summary.rate * 100))}٪
                    </small>
                  )}
                </td>
                <td>{num(summary.missed)}</td>
                <td>{num(summary.postponed)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {lastMeasured && (
        <p className="text-muted">
          آخر كمية مسجّلة {num(lastMeasured.actual!)} من هدف كان مقداره{" "}
          {num(lastMeasured.target!)}.
        </p>
      )}
      {stats.trend !== null && (
        <p className="text-muted">
          تغيّر نسبة الاكتمال المسجّل عن فترة الأيام السبعة السابقة:{" "}
          {num(Math.round(stats.trend * 100))} نقطة مئوية.
        </p>
      )}
      <h3>تقويم آخر ٣٠ يومًا</h3>
      <ul className="consistency-calendar">
        {Array.from({ length: 30 }, (_, index) => {
          const day = addDays(today, index - 30);
          const status = calendar.get(day);
          const label = status
            ? evidenceNames[status]
            : "خارج السجل أو غير مجدول";
          return (
            <li
              key={day}
              aria-label={`${reviewDate(day)}، ${label}`}
              title={label}
              className={`calendar-cell calendar-${status ?? "off"}`}
            >
              <time dateTime={day}>{num(Number(day.slice(8)))}</time>
              <span aria-hidden>{status ? mark[status] : "—"}</span>
            </li>
          );
        })}
      </ul>
      <p className="text-muted calendar-key">
        ✓ مكتمل · ◐ جزئي · × فات · ↶ مؤجّل · · غير مسجّل · ○ معفى · — خارج السجل
        أو غير مجدول
      </p>
      <h3>المحطات الشخصية</h3>
      {badges.length ? (
        <ul className="review-note-list">
          {badges.map((badge) => (
            <li key={badge.id}>
              {num(badge.length)} أيام متتابعة مجدولة · {reviewDate(badge.day)}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted">
          تظهر أول محطة عند اكتمال ٧ أيام مجدولة متتابعة لهذا النشاط.
        </p>
      )}
    </section>
  );
}

export function WeeklyReview({ dueWeek = false }: { dueWeek?: boolean }) {
  const now = useClock(30_000);
  const snapshot = useReviewSnapshot(now);
  const [selected, setSelected] = useState("");
  if (!snapshot) return <p role="status">جارٍ حساب المراجعة من سجلات الجهاز…</p>;
  if (snapshot === "failed")
    return <p role="alert">تعذّر فتح سجلات المراجعة.</p>;
  const { today, settings, series, reflections } = snapshot;
  const due = reviewDue(today, settings, now);
  const period = reviewPeriod(
    today,
    selected || (dueWeek ? due.week : today),
    settings.reviewDay,
  );
  const comparisons = Object.keys(groups).map((key) => ({
    key: key as ReviewGroup,
    ...comparison(series, key as ReviewGroup, period),
  }));
  const attention = series
    .map((item) => ({
      item,
      issues: item.days.filter(
        (entry) =>
          entry.day >= period.start &&
          entry.day <= period.through &&
          ["missed", "postponed", "partial"].includes(entry.status),
      ).length,
    }))
    .filter((entry) => entry.issues > 0)
    .sort(
      (a, b) =>
        Number(b.item.group === "obligatory") -
          Number(a.item.group === "obligatory") || b.issues - a.issues,
    );
  const improved = comparisons
    .filter(
      ({ current, previous }) =>
        current.eligible > 0 &&
        previous.eligible > 0 &&
        current.completed > previous.completed,
    )
    .sort(
      (a, b) =>
        b.current.completed -
        b.previous.completed -
        (a.current.completed - a.previous.completed),
    )[0];

  return (
    <>
      <section className="surface devotional-card review-card">
        <div className="devotional-heading">
          <h2>المراجعة الأسبوعية</h2>
          <CalendarDays size={22} aria-hidden />
        </div>
        <div className="review-range">
          <button
            className="icon-button"
            type="button"
            aria-label="الأسبوع السابق"
            onClick={() => setSelected(addDays(period.start, -7))}
          >
            <ChevronRight size={19} aria-hidden />
          </button>
          <div>
            <b>
              {reviewDate(period.start)} – {reviewDate(period.last)}
            </b>
            <p className="text-muted">
              {period.complete
                ? "أسبوع منتهٍ"
                : `أسبوع جارٍ · ${num(period.elapsed)} من ٧ أيام انقضت`}
            </p>
          </div>
          <button
            className="icon-button"
            type="button"
            aria-label="الأسبوع التالي"
            disabled={addDays(period.start, 7) > today}
            onClick={() => setSelected(addDays(period.start, 7))}
          >
            <ChevronLeft size={19} aria-hidden />
          </button>
        </div>
        <p className="text-muted">
          موعد المراجعة القادم {reviewDate(due.reminderDay)} عند{" "}
          {clockLabel(due.reminderAt)} بتوقيت بغداد.
        </p>
        <div className="review-table-wrap">
          <table className="review-table">
            <caption>الاكتمال المسجّل في فترات متساوية من الأسبوعين</caption>
            <thead>
              <tr>
                <th scope="col">النشاط</th>
                <th scope="col">هذا الأسبوع</th>
                <th scope="col">الأسبوع السابق المؤهّل</th>
              </tr>
            </thead>
            <tbody>
              {comparisons.map(({ key, current, previous, previousStart }) => (
                <tr key={key}>
                  <th scope="row">{groups[key]}</th>
                  <td>
                    <Ratio data={current} />
                  </td>
                  <td>
                    <Ratio data={previous} />
                    {previousStart &&
                      previousStart !== period.previousStart && (
                        <small className="text-muted">
                          من {reviewDate(previousStart)}
                        </small>
                      )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {improved && (
          <p className="inline-confirmation">
            في {groups[improved.key]}، زادت التسجيلات المكتملة من{" "}
            {num(improved.previous.completed)} إلى{" "}
            {num(improved.current.completed)} في الفترتين المعروضتين.
          </p>
        )}
        <h3>أنشطة تستحق الانتباه</h3>
        {attention.length ? (
          <ul className="review-note-list">
            {attention.slice(0, 4).map(({ item, issues }) => (
              <li key={item.id}>
                {item.title} · {num(issues)} تسجيلات جزئية أو مؤجّلة أو فائتة
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted">
            لا يوجد فوات أو تأجيل أو أداء جزئي مسجّل في الفترة المعروضة.
          </p>
        )}
        <RecommendationCard proposal={snapshot.proposal} />
        {!snapshot.proposal &&
          !snapshot.decisionToday &&
          !!(attention.length || improved) && (
            <p className="text-muted">
              خطوة للأسبوع القادم: دوّن عاملًا واحدًا سهّل عليك الالتزام أو صعّبه في
              الفترة المعروضة.
            </p>
          )}
        <ReflectionForm
          key={period.start}
          week={period.start}
          previous={reflections.find((item) => item.week === period.start)}
        />
        {reflections.some((item) => item.week !== period.start) && (
          <details className="devotional-details">
            <summary>تأمّلات سابقة</summary>
            <ul className="review-note-list">
              {reflections
                .filter((item) => item.week !== period.start)
                .map((item) => (
                  <li key={item.week}>
                    <time dateTime={item.week}>{reviewDate(item.week)}</time>
                    <p className="reflection-note">
                      {item.notes || "تأمّل فارغ"}
                    </p>
                  </li>
                ))}
            </ul>
          </details>
        )}
      </section>
      <ConsistencyDetails
        series={series}
        today={today}
        milestones={snapshot.milestones}
      />
    </>
  );
}
