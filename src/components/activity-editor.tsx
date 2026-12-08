import { useState, type FormEvent, type ReactNode } from "react";
import { ActivityError } from "../domain/activity-repository";
import {
  categoryOptions,
  kinds,
  type ActivityDraft,
  type Anchor,
  type Recurrence,
} from "../domain/activities";
import { parseClock } from "../domain/dates";
import { eventLabels } from "../domain/prayer-times";
import { activities } from "../domain/storage";
import { Sheet } from "./sheet";

const weekNames = [
  "الأحد",
  "الاثنين",
  "الثلاثاء",
  "الأربعاء",
  "الخميس",
  "الجمعة",
  "السبت",
];
const recurrenceLabels: Record<Recurrence["type"], string> = {
  once: "مرة واحدة",
  daily: "يوميًا",
  weekly: "أيام من الأسبوع",
  monthly: "أيام من الشهر الميلادي",
  hijri: "أيام من الشهر الهجري",
  interval: "كل عدد من الأيام",
};
const anchorLabels = {
  fixed: "وقت ثابت",
  ...eventLabels,
  wake: "الاستيقاظ",
  bedtime: "الذهاب للنوم",
};

function clock(minute: number) {
  return `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
}

export function AnchorField({
  label,
  name,
  initial,
}: {
  label: string;
  name: string;
  initial: Anchor | null;
}) {
  const [type, setType] = useState<Anchor["type"] | "none">(
    initial?.type ?? "none",
  );
  return (
    <div className="prayer-fields activity-fields">
      <label>
        {label}
        <select
          name={`${name}Type`}
          value={type}
          onChange={(event) => setType(event.target.value as typeof type)}
        >
          <option value="none">بدون وقت محدد</option>
          {Object.entries(anchorLabels).map(([key, value]) => (
            <option key={key} value={key}>
              {value}
            </option>
          ))}
        </select>
      </label>
      {type === "fixed" && (
        <label>
          الساعة
          <input
            name={`${name}Minute`}
            type="time"
            required
            defaultValue={clock(
              initial?.type === "fixed" ? initial.minute : 9 * 60,
            )}
          />
        </label>
      )}
      {type !== "none" && type !== "fixed" && (
        <label>
          فرق الدقائق عن الموعد
          <input
            name={`${name}Offset`}
            type="number"
            min={-720}
            max={720}
            step={1}
            required
            defaultValue={
              initial && initial.type !== "fixed" ? initial.offset : 0
            }
          />
        </label>
      )}
    </div>
  );
}

function readAnchor(form: FormData, name: string): Anchor | null {
  const type = form.get(`${name}Type`) as Anchor["type"] | "none" | null;
  if (!type || type === "none") return null;
  if (type === "fixed")
    return { type, minute: parseClock(String(form.get(`${name}Minute`))) };
  return { type, offset: Number(form.get(`${name}Offset`)) };
}

function RecurrenceFields({ initial }: { initial: Recurrence }) {
  const [type, setType] = useState(initial.type);
  return (
    <>
      <label>
        التكرار
        <select
          name="recurrence"
          value={type}
          onChange={(event) => setType(event.target.value as typeof type)}
        >
          {Object.entries(recurrenceLabels).map(([key, value]) => (
            <option key={key} value={key}>
              {value}
            </option>
          ))}
        </select>
      </label>
      {type === "weekly" && (
        <fieldset>
          <legend>الأيام من الأسبوع</legend>
          <div className="weekday-options">
            {weekNames.map((label, value) => (
              <label className="checkbox-row" key={label}>
                <input
                  name="weekday"
                  value={value}
                  type="checkbox"
                  defaultChecked={
                    initial.type === "weekly" && initial.days.includes(value)
                  }
                />{" "}
                {label}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {(type === "monthly" || type === "hijri") && (
        <label>
          أرقام أيام الشهر
          <input
            name="monthDays"
            required
            maxLength={100}
            defaultValue={
              "days" in initial && initial.type !== "weekly"
                ? initial.days.join("، ")
                : "1"
            }
          />
          <small>افصل الأرقام بفاصلة، مثل ١٣، ١٤، ١٥.</small>
        </label>
      )}
      {type === "interval" && (
        <label>
          يتكرر كل كم يوم؟
          <input
            name="interval"
            type="number"
            min={1}
            max={365}
            required
            defaultValue={initial.type === "interval" ? initial.interval : 2}
          />
        </label>
      )}
    </>
  );
}

function readRecurrence(form: FormData): Recurrence {
  const type = form.get("recurrence") as Recurrence["type"];
  if (type === "weekly")
    return { type, days: form.getAll("weekday").map(Number) };
  if (type === "interval")
    return { type, interval: Number(form.get("interval")) };
  if (type === "monthly" || type === "hijri")
    return {
      type,
      days: [
        ...new Set(
          String(form.get("monthDays"))
            .split(/[،,\s]+/)
            .filter(Boolean)
            .map((token) =>
              Number(
                token.replace(/[٠-٩۰-۹]/g, (digit) =>
                  String(
                    digit.charCodeAt(0) -
                      (digit <= "٩" ? "٠" : "۰").charCodeAt(0),
                  ),
                ),
              ),
            ),
        ),
      ],
    };
  return { type };
}

function DefinitionForm({
  draft,
  id,
  templateId,
  close,
}: {
  draft: ActivityDraft;
  id?: string | undefined;
  templateId?: string | undefined;
  close: () => void;
}) {
  const [fasting, setFasting] = useState(draft.fasting);
  const [kind, setKind] = useState(draft.kind);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setMessage("");
    const form = new FormData(event.currentTarget);
    const text = (field: string) => String(form.get(field) ?? "");
    try {
      const checklist = [
        ...new Set(
          text("checklist")
            .split("\n")
            .map((line) => line.trim())
            .filter(Boolean),
        ),
      ].map(
        (label) =>
          draft.checklist.find((item) => item.label === label) ?? {
            id: crypto.randomUUID(),
            label,
          },
      );
      await activities.saveDefinition(
        {
          name: text("name"),
          description: text("description"),
          notes: text("notes"),
          kind,
          category: text("category"),
          unit: text("unit"),
          priority: Number(form.get("priority")) as ActivityDraft["priority"],
          order: Number(form.get("order")),
          duration: Number(form.get("duration")),
          target: Number(form.get("target")),
          minimum: Number(form.get("minimum")),
          checklist,
          recurrence: readRecurrence(form),
          startDay: text("startDay"),
          start: readAnchor(form, "start"),
          end: readAnchor(form, "end"),
          fasting,
          reminder: {
            enabled: form.has("reminder"),
            offset: Number(form.get("reminderOffset")),
            atTime: form.has("reminderAtTime"),
          },
        },
        { ...(id ? { id } : {}), ...(templateId ? { templateId } : {}) },
      );
      close();
    } catch (error) {
      setMessage(
        error instanceof ActivityError
          ? error.message
          : "تعذّر حفظ النشاط. أعد المحاولة.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      className="prayer-form activity-form"
      onSubmit={(event) => void submit(event)}
    >
      <label>
        اسم النشاط
        <input name="name" required maxLength={100} defaultValue={draft.name} />
      </label>
      <div className="prayer-fields activity-fields">
        <label>
          النوع
          <select
            value={kind}
            disabled={!!templateId || draft.kind === "deed" || !!id}
            onChange={(event) => setKind(event.target.value as typeof kind)}
          >
            {Object.entries(kinds).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          التصنيف
          <input
            name="category"
            list="activity-categories"
            required
            maxLength={40}
            defaultValue={draft.category}
          />
        </label>
        <datalist id="activity-categories">
          {categoryOptions.map((value) => (
            <option key={value} value={value} />
          ))}
        </datalist>
      </div>
      <label>
        تاريخ البدء
        <input
          name="startDay"
          type="date"
          required
          defaultValue={draft.startDay}
        />
      </label>
      <RecurrenceFields initial={draft.recurrence} />
      {kind === "deed" && (
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={fasting}
            onChange={(event) => setFasting(event.target.checked)}
          />{" "}
          نشاط صيام
        </label>
      )}
      <details
        className="devotional-details"
        open={draft.start !== null || fasting}
      >
        <summary>الموعد والتذكير</summary>
        {fasting ? (
          <p className="text-muted">
            ترتبط نافذة الصيام بالفجر والمغرب في جدول الرمادي.
          </p>
        ) : (
          <>
            <AnchorField
              label="الوقت المفضّل أو بداية النافذة"
              name="start"
              initial={draft.start}
            />
            <AnchorField
              label="نهاية النافذة (اختياري)"
              name="end"
              initial={draft.end}
            />
            <p className="text-muted">
              الفرق الموجب بعد الموعد والسالب قبله. يمكن أن تمتد النافذة إلى
              اليوم التالي.
            </p>
          </>
        )}
        <label className="checkbox-row">
          <input
            type="checkbox"
            name="reminder"
            defaultChecked={draft.reminder.enabled}
          />{" "}
          موعد تذكير لهذا النشاط
        </label>
        <label>
          دقائق قبل الموعد
          <input
            name="reminderOffset"
            type="number"
            min={0}
            max={1440}
            required
            defaultValue={draft.reminder.offset}
          />
        </label>
        <label className="checkbox-row">
          <input
            name="reminderAtTime"
            type="checkbox"
            defaultChecked={draft.reminder.atTime}
          />{" "}
          تذكير إضافي عند الموعد
        </label>
        <p className="text-muted">
          يُرسل التذكير عند تفعيل الإشعارات على هذا الجهاز.
        </p>
      </details>
      <details className="devotional-details">
        <summary>الهدف والبنود الفرعية</summary>
        <div className="prayer-fields activity-fields">
          <label>
            وحدة القياس
            <input
              name="unit"
              required
              maxLength={32}
              defaultValue={draft.unit}
            />
          </label>
          <label>
            الهدف الشخصي
            <input
              name="target"
              type="number"
              min={0.01}
              max={10000}
              step="any"
              required
              defaultValue={draft.target}
            />
          </label>
          <label>
            الحد الأدنى الممكن
            <input
              name="minimum"
              type="number"
              min={0}
              max={10000}
              step="any"
              required
              defaultValue={draft.minimum}
            />
          </label>
          <label>
            المدة المتوقعة بالدقائق
            <input
              name="duration"
              type="number"
              min={0}
              max={1440}
              required
              defaultValue={draft.duration}
            />
          </label>
        </div>
        <label>
          البنود الفرعية، بند في كل سطر
          <textarea
            name="checklist"
            maxLength={3030}
            rows={3}
            defaultValue={draft.checklist.map((item) => item.label).join("\n")}
          />
        </label>
      </details>
      <details className="devotional-details">
        <summary>الأولوية والوصف والملاحظات</summary>
        <div className="prayer-fields activity-fields">
          <label>
            الأولوية
            <select name="priority" defaultValue={draft.priority}>
              <option value={0}>عادية</option>
              <option value={1}>مهمّة</option>
              <option value={2}>عالية</option>
            </select>
          </label>
          <label>
            الترتيب
            <input
              name="order"
              type="number"
              min={-999}
              max={999}
              step={1}
              required
              defaultValue={draft.order}
            />
          </label>
        </div>
        <label>
          الوصف
          <textarea
            name="description"
            rows={2}
            maxLength={1000}
            defaultValue={draft.description}
          />
        </label>
        <label>
          ملاحظات النشاط
          <textarea
            name="notes"
            rows={2}
            maxLength={1000}
            defaultValue={draft.notes}
          />
        </label>
      </details>
      {message && <p role="alert">{message}</p>}
      <button type="submit" className="primary-button" disabled={saving}>
        {templateId && !id ? "تفعيل العمل الصالح" : "حفظ النشاط"}
      </button>
    </form>
  );
}

export function ActivityEditor({
  draft,
  trigger,
  id,
  templateId,
}: {
  draft: ActivityDraft;
  trigger: ReactNode;
  id?: string | undefined;
  templateId?: string | undefined;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet
      title={
        id
          ? "تعديل النشاط"
          : templateId
            ? draft.name
            : `إضافة ${kinds[draft.kind]}`
      }
      description={
        id
          ? "يُطبَّق التعديل من اليوم. تحتفظ التسجيلات السابقة بأهدافها."
          : "اختر موعدًا أو اترك النشاط مرنًا."
      }
      trigger={trigger}
      open={open}
      onOpenChange={setOpen}
    >
      <DefinitionForm
        draft={draft}
        id={id}
        templateId={templateId}
        close={() => setOpen(false)}
      />
    </Sheet>
  );
}
