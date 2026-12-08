import { useState } from "react";
import { CalendarDays, Leaf } from "lucide-react";
import {
  type Decision,
  type Recommendation,
  reviewDue,
} from "../domain/consistency";
import { arabicNumber, clockLabel } from "../domain/dates";
import { motivationalMessage } from "../domain/recommendations";
import { readingUnits } from "../domain/quran";
import { ReviewError } from "../domain/review-repository";
import { reviews } from "../domain/storage";
import { useClock } from "./use-prayer-day";

import { reviewDate, useReviewSnapshot } from "./review-data";
const num = (value: number) => arabicNumber.format(value);

function actionText(proposal: Recommendation) {
  const { action, title } = proposal;
  switch (action.type) {
    case "keep":
      return `استمر على هدفك في ${title}`;
    case "prayer":
      return `اضبط هدف ${title} على ${num(action.target)} ركعات`;
    case "quran":
      return `اضبط ورد القرآن على ${num(action.goal.target)} ${readingUnits[action.goal.unit]}`;
    case "activity":
      return `عدّل هدف ${title} إلى ${num(action.target)}`;
    case "frequency":
      return `اجعل موعد ${title} كل ${num(action.interval)} أيام بحسب استطاعتك`;
    case "activate":
      return `أضف ${title} إلى أعمالك الاختيارية`;
  }
}

function description(proposal: Recommendation) {
  const { reason } = proposal;
  if (reason === "obligatory")
    return "ابدأ بالعناية بهذه الصلاة في الأيام القادمة، وخذ الأهداف الاختيارية بالقدر الذي يناسبك.";
  if (reason === "simplify")
    return "تشير صعوبة الهدف أو ضيق الوقت إلى أن تخفيف هذا الالتزام الاختياري قد يناسبك.";
  if (reason === "capacity")
    return "يبدو أن الاستمرار بالقدر الحالي أنسب لعدد الالتزامات أو للوقت الذي حددته.";
  if (reason === "activation")
    return "توجد مساحة في جدولك بحسب السعة التي اخترتها. يمكنك إضافة عمل واحد إذا شئت.";
  if (reason === "recovery")
    return "تُظهر سجلاتك عودة إلى النشاط أو تحسّنًا في تسجيله. أبقِ الهدف الحالي إلى أن يستقر.";
  return "استوفيت شرط الاستمرارية على هدفك الحالي، ويمكنك اختيار زيادة صغيرة.";
}

export function RecommendationCard({
  proposal,
}: {
  proposal: Recommendation | null;
}) {
  const [message, setMessage] = useState<{ error: boolean; text: string }>();
  const [busy, setBusy] = useState(false);

  async function decide(choice: Decision) {
    if (!proposal || busy) return;
    setBusy(true);
    setMessage(undefined);
    try {
      const result = await reviews.decide(proposal.id, choice);
      const text = result.effectiveDay
        ? `سيسري التغيير ابتداءً من ${reviewDate(result.effectiveDay)}.`
        : result.decision === "later"
          ? "أُجّلت التوصية أسبوعًا."
          : result.decision === "suppress"
            ? "حُفظ تفضيلك لهذا النشاط."
            : "حُفظ اختيار الاستمرار على الهدف الحالي.";
      setMessage({ text, error: false });
    } catch (error) {
      setMessage({
        error: true,
        text:
          error instanceof ReviewError
            ? error.message
            : "تعذّر حفظ القرار. حاول مرة أخرى.",
      });
    } finally {
      setBusy(false);
    }
  }

  if (!proposal && !message) return null;
  return (
    <section className="review-proposal" aria-label="التوصية الحالية">
      {proposal && (
        <>
          <div className="review-eyebrow">
            <Leaf size={17} aria-hidden /> التوصية الحالية
          </div>
          <h3>{actionText(proposal)}</h3>
          <p>{description(proposal)}</p>
          <p className="text-muted">
            {proposal.basis && `${proposal.basis} · `}
            اكتمال مسجّل في {num(proposal.evidence.completed)} من{" "}
            {num(proposal.evidence.eligible)} أيام مجدولة
            {proposal.evidence.unrecorded > 0 &&
              `، منها ${num(proposal.evidence.unrecorded)} بلا تسجيل`}
            {proposal.evidence.missed > 0 &&
              `، والفوات الصريح ${num(proposal.evidence.missed)}`}
            {proposal.evidence.postponed > 0 &&
              `، والتأجيل ${num(proposal.evidence.postponed)}`}
            .
          </p>
          <div className="devotional-actions review-decision-actions">
            {proposal.action.type !== "keep" && (
              <button
                className="primary-button"
                type="button"
                disabled={busy}
                onClick={() => void decide("accept")}
              >
                اعتماد
              </button>
            )}
            <button
              className="secondary-button"
              type="button"
              disabled={busy}
              onClick={() => void decide("later")}
            >
              لاحقًا
            </button>
            <button
              className="secondary-button"
              type="button"
              disabled={busy}
              onClick={() => void decide("maintain")}
            >
              الاستمرار على الهدف الحالي
            </button>
            <button
              className="secondary-button"
              type="button"
              disabled={busy}
              onClick={() => void decide("suppress")}
            >
              عدم اقتراح هذا العمل
            </button>
          </div>
        </>
      )}
      {message && (
        <p role={message.error ? "alert" : "status"}>{message.text}</p>
      )}
    </section>
  );
}

export function GrowthToday() {
  const now = useClock(30_000);
  const data = useReviewSnapshot(now);
  if (!data || data === "failed") return null;
  const due = reviewDue(data.today, data.settings, now);
  const pending = !data.reflections.some((item) => item.week === due.week);
  return (
    <div className="growth-today">
      {data.settings.motivation && (
        <p className="record-note motivation-note">
          {motivationalMessage(data.series)}
        </p>
      )}
      <RecommendationCard proposal={data.proposal} />
      <div className="timeline-quick-actions">
        <a className="text-link" href="#reports/review">
          <CalendarDays size={18} aria-hidden />{" "}
          {pending ? "المراجعة الأسبوعية متاحة" : "المراجعة الأسبوعية"}
        </a>
        {!pending && (
          <p className="prayer-meta">
            الموعد القادم {reviewDate(due.reminderDay)} عند{" "}
            {clockLabel(due.reminderAt)}
          </p>
        )}
      </div>
    </div>
  );
}
