import { useState, type ChangeEvent, type FormEvent } from "react";
import {
  ChevronLeft,
  Database,
  Download,
  LifeBuoy,
  Trash2,
  Upload,
} from "lucide-react";
import {
  BackupError,
  BackupRepository,
  type BackupPreview,
} from "../domain/backup-repository";
import { arabicNumber, baghdadDate } from "../domain/dates";
import { database } from "../domain/storage";
import { Sheet } from "./sheet";

const backup = new BackupRepository(database);
const num = (value: number) => arabicNumber.format(value);
const resetPhrase = "حذف بيانات يومي";

function RestoreForm({ onChanged }: { onChanged: () => void }) {
  const [selection, setSelection] = useState<{
    file: File;
    preview: BackupPreview;
  }>();
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error: boolean }>();

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    setSelection(undefined);
    setConfirmed(false);
    setFeedback(undefined);
    if (!file) return;
    setBusy(true);
    try {
      setSelection({ file, preview: await backup.preview(file) });
    } catch (error) {
      setFeedback({
        error: true,
        text:
          error instanceof BackupError ? error.message : "تعذّرت معاينة النسخة.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function restore(event: FormEvent) {
    event.preventDefault();
    if (!selection || !confirmed || busy) return;
    setBusy(true);
    setFeedback(undefined);
    try {
      await backup.restore(selection.file, "replace");
      setSelection(undefined);
      setConfirmed(false);
      setFeedback({
        error: false,
        text: "استُعيدت البيانات والإعدادات من النسخة.",
      });
      onChanged();
    } catch (error) {
      setFeedback({
        error: true,
        text:
          error instanceof BackupError
            ? error.message
            : "تعذّرت الاستعادة. بياناتك الحالية محفوظة.",
      });
    } finally {
      setBusy(false);
    }
  }

  const preview = selection?.preview;
  return (
    <form className="prayer-form" onSubmit={(event) => void restore(event)}>
      <label>
        ملف النسخة الاحتياطية
        <input
          type="file"
          accept="application/json,.json"
          disabled={busy}
          onChange={(event) => void choose(event)}
        />
      </label>
      {busy && <p role="status">جارٍ فحص الملف أو حفظ البيانات…</p>}
      {preview && (
        <section
          aria-label="معاينة النسخة الاحتياطية"
          className="backup-preview"
        >
          <h3>معاينة النسخة</h3>
          <p>
            <bdi>{preview.filename}</bdi>
          </p>
          <p>
            تاريخ النسخة {baghdadDate(new Date(preview.createdAt)).gregorian} ·
            إصدار التطبيق <bdi>{preview.appVersion}</bdi>
          </p>
          <p>
            نسخة قاعدة البيانات {num(preview.databaseVersion)} ·{" "}
            {num(preview.total)} سجلًا وإعدادًا
          </p>
          <dl>
            <div>
              <dt>الصلوات</dt>
              <dd>{num(preview.inventory.prayers)}</dd>
            </div>
            <div>
              <dt>الأذكار</dt>
              <dd>{num(preview.inventory.azkar)}</dd>
            </div>
            <div>
              <dt>جلسات القرآن</dt>
              <dd>{num(preview.inventory.quran)}</dd>
            </div>
            <div>
              <dt>الجمعة</dt>
              <dd>{num(preview.inventory.friday)}</dd>
            </div>
            <div>
              <dt>الأنشطة وسجلاتها</dt>
              <dd>
                {num(preview.inventory.activities)} /{" "}
                {num(preview.inventory.activityHistory)}
              </dd>
            </div>
            <div>
              <dt>التأمّلات الأسبوعية</dt>
              <dd>{num(preview.inventory.reviews)}</dd>
            </div>
          </dl>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(event) => setConfirmed(event.target.checked)}
            />
            أوافق على استبدال كل بيانات يومي الحالية بهذه النسخة
          </label>
          <button
            className="primary-button"
            type="submit"
            disabled={!confirmed || busy}
          >
            استعادة النسخة
          </button>
        </section>
      )}
      {feedback && (
        <p role={feedback.error ? "alert" : "status"}>{feedback.text}</p>
      )}
    </form>
  );
}

