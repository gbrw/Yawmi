import { useState, type FormEvent } from "react";
import { CircleCheck, Pencil } from "lucide-react";
import { ActivityError } from "../domain/activity-repository";
import {
  kinds,
  statusNames,
  type Completion,
  type Occurrence,
} from "../domain/activities";
import {
  addDays,
  arabicNumber,
  baghdadDate,
  clockLabel,
  localInstant,
  parseClock,
  timeInput,
} from "../domain/dates";
import { activities } from "../domain/storage";
import { Sheet } from "./sheet";
import { QuickCheck } from "./quick-check";

const recordStatuses = [
  "completed",
  "partial",
  "missed",
  "exempt",
  "postponed",
] as const;
const reasonLabels = {
  fastDate: "يوم غير متاح لصيام التطوّع",
  ramadanFast: "لا يُجدول صيام تطوّع مستقل في رمضان",
  duplicateFast: "يوجد صيام مجدول لهذا اليوم",
  unknownTime: "الوقت المرجعي غير متاح",
  invalidWindow: "راجع بداية النافذة ونهايتها",
};
const dateLabel = (day: string) =>
  baghdadDate(new Date(`${day}T12:00:00Z`)).gregorian;

function ActivityCheckIn({
  item,
  close,
}: {
  item: Occurrence;
  close: () => void;
}) {
  const [openedAt] = useState(Date.now);
  const { definition, record } = item;
  const today = baghdadDate(new Date(openedAt)).key;
  const [mode, setMode] = useState<"record" | "move">(
    item.displayDay > today ? "move" : "record",
  );
  const [status, setStatus] = useState<Completion | "unrecorded">(
    record?.status ?? "completed",
  );
  const initialPerformedAt =
    record?.performedAt ?? (item.displayDay === today ? openedAt : null);
  const initialTime =
    initialPerformedAt === null ? "" : timeInput(initialPerformedAt);
  const initialDay =
    initialPerformedAt === null
      ? item.displayDay
      : baghdadDate(new Date(initialPerformedAt)).key;
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const performed = status === "completed" || status === "partial";
  const overnight =
    item.until !== null &&
    baghdadDate(new Date(item.until)).key > item.displayDay;
  const canMove =
    !definition.fasting &&
    item.state !== "completed" &&
    item.state !== "partial";
  const dayBefore =
    item.at !== null && baghdadDate(new Date(item.at)).key < item.displayDay;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError("");
    setSaving(true);
    try {
      if (mode === "move") {
        const time = String(form.get("moveTime") ?? "");
        await activities.move(
          definition.id,
          item.day,
          item.displayDay,
          String(form.get("moveDay")),
          time ? { type: "fixed", minute: parseClock(time) } : null,
        );
      } else {
        const chosenTime = String(form.get("performedTime") ?? "");
        const chosenDay = String(form.get("performedDay") ?? item.displayDay);
        await activities.saveEntry(definition.id, item.day, item.displayDay, {
          status: status === "unrecorded" ? null : status,
          actual: performed ? Number(form.get("actual")) : null,
          performedAt: performed
            ? chosenTime === initialTime &&
              chosenDay === initialDay &&
              initialPerformedAt !== null
              ? initialPerformedAt
              : localInstant(chosenDay, parseClock(chosenTime))
            : null,
          checked: form.getAll("checked").map(String),
          notes: String(form.get("notes") ?? ""),
        });
      }
      close();
    } catch (failure) {
      setError(
        failure instanceof ActivityError
          ? failure.message
          : "تعذّر حفظ النشاط. حاول مرة أخرى.",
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
      {definition.description && <p>{definition.description}</p>}
      {definition.notes && <p className="text-muted">{definition.notes}</p>}
      {item.displayDay <= today && canMove && (
        <div className="devotional-actions">
          <button
            className="secondary-button"
            type="button"
            aria-pressed={mode === "record"}
            onClick={() => setMode("record")}
          >
            التسجيل
          </button>
          <button
            className="secondary-button"
            type="button"
            aria-pressed={mode === "move"}
            onClick={() => setMode("move")}
          >
            إعادة الجدولة
          </button>
        </div>
      )}
      {mode === "move" ? (
        <>
          <label>
            التاريخ الجديد
            <input
              name="moveDay"
              type="date"
              min={today}
              defaultValue={item.displayDay < today ? today : item.displayDay}
              required
            />
          </label>
          <label>
            وقت جديد (اختياري)
            <input
              name="moveTime"
              type="time"
              defaultValue={
                record?.override?.type === "fixed" && item.at !== null
                  ? timeInput(item.at)
                  : ""
              }
            />
          </label>
          <p className="text-muted">
            اترك الوقت فارغًا لاستخدام موعد النشاط المعتاد.
          </p>
        </>
      ) : (
        <>
          <label>
            حالة النشاط
            <select
              value={status}
              onChange={(event) =>
                setStatus(event.target.value as typeof status)
              }
            >
              {recordStatuses.map((value) => (
                <option key={value} value={value}>
                  {statusNames[value]}
                </option>
              ))}
              <option value="unrecorded">غير مسجّل</option>
            </select>
          </label>
          {performed && (
            <>
              <label>
                الكمية الفعلية ({definition.unit})
                <input
                  key={status}
                  name="actual"
                  type="number"
                  min={0}
                  max={100000}
                  step="any"
                  required
                  defaultValue={
                    record?.status === status
                      ? (record.actual ?? 0)
                      : status === "completed"
                        ? definition.target
                        : 0
                  }
                />
              </label>
              {(overnight || dayBefore) && (
                <label>
                  يوم الأداء
                  <select name="performedDay" defaultValue={initialDay}>
                    {dayBefore && (
                      <option value={addDays(item.displayDay, -1)}>
                        اليوم السابق
                      </option>
                    )}
                    <option value={item.displayDay}>يوم النشاط</option>
                    {overnight && (
                      <option value={addDays(item.displayDay, 1)}>
                        اليوم التالي
                      </option>
                    )}
                  </select>
                </label>
              )}
              <label>
                وقت الأداء
                <input
                  name="performedTime"
                  type="time"
                  required
                  defaultValue={initialTime}
                />
              </label>
              <p className="text-muted">
                الهدف {arabicNumber.format(definition.target)} · الحد الأدنى{" "}
                {arabicNumber.format(definition.minimum)}
              </p>
            </>
          )}
          {!!definition.checklist.length && (
            <fieldset>
              <legend>البنود الفرعية</legend>
              {definition.checklist.map((subtask) => (
                <label className="checkbox-row" key={subtask.id}>
                  <input
                    name="checked"
                    type="checkbox"
                    value={subtask.id}
                    defaultChecked={record?.checked.includes(subtask.id)}
                  />{" "}
                  {subtask.label}
                </label>
              ))}
            </fieldset>
          )}
          <label>
            ملاحظة التسجيل
            <textarea
              name="notes"
              rows={2}
              maxLength={1000}
              defaultValue={record?.notes ?? ""}
            />
          </label>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <button
        type="submit"
        className="primary-button"
        disabled={saving || (mode === "move" && !canMove)}
      >
        {mode === "move" ? "حفظ الموعد الجديد" : "حفظ تسجيل النشاط"}
      </button>
    </form>
  );
}

export function ActivityRow({ item, now }: { item: Occurrence; now: number }) {
  const [open, setOpen] = useState(false);
  const { definition, state, record } = item;
  const today = baghdadDate(new Date(now)).key;
  const editable =
    !["moved", "paused", "notApplicable"].includes(state) &&
    (item.displayDay <= today || !definition.fasting);
  const active =
    state === "unrecorded" &&
    item.at !== null &&
    item.until !== null &&
    now >= item.at &&
    now < item.until;
  const timing =
    item.at === null
      ? definition.start || definition.fasting
        ? "الوقت غير متاح"
        : "وقت مرن"
      : clockLabel(item.at);
  const detail =
    state === "moved" && record
      ? `أُعيدت الجدولة إلى ${dateLabel(record.displayDay)}`
      : state === "unrecorded"
        ? active
          ? "النافذة مفتوحة الآن"
          : item.at !== null && item.at > now
            ? "قادم"
            : statusNames.unrecorded
        : statusNames[state];

  const quick =
    item.displayDay === today &&
    ["completed", "unrecorded", "partial", "missed", "postponed"].includes(
      state,
    );
  return (
    <li
      className={`prayer-row activity-row${quick ? " quick-check-row" : ""}`}
      id={`activity-${item.displayDay}-${item.id}`}
      tabIndex={-1}
    >
      {quick ? (
        <QuickCheck
          name={definition.name}
          checked={state === "completed"}
          onChange={(next) => {
            const at = Date.now();
            return activities.saveEntry(
              definition.id,
              item.day,
              item.displayDay,
              {
                status: next ? "completed" : null,
                actual: next ? definition.target : null,
                performedAt: next ? at : null,
                checked: next
                  ? definition.checklist.map(({ id }) => id)
                  : (record?.checked ?? []),
                notes: record?.notes ?? "",
              },
              at,
              record?.updatedAt ?? null,
            );
          }}
        />
      ) : (
        <span
          className={
            state === "completed" ? "prayer-dot completed" : "activity-dot"
          }
          aria-hidden
        >
          {state === "completed" && <CircleCheck size={18} />}
        </span>
      )}
      <div>
        <div className="prayer-name">{definition.name}</div>
        <p className="prayer-meta">
          {kinds[definition.kind]} · {timing}
          {item.until !== null && ` – ${clockLabel(item.until)}`}
          {item.at !== null &&
            baghdadDate(new Date(item.at)).key !== item.displayDay &&
            ` · ${dateLabel(baghdadDate(new Date(item.at)).key)}`}
          {definition.duration > 0 &&
            ` · ${arabicNumber.format(definition.duration)} د`}
        </p>
        <p className="prayer-meta">
          {detail}
          {item.reason && ` · ${reasonLabels[item.reason]}`}
          {record?.actual != null &&
            ` · ${arabicNumber.format(record.actual)} من ${arabicNumber.format(definition.target)} ${definition.unit}`}
          {definition.checklist.length > 0 &&
            ` · ${arabicNumber.format(record?.checked.length ?? 0)} من ${arabicNumber.format(definition.checklist.length)} بنود`}
        </p>
        {item.reminderAt !== null && (
          <p className="prayer-meta">
            موعد التذكير {clockLabel(item.reminderAt)}
          </p>
        )}
      </div>
      {editable && (
        <Sheet
          open={open}
          onOpenChange={setOpen}
          title={definition.name}
          description={`سجل النشاط · ${dateLabel(item.displayDay)}`}
          trigger={
            <button
              type="button"
              className="icon-button"
              aria-label={`تسجيل النشاط ${definition.name}`}
            >
              <Pencil size={17} aria-hidden />
            </button>
          }
        >
          <ActivityCheckIn item={item} close={() => setOpen(false)} />
        </Sheet>
      )}
    </li>
  );
}
