import { useState } from "react";
import library from "../data/azkar-library.json";
import { azkarGroups, azkarSource, type AzkarGroup } from "../domain/azkar";
import { arabicNumber } from "../domain/dates";

export function AzkarLibrary({
  initialGroup,
}: {
  initialGroup?: string | undefined;
}) {
  const [group, setGroup] = useState(
    () => library.find(({ id }) => id === initialGroup) ?? library[0]!,
  );

  return (
    <section
      className="surface devotional-card"
      aria-labelledby="azkar-library-title"
    >
      <h2 id="azkar-library-title">مكتبة الأذكار</h2>
      <p className="text-muted">
        نصوص المصدر كاملة للقراءة. هذه النسخة لم تُراجع بالكامل، وقد يختلف نصها
        عن الأذكار الموثّقة في العدّاد.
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
      <ol className="azkar-library-list">
        {group.texts.map((text, index) => (
          <li key={`${group.id}:${index}`}>{text}</li>
        ))}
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
