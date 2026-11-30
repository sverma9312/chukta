import { ArrowLeftIcon, EnvelopeSimpleIcon } from "@phosphor-icons/react";
import { useMutation } from "@tanstack/react-query";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Navigate, useSearchParams } from "react-router";
import type { User } from "../../shared/types";
import { inputClass } from "../components/controls";
import { ErrorNote, Loading } from "../components/feedback";
import { LanguageToggle } from "../components/LanguageToggle";
import { LogoMark } from "../components/Logo";
import { PrimaryButton } from "../components/Screen";
import { api } from "../lib/api";
import { signedIn, useConfig, useMe } from "../lib/queries";
import { useTheme } from "../lib/theme";

const CODE_LENGTH = 6;
const RESEND_SECONDS = 30;

// The parts of Google Identity Services this screen uses.
declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize(options: { client_id: string; callback: (response: { credential: string }) => void }): void;
          renderButton(parent: HTMLElement, options: Record<string, string | number>): void;
        };
      };
    };
  }
}

let googleScript: Promise<void> | null = null;
function loadGoogleScript(): Promise<void> {
  googleScript ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      googleScript = null;
      reject(new Error("Google sign-in script failed to load"));
    };
    document.head.append(script);
  });
  return googleScript;
}

/** Google's own sign-in button; hands back an ID token that the server verifies. */
function GoogleButton({ clientId, onCredential }: { clientId: string; onCredential: (credential: string) => void }) {
  const { i18n } = useTranslation();
  const { isDark } = useTheme();
  const containerRef = useRef<HTMLDivElement>(null);
  const enHolder = useRef<HTMLDivElement>(null);
  const hiHolder = useRef<HTMLDivElement>(null);
  const callback = useRef(onCredential);
  callback.current = onCredential;

  useEffect(() => {
    let cancelled = false;
    void loadGoogleScript().then(() => {
      if (cancelled || !window.google) return;
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: (r) => callback.current(r.credential),
      });

      // Google Identity Services requires width as a string (between 200 and 400).
      // 344px matches the max-w-sm card with p-5 padding.
      const width = String(Math.min(containerRef.current?.offsetWidth || 344, 400));

      if (enHolder.current) {
        enHolder.current.replaceChildren();
        window.google.accounts.id.renderButton(enHolder.current, {
          type: "standard",
          theme: isDark ? "filled_black" : "outline",
          size: "large",
          shape: "pill",
          text: "continue_with",
          logo_alignment: "center",
          width,
          locale: "en",
        });
      }

      if (hiHolder.current) {
        hiHolder.current.replaceChildren();
        window.google.accounts.id.renderButton(hiHolder.current, {
          type: "standard",
          theme: isDark ? "filled_black" : "outline",
          size: "large",
          shape: "pill",
          text: "continue_with",
          logo_alignment: "center",
          width,
          locale: "hi",
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [clientId, isDark]);

  const isHindi = i18n.language === "hi";

  return (
    <div
      ref={containerRef}
      style={{ colorScheme: "light" }}
      className="relative flex h-[40px] w-full items-center justify-center [color-scheme:light]"
    >
      <div
        ref={enHolder}
        className={`google-signin-wrapper absolute inset-0 flex h-[40px] w-full items-center justify-center transition-opacity duration-150 ${
          !isHindi ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
        }`}
      />
      <div
        ref={hiHolder}
        className={`google-signin-wrapper absolute inset-0 flex h-[40px] w-full items-center justify-center transition-opacity duration-150 ${
          isHindi ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
        }`}
      />
    </div>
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

/** Where to go after signing in: only paths inside this app (never back to /account or /login). */
function safeNext(next: string | null): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next === "/account" || next === "/login") {
    return "/";
  }
  return next;
}

export function Login() {
  const { t, i18n } = useTranslation();
  const [params] = useSearchParams();
  const me = useMe();
  const config = useConfig();
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [wait, setWait] = useState(0);
  const [devCode, setDevCode] = useState(false);

  useEffect(() => {
    if (wait <= 0) return;
    const id = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(id);
  }, [wait]);

  const lang = i18n.language;
  const google = useMutation({
    mutationFn: (credential: string) => api<User>("POST", "/auth/google", { credential, lang }),
    onSuccess: signedIn,
  });
  const start = useMutation({
    mutationFn: () => api<{ devCode?: string }>("POST", "/auth/email/start", { email, lang }),
    onSuccess: (res) => {
      setStep("code");
      setCode(res.devCode ?? "");
      setDevCode(res.devCode !== undefined);
      setWait(RESEND_SECONDS);
    },
  });
  const verify = useMutation({
    mutationFn: () => api<User>("POST", "/auth/email/verify", { email, code, lang }),
    onSuccess: signedIn,
  });

  if (me.data) return <Navigate to={safeNext(params.get("next"))} replace />;

  const submit = (run: () => void) => (e: FormEvent) => {
    e.preventDefault();
    run();
  };
  const clientId = config.data?.googleClientId;
  const emailLogin = config.data?.emailLogin;

  return (
    <div className="flex min-h-dvh flex-col">
      <div className="mx-auto flex w-full max-w-sm justify-end px-5 pt-4">
        <LanguageToggle />
      </div>

      <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-5 pb-10">
        <div className="mb-8 text-center">
          <LogoMark size={64} className="mx-auto mb-5 rounded-2xl shadow-float" />
          <h1 className="text-3xl font-extrabold tracking-tight text-brand-900">{t("app.name")}</h1>
          <p className="mt-2 text-muted">{t("app.tagline")}</p>
        </div>

        <div className="rounded-card border border-line bg-surface p-5 shadow-card">
          {config.isPending || me.isPending ? (
            <Loading className="py-8" />
          ) : step === "email" ? (
            <div className="space-y-5">
              {clientId && (
                <div className="space-y-3">
                  <GoogleButton clientId={clientId} onCredential={(c) => google.mutate(c)} />
                  <ErrorNote error={google.error} />
                </div>
              )}

              {clientId && emailLogin && (
                <div className="flex items-center gap-3 text-sm text-muted">
                  <span className="h-px flex-1 bg-line" />
                  {t("login.or")}
                  <span className="h-px flex-1 bg-line" />
                </div>
              )}

              {emailLogin && (
                <form onSubmit={submit(() => start.mutate())} className="space-y-3">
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
                  <ErrorNote error={start.error} />
                  <PrimaryButton type="submit" disabled={start.isPending}>
                    <EnvelopeSimpleIcon size={20} weight="bold" />
                    {t("login.sendCode")}
                  </PrimaryButton>
                </form>
              )}

              {!clientId && !emailLogin && <p className="py-4 text-center text-muted">{t("login.unavailable")}</p>}
            </div>
          ) : (
            <form onSubmit={submit(() => verify.mutate())}>
              <button
                type="button"
                onClick={() => {
                  setStep("email");
                  verify.reset();
                }}
                className="-ml-1 mb-3 inline-flex items-center gap-1.5 rounded-lg px-1 py-1 text-sm font-semibold text-brand-700 hover:bg-brand-50"
              >
                <ArrowLeftIcon size={16} weight="bold" />
                {t("login.changeEmail")}
              </button>
              <h2 className="text-xl font-bold">{t("login.codeTitle")}</h2>
              <p className="mb-5 mt-1 text-sm text-muted">{devCode ? t("login.devCode") : t("login.codeSent", { email })}</p>
              <CodeInput value={code} onChange={setCode} />
              <div className="mt-5 space-y-3">
                <ErrorNote error={verify.error ?? start.error} />
                <PrimaryButton type="submit" disabled={code.length !== CODE_LENGTH || verify.isPending}>
                  {t("login.verify")}
                </PrimaryButton>
              </div>
              <p className="mt-4 text-center text-sm">
                {wait > 0 ? (
                  <span className="num text-muted">{t("login.resendIn", { seconds: wait })}</span>
                ) : (
                  <button
                    type="button"
                    disabled={start.isPending}
                    onClick={() => {
                      verify.reset();
                      start.mutate();
                    }}
                    className="font-semibold text-brand-700 hover:underline"
                  >
                    {t("login.resend")}
                  </button>
                )}
              </p>
            </form>
          )}
        </div>

        <p className="mt-6 text-center text-xs text-muted">{t("account.free")}</p>
      </main>
    </div>
  );
}
