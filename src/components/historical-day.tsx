import { BookOpen, ChevronLeft } from "lucide-react";
import { azkar, azkarGroups, azkarLabels } from "../domain/azkar";
import {
  evidenceNames,
  groups,
  type EvidenceStatus,
  type ReviewGroup,
} from "../domain/consistency";
import {
  arabicNumber,
  baghdadDate,
  clockLabel,
  isFriday,
} from "../domain/dates";
import { readingAmount, readingUnits } from "../domain/quran";
import { activities, devotion, prayers } from "../domain/storage";
import { useLiveValue } from "./devotion-data";
import { reviewDate } from "./review-data";

const load = async (day: string) => {
  const [prayer, worship, plan, friday] = await Promise.all([
    prayers.day(day),
    devotion.overview(day),
    activities.plan(day),
    isFriday(day) ? devotion.fridayHistory(day) : Promise.resolve([]),
  ]);
  return {
    prayer,
    worship,
    items: plan.days[0]?.items ?? [],
    friday: friday[0],
  };
};

interface Row {
  id: string;
  title: string;
  seriesId: string;
  group: ReviewGroup;
  status: EvidenceStatus;
  href: string;
  actual?: number | undefined;
  target?: number | undefined;
  unit?: string | undefined;
  performedAt?: number | null | undefined;
  notes?: string | undefined;
}
const num = (value: number) => arabicNumber.format(value);

function rows(data: Awaited<ReturnType<typeof load>>, day: string): Row[] {
  const result: Row[] = data.prayer.items.map((item) => {
    const record = data.prayer.records.find(
      (entry) => entry.slot === item.slot,
    );
    return {
      id: item.slot,
      seriesId: `prayer:${item.slot}`,
      title: item.name,
      group: item.group,
      status: record?.status ?? "unrecorded",
      href: `#worship/${day}`,
      actual: record?.actual ?? undefined,
      target: record?.target ?? item.target,
      unit: "ركعة",
      performedAt: record?.performedAt,
      notes: record?.notes,
    };
  });
  for (const group of azkarGroups) {
    const record = data.worship.azkar.find((item) => item.group === group);
    const actual =
      record &&
      Object.values(record.counts).reduce((sum, value) => sum + value, 0);
    result.push({
      id: group,
      seriesId: `azkar:${group}`,
      title: azkarLabels[group],
      group: "azkar",
      status:
        record?.completedAt != null
          ? "completed"
          : actual
            ? "partial"
            : "unrecorded",
      href: `#worship/azkar/${group}/${day}`,
      actual,
      target: azkar[group].reduce((sum, item) => sum + item.count, 0),
      unit: "تكرار",
    });
  }
  const reading = data.worship.reading;
  result.push({
    id: "quran",
    seriesId: "quran",
    title: "ورد القرآن",
    group: "quran",
    status:
      reading.completedAt !== null
        ? "completed"
        : reading.coverage.length || reading.minutes
          ? "partial"
          : "unrecorded",
    href: `#worship/quran/history/${day}`,
    actual:
      reading.coverage.length || reading.minutes
        ? readingAmount(reading)
        : undefined,
    target: reading.goal.target,
    unit: readingUnits[reading.goal.unit],
  });
  if (data.friday) {
    result.push(
      {
        id: "kahf",
        seriesId: "friday:kahf",
        title: "قراءة سورة الكهف",
        group: "friday",
        status:
          data.friday.kahfAt !== null || data.friday.kahfFromReading
            ? "completed"
            : "unrecorded",
        href: `#worship/friday/${day}`,
      },
      {
        id: "supplication",
        seriesId: "friday:dua",
        title: "دعاء الجمعة",
        group: "friday",
        status:
          data.friday.supplicationAt !== null ? "completed" : "unrecorded",
        href: `#worship/friday/${day}`,
      },
    );
  }
  return [
    ...result,
    ...data.items.map<Row>((item) => ({
      id: item.id,
      seriesId: item.definition.id,
      title: item.definition.name,
      group: item.definition.kind,
      status: item.state === "moved" ? "postponed" : item.state,
      href:
        item.definition.kind === "deed"
          ? `#worship/deeds/${day}`
          : `#tasks/${day}`,
      actual: item.record?.actual ?? undefined,
      target: item.definition.target,
      unit: item.definition.unit,
      performedAt:
        item.state === "moved" ? undefined : item.record?.performedAt,
      notes:
        item.state === "moved" && item.record
          ? `أُعيدت الجدولة إلى ${reviewDate(item.record.displayDay)}`
          : item.record?.notes,
    })),
  ];
}

export function HistoricalDay({
  day,
  filter,
  specific,
}: {
  day: string;
  filter: ReviewGroup | "all";
  specific: string;
}) {
  const data = useLiveValue(day, load);
  const entries =
    data && data !== "failed"
      ? rows(data, day).filter(
          (item) =>
            (filter === "all" || item.group === filter) &&
            (!specific || item.seriesId === specific),
        )
      : [];
  return (
    <section
      className="surface devotional-card review-card"
      aria-label="تفاصيل اليوم"
    >
      <div className="devotional-heading">
        <h2>تفاصيل اليوم</h2>
        <BookOpen size={21} aria-hidden />
      </div>
      <p>
        <time dateTime={day}>{reviewDate(day)}</time>
      </p>
      {data === "failed" ? (
        <p role="alert">تعذّر فتح سجلات اليوم.</p>
      ) : !data ? (
        <p role="status">جارٍ فتح السجل…</p>
      ) : entries.length ? (
        <ul className="definition-list historical-list">
          {entries.map((item) => (
            <li key={item.id}>
              <div>
                <h3>{item.title}</h3>
                <p className="text-muted">
                  {groups[item.group]} · {evidenceNames[item.status]}
                  {item.target !== undefined &&
                    ` · ${item.actual === undefined ? "الهدف" : num(item.actual) + " من"} ${num(item.target)}${item.unit ? " " + item.unit : ""}`}
                  {item.performedAt != null &&
                    ` · وقت الأداء ${baghdadDate(new Date(item.performedAt)).gregorian}، ${clockLabel(item.performedAt)}`}
                </p>
                {item.notes && <p className="reflection-note">{item.notes}</p>}
              </div>
              <a
                className="text-link"
                href={item.href}
                aria-label={`فتح سجل ${item.title}`}
              >
                فتح السجل <ChevronLeft size={16} aria-hidden />
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted">
          لا توجد أنشطة مجدولة ضمن هذا التصنيف في التاريخ المحدّد.
        </p>
      )}
    </section>
  );
}
