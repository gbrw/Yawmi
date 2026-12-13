import data from "../data/azkar.json";

export type AzkarGroup = keyof typeof data.groups;
export const azkarGroups = [
  "morning",
  "evening",
  "bedtime",
] as const satisfies readonly AzkarGroup[];
export const azkarLabels: Record<AzkarGroup, string> = {
  morning: "أذكار الصباح",
  evening: "أذكار المساء",
  bedtime: "أذكار النوم",
};
export interface Dhikr {
  id: string;
  text?: string;
  quranSurahs?: number[];
  quranVerse?: number[];
  count: number;
  reference: { label: string; url: string };
}
export const azkar: Record<AzkarGroup, Dhikr[]> = data.groups;
export const azkarSource = data.source;
export const azkarReview = data.review;
const versionOneLengths = { morning: 7, evening: 4, bedtime: 7 };

export function azkarItems(group: AzkarGroup, version = azkarSource.version) {
  return version === 1
    ? azkar[group].slice(0, versionOneLengths[group])
    : azkar[group];
}

export interface AzkarDay {
  day: string;
  group: AzkarGroup;
  active: number;
  counts: Record<string, number>;
  undo: string[];
  completedAt: number | null;
  checked?: boolean | undefined;
  sourceVersion: number;
}

export function emptyAzkar(day: string, group: AzkarGroup): AzkarDay {
  return {
    day,
    group,
    active: 0,
    counts: {},
    undo: [],
    completedAt: null,
    sourceVersion: azkarSource.version,
  };
}
