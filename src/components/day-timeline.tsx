import { BookOpen, ChevronLeft, MoonStar, Sunrise } from "lucide-react";
import { Fragment, type ReactNode } from "react";
import { azkarGroups, azkarLabels } from "../domain/azkar";
import type { Kind, Occurrence } from "../domain/activities";
import {
  arabicNumber,
  clockLabel,
  isFriday,
  localInstant,
} from "../domain/dates";
import { devotionTimes, fridaySchedule } from "../domain/devotion-schedule";
import type { PrayerItem, PrayerRecord } from "../domain/prayers";
import { readingAmount, readingUnits } from "../domain/quran";
import { activities, devotion } from "../domain/storage";
import { QuickActivity, LibraryLink } from "./activity-planner";
import { ActivityRow } from "./activity-row";
import { useLiveValue } from "./devotion-data";
import { GrowthToday } from "./recommendation-card";
import { PrayerProgress, PrayerRow } from "./prayer-log";
import { QuickCheck } from "./quick-check";

const todayData = async (day: string) => {
  const [plan, devotionData, friday] = await Promise.all([
    activities.plan(day),
    devotion.overview(day),
    isFriday(day) ? devotion.fridayHistory(day) : Promise.resolve([]),
  ]);
  return { plan, devotionData, friday: friday[0] };
};
const number = (value: number) => arabicNumber.format(value);

function Progress({
  title,
  value,
  max,
  unit,
}: {
  title: string;
  value: number;
  max: number;
  unit?: string;
}) {
  return (
    <div>
      <div className="progress-heading">
        <span>{title}</span>
        <b>
          {max
            ? `${number(value)} من ${number(max)}${unit ? ` · ${unit}` : ""}`
            : "لا أنشطة مجدولة"}
        </b>
      </div>
      {max > 0 && <progress aria-label={title} value={value} max={max} />}
    </div>
  );
}

function PersonalProgress({
  kind,
  items,
}: {
  kind: Kind;
  items: Occurrence[];
}) {
  const scope = items.filter(
    (item) =>
      item.definition.kind === kind &&
      !["moved", "paused", "notApplicable", "exempt"].includes(item.state),
  );
  const title =
    kind === "task"
      ? "المهام"
      : kind === "habit"
        ? "العادات"
        : "الأعمال الصالحة";
  return (
    <Progress
      title={title}
      value={scope.filter((item) => item.state === "completed").length}
      max={scope.length}
    />
  );
}

function DevotionalRow({
  title,
  href,
  at,
  until,
  done,
  now,
  glyph,
  onCheck,
}: {
  title: string;
  href: string;
  at: number | undefined;
  until?: number | undefined;
  done: boolean;
  now: number;
  glyph: "book" | "moon" | "sun";
  onCheck?: ((next: boolean) => Promise<void>) | undefined;
}) {
  const Icon =
    glyph === "book" ? BookOpen : glyph === "moon" ? MoonStar : Sunrise;
  return (
    <li
      className={`prayer-row devotional-timeline-row${onCheck ? " quick-check-row" : ""}`}
    >
      {onCheck ? (
        <QuickCheck name={title} checked={done} onChange={onCheck} />
      ) : (
        <Icon size={19} aria-hidden />
      )}
      <a href={href} className="devotional-timeline-link">
        <span>
          <span className="prayer-name">{title}</span>
          <small className="prayer-meta">
            {at !== undefined ? clockLabel(at) : "الوقت غير متاح"}
            {until !== undefined && ` – ${clockLabel(until)}`}
            {" · "}
            {done
              ? "مسجّل"
              : at !== undefined && now < at
                ? "قادم"
                : until !== undefined && now < until
                  ? "النافذة مفتوحة الآن"
                  : "غير مسجّل"}
          </small>
        </span>
        <ChevronLeft size={18} aria-hidden />
      </a>
    </li>
  );
}

