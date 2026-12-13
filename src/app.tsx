import { version as APP_VERSION } from "../package.json";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import {
  BookOpen,
  CalendarDays,
  ChartNoAxesColumnIncreasing,
  ChevronLeft,
  Download,
  ListTodo,
  MapPin,
  Monitor,
  Moon,
  Settings2,
  ShieldCheck,
  Smartphone,
  Sun,
} from "lucide-react";
import { useRegisterSW } from "virtual:pwa-register/react";
import { Sheet } from "./components/sheet";
import { Today } from "./components/today";
import {
  DeedLibrary,
  LibraryLink,
  PlannerPreferences,
  TaskPlanner,
} from "./components/activity-planner";
import { DevotionSettings } from "./components/devotion-settings";
import { DevotionOverview } from "./components/devotion-overview";
import { useClock } from "./components/use-prayer-day";
import { azkarGroups, type AzkarGroup } from "./domain/azkar";
import { baghdadDate } from "./domain/dates";
import { Worship } from "./components/prayer-log";
import { PrayerSettings } from "./components/prayer-settings";
import { preferencesRepository as repository } from "./domain/storage";
import {
  defaultPreferences,
  type Preferences,
  type TextSize,
} from "./domain/preferences";

const AzkarReader = lazy(() =>
  import("./components/azkar-reader").then((module) => ({
    default: module.AzkarReader,
  })),
);
const AzkarLibrary = lazy(() =>
  import("./components/azkar-library").then((module) => ({
    default: module.AzkarLibrary,
  })),
);
const QuranReader = lazy(() =>
  import("./components/quran-reader").then((module) => ({
    default: module.QuranReader,
  })),
);
const FridayProgram = lazy(() =>
  import("./components/friday-program").then((module) => ({
    default: module.FridayProgram,
  })),
);
const WeeklyReview = lazy(() =>
  import("./components/weekly-review").then((module) => ({
    default: module.WeeklyReview,
  })),
);
const ReviewSettings = lazy(() =>
  import("./components/review-settings").then((module) => ({
    default: module.ReviewSettings,
  })),
);
const PeriodReports = lazy(() =>
  import("./components/period-reports").then((module) => ({
    default: module.PeriodReports,
  })),
);
const QuranHistory = lazy(() =>
  import("./components/quran-history").then((module) => ({
    default: module.QuranHistory,
  })),
);
const BackupSettings = lazy(() =>
  import("./components/backup-settings").then((module) => ({
    default: module.BackupSettings,
  })),
);
const NotificationSettings = lazy(() =>
  import("./components/notification-settings").then((module) => ({
    default: module.NotificationSettings,
  })),
);
const NotificationRuntime = lazy(() =>
  import("./components/notification-runtime").then((module) => ({
    default: module.NotificationRuntime,
  })),
);
const tabs = [
  { id: "today", label: "اليوم", icon: CalendarDays },
  { id: "worship", label: "العبادات", icon: BookOpen },
  { id: "tasks", label: "المهام", icon: ListTodo },
  { id: "reports", label: "التقارير", icon: ChartNoAxesColumnIncreasing },
  { id: "settings", label: "الإعدادات", icon: Settings2 },
] as const;

const themeOptions = [
  { value: "system", label: "النظام", icon: Monitor },
  { value: "light", label: "فاتح", icon: Sun },
  { value: "dark", label: "داكن", icon: Moon },
] as const;

function readRoute() {
  return window.location.hash.slice(1);
}

