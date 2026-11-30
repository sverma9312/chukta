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
  if (typeof window !== "undefined" && window.google?.accounts?.id) {
    return Promise.resolve();
  }
  googleScript ??= new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[src*="accounts.google.com/gsi/client"]');
    if (existing) {
      if (window.google?.accounts?.id) {
        resolve();
        return;
      }
      existing.addEventListener("load", () => resolve());
      existing.addEventListener("error", () => {
        googleScript = null;
        reject(new Error("Google sign-in script failed to load"));
      });
      const timer = setInterval(() => {
        if (window.google?.accounts?.id) {
          clearInterval(timer);
          resolve();
        }
      }, 30);
      setTimeout(() => clearInterval(timer), 4000);
      return;
    }

    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.defer = true;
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
  const { t, i18n } = useTranslation();
  const { isDark } = useTheme();
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonHolderRef = useRef<HTMLDivElement>(null);
  const [isRendered, setIsRendered] = useState(false);
  const callback = useRef(onCredential);
  callback.current = onCredential;

  // Track the configuration of the currently rendered button to prevent redundant re-renders
  const renderedConfig = useRef<string>("");

  const currentLang = i18n.language === "hi" ? "hi" : "en";
  const theme = isDark ? "filled_black" : "outline";

  useEffect(() => {
    let cancelled = false;

    void loadGoogleScript().then(() => {
      if (cancelled || !window.google || !buttonHolderRef.current) return;

      // 344px matches the max-w-sm card with p-5 padding (384 - 40 = 344).
      // On narrow screens (e.g. 360px), clamp to container width.
      const containerWidth = containerRef.current?.offsetWidth || 344;
      const width = Math.min(Math.max(containerWidth, 200), 400);
      const configKey = `${clientId}:${theme}:${currentLang}:${width}`;

      // If already rendered with identical settings, do not wipe and reload the iframe!
      if (renderedConfig.current === configKey) {
        return;
      }

      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: (r) => callback.current(r.credential),
      });

      buttonHolderRef.current.replaceChildren();
      window.google.accounts.id.renderButton(buttonHolderRef.current, {
        type: "standard",
        theme,
        size: "large",
        shape: "pill",
        text: "continue_with",
        logo_alignment: "center",
        width: String(width),
        locale: currentLang,
      });

      renderedConfig.current = configKey;
      setIsRendered(true);
    });

    return () => {
      cancelled = true;
    };
  }, [clientId, theme, currentLang]);

  return (
    <div
      ref={containerRef}
      style={{ colorScheme: "light" }}
      className="relative flex h-[40px] w-full items-center justify-center overflow-hidden [color-scheme:light]"
    >
      {/* Native skeleton placeholder matching Google's exact pill button until GIS renders */}
      <div
        aria-hidden={isRendered}
        className={`absolute inset-0 flex h-[40px] w-full items-center justify-center gap-3 rounded-full border px-4 font-medium transition-opacity duration-200 select-none ${
          isRendered ? "opacity-0 pointer-events-none" : "opacity-100"
        } ${
          isDark
            ? "border-[#424242] bg-[#131314] text-[#E3E3E3]"
            : "border-[#747775] bg-white text-[#1F1F1F]"
        }`}
        style={{ fontFamily: '"Roboto", "Google Sans", sans-serif', fontSize: "14px" }}
      >
        <svg className="h-[18px] w-[18px] shrink-0" viewBox="0 0 24 24">
          <path
            fill="#4285F4"
            d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
          />
          <path
            fill="#34A853"
            d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
          />
          <path
            fill="#FBBC05"
            d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
          />
          <path
            fill="#EA4335"
            d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
          />
        </svg>
        <span className="font-medium tracking-tight">{t("login.google")}</span>
      </div>

      {/* Google GIS rendered button container */}
      <div
        ref={buttonHolderRef}
        className={`google-signin-wrapper absolute inset-0 flex h-[40px] w-full items-center justify-center transition-opacity duration-200 ${
          isRendered ? "opacity-100" : "opacity-0 pointer-events-none"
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
          {config.isPending && !config.data ? (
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
