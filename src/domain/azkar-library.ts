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

function azkarEntry(group: string, entry: number) {
  return azkarLibrary.find(({ id }) => id === group)?.texts[entry];
}

export function validAzkarEntry(group: string, entry: number) {
  return azkarEntry(group, entry) !== undefined;
}

export async function countAzkarText(
  db: YawmiDatabase,
  group: string,
  entry: number,
  step: 1 | -1,
  now = Date.now(),
) {
  const item = azkarEntry(group, entry);
  if (!item) throw new Error("Invalid Azkar text");
  const day = baghdadDate(new Date(now)).key;
  const key = [day, group, entry] as const;
  await db.transaction("rw", db.azkarTallies, async () => {
    const current = await db.azkarTallies.get([...key]);
    const previous = current?.count ?? 0;
    if (step === 1 && previous >= item.target) return;
    const count = previous + step;
    if (count > 0) await db.azkarTallies.put({ day, group, entry, count });
    else await db.azkarTallies.delete([...key]);
  });
}
