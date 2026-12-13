import { useState } from "react";
import { Minus, Plus } from "lucide-react";
import {
  azkarLibrary as library,
  countAzkarText,
  personalCountLimit,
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

export function AzkarLibrary({
  initialGroup,
}: {
  initialGroup?: string | undefined;
}) {
  const [group, setGroup] = useState(
    () => library.find(({ id }) => id === initialGroup) ?? library[0]!,
  );

  const day = baghdadDate(new Date(useClock(15_000))).key;
  const tallies = useLiveValue(`${day}/${group.id}`, loadTallies);
  const [error, setError] = useState(false);
  const counts = new Map(
    tallies && tallies !== "failed"
      ? tallies.map(({ entry, count }) => [entry, count])
      : [],
  );

  async function count(entry: number, step: 1 | -1) {
    try {
      await countAzkarText(database, group.id, entry, step);
      setError(false);
    } catch {
      setError(true);
    }
  }

  return (
    <section
      className="surface devotional-card"
      aria-labelledby="azkar-library-title"
    >
      <h2 id="azkar-library-title">مكتبة الأذكار</h2>
      <p className="text-muted">
        نصوص المصدر كاملة، وبعضها بعده قيد المراجعة. العدّاد شخصي لليوم، من دون
        عدد تكرار محدّد.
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
            if (next) setGroup(next);
          }}
        >
          {library.map(({ id, title }) => (
            <option key={id} value={id}>
              {title}
            </option>
          ))}
        </select>
      </label>
      <h3 className="azkar-library-heading">
        {group.title} · {arabicNumber.format(group.texts.length)} نصًا
      </h3>
      {(error || tallies === "failed") && (
        <p role="alert">تعذّر حفظ العدّ الشخصي أو فتحه.</p>
      )}
      <ol className="azkar-library-list">
        {group.texts.map((text, index) => {
          const value = counts.get(index) ?? 0;
          const order = arabicNumber.format(index + 1);
          return (
            <li key={`${group.id}:${index}`}>
              <p>{text}</p>
              <div className="azkar-library-counter">
                <button
                  className="icon-button"
                  type="button"
                  aria-label={`زيادة عدّ النص ${order}`}
                  disabled={
                    !tallies ||
                    tallies === "failed" ||
                    value >= personalCountLimit
                  }
                  onClick={() => void count(index, 1)}
                >
                  <Plus size={18} aria-hidden />
                </button>
                <output aria-label={`عدّ النص ${order}`}>
                  {arabicNumber.format(value)}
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
