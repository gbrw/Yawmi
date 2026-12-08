import type { ActivityDraft } from "./activities";

export function newActivity(
  kind: ActivityDraft["kind"],
  day: string,
): ActivityDraft {
  return {
    kind,
    name: "",
    category: kind === "deed" ? "عمل صالح مخصص" : "شخصي",
    description: "",
    notes: "",
    unit: "مرة",
    target: 1,
    minimum: 1,
    priority: 0,
    order: 0,
    duration: 0,
    checklist: [],
    recurrence: { type: kind === "task" ? "once" : "daily" },
    startDay: day,
    start: null,
    end: null,
    reminder: { enabled: false, offset: 0 },
    fasting: false,
  };
}

export const deeds: {
  id: string;
  name: string;
  details: Partial<ActivityDraft> &
    Pick<ActivityDraft, "category" | "description">;
}[] = [
  {
    id: "qiyam",
    name: "قيام الليل",
    details: {
      category: "صلاة",
      description: "وقت شخصي لقيام الليل بين العشاء وفجر اليوم التالي.",
      unit: "ركعة",
      target: 2,
      start: { type: "isha", offset: 0 },
      end: { type: "fajr", offset: 0 },
    },
  },
  {
    id: "fast-week",
    name: "صيام الاثنين والخميس",
    details: {
      category: "صيام",
      description: "صيام تطوّعي يومي الاثنين والخميس في الأيام المتاحة.",
      unit: "يوم",
      fasting: true,
      recurrence: { type: "weekly", days: [1, 4] },
    },
  },
  {
    id: "fast-white",
    name: "صيام الأيام البيض",
    details: {
      category: "صيام",
      description: "صيام الأيام ١٣ و١٤ و١٥ حسب التقويم الهجري المضبوط.",
      unit: "يوم",
      fasting: true,
      recurrence: { type: "hijri", days: [13, 14, 15] },
    },
  },
  {
    id: "charity",
    name: "الصدقة",
    details: {
      category: "إحسان",
      description: "وقت تختاره لصدقة بحسب استطاعتك.",
      recurrence: { type: "interval", interval: 7 },
    },
  },
  {
    id: "istighfar",
    name: "الاستغفار",
    details: { category: "ذكر ودعاء", description: "ذكر تختار له هدفًا شخصيًا." },
  },
  {
    id: "salawat",
    name: "الصلاة على النبي ﷺ",
    details: {
      category: "ذكر ودعاء",
      description: "ورد شخصي للصلاة على النبي ﷺ.",
    },
  },
  {
    id: "family",
    name: "صلة الرحم",
    details: {
      category: "إحسان",
      description: "اتصال أو زيارة أو تواصل مع الأقارب.",
      recurrence: { type: "interval", interval: 7 },
    },
  },
  {
    id: "parents",
    name: "بر الوالدين",
    details: { category: "إحسان", description: "وقت تختاره للتواصل أو العون." },
  },
  {
    id: "learning",
    name: "طلب العلم",
    details: {
      category: "علم وقرآن",
      description: "جلسة قصيرة للقراءة أو الاستماع أو الدراسة.",
      unit: "دقيقة",
      target: 10,
      minimum: 5,
    },
  },
  {
    id: "memorize",
    name: "حفظ القرآن",
    details: {
      category: "علم وقرآن",
      description: "احفظ المقدار الذي تختاره.",
      unit: "آية",
    },
  },
  {
    id: "revise",
    name: "مراجعة القرآن",
    details: {
      category: "علم وقرآن",
      description: "راجع جزءًا مما حفظته.",
      unit: "آية",
    },
  },
  {
    id: "reflection",
    name: "محاسبة النفس",
    details: {
      category: "مراجعة شخصية",
      description: "وقت قصير للتأمل في اليوم وكتابة ملاحظة.",
    },
  },
  {
    id: "dua",
    name: "الدعاء",
    details: { category: "ذكر ودعاء", description: "وقت تختاره للدعاء." },
  },
];
