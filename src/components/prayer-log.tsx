import { useEffect, useState, type FormEvent } from "react";
import { ChevronLeft, ChevronRight, CircleCheck, Pencil } from "lucide-react";
import {
  addDays,
  arabicNumber,
  baghdadDate,
  clockLabel,
  isCivilDay,
  isFriday,
  localInstant,
  parseClock,
  timeInput,
} from "../domain/dates";
import { PrayerInputError } from "../domain/prayer-repository";
import { prayers } from "../domain/storage";
import {
  prayerProgress,
  type PrayerEntry,
  type PrayerItem,
  type PrayerRecord,
} from "../domain/prayers";
import { Sheet } from "./sheet";
import { QuickCheck } from "./quick-check";
import { useClock, usePrayerDay } from "./use-prayer-day";

const statusLabels: Record<PrayerEntry["status"], string> = {
  completed: "تمّت",
  partial: "تمّت جزئيًا",
  missed: "فاتت",
  exempt: "معفى",
  postponed: "مؤجّلة",
  unrecorded: "غير مسجّلة",
};

function PrayerEditor({
  day,
  item,
  record,
}: {
  day: string;
  item: PrayerItem;
  record: PrayerRecord | undefined;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet
      open={open}
      onOpenChange={setOpen}
      title={item.name}
      description={`هدف التسجيل ${arabicNumber.format(record?.target ?? item.target)} ركعات. الوقت بتوقيت بغداد.`}
      trigger={
        <button
          type="button"
          className="icon-button"
          aria-label={`تسجيل ${item.name}`}
        >
          <Pencil size={17} aria-hidden />
        </button>
      }
    >
      <PrayerForm
        day={day}
        item={item}
        record={record}
        close={() => setOpen(false)}
      />
    </Sheet>
  );
}

