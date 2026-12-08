import { liveQuery } from "dexie";
import { useEffect } from "react";
import {
  currentDevice,
  notificationRoute,
  pushApi,
  retryRevocation,
  syncPush,
} from "../domain/push-client";
import { pushPlan } from "../domain/push-planner";
import { database } from "../domain/storage";
import { useLiveValue } from "./devotion-data";

export function NotificationRuntime() {
  const device = useLiveValue("runtime", currentDevice);
  const active =
    !!device &&
    device !== "failed" &&
    device.enabled &&
    !device.pendingRegistration;
  const revoking = !!device && device !== "failed" && !device.enabled;

  useEffect(() => {
    let active = true;
    const navigate = () => {
      const hash = window.location.hash;
      const id = /^#push\/([A-Za-z0-9_-]{43})$/.exec(hash)?.[1];
      if (!id) return;
      const replace = (route: string) => {
        if (active && window.location.hash === hash) {
          window.location.replace(route);
        }
      };
      void notificationRoute(id).then(replace, () => replace("#today"));
    };
    navigate();
    window.addEventListener("hashchange", navigate);
    return () => {
      active = false;
      window.removeEventListener("hashchange", navigate);
    };
  }, []);

  useEffect(() => {
    if (!pushApi || (!active && !revoking)) return;
    let unsubscribe: (() => void) | undefined;
    const refresh = () => {
      unsubscribe?.();
      if (revoking) {
        void retryRevocation().catch(() => undefined);
        return;
      }
      const subscription = liveQuery(() => pushPlan(database)).subscribe({
        next: (plan) => {
          void syncPush(plan.items).catch(() => undefined);
        },
        error: () => undefined,
      });
      unsubscribe = () => subscription.unsubscribe();
    };
    const visible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    refresh();
    window.addEventListener("online", refresh);
    document.addEventListener("visibilitychange", visible);
    const interval = window.setInterval(visible, 15 * 60_000);
    return () => {
      unsubscribe?.();
      window.removeEventListener("online", refresh);
      document.removeEventListener("visibilitychange", visible);
      window.clearInterval(interval);
    };
  }, [active, revoking]);
  return null;
}
