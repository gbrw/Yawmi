import { parse } from "valibot";
import { version as appVersion } from "../../package.json";
import { occurrenceId } from "./activities";
import { azkarGroups } from "./azkar";
import {
  backupByteLimit,
  backupFormat,
  backupSchema,
  backupTables,
  dataRevisions,
  databaseVersion,
  formatVersion,
  type Backup,
} from "./backup-schema";
import { addDays, baghdadDate, isFriday } from "./dates";
import type { YawmiDatabase } from "./preferences";
import { slots } from "./prayers";
import { mergeRanges, rangeCovered, readingAmount, verseCount } from "./quran";

export class BackupError extends Error {}

type BackupData = Backup["data"];
type TableName = (typeof backupTables)[number];

function invalid(message: string): never {
  throw new BackupError(message);
}
const generic = "صيغة النسخة أو إصدارها أو بياناتها غير متوافقة مع «يومي».";

function assertRelations(data: BackupData) {
  const definitions = new Map(data.activities.map((item) => [item.id, item]));
  const versions = new Map<string, BackupData["activityVersions"][number]>();
  const templates = new Set<string>();
  for (const version of data.activityVersions) {
    const definition = definitions.get(version.id);
    if (!definition || version.templateId !== definition.templateId)
      invalid("تحتوي النسخة على تعريف نشاط مفقود.");
    if ((versions.get(version.id)?.effectiveDay ?? "") < version.effectiveDay)
      versions.set(version.id, version);
  }
  for (const item of definitions.values()) {
    if (versions.get(item.id)?.effectiveDay !== item.currentSince)
      invalid("إصدارات الأنشطة غير مترابطة.");
    if (item.templateId) {
      if (templates.has(item.templateId))
        invalid("يوجد عمل اختياري مكرر في النسخة.");
      templates.add(item.templateId);
    }
  }
  const display = new Set<string>();
  for (const item of data.activityRecords) {
    const key = occurrenceId(item.activityId, item.displayDay);
    if (
      !definitions.has(item.activityId) ||
      definitions.get(item.activityId)?.templateId !==
        item.snapshot.templateId ||
      item.snapshot.id !== item.activityId ||
      item.id !== occurrenceId(item.activityId, item.day) ||
      display.has(key)
    ) {
      invalid("سجل الأنشطة يحتوي على موعد مكرر أو نشاط مفقود.");
    }
    display.add(key);
  }

  const friday = new Map(
    data.fridayChoices.map((row) => [row.day, row.choice]),
  );
  if (
    data.fridayChoices.some((row) => !isFriday(row.day)) ||
    data.fridayDevotion.some((row) => !isFriday(row.day))
  ) {
    invalid("يحتوي سجل الجمعة على تاريخ غير صالح.");
  }
  for (const record of data.prayerRecords) {
    if (record.performedAt !== null) {
      const performedDay = baghdadDate(new Date(record.performedAt)).key;
      if (
        record.performedAt > record.updatedAt ||
        (performedDay !== record.day &&
          !(record.slot === "witr" && performedDay === addDays(record.day, 1)))
      ) {
        invalid("يتضمّن سجل الصلاة توقيت أداء غير متوافق مع تاريخ التسجيل.");
      }
      if (
        record.status === "completed" &&
        ["fajr", "midday", "asr", "maghrib", "isha"].includes(record.slot) &&
        record.actual !== record.target
      ) {
        invalid("يتضمّن سجل فريضة عدد ركعات غير متوافق.");
      }
    }
    if (
      (record.slot === "friday-before" || record.slot === "friday-after") &&
      friday.get(record.day) !== "jumuah"
    ) {
      invalid("تحتوي النسخة على سجل نافلة جمعة بلا اختيار لصلاة الجمعة.");
    }
    if (record.slot.startsWith("dhuhr-") && isFriday(record.day)) {
      invalid("تحتوي النسخة على سنن ظهر يوم الجمعة في جدول غير متوافق.");
    }
  }

  const cycle = new Map(data.quranCycles.map((item) => [item.id, item]));
  const readings = new Map<string, BackupData["quranSessions"]>();
  for (const entry of data.quranSessions) {
    const cohort = entry.cycleId === null ? null : cycle.get(entry.cycleId);
    if (
      entry.cycleId !== null &&
      (!cohort ||
        (entry.range && !rangeCovered(cohort.coverage, ...entry.range)))
    ) {
      invalid("بعض جلسات القرآن مرتبطة بختمة مفقودة أو غير متوافقة.");
    }
    const list = readings.get(entry.day) ?? [];
    list.push(entry);
    readings.set(entry.day, list);
  }
  for (const record of data.quranDays) {
    const sessions = readings.get(record.day);
    if (
      !sessions?.length &&
      record.checked === true &&
      !record.minutes &&
      !record.coverage.length &&
      record.completedAt === null
    ) {
      continue;
    }
    if (
      !sessions?.length ||
      record.minutes !== sessions.reduce((sum, item) => sum + item.minutes, 0)
    ) {
      invalid("سجل القرآن اليومي لا يطابق الجلسات الموجودة في النسخة.");
    }
    const coverage = mergeRanges(
      sessions.flatMap((item) => (item.range ? [item.range] : [])),
    );
    if (
      JSON.stringify(record.coverage) !== JSON.stringify(coverage) ||
      (record.completedAt !== null) !==
        readingAmount(record) >= record.goal.target
    ) {
      invalid("تقدّم القرآن اليومي غير متوافق مع القراءة المسجّلة.");
    }
    readings.delete(record.day);
  }
  if (
    readings.size ||
    data.quranCycles.some(
      (item) =>
        (item.completedAt !== null) !==
        rangeCovered(item.coverage, 0, verseCount),
    )
  ) {
    invalid("تحتوي النسخة على قراءة بلا سجل أو ختمة غير متوافقة.");
  }

  const legalSeries = new Set([
    "quran",
    "friday:kahf",
    "friday:dua",
    ...slots.map((slot) => `prayer:${slot}`),
    ...azkarGroups.map((group) => `azkar:${group}`),
    ...definitions.keys(),
  ]);
  if (
    data.milestones.some(
      (item) =>
        !legalSeries.has(item.series) ||
        item.id !== `${item.series}:${item.length}`,
    ) ||
    data.growthProfiles.some((item) => !legalSeries.has(item.id))
  ) {
    invalid("تحتوي النسخة على إعداد نمو أو محطة مرتبطة بنشاط مفقود.");
  }
  const decided = new Set<string>();
  for (const item of data.recommendationHistory) {
    if (decided.has(item.day))
      invalid("تحتوي النسخة على أكثر من قرار توصية في اليوم نفسه.");
    decided.add(item.day);
    if (
      (!legalSeries.has(item.series) && item.series !== "template:dua") ||
      item.effectiveDay !==
        (item.decision === "accept" && item.action !== "keep"
          ? addDays(item.day, 1)
          : null)
    ) {
      invalid("يحتوي سجل التوصيات على قرار غير متوافق.");
    }
  }
}

