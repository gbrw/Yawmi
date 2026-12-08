import { useEffect } from "react";
import { baghdadDate } from "../domain/dates";
import { reviews } from "../domain/storage";
import { useLiveValue } from "./devotion-data";

const loadReview = () => reviews.snapshot();

export function reviewDate(day: string) {
  return baghdadDate(new Date(`${day}T12:00:00Z`)).gregorian;
}

export function useReviewSnapshot(now: number) {
  const snapshot = useLiveValue(Math.floor(now / 900_000), loadReview);
  const earned =
    snapshot && snapshot !== "failed" ? snapshot.notSaved : undefined;
  useEffect(() => {
    if (earned?.length)
      void reviews.rememberMilestones(earned).catch(() => {
        // Calculated milestones remain visible and can persist on the next read.
      });
  }, [earned]);
  return snapshot;
}