function Appearance({
  preferences,
  onChange,
  disabled,
}: {
  preferences: Preferences;
  onChange: (change: Partial<Preferences>) => void;
  disabled: boolean;
}) {
  return (
    <>
      <div className="surface settings-card">
        <h2>المظهر</h2>
        <fieldset disabled={disabled}>
          <legend>الألوان</legend>
          <div className="segmented">
            {themeOptions.map(({ value, label, icon: Icon }) => (
              <label key={value}>
                <input
                  type="radio"
                  name="theme"
                  value={value}
                  checked={preferences.theme === value}
                  onChange={() => onChange({ theme: value })}
                />
                <span>
                  <Icon size={18} aria-hidden />
                  {label}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset disabled={disabled}>
          <legend>حجم النص</legend>
          <div className="segmented">
            {(["standard", "large"] as const).map((size: TextSize) => (
              <label key={size}>
                <input
                  type="radio"
                  name="textSize"
                  value={size}
                  checked={preferences.textSize === size}
                  onChange={() => onChange({ textSize: size })}
                />
                <span>{size === "standard" ? "عادي" : "كبير"}</span>
              </label>
            ))}
          </div>
        </fieldset>
      </div>
      <div className="surface settings-card">
        <h2>التطبيق</h2>
        <Sheet
          title="تثبيت يومي على الآيفون"
          description="أضف التطبيق إلى الشاشة الرئيسية لاستخدامه في نافذة مستقلة."
          trigger={
            <button className="activity-link">
              <Download size={19} aria-hidden />
              <span>طريقة التثبيت</span>
              <ChevronLeft size={18} aria-hidden />
            </button>
          }
        >
          <ol className="install-steps">
            <li>افتح يومي في سفاري.</li>
            <li>اضغط على «مشاركة»، ثم اختر «إضافة إلى الشاشة الرئيسية».</li>
            <li>
              اضغط على «إضافة»، ثم افتح يومي من أيقونته وأنت متصل بالإنترنت
              لإتاحة فتحه لاحقًا دون اتصال.
            </li>
          </ol>
          <div className="sheet-note">
            <Smartphone size={19} aria-hidden />
            <p>قد يمسح المتصفح البيانات المخزنة محليًا.</p>
          </div>
        </Sheet>
        <div className="settings-detail">
          <ShieldCheck size={19} aria-hidden />
          <span>تُحفظ تفضيلاتك على هذا الجهاز.</span>
        </div>
        <div className="settings-detail">
          <span>الإصدار</span>
          <bdi>{APP_VERSION}</bdi>
        </div>
      </div>
    </>
  );
}

function WorshipHome() {
  const day = baghdadDate(new Date(useClock(15_000))).key;
  return (
    <>
      <div className="devotional-actions">
        <LibraryLink />
      </div>
      <DevotionOverview day={day} />
      <Worship />
    </>
  );
}

function WorshipRoute({
  view,
  item,
  position,
}: {
  view: string | undefined;
  item: string | undefined;
  position: string | undefined;
}) {
  if (view === "azkar" && item === "source")
    return <AzkarLibrary initialGroup={position} />;
  if (view === "azkar" && azkarGroups.includes(item as AzkarGroup))
    return <AzkarReader group={item as AzkarGroup} initialDay={position} />;
  if (view === "quran" && item === "history")
    return <QuranHistory initialDay={position} />;
  if (view === "quran")
    return (
      <QuranReader
        kahf={item === "kahf"}
        initialPosition={
          item === "verse" && position ? Number(position) : undefined
        }
      />
    );
  if (view === "friday") return <FridayProgram initialDay={item} />;
  if (view === "deeds")
    return <DeedLibrary initialDay={item} focusActivity={position} />;
  return view ? (
    <Worship initialDay={view} focusPrayer={item} />
  ) : (
    <WorshipHome />
  );
}

export function App() {
  const [route, setRoute] = useState(readRoute);
  const [section, worshipView, worshipItem, worshipPosition] = route.split("/");
  const tab = tabs.find((item) => item.id === section) ?? tabs[0];
  const [preferences, setPreferences] =
    useState<Preferences>(defaultPreferences);
  const [storage, setStorage] = useState<"loading" | "ready" | "failed">(
    "loading",
  );
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const main = useRef<HTMLElement>(null);
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW();

  useEffect(() => {
    const navigate = () => {
      setRoute(readRoute());
      main.current?.focus();
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", navigate);
    return () => window.removeEventListener("hashchange", navigate);
  }, []);

  useEffect(() => {
    let active = true;
    void repository.read().then(
      (saved) => {
        if (active) {
          setPreferences(saved);
          setStorage("ready");
        }
      },
      () => {
        if (active) setStorage("failed");
      },
    );
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    const systemTheme = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const dark =
        preferences.theme === "dark" ||
        (preferences.theme === "system" && systemTheme.matches);
      root.dataset.theme = dark ? "dark" : "light";
      root.dataset.textSize = preferences.textSize;
      document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute("content", dark ? "#101114" : "#f5f5f7");
    };
    apply();
    systemTheme.addEventListener("change", apply);
    return () => systemTheme.removeEventListener("change", apply);
  }, [preferences]);

  function refreshPreferences() {
    setMessage("");
    void repository.read().then(
      (saved) => {
        setPreferences(saved);
        setStorage("ready");
      },
      () => setStorage("failed"),
    );
  }

  async function save(change: Partial<Preferences>) {
    setSaving(true);
    try {
      setPreferences(await repository.update(change));
      setMessage("حُفظت التفضيلات.");
    } catch {
      setMessage("تعذّر حفظ التفضيلات. حاول مرة أخرى.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="app-shell">
      <Suspense fallback={null}>
        <NotificationRuntime />
      </Suspense>
      <a
        className="skip-link"
        href="#main-content"
        onClick={(event) => {
          event.preventDefault();
          main.current?.focus();
        }}
      >
        الانتقال إلى المحتوى
      </a>
      <header className="app-header">
        <div className="app-container header-inner">
          <a className="brand" href="#today">
            <img src="/icon-192.png" alt="" width="38" height="38" />
            <span>يومي</span>
          </a>
          <span className="location">
            <MapPin size={16} aria-hidden /> الرمادي، العراق
          </span>
        </div>
      </header>
      <main
        id="main-content"
        aria-labelledby="page-title"
        className="app-container main-content"
        ref={main}
        tabIndex={-1}
      >
        {needRefresh && (
          <div className="update-banner" role="status">
            <span>يتوفر تحديث ليومي.</span>
            <button
              className="text-link"
              onClick={() => void updateServiceWorker(true)}
            >
              تحديث الآن
            </button>
          </div>
        )}
        {tab.id === "today" ? (
          <Today />
        ) : (
          <>
            <h1 id="page-title" className="page-title">
              {tab.label}
            </h1>
            {tab.id === "worship" && (
              <Suspense fallback={<p role="status">جارٍ فتح العبادة…</p>}>
                <WorshipRoute
                  key={route}
                  view={worshipView}
                  item={worshipItem}
                  position={worshipPosition}
                />
              </Suspense>
            )}
            {tab.id === "tasks" && (
              <Suspense fallback={<p role="status">جارٍ فتح المهام…</p>}>
                <TaskPlanner
                  key={route}
                  initialDay={worshipView}
                  focusActivity={worshipItem}
                />
              </Suspense>
            )}
            {tab.id === "reports" && (
              <>
                <nav
                  aria-label="عروض التقارير"
                  className="devotional-actions report-nav"
                >
                  <a
                    className="secondary-button"
                    href="#reports"
                    aria-current={
                      worshipView !== "periods" ? "page" : undefined
                    }
                  >
                    المراجعة الأسبوعية
                  </a>
                  <a
                    className="secondary-button"
                    href="#reports/periods"
                    aria-current={
                      worshipView === "periods" ? "page" : undefined
                    }
                  >
                    الفترات والسجل
                  </a>
                </nav>
                <Suspense fallback={<p role="status">جارٍ فتح التقارير…</p>}>
                  {worshipView === "periods" ? (
                    <PeriodReports key={route} initialDay={worshipItem} />
                  ) : (
                    <WeeklyReview
                      key={route}
                      dueWeek={worshipView === "review"}
                    />
                  )}
                </Suspense>
              </>
            )}
            {tab.id === "settings" && (
              <div className="settings-grid">
                {storage === "failed" && (
                  <p role="alert">
                    تعذّر فتح التخزين المحلي. تحقّق من إعدادات المتصفح ثم أعد
                    تحميل الصفحة.
                  </p>
                )}
                <Appearance
                  preferences={preferences}
                  disabled={storage !== "ready" || saving}
                  onChange={(change) => void save(change)}
                />
                <PrayerSettings />
                <DevotionSettings />
                <PlannerPreferences />
                <Suspense fallback={null}>
                  <ReviewSettings />
                </Suspense>
                <Suspense fallback={null}>
                  <BackupSettings onChanged={refreshPreferences} />
                  <NotificationSettings />
                </Suspense>
                <p className="save-status" role="status">
                  {message}
                </p>
              </div>
            )}
          </>
        )}
      </main>
      <nav className="tab-bar" aria-label="التنقل الرئيسي">
        <div className="app-container tab-inner">
          {tabs.map(({ id, label, icon: Icon }) => (
            <a
              key={id}
              className="tab-link"
              href={`#${id}`}
              aria-current={tab.id === id ? "page" : undefined}
            >
              <span className="tab-icon">
                <Icon size={22} strokeWidth={1.8} aria-hidden />
              </span>
              <span>{label}</span>
            </a>
          ))}
        </div>
      </nav>
    </div>
  );
}
