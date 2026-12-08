import { useState, type FormEvent } from "react";
import { Pencil, Plus } from "lucide-react";
import { arabicNumber, baghdadDate, isCivilDay } from "../domain/dates";
import type { QuranSession } from "../domain/preferences";
import {
  readingAmount,
  readingUnits,
  surahs,
  verseIndex,
  verseLabel,
  type VerseRange,
} from "../domain/quran";
import { devotion } from "../domain/storage";
import { useLiveValue } from "./devotion-data";
import { reviewDate } from "./review-data";
import { Sheet } from "./sheet";
import { useClock } from "./use-prayer-day";

const load = (key: string) => devotion.readingHistory(key.slice(0, 10));
const num = (value: number) => arabicNumber.format(value);

function reference(position: number) {
  const verse = verseLabel(position);
  return verse ? `${verse.name} ${num(verse.number)}` : "";
}

function VerseField({
  label,
  field,
  position,
}: {
  label: string;
  field: string;
  position: number;
}) {
  const initial = surahs.findIndex(
    (chapter) => position >= chapter.start && position < chapter.end,
  );
  const [surah, setSurah] = useState(initial + 1);
  const chapter = surahs[surah - 1] ?? surahs[0]!;
  return (
    <fieldset>
      <legend>{label}</legend>
      <div className="prayer-fields">
        <label>
          السورة
          <select
            name={`${field}Surah`}
            value={surah}
            onChange={(event) => setSurah(Number(event.target.value))}
          >
            {surahs.map((item, i) => (
              <option key={item.start} value={i + 1}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          الآية
          <input
            name={`${field}Verse`}
            key={surah}
            type="number"
            min={1}
            max={chapter.end - chapter.start}
            required
            defaultValue={
              surah === initial + 1 ? position - chapter.start + 1 : 1
            }
          />
        </label>
      </div>
    </fieldset>
  );
}

function SessionForm({
  day,
  session,
  done,
}: {
  day: string;
  session: QuranSession | undefined;
  done: (message: string) => void;
}) {
  const [hasVerses, setHasVerses] = useState(
    session ? session.range !== null : true,
  );
  const [remove, setRemove] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setMessage("");
    try {
      const minutes = Number(data.get("minutes"));
      let range: VerseRange | null = null;
      if (hasVerses && !remove) {
        const first = verseIndex(
          Number(data.get("fromSurah")),
          Number(data.get("fromVerse")),
        );
        const last = verseIndex(
          Number(data.get("toSurah")),
          Number(data.get("toVerse")),
        );
        if (first === undefined || last === undefined || last < first) {
          setMessage("راجع السورة والآية في بداية المقطع ونهايته.");
          return;
        }
        range = [first, last + 1];
      }
      if (!remove && !range && !minutes) {
        setMessage("سجّل مدة القراءة أو حدّد مقطعًا.");
        return;
      }
      await devotion.correctReading(
        day,
        session?.id ?? crypto.randomUUID(),
        remove ? null : { range, minutes },
        session,
      );
      done(
        remove
          ? "أُزيلت الجلسة وصُحّح التقدّم المحسوب."
          : "حُفظ سجل القراءة لليوم المحدّد.",
      );
    } catch {
      setMessage(
        "تعذّر حفظ التصحيح. راجع مدة القراءة أو أعد فتح الجلسة إذا تغيّرت.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="prayer-form" onSubmit={(event) => void save(event)}>
      {session && (
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={remove}
            onChange={(event) => setRemove(event.target.checked)}
          />
          احذف هذه الجلسة من سجل القراءة
        </label>
      )}
      {!remove && (
        <>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={hasVerses}
              onChange={(event) => setHasVerses(event.target.checked)}
            />{" "}
            حدّد الآيات المقروءة
          </label>
          {hasVerses && (
            <>
              <VerseField
                label="الآية الأولى"
                field="from"
                position={session?.range?.[0] ?? 0}
              />
              <VerseField
                label="الآية الأخيرة"
                field="to"
                position={session?.range ? session.range[1] - 1 : 0}
              />
            </>
          )}
          <label>
            مدة القراءة الفعلية بالدقائق
            <input
              type="number"
              name="minutes"
              min={0}
              max={1440}
              required
              defaultValue={session?.minutes ?? 0}
            />
          </label>
        </>
      )}
      {message && <p role="alert">{message}</p>}
      <button
        className={remove ? "primary-button danger-button" : "primary-button"}
        type="submit"
        disabled={busy}
      >
        {remove
          ? "حذف جلسة القراءة"
          : session
            ? "حفظ تصحيح القراءة"
            : "إضافة القراءة إلى السجل"}
      </button>
    </form>
  );
}

function SessionSheet({
  day,
  session,
  onDone,
}: {
  day: string;
  session?: QuranSession | undefined;
  onDone: (message: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet
      title={session ? "تصحيح جلسة قراءة" : "تسجيل قراءة لهذا اليوم"}
      description={reviewDate(day)}
      open={open}
      onOpenChange={setOpen}
      trigger={
        <button className="secondary-button" type="button">
          {session ? (
            <Pencil size={17} aria-hidden />
          ) : (
            <Plus size={17} aria-hidden />
          )}
          {session ? "تصحيح الجلسة" : "إضافة جلسة قراءة"}
        </button>
      }
    >
      <SessionForm
        day={day}
        session={session}
        done={(message) => {
          setOpen(false);
          onDone(message);
        }}
      />
    </Sheet>
  );
}

export function QuranHistory({
  initialDay,
}: {
  initialDay?: string | undefined;
}) {
  const today = baghdadDate(new Date(useClock(30_000))).key;
  const [selected, setSelected] = useState(
    initialDay && isCivilDay(initialDay) && initialDay <= today
      ? initialDay
      : "",
  );
  const [message, setMessage] = useState("");
  const day = selected || today;
  const [attempt, retry] = useState(0);
  const result = useLiveValue(`${day}/${attempt}`, load);
  return (
    <section className="surface devotional-card">
      <a className="text-link" href="#worship/quran">
        العودة إلى المصحف
      </a>
      <h2>سجل جلسات القرآن</h2>
      <label className="date-field">
        تاريخ القراءة
        <input
          type="date"
          value={day}
          max={today}
          onChange={(event) => {
            if (isCivilDay(event.target.value) && event.target.value <= today) {
              setSelected(event.target.value);
              setMessage("");
            }
          }}
        />
      </label>
      {result === "failed" ? (
        <p role="alert">
          تعذّر فتح سجل القراءة.{" "}
          <button
            type="button"
            className="text-link"
            onClick={() => retry((value) => value + 1)}
          >
            إعادة المحاولة
          </button>
        </p>
      ) : !result ? (
        <p role="status">جارٍ فتح السجل…</p>
      ) : (
        <>
          <p className="record-note">
            التقدّم المسجّل {num(readingAmount(result.daily))} من{" "}
            {num(result.daily.goal.target)} ·{" "}
            {readingUnits[result.daily.goal.unit]}
          </p>
          <div className="devotional-actions">
            <SessionSheet key={day} day={day} onDone={setMessage} />
          </div>
          {message && <p role="status">{message}</p>}
          {result.sessions.length ? (
            <ul className="definition-list">
              {result.sessions.map((session) => (
                <li className="definition-row" key={session.id}>
                  <div>
                    <h3>
                      {session.range
                        ? `${reference(session.range[0])} – ${reference(session.range[1] - 1)}`
                        : "مدة قراءة فقط"}
                    </h3>
                    <p className="text-muted">
                      {num(session.minutes)} دقائق
                      {session.cycleId && ` · الختمة ${num(session.cycleId)}`}
                    </p>
                  </div>
                  <SessionSheet
                    day={day}
                    session={session}
                    onDone={setMessage}
                  />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted">لا توجد قراءة مسجّلة لهذا اليوم.</p>
          )}
        </>
      )}
    </section>
  );
}
