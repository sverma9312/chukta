import { ArrowClockwiseIcon } from "@phosphor-icons/react";
import { useEffect, useRef, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ApiError } from "../lib/api";
import { cn } from "../lib/format";
import { LogoArcs } from "./Logo";

/** A message for a failed API call, in the current language. */
export function useErrorText() {
  const { t, i18n } = useTranslation();
  return (error: unknown): string => {
    if (error instanceof ApiError) {
      const key = `errors.${error.code}`;
      if (i18n.exists(key)) {
        return t(key as "errors.generic", (error.data ?? {}) as Record<string, string | number>);
      }
    }
    return t("errors.generic");
  };
}

export function ErrorNote({ error }: { error: unknown }) {
  const text = useErrorText();
  if (!error) return null;
  return (
    <p role="alert" className="rounded-xl bg-owe-50 px-3.5 py-2.5 text-sm font-medium text-owe-600">
      {text(error)}
    </p>
  );
}

export function Loading({ className }: { className?: string }) {
  const { t } = useTranslation();
  return (
    <div role="status" aria-label={t("common.loading")} className={cn("flex justify-center py-16", className)}>
      <span className="size-8 animate-spin rounded-full border-[3px] border-brand-200 border-t-brand-800" />
    </div>
  );
}

export function LoadError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { t } = useTranslation();
  const text = useErrorText();
  const offline = error instanceof ApiError && error.code === "offline";
  return (
    <div role="alert" className="py-16 text-center">
      <p className="text-muted">{offline ? text(error) : t("errors.load")}</p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-4 inline-flex items-center gap-2 rounded-full border border-line bg-surface px-4 py-2 text-sm font-bold text-brand-800 hover:border-brand-300"
      >
        <ArrowClockwiseIcon size={16} weight="bold" />
        {t("common.retry")}
      </button>
    </div>
  );
}

export function EmptyState({ title, text, action }: { title: string; text: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center">
      <span className="mb-5 inline-flex size-24 items-center justify-center rounded-full bg-brand-50">
        <LogoArcs className="size-16 text-brand-300" />
      </span>
      <h2 className="text-lg font-bold">{title}</h2>
      <p className="mt-1 max-w-xs text-muted">{text}</p>
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

/** A modal that slides up from the bottom on phones and centres on wide screens. */
export function Sheet({
  open,
  onClose,
  label,
  children,
}: {
  open: boolean;
  onClose: () => void;
  label: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-label={label}
      onClose={onClose}
      // A click on the backdrop lands on the dialog element itself.
      onClick={(e) => e.target === ref.current && onClose()}
      className="m-0 mt-auto max-h-[90dvh] w-full max-w-none overflow-y-auto rounded-t-3xl bg-canvas p-0 text-ink backdrop:bg-ink/40 sm:m-auto sm:max-w-md sm:rounded-3xl"
    >
      {open && <div className="p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">{children}</div>}
    </dialog>
  );
}