export function DayTimeline({
  day,
  now,
  prayerItems,
  prayerRecords,
}: {
  day: string;
  now: number;
  prayerItems: PrayerItem[];
  prayerRecords: PrayerRecord[];
}) {
  const data = useLiveValue(day, todayData);
  const ready = data && data !== "failed" ? data : undefined;
  const rows = ready?.plan.days[0]?.items ?? [];
  const planned = rows.filter(
    (row) => row.state !== "paused" && row.state !== "notApplicable",
  );
  const list: { at: number | null; key: string; node: ReactNode }[] =
    prayerItems.map((item) => ({
      at: item.at,
      key: item.slot,
      node: (
        <PrayerRow
          day={day}
          item={item}
          record={prayerRecords.find((record) => record.slot === item.slot)}
          now={now}
        />
      ),
    }));
  if (ready) {
    const { devotionData, friday, plan } = ready;
    const times = devotionTimes(
      day,
      devotionData.prayer,
      devotionData.preferences,
    );
    for (const group of azkarGroups) {
      list.push({
        at: times[group] ?? null,
        key: group,
        node: (
          <DevotionalRow
            title={azkarLabels[group]}
            href={`#worship/azkar/${group}`}
            at={times[group]}
            done={
              devotionData.azkar.find((item) => item.group === group)
                ?.completedAt != null
            }
            now={now}
            glyph={group === "morning" ? "sun" : "moon"}
          />
        ),
      });
    }
    const quran = localInstant(day, plan.context.planner.quran);
    list.push({
      at: quran,
      key: "quran",
      node: (
        <DevotionalRow
          title="ورد القرآن"
          href="#worship/quran"
          at={quran}
          now={now}
          done={devotionData.reading.completedAt !== null}
          glyph="book"
        />
      ),
    });
    if (isFriday(day)) {
      const windows = fridaySchedule(
        day,
        devotionData.prayer,
        devotionData.preferences,
      );
      const kahf = localInstant(day, devotionData.preferences.fridayMorning);
      list.push({
        at: kahf,
        key: "kahf",
        node: (
          <DevotionalRow
            title="قراءة سورة الكهف"
            href="#worship/quran/kahf"
            at={kahf}
            now={now}
            done={friday?.kahfAt != null || !!friday?.kahfFromReading}
            onCheck={
              friday?.kahfFromReading
                ? undefined
                : (next) => devotion.markFriday(day, "kahfAt", next)
            }
            glyph="book"
          />
        ),
      });
      list.push({
        at: windows.asr ?? null,
        key: "dua-friday",
        node: (
          <DevotionalRow
            title="الدعاء من العصر إلى المغرب"
            href="#worship/friday"
            at={windows.asr}
            until={windows.maghrib}
            now={now}
            done={friday?.supplicationAt != null}
            onCheck={(next) => devotion.markFriday(day, "supplicationAt", next)}
            glyph="sun"
          />
        ),
      });
    }
    planned.forEach((item) =>
      list.push({
        at: item.at,
        key: item.id,
        node: <ActivityRow item={item} now={now} />,
      }),
    );
  }
  list.sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity));
  return (
    <>
      {isFriday(day) && (
        <a href="#worship/friday" className="text-link">
          برنامج الجمعة
        </a>
      )}
      <div className="home-grid prayer-home-grid">
        <section aria-labelledby="timeline-heading" className="surface">
          <div className="section-header">
            <h2 id="timeline-heading">جدول اليوم</h2>
          </div>
          <div className="devotional-actions timeline-quick-actions">
            <QuickActivity day={day} kind="task" />
            <QuickActivity day={day} kind="habit" />
          </div>
          {data === "failed" && (
            <p role="alert" className="record-note">
              تعذّر فتح جدول الأنشطة.
            </p>
          )}
          <ul className="prayer-list">
            {list.map((item) => (
              <Fragment key={item.key}>{item.node}</Fragment>
            ))}
          </ul>
        </section>
        <section aria-labelledby="activity-heading" className="surface">
          <div className="section-header">
            <h2 id="activity-heading">سجل اليوم</h2>
          </div>
          {!!prayerItems.length && (
            <PrayerProgress items={prayerItems} records={prayerRecords} />
          )}
          {ready && (
            <div className="progress-list timeline-progress">
              <Progress
                title="الأذكار"
                value={
                  ready.devotionData.azkar.filter(
                    (item) => item.completedAt !== null,
                  ).length
                }
                max={azkarGroups.length}
              />
              <Progress
                title="القرآن"
                value={readingAmount(ready.devotionData.reading)}
                max={ready.devotionData.reading.goal.target}
                unit={readingUnits[ready.devotionData.reading.goal.unit]}
              />
              <PersonalProgress kind="task" items={rows} />
              <PersonalProgress kind="habit" items={rows} />
              <PersonalProgress kind="deed" items={rows} />
            </div>
          )}
          <GrowthToday />
          <div className="timeline-quick-actions">
            <LibraryLink />
          </div>
        </section>
      </div>
    </>
  );
}
