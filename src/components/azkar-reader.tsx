import { useState, type FormEvent } from "react";
import { ArrowRight, ChevronLeft, ChevronRight, Undo2 } from "lucide-react";
import {
  azkarItems,
  azkarLabels,
  azkarReview,
  azkarSource,
  type AzkarGroup,
  type AzkarDay,
  type Dhikr,
} from "../domain/azkar";
import { azkarLibraryGroup } from "../domain/azkar-library";
import { AzkarTextCounters } from "./azkar-library";
import { arabicNumber, baghdadDate, isCivilDay } from "../domain/dates";
import {
  quranAttribution,
  surahs,
  verseIndex,
  type QuranVerse,
} from "../domain/quran";
import { devotion } from "../domain/storage";
import { useLiveValue, useQuranText } from "./devotion-data";
import { Sheet } from "./sheet";
import { useClock } from "./use-prayer-day";

const loadGroup = async (key: string) => {
  const [day, group] = key.split("/");
  const [progress, preferences] = await Promise.all([
    devotion.azkarDay(day!, group as AzkarGroup),
    devotion.preferences(),
  ]);
  return { progress, preferences };
};

function QuranDhikr({ item }: { item: Dhikr }) {
  const { text, retry } = useQuranText();
  if (text === "failed")
    return (
      <p role="alert">
        تعذّر فتح النص القرآني.{" "}
        <button className="text-link" onClick={retry}>
          إعادة المحاولة
        </button>
      </p>
    );
  if (!text) return <p role="status">جارٍ فتح النص القرآني…</p>;
  const render = (verses: QuranVerse[]) => (
    <p className="quran-script">
      {verses.map((verse) => (
        <span key={verse.number}>
          {verse.text}{" "}
          <span className="verse-number">
            ﴿{arabicNumber.format(verse.number)}﴾
          </span>{" "}
        </span>
      ))}
    </p>
  );

  if (item.quranSurahs)
    return item.quranSurahs.map((number) => {
      const chapter = surahs[number - 1];
      return (
        chapter && (
          <div key={number}>
            <h3>سورة {chapter.name}</h3>
            {render(text.slice(chapter.start, chapter.end))}
          </div>
        )
      );
    });
  const [surah, number] = item.quranVerse ?? [];
  const position = verseIndex(surah ?? 0, number ?? 0);
  return position !== undefined && render(text.slice(position, position + 1));
}