export interface BackupPreview {
  filename: string;
  createdAt: number;
  appVersion: string;
  databaseVersion: number;
  total: number;
  inventory: {
    prayers: number;
    azkar: number;
    quran: number;
    friday: number;
    activities: number;
    activityHistory: number;
    reviews: number;
  };
}

export class BackupRepository {
  constructor(private readonly db: YawmiDatabase) {}

  async exportFile(now = Date.now()) {
    const tables = this.tables();
    const data = await this.db.transaction("r", tables, async () =>
      Object.fromEntries(
        await Promise.all(
          tables.map(async (table) => [table.name, await table.toArray()]),
        ),
      ),
    );
    const backup = this.validate({
      format: backupFormat,
      version: formatVersion,
      databaseVersion,
      appVersion,
      createdAt: now,
      sources: dataRevisions,
      data,
    });
    const content = JSON.stringify(backup, null, 2);
    if (new Blob([content]).size > backupByteLimit)
      invalid("النسخة أكبر من الحد المدعوم في هذا الإصدار.");
    return content;
  }

  async preview(file: File): Promise<BackupPreview> {
    const backup = await this.read(file);
    const { data } = backup;
    return {
      filename: file.name,
      createdAt: backup.createdAt,
      appVersion: backup.appVersion,
      databaseVersion: backup.databaseVersion,
      total: backupTables.reduce((sum, key) => sum + data[key].length, 0),
      inventory: {
        prayers: data.prayerRecords.length,
        azkar: data.azkarDays.length,
        quran: data.quranSessions.length,
        friday: data.fridayDevotion.length,
        activities: data.activities.length,
        activityHistory: data.activityRecords.length,
        reviews: data.weeklyReviews.length,
      },
    };
  }

  async restore(file: File, permission: "replace") {
    if (permission !== "replace")
      invalid("أكّد استبدال البيانات قبل الاستعادة.");
    const current = await this.read(file);
    const tables = this.tables();
    await this.db.transaction("rw", tables, async () => {
      for (const table of tables) {
        await table.clear();
        const rows = current.data[table.name as TableName];
        if (rows?.length) await table.bulkAdd(rows);
      }
    });
  }

  async reset(confirmation: string) {
    if (confirmation.trim() !== "حذف بيانات يومي")
      invalid("اكتب عبارة التأكيد كما تظهر.");
    const tables = this.tables();
    await this.db.transaction("rw", tables, async () => {
      for (const table of tables) await table.clear();
    });
  }

  private async read(file: File) {
    if (!file.size || file.size > backupByteLimit)
      invalid("اختر نسخة JSON بحجم لا يتجاوز ٦٤ ميغابايت.");
    let input: unknown;
    try {
      input = JSON.parse(await file.text());
    } catch {
      invalid("تعذّر قراءة الملف. اختر نسخة JSON صالحة من «يومي».");
    }
    return this.validate(input);
  }

  private validate(input: unknown) {
    let backup: Backup;
    try {
      backup = parse(backupSchema, input, { abortEarly: true });
    } catch {
      invalid(generic);
    }
    for (const table of this.tables()) {
      const keys = new Set<string>();
      const path = table.schema.primKey.keyPath;
      if (!path) invalid(generic);
      for (const value of backup.data[table.name as TableName]) {
        const item = value as Record<string, unknown>;
        const key = JSON.stringify(
          Array.isArray(path) ? path.map((field) => item[field]) : item[path],
        );
        if (keys.has(key)) invalid("تحتوي النسخة على سجل مكرر.");
        keys.add(key);
      }
    }
    assertRelations(backup.data);
    return backup;
  }

  private tables() {
    return backupTables.map((name) => this.db.table(name));
  }
}
