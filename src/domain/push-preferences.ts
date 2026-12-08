import { azkarGroups, azkarLabels } from "./azkar";
import { slots } from "./prayers";

const prayerLabels = [
  "سنة الفجر",
  "فرض الفجر",
  "الضحى",
  "سنة الظهر القبلية الأولى",
  "سنة الظهر القبلية الثانية",
  "نافلة قبل الجمعة",
  "فرض الظهر",
  "سنة الظهر البعدية",
  "نافلة بعد الجمعة",
  "العصر",
  "المغرب",
  "سنة المغرب",
  "العشاء",
  "سنة العشاء",
  "الشفع والوتر",
] as const;
export const prayerChannels = [
  ...slots.map((slot, i) => ({
    key: `prayer:${slot}`,
    label: prayerLabels[i]!,
  })),
  { key: "prayer:jumuah", label: "صلاة الجمعة" },
];
export const devotionChannels = [
  ...azkarGroups.map((group) => ({
    key: `azkar:${group}`,
    label: azkarLabels[group],
  })),
  { key: "quran", label: "ورد القرآن" },
  { key: "review", label: "المراجعة الأسبوعية" },
];
export const channels = [...prayerChannels, ...devotionChannels].map(
  (item) => item.key,
);
export interface ReminderRule {
  enabled: boolean;
  atTime: boolean;
  before: number | null;
}
export interface PushPreferences {
  id: "push";
  rules: Record<string, ReminderRule>;
  quiet: { enabled: boolean; from: number; to: number; allowPrayers: boolean };
}
export const defaultRule: ReminderRule = {
  enabled: false,
  atTime: true,
  before: null,
};
export const defaultPush: PushPreferences = {
  id: "push",
  rules: {},
  quiet: { enabled: false, from: 22 * 60, to: 6 * 60, allowPrayers: true },
};

export function validPush(value: PushPreferences) {
  const integer = (number: number, minimum: number, maximum: number) =>
    Number.isInteger(number) && number >= minimum && number <= maximum;
  return (
    typeof value.quiet.enabled === "boolean" &&
    typeof value.quiet.allowPrayers === "boolean" &&
    integer(value.quiet.from, 0, 1439) &&
    integer(value.quiet.to, 0, 1439) &&
    (!value.quiet.enabled || value.quiet.from !== value.quiet.to) &&
    Object.entries(value.rules).every(
      ([key, rule]) =>
        channels.includes(key) &&
        typeof rule.enabled === "boolean" &&
        typeof rule.atTime === "boolean" &&
        (rule.before === null || integer(rule.before, 1, 1440)) &&
        (!rule.enabled || rule.atTime || rule.before !== null),
    )
  );
}