function AzkarCorrection({
  state,
  done,
}: {
  state: AzkarDay;
  done: () => void;
}) {
  const [original] = useState(state.counts);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const items = azkarItems(state.group, state.sourceVersion);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    try {
      await devotion.correctAzkar(
        state.day,
        state.group,
        Object.fromEntries(
          items.map((item) => [item.id, Number(data.get(item.id))]),
        ),
        original,
      );
      done();
    } catch {
      setMessage("تعذّر حفظ التصحيح. أعد فتح السجل إذا تغيّر أثناء التعديل.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="prayer-form" onSubmit={(event) => void save(event)}>
      {items.map((item, i) => (
        <label key={item.id}>
          {arabicNumber.format(i + 1)}.{" "}
          {item.text
            ? item.text.length > 45
              ? `${item.text.slice(0, 45)}…`
              : item.text
            : item.quranSurahs
              ? "الإخلاص والفلق والناس"
              : "الآية من القرآن"}
          <input
            type="number"
            name={item.id}
            min={0}
            max={item.count}
            required
            defaultValue={original[item.id] ?? 0}
          />
        </label>
      ))}
      {message && <p role="alert">{message}</p>}
      <button type="submit" className="primary-button" disabled={busy}>
        حفظ تصحيح الأذكار
      </button>
    </form>
  );
}

function AzkarCorrectionSheet({ state }: { state: AzkarDay }) {
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  return (
    <>
      <Sheet
        title="تصحيح سجل الأذكار"
        description="عدّل العدد الفعلي لكل ذكر في اليوم المحدّد."
        trigger={
          <button type="button" className="secondary-button">
            تصحيح سجل الأذكار
          </button>
        }
        open={open}
        onOpenChange={setOpen}
      >
        <AzkarCorrection
          state={state}
          done={() => {
            setOpen(false);
            setSaved(true);
          }}
        />
      </Sheet>
      {saved && <p role="status">حُفظ تصحيح الأذكار.</p>}
    </>
  );
}

export function AzkarReader({
  group,
  initialDay,
}: {
  group: AzkarGroup;
  initialDay?: string | undefined;
}) {
  const now = useClock(15_000);
  const today = baghdadDate(new Date(now)).key;
  const [chosenDay, setDay] = useState(
    initialDay && isCivilDay(initialDay) && initialDay <= today
      ? initialDay
      : "",
  );
  const day = chosenDay || today;
  const data = useLiveValue(`${day}/${group}`, loadGroup);
  const [message, setMessage] = useState("");
  const current = data && data !== "failed" ? data.progress : undefined;
  const items = azkarItems(group, current?.sourceVersion);
  const item = current ? items[current.active] : undefined;
  const done = current
    ? items.filter((entry) => (current.counts[entry.id] ?? 0) === entry.count)
        .length
    : 0;
  const count = current && item ? (current.counts[item.id] ?? 0) : 0;

  async function action(run: () => Promise<unknown>) {
    setMessage("");
    try {
      await run();
    } catch {
      setMessage("تعذّر حفظ تقدّم الأذكار. حاول مرة أخرى.");
    }
  }

  return (
    <section className="surface devotional-card">
      <a href="#worship" className="text-link">
        <ArrowRight size={17} aria-hidden /> العبادات
      </a>
      <div className="devotional-heading">
        <h2>{azkarLabels[group]}</h2>
        <label className="date-field">
          تاريخ الأذكار
          <input
            type="date"
            value={day}
            max={today}
            onChange={(event) => {
              const date = event.target.value;
              if (isCivilDay(date) && date <= today) setDay(date);
            }}
          />
        </label>
      </div>
      {day === today && group === "morning" && (
        <details className="devotional-details">
          <summary>أذكار الاستيقاظ</summary>
          <p className="text-muted">
            التكرارات كما وردت في المصدر، قيد المراجعة.
          </p>
          <AzkarTextCounters group={azkarLibraryGroup("waking")!} day={day} />
        </details>
      )}
      {data === "failed" && <p role="alert">تعذّر فتح السجل المحلي.</p>}
      {!data && <p role="status">جارٍ فتح الأذكار…</p>}
      {item && current && data && data !== "failed" && (
        <>
          {day < today && <AzkarCorrectionSheet key={day} state={current} />}
          <div className="devotional-progress">
            <span>
              اكتمل {arabicNumber.format(done)} من{" "}
              {arabicNumber.format(items.length)} أذكار
            </span>
            <progress
              aria-label="تقدّم الأذكار"
              value={done}
              max={items.length}
            />
          </div>
          <article
            className={`dhikr-block azkar-size-${data.preferences.azkarTextSize}`}
          >
            {item.text ? <p>{item.text}</p> : <QuranDhikr item={item} />}
          </article>
          <div className="devotional-meta">
            <a href={item.reference.url} target="_blank" rel="noreferrer">
              {item.reference.label}
            </a>
            {(item.quranSurahs || item.quranVerse) && (
              <a href="https://tanzil.net/" target="_blank" rel="noreferrer">
                {quranAttribution}
              </a>
            )}
            <span>
              الذكر {arabicNumber.format(current.active + 1)} من{" "}
              {arabicNumber.format(items.length)}
            </span>
          </div>
          <button
            className="primary-button dhikr-counter"
            disabled={count >= item.count || current.completedAt !== null}
            onClick={() =>
              void action(async () => {
                const saved = await devotion.count(day, group, item.id);
                if (saved && data.preferences.azkarHaptics)
                  navigator.vibrate?.(15);
              })
            }
          >
            تسجيل تكرار{" "}
            <bdi>
              {arabicNumber.format(count)} / {arabicNumber.format(item.count)}
            </bdi>
          </button>
          <div className="devotional-actions">
            <button
              className="secondary-button"
              disabled={current.active === 0}
              onClick={() =>
                void action(() => devotion.azkarMove(day, group, -1))
              }
            >
              <ChevronRight size={18} aria-hidden /> السابق
            </button>
            <button
              className="secondary-button"
              disabled={!current.undo.length}
              onClick={() => void action(() => devotion.azkarUndo(day, group))}
            >
              <Undo2 size={16} aria-hidden /> تراجع
            </button>
            <button
              className="secondary-button"
              disabled={current.active === items.length - 1}
              onClick={() =>
                void action(() => devotion.azkarMove(day, group, 1))
              }
            >
              التالي <ChevronLeft size={18} aria-hidden />
            </button>
          </div>
          {current.completedAt !== null && (
            <p role="status" className="inline-confirmation">
              اكتمل تسجيل أذكار هذا اليوم.
            </p>
          )}
        </>
      )}
      {message && <p role="alert">{message}</p>}
      {current && current.sourceVersion < azkarSource.version && (
        <div className="devotional-details">
          <p className="text-muted">
            هذا التسجيل بدأ قبل توسيع مجموعة الأذكار.
          </p>
          {day === today && (
            <button
              className="secondary-button"
              type="button"
              onClick={() =>
                void action(() => devotion.upgradeAzkarToday(day, group))
              }
            >
              إضافة الأذكار الجديدة إلى عدّاد اليوم
            </button>
          )}
        </div>
      )}
      {day === today && (
        <details className="devotional-details">
          <summary>كل أذكار المجموعة والعدّاد</summary>
          <p className="text-muted">
            التكرارات في هذا القسم كما وردت في المصدر، قيد المراجعة. يُحفظ العدّ
            هنا مستقلًا عن العدّاد الموثّق أعلاه.
          </p>
          <AzkarTextCounters group={azkarLibraryGroup(group)!} day={day} />
        </details>
      )}
      <details className="devotional-details">
        <summary>
          الأذكار الموثّقة ({arabicNumber.format(items.length)}) وما بقي للمراجعة
        </summary>
        {azkarReview[group].length > 0 && (
          <p>
            بقي {arabicNumber.format(azkarReview[group].length)} إدخالًا من
            المجموعة الأصلية للمراجعة قبل إدراجه في العدّاد.
          </p>
        )}
        <a
          className="text-link"
          href={azkarSource.repository}
          rel="noreferrer"
          target="_blank"
        >
          المستودع الأصلي
        </a>
      </details>
    </section>
  );
}
