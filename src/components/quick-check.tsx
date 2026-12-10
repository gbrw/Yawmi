import { useRef, useState } from "react";
import { Check } from "lucide-react";

export function QuickCheck({
  name,
  checked,
  onChange,
}: {
  name: string;
  checked: boolean;
  onChange: (next: boolean) => Promise<void>;
}) {
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  async function toggle() {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError(false);
    try {
      await onChange(!checked);
    } catch {
      setError(true);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className="quick-check"
        role="checkbox"
        aria-checked={checked}
        aria-label={`إنجاز ${name}`}
        aria-disabled={busy}
        onClick={() => void toggle()}
      >
        <span aria-hidden>
          {checked && <Check size={15} strokeWidth={3} />}
        </span>
      </button>
      {error && (
        <p className="quick-check-error prayer-meta" role="alert">
          تعذّر تغيير التسجيل. حاول مرة ثانية.
        </p>
      )}
    </>
  );
}
