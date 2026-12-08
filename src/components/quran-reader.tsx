import "@fontsource/amiri-quran/arabic-400.css";
import { useRef, useState, type FormEvent } from "react";
import { ArrowRight, Bookmark, ChevronLeft, ChevronRight } from "lucide-react";
import {
  addDays,
  arabicNumber,
  baghdadDate,
  isCivilDay,
} from "../domain/dates";
import {
  alKahf,
  pageAt,
  pages,
  quranAttribution,
  readingAmount,
  readingUnits,
  surahs,
  verseCount,
  verseLabel,
  versesRead,
  type QuranDay,
  type QuranVerse,
} from "../domain/quran";
import { devotion } from "../domain/storage";
import { useLiveValue, useQuranText } from "./devotion-data";
import { useClock } from "./use-prayer-day";

const loadReader = (day: string) => devotion.reader(day);
const loadDay = (day: string) => devotion.readingDay(day);
const number = (value: number) => arabicNumber.format(value);
type Reader = Awaited<ReturnType<typeof devotion.reader>>;

function History({ day, history }: { day: string; history: QuranDay[] }) {
  const [selected, setSelected] = useState(day);
  const record = useLiveValue(selected, loadDay);
  const start = addDays(day, -14);
  const recent = history.filter(
    (entry) =>
      entry.day >= start && entry.day < day && entry.completedAt !== null,
  ).length;
  return (
    <details className="devotional-details">
      <summary>سجل القراءة اليومي</summary>
      <a className="text-link" href={`#worship/quran/history/${selected}`}>
        عرض وتصحيح جلسات اليوم المحدّد
      </a>
      <p>
        اكتمل الهدف في {number(recent)} من آخر {number(14)} يومًا قبل اليوم.
      </p>
      <label className="date-field">
        اختيار يوم من السجل
        <input
          type="date"
          max={day}
          value={selected}
          onChange={(event) => {
            if (isCivilDay(event.target.value) && event.target.value <= day)
              setSelected(event.target.value);
          }}
        />
      </label>
      {record === "failed" && <p role="alert">تعذّر فتح سجل القراءة.</p>}
      {record && record !== "failed" && (
        <p>
          {record.coverage.length || record.minutes
            ? `${record.completedAt !== null ? "اكتمل الهدف" : "قراءة مسجّلة"} · ${number(readingAmount(record))} من ${number(record.goal.target)} (${readingUnits[record.goal.unit]}) · ${number(versesRead(record.coverage))} آيات · ${number(record.minutes)} دقائق`
            : "لا توجد قراءة مسجّلة لهذا اليوم."}
        </p>
      )}
    </details>
  );
}

