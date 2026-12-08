import { liveQuery } from "dexie";
import { useEffect, useState } from "react";
import { loadQuran, type QuranVerse } from "../domain/quran";

export function useLiveValue<K, T>(key: K, load: (key: K) => Promise<T>) {
  const [state, setState] = useState<{ key: K; value: T | "failed" }>();
  useEffect(() => {
    const subscription = liveQuery(() => load(key)).subscribe({
      next: (value) => setState({ key, value }),
      error: () => setState({ key, value: "failed" }),
    });
    return () => subscription.unsubscribe();
  }, [key, load]);
  return state && state.key === key ? state.value : undefined;
}

export function useQuranText() {
  const [attempt, setAttempt] = useState(0);
  const [text, setText] = useState<QuranVerse[] | "failed">();
  useEffect(() => {
    let active = true;
    void loadQuran().then(
      (verses) => {
        if (active) setText(verses);
      },
      () => {
        if (active) setText("failed");
      },
    );
    return () => {
      active = false;
    };
  }, [attempt]);
  return {
    text,
    retry: () => {
      setText(undefined);
      setAttempt((value) => value + 1);
    },
  };
}
