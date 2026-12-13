import { BookOpen, ChevronLeft, MoonStar, Sunrise } from "lucide-react";
import { azkarItems, azkarGroups, azkarLabels } from "../domain/azkar";
import { arabicNumber, clockLabel, isFriday } from "../domain/dates";
import { devotionChecked, devotionTimes } from "../domain/devotion-schedule";
import { readingAmount, readingUnits } from "../domain/quran";
import { devotion } from "../domain/storage";
import { useLiveValue } from "./devotion-data";

const loadOverview = (day: string) => devotion.overview(day);

export function DevotionOverview({ day }: { day: string }) {
  const data = useLiveValue(day, loadOverview);
  const times =
    data && data !== "failed"
      ? devotionTimes(day, data.prayer, data.preferences)
      : undefined;
  const reading = data && data !== "failed" ? data.reading : undefined;
  return (
    <section
      className="surface devotional-card devotion-overview"
      aria-labelledby="devotion-heading"
    >
      <h2 id="devotion-heading">الأذكار والقرآن</h2>
      <div className="devotion-links">
        {azkarGroups.map((group) => {
          const state =
            data && data !== "failed"
              ? data.azkar.find((entry) => entry.group === group)
              : undefined;
          const items = azkarItems(group, state?.sourceVersion);
          const done = state
            ? items.filter(
                (item) => (state.counts[item.id] ?? 0) === item.count,
              ).length
            : 0;
          const at = times?.[group];
          const context =
            group === "morning"
              ? "بعد الفجر"
              : group === "evening"
                ? "بعد العصر"
                : "قبل النوم";
          const Icon = group === "morning" ? Sunrise : MoonStar;
          return (
            <a
              className="devotion-link"
              key={group}
              href={`#worship/azkar/source/${group}`}
            >
              <Icon size={20} aria-hidden />
              <div>
                <span>{azkarLabels[group]}</span>
                <small>
                  {context}
                  {at !== undefined && ` · ${clockLabel(at)}`}
                </small>
              </div>
              <small>
                {devotionChecked(state)
                  ? "اكتملت"
                  : done > 0
                    ? `${arabicNumber.format(done)} من ${arabicNumber.format(items.length)}`
                    : "غير مسجّلة"}
              </small>
              <ChevronLeft size={18} aria-hidden />
            </a>
          );
        })}
        <a className="devotion-link" href="#worship/quran">
          <BookOpen size={20} aria-hidden />
          <div>
            <span>ورد القرآن</span>
            <small>
              {reading
                ? `${arabicNumber.format(readingAmount(reading))} من ${arabicNumber.format(reading.goal.target)} · ${readingUnits[reading.goal.unit]}`
                : "القراءة والعلامات"}
            </small>
          </div>
          <ChevronLeft size={18} aria-hidden />
        </a>
        <a className="devotion-link" href="#worship/friday">
          <BookOpen size={20} aria-hidden />
          <div>
            <span>برنامج الجمعة</span>
            <small>
              {isFriday(day) ? "اليوم · الكهف والدعاء" : "سجل الجمعات"}
            </small>
          </div>
          <ChevronLeft size={18} aria-hidden />
        </a>
      </div>
      <a className="text-link" href="#worship/azkar/source">
        عرض كل الأذكار
      </a>
      {data === "failed" && <p role="alert">تعذّر فتح سجل الأذكار والقرآن.</p>}
    </section>
  );
}