function PrayerForm({
  day,
  item,
  record,
  close,
}: {
  day: string;
  item: PrayerItem;
  record: PrayerRecord | undefined;
  close: () => void;
}) {
  const [now] = useState(Date.now);
  const today = baghdadDate(new Date(now)).key;
  const next = addDays(day, 1);
  const overnight = item.slot === "witr" && next <= today;
  const canDefaultNow =
    day === today ||
    (overnight && next === today && item.until !== null && now < item.until);
  const savedAt = record?.performedAt ?? null;
  const initialInstant = savedAt ?? (canDefaultNow ? now : null);
  const initialDay =
    initialInstant === null ? day : baghdadDate(new Date(initialInstant)).key;
  const initialClock = initialInstant === null ? "" : timeInput(initialInstant);
  const target = record?.target ?? item.target;
  const [status, setStatus] = useState<PrayerEntry["status"]>(
    record?.status ?? "completed",
  );
  const [actual, setActual] = useState(String(record?.actual ?? target));
  const [performedDay, setPerformedDay] = useState(initialDay);
  const [time, setTime] = useState(initialClock);
  const [notes, setNotes] = useState(record?.notes ?? "");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const performed = status === "completed" || status === "partial";

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setMessage("");
    try {
      const minute = parseClock(time);
      const performedAt = performed
        ? time === initialClock &&
          performedDay === initialDay &&
          initialInstant !== null
          ? initialInstant
          : localInstant(performedDay, minute)
        : null;
      await prayers.save(day, item.slot, {
        status,
        actual: performed ? Number(actual) : null,
        performedAt,
        notes,
      });
      close();
    } catch (error) {
      setMessage(
        error instanceof PrayerInputError
          ? error.message
          : "تعذّر حفظ التسجيل. حاول مرة أخرى.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="prayer-form" onSubmit={(event) => void submit(event)}>
      <label>
        حالة الصلاة
        <select
          value={status}
          onChange={(event) => {
            const next = event.target.value as PrayerEntry["status"];
            setStatus(next);
            if (next === "partial") setActual(String(Math.max(1, target - 1)));
            if (next === "completed") setActual(String(target));
          }}
        >
          {Object.entries(statusLabels).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      {performed && (
        <>
          <label>
            الركعات التي أديتها
            <input
              type="number"
              min={1}
              max={99}
              step={1}
              required
              value={actual}
              onChange={(event) => setActual(event.target.value)}
            />
          </label>
          {overnight && (
            <label>
              يوم أداء الوتر
              <select
                value={performedDay}
                onChange={(event) => setPerformedDay(event.target.value)}
              >
                <option value={day}>مساء اليوم المحدّد</option>
                <option value={next}>بعد منتصف الليل، قبل الفجر</option>
              </select>
            </label>
          )}
          <label>
            وقت الأداء
            <input
              type="time"
              required
              value={time}
              onChange={(event) => setTime(event.target.value)}
            />
          </label>
        </>
      )}
      {status !== "unrecorded" ? (
        <label>
          ملاحظة شخصية
          <textarea
            maxLength={1000}
            rows={2}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
          />
        </label>
      ) : (
        <p className="text-muted">
          حفظ هذه الحالة يزيل تسجيل هذه الصلاة وملاحظتها.
        </p>
      )}
      {message && <p role="alert">{message}</p>}
      <button type="submit" className="primary-button" disabled={saving}>
        حفظ التسجيل
      </button>
    </form>
  );
}

export function PrayerRows({
  day,
  items,
  records,
  now,
}: {
  day: string;
  items: PrayerItem[];
  records: PrayerRecord[];
  now: number;
}) {
  return (
    <ul className="prayer-list">
      {items.map((item) => (
        <PrayerRow
          key={item.slot}
          day={day}
          item={item}
          record={records.find((candidate) => candidate.slot === item.slot)}
          now={now}
        />
      ))}
    </ul>
  );
}

export function PrayerRow({
  day,
  item,
  record,
  now,
}: {
  day: string;
  item: PrayerItem;
  record: PrayerRecord | undefined;
  now: number;
}) {
  const target = record?.target ?? item.target;
  const time = item.at === null ? "الوقت غير متاح" : clockLabel(item.at);
  const today = baghdadDate(new Date(now)).key;
  const completed = record?.status === "completed";
  const canCheck =
    (day === today && (completed || item.at === null || now >= item.at)) ||
    (item.slot === "witr" &&
      addDays(day, 1) === today &&
      item.until !== null &&
      now < item.until);
  const quick =
    canCheck &&
    (!record || (completed && !record.notes && record.actual === target));

  return (
    <li
      key={item.slot}
      className={`prayer-row${quick ? " quick-check-row" : ""}`}
    >
      {quick ? (
        <QuickCheck
          name={item.name}
          checked={completed}
          onChange={(next) => {
            const at = Date.now();
            return prayers.save(
              day,
              item.slot,
              {
                status: next ? "completed" : "unrecorded",
                actual: next ? target : null,
                performedAt: next ? at : null,
                notes: "",
              },
              at,
              record?.updatedAt ?? null,
            );
          }}
        />
      ) : (
        <span
          className={completed ? "prayer-dot completed" : "prayer-dot"}
          aria-hidden
        >
          {completed && <CircleCheck size={18} />}
        </span>
      )}
      <div>
        <div className="prayer-name">{item.name}</div>
        <p className="prayer-meta">
          {time}
          {item.until !== null && item.at !== null && (
            <>
              {" "}
              – {clockLabel(item.until)}
              {item.slot === "witr" && " من اليوم التالي"}
            </>
          )}
          {item.slot === "witr" &&
            item.until === null &&
            "، ونهاية الوقت غير متاحة"}
          {" · "}
          {record?.actual != null
            ? `${arabicNumber.format(record.actual)} من ${arabicNumber.format(target)}`
            : arabicNumber.format(target)}{" "}
          ركعات
        </p>
        <p className="prayer-meta">
          {record
            ? statusLabels[record.status]
            : item.at !== null && item.at > now
              ? "قادمة"
              : "غير مسجّلة"}
        </p>
      </div>
      <PrayerEditor day={day} item={item} record={record} />
    </li>
  );
}

export function PrayerProgress({
  items,
  records,
}: {
  items: PrayerItem[];
  records: PrayerRecord[];
}) {
  return (
    <div className="progress-list">
      {([true, false] as const).map((required) => {
        const { completed, total } = prayerProgress(items, records, required);
        const label = required ? "الصلوات المفروضة" : "السنن والنوافل";
        return (
          <div key={label}>
            <div className="progress-heading">
              <span>{label}</span>
              <b>
                {arabicNumber.format(completed)} من {arabicNumber.format(total)}
              </b>
            </div>
            <progress
              aria-label={label}
              value={completed}
              max={Math.max(total, 1)}
            />
          </div>
        );
      })}
    </div>
  );
}

function FridaySelector({
  day,
  choice,
}: {
  day: string;
  choice: "dhuhr" | "jumuah";
}) {
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  return (
    <div className="friday-selector">
      <label>
        صلاة وقت الظهر يوم الجمعة
        <select
          value={choice}
          disabled={saving}
          onChange={async (event) => {
            const next = event.target.value as "dhuhr" | "jumuah";
            setSaving(true);
            setMessage("");
            try {
              await prayers.chooseFriday(day, next);
            } catch (error) {
              setMessage(
                error instanceof PrayerInputError
                  ? error.message
                  : "تعذّر حفظ الاختيار.",
              );
            } finally {
              setSaving(false);
            }
          }}
        >
          <option value="dhuhr">فرض الظهر</option>
          <option value="jumuah">صلاة الجمعة</option>
        </select>
      </label>
      {message && <p role="alert">{message}</p>}
    </div>
  );
}

export function Worship({
  initialDay,
  focusPrayer,
}: {
  initialDay?: string | undefined;
  focusPrayer?: string | undefined;
}) {
  const now = useClock(15_000);
  const today = baghdadDate(new Date(now)).key;
  const [selected, setSelected] = useState(initialDay);
  const day =
    selected && isCivilDay(selected) && selected <= today ? selected : today;
  const data = usePrayerDay(day);
  const loaded = !!data && data !== "failed";
  useEffect(() => {
    if (loaded && focusPrayer)
      document.getElementById(`prayer-${focusPrayer}`)?.focus();
  }, [loaded, focusPrayer]);
  const select = (value: string) => {
    if (isCivilDay(value) && value <= today) setSelected(value);
  };
  return (
    <section className="surface prayer-panel" aria-label="سجل الصلوات">
      <div className="prayer-date-controls">
        <button
          className="icon-button"
          type="button"
          aria-label="اليوم السابق"
          onClick={() => select(addDays(day, -1))}
        >
          <ChevronRight size={20} aria-hidden />
        </button>
        <label>
          تاريخ سجل الصلوات
          <input
            type="date"
            value={day}
            max={today}
            onChange={(event) => select(event.target.value)}
          />
        </label>
        <button
          className="icon-button"
          type="button"
          aria-label="اليوم التالي"
          disabled={day >= today}
          onClick={() => select(addDays(day, 1))}
        >
          <ChevronLeft size={20} aria-hidden />
        </button>
      </div>
      {data === "failed" ? (
        <p className="record-note" role="alert">
          تعذّر فتح سجل الصلاة.
        </p>
      ) : data ? (
        <>
          {isFriday(day) && (
            <FridaySelector key={day} day={day} choice={data.friday} />
          )}
          {day.endsWith("-02-29") && !data.settings.leapFallback && (
            <p className="record-note">
              اختر قاعدة ٢٩ شباط في{" "}
              <a className="text-link" href="#settings">
                الإعدادات
              </a>{" "}
              لعرض المواقيت.
            </p>
          )}
          <PrayerProgress items={data.items} records={data.records} />
          <PrayerRows
            key={day}
            day={day}
            items={data.items}
            records={data.records}
            now={now}
          />
        </>
      ) : (
        <p className="record-note" role="status">
          جارٍ فتح سجل الصلاة…
        </p>
      )}
    </section>
  );
}