function ResetForm({ onChanged }: { onChanged: () => void }) {
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error: boolean }>();
  async function reset(event: FormEvent) {
    event.preventDefault();
    if (busy || input.trim() !== resetPhrase) return;
    setBusy(true);
    try {
      await backup.reset(input);
      void import("../domain/push-client")
        .then(({ disablePush }) => disablePush())
        .catch(() => undefined);
      setInput("");
      setFeedback({
        error: false,
        text: "حُذفت البيانات المحلية وأُعيدت الإعدادات إلى قيمها الافتراضية.",
      });
      onChanged();
    } catch (error) {
      setFeedback({
        error: true,
        text:
          error instanceof BackupError ? error.message : "تعذّر حذف البيانات.",
      });
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="prayer-form" onSubmit={(event) => void reset(event)}>
      <label>
        اكتب «{resetPhrase}»
        <input
          type="text"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          maxLength={40}
          autoComplete="off"
        />
      </label>
      <button
        className="primary-button danger-button"
        type="submit"
        disabled={busy || input.trim() !== resetPhrase}
      >
        حذف البيانات نهائيًا
      </button>
      {feedback && (
        <p role={feedback.error ? "alert" : "status"}>{feedback.text}</p>
      )}
    </form>
  );
}

export function BackupSettings({ onChanged }: { onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error: boolean }>();
  async function download() {
    setBusy(true);
    setFeedback(undefined);
    try {
      const content = await backup.exportFile();
      const url = URL.createObjectURL(
        new Blob([content], { type: "application/json" }),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = `yawmi-backup-${baghdadDate(new Date()).key}.json`;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
      setFeedback({
        error: false,
        text: "النسخة جاهزة للتنزيل. احفظها في مكان خاص.",
      });
    } catch (error) {
      setFeedback({
        error: true,
        text:
          error instanceof BackupError ? error.message : "تعذّر إنشاء النسخة.",
      });
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="surface settings-card">
      <h2>النسخ الاحتياطي والبيانات</h2>
      <p className="record-note">
        <Database size={18} aria-hidden className="backup-inline-icon" /> قد
        يمسح المتصفّح التخزين المحلي. احتفظ بنسخة دورية في مكان خاص، فهي تحوي
        سجلاتك وملاحظاتك.
      </p>
      <button
        className="activity-link"
        type="button"
        disabled={busy}
        onClick={() => void download()}
      >
        <Download size={19} aria-hidden />
        <span>تصدير نسخة JSON</span>
        <ChevronLeft size={18} aria-hidden />
      </button>
      <Sheet
        title="معاينة نسخة احتياطية"
        description="اختر ملفًا سبق تصديره من يومي. تُفحص النسخة وتُعرض قبل استبدال البيانات."
        trigger={
          <button className="activity-link" type="button">
            <Upload size={19} aria-hidden />
            <span>معاينة نسخة واستعادتها</span>
            <ChevronLeft size={18} aria-hidden />
          </button>
        }
      >
        <RestoreForm onChanged={onChanged} />
      </Sheet>
      <Sheet
        title="حذف البيانات المحلية"
        description="سيُمسح سجل يومي وإعداداته من هذا الجهاز. احتفظ بنسخة إن أردت استعادتها لاحقًا."
        trigger={
          <button className="activity-link" type="button">
            <Trash2 size={19} aria-hidden />
            <span>حذف البيانات المحلية</span>
            <ChevronLeft size={18} aria-hidden />
          </button>
        }
      >
        <ResetForm onChanged={onChanged} />
      </Sheet>
      {feedback && (
        <p className="record-note" role={feedback.error ? "alert" : "status"}>
          {feedback.text}
        </p>
      )}
      <Sheet
        title="المصادر والتراخيص"
        description="مصادر المواقيت والنصوص المضمّنة في التطبيق."
        trigger={
          <button className="activity-link" type="button">
            <LifeBuoy size={19} aria-hidden />
            <span>المصادر والتراخيص</span>
            <ChevronLeft size={18} aria-hidden />
          </button>
        }
      >
        <ul className="backup-sources">
          <li>
            <strong>مواقيت الصلاة</strong>
            <p>مصنّف الرمادي ٢٠٢١ المرفق. تُستخدم المواقيت سنويًا بتوقيت بغداد.</p>
          </li>
          <li>
            <strong>القرآن</strong>
            <p>
              مشروع تنزيل، النص العثماني ١٫١. الترخيص CC BY 3.0 مع شرط النقل
              الحرفي.
            </p>
            <a
              className="text-link"
              href="https://tanzil.net/docs/text_license"
              target="_blank"
              rel="noreferrer"
            >
              ترخيص نص تنزيل
            </a>
          </li>
          <li>
            <strong>الأذكار</strong>
            <p>
              مجموعة منتقاة ومراجعة من مستودع الأذكار. يظهر مرجع كل ذكر في شاشة
              القراءة.
            </p>
            <a
              className="text-link"
              href="/sources/azkar-license.txt"
              target="_blank"
              rel="noreferrer"
            >
              ترخيص الأذكار
            </a>
          </li>
        </ul>
      </Sheet>
    </div>
  );
}
