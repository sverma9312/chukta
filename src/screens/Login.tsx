import { ArrowLeftIcon, EnvelopeSimpleIcon } from "@phosphor-icons/react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { inputClass } from "../components/controls";
import { LanguageToggle } from "../components/LanguageToggle";
import { LogoMark } from "../components/Logo";
import { PrimaryButton } from "../components/Screen";

const CODE_LENGTH = 6;
const RESEND_SECONDS = 30;

/** Google's standard "G" mark, as required by its sign-in branding guidelines. */
function GoogleG() {
  return (
    <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

function CodeInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { t } = useTranslation();
  const refs = useRef<(HTMLInputElement | null)[]>([]);

  const setFrom = (index: number, typed: string) => {
    const digits = typed.replace(/\D/g, "");
    if (!digits) return;
    // Typing or pasting fills from this box onward.
    const next = (value.slice(0, index) + digits).slice(0, CODE_LENGTH);
    onChange(next);
    refs.current[Math.min(next.length, CODE_LENGTH - 1)]?.focus();
  };

  return (
    <div className="flex justify-between gap-2" role="group" aria-label={t("login.codeLabel")}>
      {Array.from({ length: CODE_LENGTH }, (_, i) => (
        <input
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          value={value[i] ?? ""}
          inputMode="numeric"
          autoComplete={i === 0 ? "one-time-code" : "off"}
          aria-label={t("login.digit", { n: i + 1 })}
          maxLength={CODE_LENGTH}
          onChange={(e) => setFrom(i, e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Backspace") {
              e.preventDefault();
              const at = value[i] ? i : i - 1;
              if (at < 0) return;
              onChange(value.slice(0, at));
              refs.current[at]?.focus();
            }
          }}
          onFocus={(e) => e.target.select()}
          className="num h-14 w-full min-w-0 rounded-xl border border-line bg-surface text-center text-2xl font-bold text-ink focus:border-brand-600 focus:outline-none focus:ring-3 focus:ring-brand-100"
        />
      ))}
    </div>
  );
}

export function Login() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [wait, setWait] = useState(0);

  useEffect(() => {
    if (wait <= 0) return;
    const id = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(id);
  }, [wait]);

  // Phase 1 preview: no backend yet, so both paths go straight in.
  const sendCode = (e: FormEvent) => {
    e.preventDefault();
    setStep("code");
    setCode("");
    setWait(RESEND_SECONDS);
  };
  const verify = (e: FormEvent) => {
    e.preventDefault();
    navigate("/");
  };

  return (
    <div className="flex min-h-dvh flex-col">
      <div className="mx-auto flex w-full max-w-sm justify-end px-5 pt-4">
        <LanguageToggle />
      </div>

      <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-5 pb-10">
        <div className="mb-8 text-center">
          <LogoMark size={64} className="mx-auto mb-5 shadow-float rounded-2xl" />
          <h1 className="text-3xl font-extrabold tracking-tight text-brand-900">{t("app.header")}</h1>
          <p className="mt-2 text-muted">{t("app.tagline")}</p>
        </div>

        <div className="rounded-card border border-line bg-surface p-5 shadow-card">
          {step === "email" ? (
            <>
              <button
                type="button"
                onClick={() => navigate("/")}
                className="flex h-13 w-full items-center justify-center gap-3 rounded-2xl border border-line bg-surface font-semibold text-ink transition hover:bg-canvas"
              >
                <GoogleG />
                {t("login.google")}
              </button>

              <div className="my-5 flex items-center gap-3 text-sm text-muted">
                <span className="h-px flex-1 bg-line" />
                {t("login.or")}
                <span className="h-px flex-1 bg-line" />
              </div>

              <form onSubmit={sendCode} className="space-y-3">
                <label htmlFor="email" className="block px-1 text-sm font-semibold text-muted">
                  {t("login.emailLabel")}
                </label>
                <input
                  id="email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={t("login.emailPlaceholder")}
                  className={inputClass}
                />
                <PrimaryButton type="submit">
                  <EnvelopeSimpleIcon size={20} weight="bold" />
                  {t("login.sendCode")}
                </PrimaryButton>
              </form>
            </>
          ) : (
            <form onSubmit={verify}>
              <button
                type="button"
                onClick={() => setStep("email")}
                className="-ml-1 mb-3 inline-flex items-center gap-1.5 rounded-lg px-1 py-1 text-sm font-semibold text-brand-700 hover:bg-brand-50"
              >
                <ArrowLeftIcon size={16} weight="bold" />
                {t("login.changeEmail")}
              </button>
              <h2 className="text-xl font-bold">{t("login.codeTitle")}</h2>
              <p className="mb-5 mt-1 text-sm text-muted">
                {t("login.codeSent", { email })}
              </p>
              <CodeInput value={code} onChange={setCode} />
              <div className="mt-5">
                <PrimaryButton type="submit" disabled={code.length !== CODE_LENGTH}>
                  {t("login.verify")}
                </PrimaryButton>
              </div>
              <p className="mt-4 text-center text-sm">
                {wait > 0 ? (
                  <span className="num text-muted">{t("login.resendIn", { seconds: wait })}</span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setWait(RESEND_SECONDS)}
                    className="font-semibold text-brand-700 hover:underline"
                  >
                    {t("login.resend")}
                  </button>
                )}
              </p>
            </form>
          )}
        </div>

        <p className="mt-6 text-center text-xs text-muted">{t("login.terms")}</p>
      </main>
    </div>
  );
}
