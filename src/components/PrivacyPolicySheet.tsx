import {
  CreditCardIcon,
  EnvelopeSimpleIcon,
  LockKeyIcon,
  ShieldCheckIcon,
  TrashIcon,
  XIcon,
} from "@phosphor-icons/react";
import { useTranslation } from "react-i18next";
import { Sheet } from "./feedback";

export function PrivacyPolicySheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const isHi = i18n.language === "hi";

  return (
    <Sheet open={open} onClose={onClose} label={t("privacy.title")}>
      <div className="flex flex-col max-h-[80dvh]">
        {/* Header */}
        <div className="mb-4 flex items-center justify-between border-b border-line pb-3">
          <div className="flex items-center gap-2.5">
            <span className="flex size-9 items-center justify-center rounded-xl bg-brand-50 text-brand-800 dark:bg-brand-900/40 dark:text-brand-300">
              <ShieldCheckIcon size={22} weight="duotone" />
            </span>
            <div>
              <h2 className="text-xl font-extrabold tracking-tight text-ink">{t("privacy.title")}</h2>
              <p className="text-xs text-muted">{isHi ? "अंतिम अपडेट: नवम्बर 2026" : "Last updated: November 2026"}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("common.close")}
            className="-mr-1 inline-flex size-9 items-center justify-center rounded-full text-muted hover:bg-line/60 hover:text-ink transition"
          >
            <XIcon size={20} weight="bold" />
          </button>
        </div>

        {/* Scrollable Reader Content */}
        <div className="overflow-y-auto pr-1 space-y-4 text-sm leading-relaxed text-muted [scrollbar-width:thin]">
          <p className="text-ink font-medium">
            {isHi
              ? "चुकता आपके और आपके दोस्तों के बीच हिसाब-किताब को सरल, सुरक्षित और पारदर्शी बनाने के लिए बनाया गया है। आपकी निजता हमारे लिए सर्वोपरि है।"
              : "Chukta is built to make splitting expenses and settling up with friends simple, safe, and transparent. We believe in minimal data collection and complete privacy."}
          </p>

          {/* Section: Data Collection */}
          <div className="rounded-2xl border border-line bg-surface p-3.5 space-y-2">
            <div className="flex items-center gap-2 text-ink font-bold text-sm">
              <LockKeyIcon size={18} weight="bold" className="text-brand-700 dark:text-brand-300" />
              <span>{isHi ? "1. हम कौन सा डेटा एकत्र करते हैं" : "1. What Data We Collect"}</span>
            </div>
            <ul className="list-disc pl-5 space-y-1 text-xs sm:text-sm">
              <li>
                <strong className="text-ink font-medium">{isHi ? "खाता जानकारी: " : "Account Info: "}</strong>
                {isHi
                  ? "आपका नाम, ईमेल पता, चुना हुआ अवतार और मुद्रा वरीयता।"
                  : "Your name, email address, chosen avatar, and preferred currency."}
              </li>
              <li>
                <strong className="text-ink font-medium">{isHi ? "ग्रुप व खर्च विवरण: " : "Expense & Group Details: "}</strong>
                {isHi
                  ? "ग्रुप का नाम, खर्च की राशि, तारीख, विवरण, श्रेणी और दोस्तों के साथ विभाजन।"
                  : "Group names, expense amounts, dates, descriptions, categories, and split shares."}
              </li>
            </ul>
          </div>

          {/* Section: No Financial Credentials */}
          <div className="rounded-2xl border border-line bg-surface p-3.5 space-y-2">
            <div className="flex items-center gap-2 text-ink font-bold text-sm">
              <CreditCardIcon size={18} weight="bold" className="text-brand-700 dark:text-brand-300" />
              <span>{isHi ? "2. कोई बैंक या कार्ड जानकारी नहीं" : "2. Zero Financial Credentials Stored"}</span>
            </div>
            <p className="text-xs sm:text-sm">
              {isHi
                ? "चुकता केवल एक हिसाब-किताब लेजर है। हम कभी भी आपका क्रेडिट/डेबिट कार्ड नंबर, सीवीवी, नेटबैंकिंग पासवर्ड या यूपीआई पिन नहीं मांगते और न ही स्टोर करते हैं।"
                : "Chukta is strictly an expense calculation ledger. We never collect or store credit/debit card numbers, CVVs, net banking credentials, or UPI PINs. Settle-ups are recorded manually by users."}
            </p>
          </div>

          {/* Section: Security & Encryption */}
          <div className="rounded-2xl border border-line bg-surface p-3.5 space-y-2">
            <div className="flex items-center gap-2 text-ink font-bold text-sm">
              <ShieldCheckIcon size={18} weight="bold" className="text-brand-700 dark:text-brand-300" />
              <span>{isHi ? "3. सुरक्षा और एन्क्रिप्शन" : "3. Security & Encryption"}</span>
            </div>
            <p className="text-xs sm:text-sm">
              {isHi
                ? "आपका डेटा ट्रांसफर के दौरान आधुनिक TLS 1.3 एन्क्रिप्शन द्वारा सुरक्षित रहता है और सर्वर पर उद्योग-मानक AES-256 के साथ एन्क्रिप्टेड रहता है। सेशन कुकीज़ सुरक्षित और केवल आपके खाते के लिए अधिकृत हैं।"
                : "All data is encrypted in transit using modern TLS 1.3 and encrypted at rest with industry-standard AES-256 storage on Cloudflare. Your session is protected by secure, HTTP-only authentication."}
            </p>
          </div>

          {/* Section: Email Notifications */}
          <div className="rounded-2xl border border-line bg-surface p-3.5 space-y-2">
            <div className="flex items-center gap-2 text-ink font-bold text-sm">
              <EnvelopeSimpleIcon size={18} weight="bold" className="text-brand-700 dark:text-brand-300" />
              <span>{isHi ? "4. ईमेल सूचनाएँ" : "4. Email Notifications"}</span>
            </div>
            <p className="text-xs sm:text-sm">
              {isHi
                ? "हम केवल आवश्यक लॉगिन कोड और आपके चुने हुए ग्रुप अपडेट ईमेल भेजते हैं। आप खाता पेज से कभी भी किसी भी ईमेल सूचना को बंद कर सकते हैं। हम कोई स्पैम या विज्ञापन ईमेल नहीं भेजते।"
                : "We only send essential one-time login codes and activity updates you explicitly choose to receive. You can turn off email notifications anytime in your Account settings. We do not send marketing spam."}
            </p>
          </div>

          {/* Section: Control & Deletion */}
          <div className="rounded-2xl border border-line bg-surface p-3.5 space-y-2">
            <div className="flex items-center gap-2 text-ink font-bold text-sm">
              <TrashIcon size={18} weight="bold" className="text-brand-700 dark:text-brand-300" />
              <span>{isHi ? "5. डेटा नियंत्रण और हटाना" : "5. Your Control & Rights"}</span>
            </div>
            <p className="text-xs sm:text-sm">
              {isHi
                ? "आप कभी भी अपने खर्च, भुगतान या बनाए गए ग्रुप्स को हटा सकते हैं। यदि आप अपना पूरा खाता हटाना चाहते हैं, तो हमसे संपर्क करें।"
                : "You have full control over your data. You can delete expenses, settlements, or groups you created. If you wish to delete your account entirely, reach out to us."}
            </p>
          </div>

          {/* Section: Contact */}
          <p className="text-xs text-muted pt-1">
            {isHi ? (
              <>
                किसी भी सवाल या सहायता के लिए आप हमें{" "}
                <a href="mailto:hello@chukta.nextai-apps.com" className="font-bold text-brand-800 hover:underline dark:text-brand-300">
                  hello@chukta.nextai-apps.com
                </a>{" "}
                पर लिख सकते हैं।
              </>
            ) : (
              <>
                For questions regarding privacy, contact us at{" "}
                <a href="mailto:hello@chukta.nextai-apps.com" className="font-bold text-brand-800 hover:underline dark:text-brand-300">
                  hello@chukta.nextai-apps.com
                </a>
                .
              </>
            )}
          </p>
        </div>

        {/* Footer Close Button */}
        <div className="mt-5 pt-3 border-t border-line">
          <button
            type="button"
            onClick={onClose}
            className="w-full rounded-2xl bg-brand-800 py-3 text-center text-sm font-bold text-white shadow-sm hover:bg-brand-700 active:scale-98 transition dark:bg-[#4a44c6]"
          >
            {t("common.close")}
          </button>
        </div>
      </div>
    </Sheet>
  );
}
