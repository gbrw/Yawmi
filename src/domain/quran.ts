import index from "../data/quran-index.json";

export const { surahs, pages, verseCount } = index;
export const alKahf = surahs[17]!;
export const quranAttribution = "مشروع تنزيل · النص العثماني ١٫١";
export type VerseRange = [start: number, end: number];
export type ReadingUnit = "pages" | "verses" | "minutes";
export interface ReadingGoal {
  unit: ReadingUnit;
  target: number;
}
export const defaultReadingGoal: ReadingGoal = { unit: "verses", target: 5 };
export const readingUnits: Record<ReadingUnit, string> = {
  pages: "صفحات",
  verses: "آيات",
  minutes: "دقائق",
};
export const goalLimits: Record<ReadingUnit, number> = {
  pages: pages.length,
  verses: verseCount,
  minutes: 1440,
};

export interface QuranDay {
  day: string;
  coverage: VerseRange[];
  minutes: number;
  goal: ReadingGoal;
  completedAt: number | null;
  checked?: boolean | undefined;
}

export interface QuranCycle {
  id: number;
  coverage: VerseRange[];
  startedAt: number;
  completedAt: number | null;
}

export interface QuranVerse {
  surah: number;
  number: number;
  text: string;
}

export function verseIndex(surah: number, number: number) {
  const chapter = surahs[surah - 1];
  return chapter &&
    Number.isInteger(number) &&
    number >= 1 &&
    chapter.start + number <= chapter.end
    ? chapter.start + number - 1
    : undefined;
}

export function parseQuran(text: string): QuranVerse[] {
  const verses: QuranVerse[] = [];
  for (const line of text.split("\n")) {
    if (!line || line.startsWith("#")) continue;
    const [surahsValue, numberValue, body] = line.split("|");
    const surah = Number(surahsValue),
      number = Number(numberValue);
    if (!body || verseIndex(surah, number) !== verses.length) {
      throw new Error("Invalid Quran text");
    }
    verses.push({ surah, number, text: body });
  }
  if (verses.length !== verseCount) throw new Error("Incomplete Quran text");
  return verses;
}

let corpus: Promise<QuranVerse[]> | undefined;
export function loadQuran() {
  corpus ??= fetch(`${import.meta.env.BASE_URL}sources/quran-uthmani.txt`)
    .then(async (response) => {
      if (!response.ok) throw new Error("Quran text unavailable");
      return parseQuran(await response.text());
    })
    .catch((error: unknown) => {
      corpus = undefined;
      throw error;
    });
  return corpus;
}

export function mergeRanges(ranges: VerseRange[]): VerseRange[] {
  const merged: VerseRange[] = [];
  for (const [start, end] of [...ranges].sort((a, b) => a[0] - b[0])) {
    const last = merged.at(-1);
    if (last && last[1] >= start) last[1] = Math.max(last[1], end);
    else merged.push([start, end]);
  }
  return merged;
}

export function subtractRanges(
  coverage: VerseRange[],
  removed: VerseRange[],
): VerseRange[] {
  const remaining: VerseRange[] = [];
  let next = 0;
  for (const [start, end] of coverage) {
    let cursor = start;
    while (next < removed.length && removed[next]![1] <= cursor) next++;
    for (let index = next; index < removed.length; index++) {
      const [from, through] = removed[index]!;
      if (from >= end || cursor >= end) break;
      if (from > cursor) remaining.push([cursor, from]);
      cursor = Math.max(cursor, through);
    }
    if (cursor < end) remaining.push([cursor, end]);
  }
  return remaining;
}

export function rangeCovered(ranges: VerseRange[], start: number, end: number) {
  return ranges.some((range) => range[0] <= start && range[1] >= end);
}

export function versesRead(ranges: VerseRange[]) {
  return ranges.reduce((count, [start, end]) => count + end - start, 0);
}

export function readingAmount(day: QuranDay) {
  switch (day.goal.unit) {
    case "minutes":
      return day.minutes;
    case "verses":
      return versesRead(day.coverage);
    case "pages":
      return pages.filter((start, i) =>
        rangeCovered(day.coverage, start, pages[i + 1] ?? verseCount),
      ).length;
  }
}

export function pageAt(position: number) {
  return pages.findLastIndex((start) => start <= position);
}

export function verseLabel(position: number) {
  const chapter = surahs.find(
    (surah) => position >= surah.start && position < surah.end,
  );
  return (
    chapter && { name: chapter.name, number: position - chapter.start + 1 }
  );
}
