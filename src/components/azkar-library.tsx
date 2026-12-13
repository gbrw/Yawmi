import { useState } from "react";
import { Check, Minus, Plus } from "lucide-react";
import {
  azkarLibrary as library,
  azkarLibraryGroup,
  countAzkarText,
} from "../domain/azkar-library";
import { database } from "../domain/storage";
import { useLiveValue } from "./devotion-data";
import { useClock } from "./use-prayer-day";
import { azkarGroups, azkarSource, type AzkarGroup } from "../domain/azkar";
import { arabicNumber, baghdadDate } from "../domain/dates";

const loadTallies = (key: string) => {
  const [day, group] = key.split("/") as [string, string];
  return database.azkarTallies
    .where("[day+group]")
    .equals([day, group])
    .toArray();
};

export function AzkarTextCounters({
  group,
  storageKey = group.id,
  day,
}: {
  group: (typeof library)[number];
  storageKey?: string;
  day: string;
}) {
  const tallies = useLiveValue(`${day}/${storageKey}`, loadTallies);
  const [error, setError] = useState(false);
  const counts = new Map(
    tallies && tallies !== "failed"
      ? tallies.map(({ entry, count }) => [entry, count])
      : [],
  );

  async function count(entry: number, step: 1 | -1) {
    try {
      await countAzkarText(database, storageKey, entry, step, undefined, day);
      setError(false);
    } catch {
      setError(true);
    }
  }

  return (
    <div>
      <h3 className="azkar-library-heading">
        {group.title} · {arabicNumber.format(group.texts.length)} نصًا
      </h3>
      {(error || tallies === "failed") && (
        <p role="alert">تعذّر حفظ العدّ الشخصي أو فتحه.</p>
      )}
      <ol className="azkar-library-list">
        {group.texts.map(({ text, target }, index) => {
          const value = counts.get(index) ?? 0;
          const order = arabicNumber.format(index + 1);
          const complete = value >= target;
          return (
            <li key={`${storageKey}:${index}`}>
              <p>{text}</p>
              <div className="azkar-library-counter" data-complete={complete}>
                <button
                  className="icon-button"
                  type="button"
                  aria-label={`زيادة عدّ النص ${order}`}
                  disabled={!tallies || tallies === "failed" || complete}
                  onClick={() => void count(index, 1)}
                >
                  {complete ? (
                    <Check size={18} aria-hidden />
                  ) : (
                    <Plus size={18} aria-hidden />
                  )}
                </button>
                <output aria-label={`عدّ النص ${order}`}>
                  <bdi>
                    {arabicNumber.format(value)} / {arabicNumber.format(target)}
                  </bdi>
                </output>
                <button
                  className="icon-button"
                  type="button"
                  aria-label={`إنقاص عدّ النص ${order}`}
                  disabled={!value}
                  onClick={() => void count(index, -1)}
                >
                  <Minus size={18} aria-hidden />
                </button>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export function AzkarLibrary({
  initialGroup,
}: {
  initialGroup?: string | undefined;
}) {
  const [storageKey, setStorageKey] = useState(() =>
    azkarLibraryGroup(initialGroup) ? initialGroup! : library[0]!.id,
  );
  const group = azkarLibraryGroup(storageKey)!;
  const day = baghdadDate(new Date(useClock(15_000))).key;

  return (
    <section
      className="surface devotional-card"
      aria-labelledby="azkar-library-title"
    >
      <h2 id="azkar-library-title">مكتبة الأذكار</h2>
      <p className="text-muted">
        العدّاد يتوقّف عند عدد التكرارات المنشور في المصدر. هذه الأعداد قيد
        المراجعة؛ للأعداد الموثّقة افتح العدّاد الموثّق حيث يتوفّر.
      </p>
      {azkarGroups.includes(group.id as AzkarGroup) && (
        <a className="text-link" href={`#worship/azkar/${group.id}`}>
          فتح العدّاد الموثّق
        </a>
      )}
      <label className="prayer-form">
        مجموعة الأذكار
        <select
          value={group.id}
          onChange={(event) => {
            const next = library.find(({ id }) => id === event.target.value);
            if (next) setStorageKey(next.id);
          }}
        >
          {library.map(({ id, title }) => (
            <option key={id} value={id}>
              {title}
            </option>
          ))}
        </select>
      </label>
      <AzkarTextCounters group={group} storageKey={storageKey} day={day} />
      <a
        className="text-link"
        href={azkarSource.repository}
        rel="noreferrer"
        target="_blank"
      >
        المستودع الأصلي
      </a>
    </section>
  );
}
