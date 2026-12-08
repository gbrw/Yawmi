import { useEffect, useState, type FormEvent } from "react";
import {
  Archive,
  BookOpen,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Plus,
} from "lucide-react";
import { ActivityError } from "../domain/activity-repository";
import {
  kinds,
  weekdayNumber,
  type ActivityVersion,
  type Kind,
} from "../domain/activities";
import {
  addDays,
  arabicNumber,
  baghdadDate,
  isCivilDay,
  parseClock,
  timeInput,
  localInstant,
} from "../domain/dates";
import { deeds, newActivity } from "../domain/deed-library";
import { activities } from "../domain/storage";
import { ActivityEditor } from "./activity-editor";
import { ActivityRow } from "./activity-row";
import { useLiveValue } from "./devotion-data";
import { Sheet } from "./sheet";
import { useClock } from "./use-prayer-day";

const definitions = () => activities.definitions();
const readPlan = (key: string) => {
  const [start, end] = key.split("/");
  return activities.plan(start!, end);
};
const readSettings = () => activities.settings();
const displayDate = (day: string) => baghdadDate(new Date(`${day}T12:00:00Z`));

export function QuickActivity({ day, kind }: { day: string; kind: Kind }) {
  return (
    <ActivityEditor
      draft={newActivity(kind, day)}
      trigger={
        <button className="secondary-button" type="button">
          <Plus size={17} aria-hidden /> إضافة {kinds[kind]}
        </button>
      }
    />
  );
}

function DefinitionRow({ item }: { item: ActivityVersion }) {
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState(false);
  async function change(state: ActivityVersion["lifecycle"]) {
    setMessage("");
    setSaving(true);
    try {
      await activities.lifecycle(item.id, state);
      setConfirm(false);
    } catch (error) {
      setMessage(
        error instanceof ActivityError ? error.message : "تعذّر تعديل النشاط.",
      );
    } finally {
      setSaving(false);
    }
  }
  return (
    <li className="definition-row">
      <div>
        <h3>{item.name}</h3>
        <p className="text-muted">
          {kinds[item.kind]} · {item.category} ·{" "}
          {item.lifecycle === "active"
            ? "مفعّل"
            : item.lifecycle === "paused"
              ? "متوقف مؤقتًا"
              : "مؤرشف"}
        </p>
        {item.description && <p className="text-muted">{item.description}</p>}
      </div>
      <div className="devotional-actions">
        {item.lifecycle !== "archived" && (
          <ActivityEditor
            id={item.id}
            draft={item}
            trigger={
              <button
                type="button"
                className="icon-button"
                aria-label={`تعديل ${item.name}`}
              >
                <Pencil size={16} aria-hidden />
              </button>
            }
          />
        )}
        <button
          type="button"
          className="secondary-button"
          disabled={saving}
          onClick={() =>
            void change(item.lifecycle === "active" ? "paused" : "active")
          }
        >
          {item.lifecycle === "active"
            ? "إيقاف مؤقت"
            : item.lifecycle === "paused"
              ? "استئناف"
              : "استعادة"}
        </button>
        {item.lifecycle !== "archived" && (
          <Sheet
            title="إزالة النشاط من الجدول"
            description={`سيُؤرشف «${item.name}» مع الاحتفاظ بسجله وإمكانية استعادته.`}
            open={confirm}
            onOpenChange={setConfirm}
            trigger={
              <button
                type="button"
                className="icon-button"
                aria-label={`إزالة ${item.name}`}
              >
                <Archive size={16} aria-hidden />
              </button>
            }
          >
            <button
              type="button"
              className="primary-button mt-3"
              disabled={saving}
              onClick={() => void change("archived")}
            >
              تأكيد الإزالة
            </button>
            {message && <p role="alert">{message}</p>}
          </Sheet>
        )}
      </div>
      {message && !confirm && <p role="alert">{message}</p>}
    </li>
  );
}

