import library from "../data/azkar-library.json";
import { baghdadDate } from "./dates";
import type { YawmiDatabase } from "./preferences";

export const azkarLibrary = library;
export const personalCountLimit = 9999;

export interface AzkarTally {
  day: string;
  group: string;
  entry: number;
  count: number;
}

export function validAzkarEntry(group: string, entry: number) {
  const texts = azkarLibrary.find(({ id }) => id === group)?.texts;
  return Number.isInteger(entry) && texts?.[entry] !== undefined;
}

export async function countAzkarText(
  db: YawmiDatabase,
  group: string,
  entry: number,
  step: 1 | -1,
  now = Date.now(),
) {
  if (!validAzkarEntry(group, entry)) throw new Error("Invalid Azkar text");
  const day = baghdadDate(new Date(now)).key;
  const key = [day, group, entry] as const;
  await db.transaction("rw", db.azkarTallies, async () => {
    const current = await db.azkarTallies.get([...key]);
    const count = Math.min(personalCountLimit, (current?.count ?? 0) + step);
    if (count > 0) await db.azkarTallies.put({ day, group, entry, count });
    else await db.azkarTallies.delete([...key]);
  });
}