function ReadingForm({
  start,
  end,
  advance,
}: {
  start: number;
  end: number;
  advance: (position: number) => void;
}) {
  const [to, setTo] = useState(end);
  const [duration, setDuration] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const intent = (event.nativeEvent as SubmitEvent).submitter?.getAttribute(
      "value",
    );
    const minutes = Number(duration);
    const durationOnly = intent === "duration";
    if (durationOnly && minutes <= 0) {
      setError(true);
      setMessage("أدخل مدة قراءة بالدقائق.");
      return;
    }
    setBusy(true);
    setMessage("");
    setError(false);
    try {
      await devotion.saveReading(
        crypto.randomUUID(),
        durationOnly ? null : [start, to],
        minutes,
      );
      setDuration("");
      setMessage(durationOnly ? "حُفظت مدة القراءة." : "حُفظت القراءة.");
      if (!durationOnly) advance(to);
    } catch {
      setError(true);
      setMessage("تعذّر حفظ القراءة. تحقّق من المدة وأعد المحاولة.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="prayer-form reading-form"
      onSubmit={(event) => void save(event)}
    >
      <label>
        قرأت حتى
        <select
          value={to}
          onChange={(event) => setTo(Number(event.target.value))}
        >
          {Array.from({ length: end - start }, (_, i) => {
            const position = start + i;
            const verse = verseLabel(position);
            return (
              <option key={position} value={position + 1}>
                {verse?.name} · الآية {number(verse?.number ?? 0)}
              </option>
            );
          })}
        </select>
      </label>
      <label>
        مدة القراءة الفعلية بالدقائق
        <input
          type="number"
          min={0}
          max={1440}
          step={1}
          inputMode="numeric"
          value={duration}
          onChange={(event) => setDuration(event.target.value)}
        />
      </label>
      <div className="devotional-actions">
        <button
          className="primary-button"
          type="submit"
          value="range"
          disabled={busy}
        >
          حفظ القراءة
        </button>
        <button
          className="secondary-button"
          type="submit"
          value="duration"
          disabled={busy}
        >
          حفظ المدة فقط
        </button>
      </div>
      {message && <p role={error ? "alert" : "status"}>{message}</p>}
    </form>
  );
}

function LoadedReader({
  day,
  data,
  verses,
  kahf,
}: {
  day: string;
  data: Reader;
  verses: QuranVerse[];
  kahf: boolean;
}) {
  const [override, setOverride] = useState<number>();
  const [status, setStatus] = useState<{ label: string; error: boolean }>();
  const heading = useRef<HTMLHeadingElement>(null);
  const lower = kahf ? alKahf.start : 0;
  const upper = kahf ? alKahf.end : verseCount;
  const resume =
    !kahf || (data.position >= lower && data.position < upper)
      ? data.position
      : lower;
  const position = override ?? resume;
  const page = pageAt(position);
  const end = Math.min(pages[page + 1] ?? verseCount, upper);
  const next = end;
  const pageStart = Math.max(pages[page] ?? lower, lower);
  const previous =
    position > pageStart
      ? pageStart
      : Math.max(pages[page - 1] ?? lower, lower);
  const section = verses.slice(position, end);
  const startVerse = section[0];
  const dailyAmount = readingAmount(data.daily);
  const coverage = versesRead(data.cycle?.coverage ?? []);

  function jump(nextPosition: number) {
    setOverride(nextPosition);
    requestAnimationFrame(() => heading.current?.focus());
  }

  async function act(run: () => Promise<void>, label?: string) {
    setStatus(undefined);
    try {
      await run();
      if (label) setStatus({ label, error: false });
    } catch {
      setStatus({ label: "تعذّر حفظ التغيير. حاول مرة أخرى.", error: true });
    }
  }

  return (
    <>
      <div className="devotional-progress">
        <span>
          هدف اليوم · {number(dailyAmount)} من {number(data.daily.goal.target)}{" "}
          {readingUnits[data.daily.goal.unit]}
        </span>
        <progress
          aria-label="هدف القرآن اليومي"
          value={dailyAmount}
          max={data.daily.goal.target}
        />
        {data.daily.completedAt !== null && (
          <span className="inline-confirmation">اكتمل هدف اليوم.</span>
        )}
      </div>
      <div className="devotional-progress">
        <span>
          الختمة الحالية · {number(coverage)} من {number(verseCount)} آيات
        </span>
        <progress aria-label="تقدّم الختمة" value={coverage} max={verseCount} />
        {data.completed > 0 && (
          <span>الختمات المسجّلة · {number(data.completed)}</span>
        )}
        {data.cycle?.completedAt != null && (
          <button
            className="secondary-button"
            onClick={() =>
              void act(async () => {
                await devotion.startKhatmah();
                jump(lower);
              }, "بدأت ختمة جديدة.")
            }
          >
            بدء ختمة جديدة
          </button>
        )}
      </div>
      {!kahf && (
        <div className="devotional-actions reader-controls">
          <label>
            انتقال إلى سورة
            <select
              value={startVerse?.surah ?? 1}
              onChange={(event) => {
                const target = surahs[Number(event.target.value) - 1];
                if (target) jump(target.start);
              }}
            >
              {surahs.map((chapter, i) => (
                <option value={i + 1} key={chapter.start}>
                  {number(i + 1)}. {chapter.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            انتقال إلى صفحة
            <select
              value={page}
              onChange={(event) => {
                const target = pages[Number(event.target.value)];
                if (target !== undefined) jump(target);
              }}
            >
              {pages.map((start, i) => (
                <option key={start} value={i}>
                  {number(i + 1)}
                </option>
              ))}
            </select>
          </label>
          <a className="text-link" href="#worship/quran/kahf">
            سورة الكهف
          </a>
        </div>
      )}
      <details className="devotional-details">
        <summary>علامات القراءة</summary>
        {data.bookmarks.length ? (
          <ul className="bookmark-list">
            {data.bookmarks.map(({ position: marker }) => {
              const verse = verseLabel(marker);
              return (
                <li key={marker}>
                  {marker >= lower && marker < upper ? (
                    <button className="text-link" onClick={() => jump(marker)}>
                      {verse?.name} · {number(verse?.number ?? 0)}
                    </button>
                  ) : (
                    <a
                      className="text-link"
                      href={`#worship/quran/verse/${marker}`}
                    >
                      {verse?.name} · {number(verse?.number ?? 0)}
                    </a>
                  )}
                  <button
                    className="secondary-button"
                    onClick={() =>
                      void act(
                        () => devotion.bookmark(marker, false),
                        "أُزيلت العلامة.",
                      )
                    }
                  >
                    إزالة
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p>يمكنك حفظ علامة بجانب أي آية.</p>
        )}
      </details>
      <History key={day} day={day} history={data.history} />
      <header className="reading-header">
        <h3 ref={heading} tabIndex={-1}>
          الصفحة {number(page + 1)}
        </h3>
        <button
          className="secondary-button"
          onClick={() =>
            void act(() => devotion.savePosition(position), "حُفظ موضع القراءة.")
          }
        >
          حفظ الموضع
        </button>
      </header>
      <div className="quran-page">
        {section.map((verse, i) => {
          const index = position + i;
          const marked = data.bookmarks.some(
            (bookmark) => bookmark.position === index,
          );
          return (
            <div key={index} className="quran-verse">
              {(i === 0 || verse.number === 1) && (
                <h4>سورة {surahs[verse.surah - 1]?.name}</h4>
              )}
              <div>
                <p className="quran-script">
                  {verse.text}{" "}
                  <span className="verse-number">﴿{number(verse.number)}﴾</span>
                </p>
                <button
                  className="icon-button"
                  aria-pressed={marked}
                  aria-label={`علامة الآية ${number(verse.number)} من سورة ${surahs[verse.surah - 1]?.name}`}
                  onClick={() =>
                    void act(
                      () => devotion.bookmark(index, !marked),
                      marked ? "أُزيلت العلامة." : "حُفظت العلامة.",
                    )
                  }
                >
                  <Bookmark
                    size={17}
                    fill={marked ? "currentColor" : "none"}
                    aria-hidden
                  />
                </button>
              </div>
            </div>
          );
        })}
      </div>
      {status && <p role={status.error ? "alert" : "status"}>{status.label}</p>}
      <ReadingForm
        key={position}
        start={position}
        end={end}
        advance={(last) => {
          if (last < upper) {
            jump(last);
            setStatus({ label: "حُفظت القراءة.", error: false });
          } else {
            setOverride(position);
            setStatus({ label: "حُفظت قراءة المقطع الأخير.", error: false });
          }
        }}
      />
      <div className="devotional-actions">
        <button
          className="secondary-button"
          disabled={position <= lower}
          onClick={() => jump(previous)}
        >
          <ChevronRight size={18} aria-hidden /> الصفحة السابقة
        </button>
        <button
          className="secondary-button"
          disabled={next >= upper}
          onClick={() => jump(next)}
        >
          الصفحة التالية <ChevronLeft size={18} aria-hidden />
        </button>
      </div>
    </>
  );
}

export function QuranReader({
  kahf,
  initialPosition,
}: {
  kahf: boolean;
  initialPosition?: number | undefined;
}) {
  const day = baghdadDate(new Date(useClock(15_000))).key;
  const data = useLiveValue(day, loadReader);
  const { text, retry } = useQuranText();
  const position =
    initialPosition !== undefined &&
    Number.isInteger(initialPosition) &&
    initialPosition >= 0 &&
    initialPosition < verseCount
      ? initialPosition
      : undefined;
  return (
    <section className="surface devotional-card">
      <a className="text-link" href={kahf ? "#worship/friday" : "#worship"}>
        <ArrowRight size={17} aria-hidden />{" "}
        {kahf ? "برنامج الجمعة" : "العبادات"}
      </a>
      <div className="devotional-heading">
        <h2>{kahf ? "سورة الكهف" : "ورد القرآن"}</h2>
        {kahf && (
          <a className="text-link" href="#worship/quran">
            المصحف
          </a>
        )}
      </div>
      <a
        className="source-link"
        href="https://tanzil.net/"
        rel="noreferrer"
        target="_blank"
      >
        {quranAttribution}
      </a>
      {text === "failed" ? (
        <p role="alert">
          تعذّر فتح النص القرآني.{" "}
          <button className="text-link" onClick={retry}>
            إعادة المحاولة
          </button>
        </p>
      ) : data === "failed" ? (
        <p role="alert">تعذّر فتح سجل القراءة.</p>
      ) : text && data ? (
        <LoadedReader
          day={day}
          data={position === undefined ? data : { ...data, position }}
          verses={text}
          kahf={kahf}
        />
      ) : (
        <p role="status">جارٍ فتح المصحف…</p>
      )}
    </section>
  );
}
