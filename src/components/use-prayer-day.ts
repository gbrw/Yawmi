import { liveQuery } from "dexie";
import { useEffect, useState } from "react";
import { prayers } from "../domain/storage";

type DayData = Awaited<ReturnType<typeof prayers.day>>;
type DayState = { day: string; data: DayData | "failed" };

export function usePrayerDay(day: string) {
  const [state, setState] = useState<DayState>();
  useEffect(() => {
    const subscription = liveQuery(() => prayers.day(day)).subscribe({
      next: (data) => setState({ day, data }),
      error: () => setState({ day, data: "failed" }),
    });
    return () => subscription.unsubscribe();
  }, [day]);
  return state?.day === day ? state.data : undefined;
}

export function useClock(interval: number) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    let timer: number | undefined;
    function update() {
      window.clearTimeout(timer);
      if (document.visibilityState === "hidden") return;
      const time = Date.now();
      setNow(time);
      timer = window.setTimeout(update, interval - (time % interval));
    }
    update();
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, [interval]);
  return now;
}