function DefinitionLists({ items }: { items: ActivityVersion[] }) {
  const active = items.filter((item) => item.lifecycle !== "archived");
  const removed = items.filter((item) => item.lifecycle === "archived");
  return (
    <>
      {active.length ? (
        <ul className="definition-list">
          {active.map((item) => (
            <DefinitionRow key={item.id} item={item} />
          ))}
        </ul>
      ) : (
        <p className="text-muted">لا توجد أنشطة في هذه القائمة.</p>
      )}
      {removed.length > 0 && (
        <details className="devotional-details">
          <summary>الأنشطة المؤرشفة</summary>
          <ul className="definition-list">
            {removed.map((item) => (
              <DefinitionRow key={item.id} item={item} />
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

export function TaskPlanner({
  initialDay,
  focusActivity,
}: {
  initialDay?: string | undefined;
  focusActivity?: string | undefined;
}) {
  const now = useClock(15_000);
  const today = baghdadDate(new Date(now)).key;
  const [selected, setSelected] = useState(
    initialDay && isCivilDay(initialDay) ? initialDay : "",
  );
  const [view, setView] = useState<"day" | "week" | "manage">("day");
  const [filter, setFilter] = useState<"all" | "task" | "habit">("all");
  const [category, setCategory] = useState("");
  const day = selected || today;
  const first = view === "week" ? addDays(day, -weekdayNumber(day)) : day;
  const end = view === "week" ? addDays(first, 6) : first;
  const plan = useLiveValue(`${first}/${end}`, readPlan);
  const loaded = !!plan && plan !== "failed";
  useEffect(() => {
    if (loaded && focusActivity)
      document.getElementById(`activity-${day}-${focusActivity}`)?.focus();
  }, [loaded, day, focusActivity]);
  const all = useLiveValue("all", definitions);
  const matches = (item: ActivityVersion) =>
    item.kind !== "deed" &&
    (filter === "all" || item.kind === filter) &&
    (!category || item.category === category);
  const categories =
    all && all !== "failed"
      ? [
          ...new Set(
            all
              .filter((item) => item.kind !== "deed")
              .map((item) => item.category),
          ),
        ]
      : [];
  const jump = (delta: number) =>
    setSelected(addDays(day, view === "week" ? delta * 7 : delta));
  return (
    <section
      className="surface devotional-card task-planner"
      aria-label="المهام والعادات"
    >
      <div className="devotional-heading">
        <h2>المهام والعادات</h2>
      </div>
      <div className="devotional-actions">
        <QuickActivity day={day} kind="task" />
        <QuickActivity day={day} kind="habit" />
      </div>
      <div className="devotional-actions">
        {(
          [
            ["day", "يومي"],
            ["week", "أسبوعي"],
            ["manage", "إدارة الأنشطة"],
          ] as const
        ).map(([value, label]) => (
          <button
            className="secondary-button"
            type="button"
            key={value}
            aria-pressed={view === value}
            onClick={() => setView(value)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="reader-controls devotional-actions">
        <label>
          نوع النشاط
          <select
            value={filter}
            onChange={(event) => setFilter(event.target.value as typeof filter)}
          >
            <option value="all">المهام والعادات</option>
            <option value="task">المهام</option>
            <option value="habit">العادات</option>
          </select>
        </label>
        <label>
          تصنيف النشاط
          <select
            value={category}
            onChange={(event) => setCategory(event.target.value)}
          >
            <option value="">جميع التصنيفات</option>
            {categories.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
      </div>
      {view === "manage" ? (
        all === "failed" ? (
          <p role="alert">تعذّر فتح قائمة الأنشطة.</p>
        ) : all ? (
          <DefinitionLists items={all.filter(matches)} />
        ) : (
          <p role="status">جارٍ فتح الأنشطة…</p>
        )
      ) : (
        <>
          <div className="prayer-date-controls activity-date-controls">
            <button
              className="icon-button"
              type="button"
              aria-label={view === "week" ? "الأسبوع السابق" : "اليوم السابق"}
              onClick={() => jump(-1)}
            >
              <ChevronRight size={20} aria-hidden />
            </button>
            <label>
              تاريخ الأنشطة
              <input
                type="date"
                value={day}
                onChange={(event) => {
                  if (isCivilDay(event.target.value))
                    setSelected(event.target.value);
                }}
              />
            </label>
            <button
              className="icon-button"
              type="button"
              aria-label={view === "week" ? "الأسبوع التالي" : "اليوم التالي"}
              onClick={() => jump(1)}
            >
              <ChevronLeft size={20} aria-hidden />
            </button>
          </div>
          {plan === "failed" ? (
            <p role="alert">تعذّر فتح جدول الأنشطة.</p>
          ) : !plan ? (
            <p role="status">جارٍ فتح الجدول…</p>
          ) : (
            plan.days.map((entry) => {
              const items = entry.items.filter((item) =>
                matches(item.definition),
              );
              const date = displayDate(entry.day);
              return (
                <section
                  key={entry.day}
                  className="activity-day"
                  aria-label={date.gregorian}
                >
                  <h3>
                    <CalendarDays size={17} aria-hidden /> {date.weekday}،{" "}
                    {date.gregorian}
                  </h3>
                  {items.length ? (
                    <ul className="prayer-list">
                      {items.map((item) => (
                        <ActivityRow key={item.id} item={item} now={now} />
                      ))}
                    </ul>
                  ) : (
                    <p className="text-muted">لا توجد أنشطة مجدولة.</p>
                  )}
                </section>
              );
            })
          )}
        </>
      )}
    </section>
  );
}

export function DeedLibrary({
  initialDay,
  focusActivity,
}: {
  initialDay?: string | undefined;
  focusActivity?: string | undefined;
}) {
  const now = useClock(15_000);
  const today = baghdadDate(new Date(now)).key;
  const [category, setCategory] = useState("");
  const [selected, setSelected] = useState(
    initialDay && isCivilDay(initialDay) ? initialDay : "",
  );
  const day = selected || today;
  const all = useLiveValue("all", definitions);
  const plan = useLiveValue(`${day}/${day}`, readPlan);
  const loaded = !!plan && plan !== "failed";
  useEffect(() => {
    if (loaded && focusActivity)
      document.getElementById(`activity-${day}-${focusActivity}`)?.focus();
  }, [loaded, day, focusActivity]);
  const ready = all && all !== "failed" ? all : [];
  const initial = newActivity("deed", today);
  const dayItems =
    plan && plan !== "failed"
      ? plan.days[0]?.items.filter((item) => item.definition.kind === "deed")
      : [];
  return (
    <section className="surface devotional-card task-planner">
      <a className="text-link" href="#worship">
        العبادات
      </a>
      <div className="devotional-heading">
        <h2>مكتبة الأعمال الصالحة</h2>
        <QuickActivity day={today} kind="deed" />
      </div>
      {all === "failed" && <p role="alert">تعذّر فتح مكتبة الأعمال.</p>}
      <details className="devotional-details" open={!!dayItems?.length}>
        <summary>سجل الأعمال الصالحة</summary>
        <label className="date-field">
          تاريخ سجل الأعمال
          <input
            type="date"
            value={day}
            max={today}
            onChange={(event) => {
              const value = event.target.value;
              if (isCivilDay(value) && value <= today) setSelected(value);
            }}
          />
        </label>
        {dayItems?.length ? (
          <ul className="prayer-list">
            {dayItems.map((item) => (
              <ActivityRow key={item.id} item={item} now={now} />
            ))}
          </ul>
        ) : (
          <p className="text-muted">لا توجد أعمال مجدولة لهذا اليوم.</p>
        )}
      </details>
      <details className="devotional-details">
        <summary>إدارة أعمالي</summary>
        <DefinitionLists items={ready.filter((item) => item.kind === "deed")} />
      </details>
      <label className="date-field">
        تصنيف العمل
        <select
          value={category}
          onChange={(event) => setCategory(event.target.value)}
        >
          <option value="">جميع الأعمال</option>
          {[...new Set(deeds.map((item) => item.details.category))].map(
            (value) => (
              <option key={value}>{value}</option>
            ),
          )}
        </select>
      </label>
      <ul className="definition-list">
        {deeds
          .filter((item) => !category || item.details.category === category)
          .map((item) => {
            const existing = ready.find(
              (version) => version.templateId === item.id,
            );
            const draft = { ...initial, ...item.details, name: item.name };
            return (
              <li key={item.id} className="definition-row">
                <div>
                  <h3>{item.name}</h3>
                  <p className="text-muted">
                    {item.details.category} · {item.details.description}
                  </p>
                </div>
                {existing ? (
                  <span className="text-muted">
                    {existing.lifecycle === "archived"
                      ? "مؤرشف"
                      : existing.lifecycle === "paused"
                        ? "متوقف مؤقتًا"
                        : "مفعّل"}
                  </span>
                ) : (
                  <ActivityEditor
                    draft={draft}
                    templateId={item.id}
                    trigger={
                      <button
                        type="button"
                        className="secondary-button"
                        disabled={!all || all === "failed"}
                        aria-label={`تفعيل ${item.name}`}
                      >
                        تفعيل
                      </button>
                    }
                  />
                )}
              </li>
            );
          })}
      </ul>
    </section>
  );
}

function PlannerForm() {
  const settings = useLiveValue("planner", readSettings);
  const [message, setMessage] = useState<{ text: string; error: boolean }>();
  const [saving, setSaving] = useState(false);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSaving(true);
    setMessage(undefined);
    try {
      await activities.saveSettings({
        id: "planner",
        wake: parseClock(String(form.get("wake"))),
        quran: parseClock(String(form.get("quran"))),
        hijriAdjustment: Number(form.get("hijri")),
      });
      setMessage({ text: "حُفظت إعدادات الجدول.", error: false });
    } catch (error) {
      setMessage({
        text:
          error instanceof ActivityError ? error.message : "تعذّر حفظ الجدول.",
        error: true,
      });
    } finally {
      setSaving(false);
    }
  }
  if (settings === "failed")
    return <p role="alert">تعذّر فتح إعدادات الجدول.</p>;
  if (!settings) return <p role="status">جارٍ فتح الإعدادات…</p>;
  return (
    <form className="prayer-form" onSubmit={(event) => void save(event)}>
      <label>
        وقت الاستيقاظ
        <input
          name="wake"
          type="time"
          required
          defaultValue={timeInput(localInstant("2026-01-01", settings.wake))}
        />
      </label>
      <label>
        الموعد المفضّل لورد القرآن
        <input
          name="quran"
          type="time"
          required
          defaultValue={timeInput(localInstant("2026-01-01", settings.quran))}
        />
      </label>
      <label>
        تعديل التاريخ الهجري بالأيام
        <input
          name="hijri"
          type="number"
          min={-2}
          max={2}
          step={1}
          required
          defaultValue={settings.hijriAdjustment}
        />
      </label>
      <p className="text-muted">
        يعتمد الجدول الهجري على تقويم أم القرى. اضبط الفرق حسب التقويم الذي
        تتبعه، مثل {arabicNumber.format(1)} أو {arabicNumber.format(-1)}.
      </p>
      {message && (
        <p role={message.error ? "alert" : "status"}>{message.text}</p>
      )}
      <button type="submit" className="primary-button" disabled={saving}>
        حفظ إعدادات الجدول
      </button>
    </form>
  );
}

export function PlannerPreferences() {
  return (
    <div className="surface settings-card">
      <h2>جدول اليوم</h2>
      <Sheet
        title="إعدادات جدول اليوم"
        description="تُستخدم هذه الأوقات عند ترتيب الأنشطة ومواعيدها."
        trigger={
          <button type="button" className="activity-link">
            <CalendarDays size={19} aria-hidden />
            <span>الأوقات والتاريخ الهجري</span>
            <ChevronLeft size={18} aria-hidden />
          </button>
        }
      >
        <PlannerForm />
      </Sheet>
    </div>
  );
}

export function LibraryLink() {
  return (
    <a className="secondary-button" href="#worship/deeds">
      <BookOpen size={19} aria-hidden /> مكتبة الأعمال الصالحة
    </a>
  );
}
