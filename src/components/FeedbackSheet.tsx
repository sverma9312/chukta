import {
  BugIcon,
  ChatCircleDotsIcon,
  CheckCircleIcon,
  EnvelopeSimpleIcon,
  LightbulbIcon,
  PaperPlaneRightIcon,
  QuestionIcon,
  XIcon,
} from "@phosphor-icons/react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { FeedbackType, User } from "../../shared/types";
import { useSendFeedback } from "../lib/queries";
import { Sheet } from "./feedback";

const SUPPORT_EMAIL = "hello@chukta.nextai-apps.com";

export function FeedbackSheet({
  open,
  onClose,
  user,
}: {
  open: boolean;
  onClose: () => void;
  user: User;
}) {
  const { t, i18n } = useTranslation();
  const isHi = i18n.language === "hi";

  const [type, setType] = useState<FeedbackType>("suggestion");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const sendFeedback = useSendFeedback();

  const resetForm = () => {
    setType("suggestion");
    setSubject("");
    setMessage("");
    setSubmitted(false);
    setErrorMessage(null);
  };

  const handleClose = () => {
    resetForm();
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedSubject = subject.trim();
    const trimmedMessage = message.trim();

    if (!trimmedSubject || !trimmedMessage) return;

    setErrorMessage(null);
    try {
      await sendFeedback.mutateAsync({
        type,
        subject: trimmedSubject,
        message: trimmedMessage,
      });
      setSubmitted(true);
    } catch {
      setErrorMessage(
        isHi
          ? "प्रतिक्रिया भेजने में समस्या आई। आप सीधे हमें ईमेल भी कर सकते हैं।"
          : "Unable to submit feedback online. You can try again or email us directly.",
      );
    }
  };

  const getSubjectPlaceholder = () => {
    switch (type) {
      case "suggestion":
        return isHi ? "उदा. आवर्ती खर्च या सीएसवी निर्यात जोड़ें" : "e.g. Add recurring expenses or export CSV";
      case "bug":
        return isHi ? "उदा. ग्रुप बैलेंस गणना में समस्या" : "e.g. Calculation issue in group balances";
      case "query":
        return isHi ? "उदा. कर्ज़ सरलीकरण कैसे काम करता है?" : "e.g. How does debt simplification work?";
    }
  };

  const getMessagePlaceholder = () => {
    switch (type) {
      case "suggestion":
        return isHi
          ? "बताएँ कि आप चुकता में क्या नया देखना चाहते हैं या क्या बेहतर किया जा सकता है..."
          : "Tell us what you would like to see added or improved in Chukta...";
      case "bug":
        return isHi
          ? "क्या हुआ, आपने क्या उम्मीद की थी, और समस्या दोहराने के कदम..."
          : "Describe what happened, what you expected, and steps to reproduce...";
      case "query":
        return isHi
          ? "अपना सवाल यहाँ लिखें, हम जल्द से जल्द आपके ईमेल पर उत्तर देंगे..."
          : "Ask your question here and we will get back to your email...";
    }
  };

  const getButtonLabel = () => {
    switch (type) {
      case "suggestion":
        return isHi ? "सुझाव भेजें" : "Submit Suggestion";
      case "bug":
        return isHi ? "समस्या रिपोर्ट करें" : "Report Bug";
      case "query":
        return isHi ? "सवाल पूछें" : "Submit Question";
    }
  };

  const getPendingLabel = () => {
    switch (type) {
      case "suggestion":
        return isHi ? "सुझाव भेजा जा रहा है..." : "Submitting suggestion...";
      case "bug":
        return isHi ? "समस्या रिपोर्ट की जा रही है..." : "Reporting bug...";
      case "query":
        return isHi ? "सवाल भेजा जा रहा है..." : "Submitting question...";
    }
  };

  const getSuccessTitle = () => {
    switch (type) {
      case "suggestion":
        return isHi ? "सुझाव प्राप्त हुआ!" : "Suggestion Received!";
      case "bug":
        return isHi ? "समस्या रिपोर्ट प्राप्त हुई!" : "Bug Report Received!";
      case "query":
        return isHi ? "सवाल प्राप्त हुआ!" : "Question Received!";
    }
  };

  const getSuccessMessage = () => {
    switch (type) {
      case "suggestion":
        return isHi
          ? `धन्यवाद! आपका सुझाव सीधे हमारी टीम (${SUPPORT_EMAIL}) को भेज दिया गया है। ऐसे विचार चुकता को बेहतर बनाने में मदद करते हैं। आवश्यकता पड़ने पर हम आपके ईमेल (${user.email}) पर संपर्क करेंगे।`
          : `Thank you for your suggestion! Ideas like yours help improve Chukta. Your suggestion was sent directly to our team at ${SUPPORT_EMAIL}. We will get back to ${user.email} if needed.`;
      case "bug":
        return isHi
          ? `समस्या रिपोर्ट करने के लिए धन्यवाद। हम इसकी जांच कर समाधान पर काम करेंगे। आपकी रिपोर्ट सीधे हमारी टीम (${SUPPORT_EMAIL}) को भेज दी गई है। आवश्यकता पड़ने पर हम आपके ईमेल (${user.email}) पर संपर्क करेंगे।`
          : `Thank you for reporting this issue. We will investigate and work on a fix. Your report was sent directly to our team at ${SUPPORT_EMAIL}. We will get back to ${user.email} if needed.`;
      case "query":
        return isHi
          ? `हमसे संपर्क करने के लिए धन्यवाद! हमें आपका सवाल मिल गया है और हम जल्द से जल्द आपके ईमेल (${user.email}) पर उत्तर देंगे।`
          : `Thank you for reaching out! We have received your question and will get back to ${user.email} as soon as possible.`;
    }
  };

  const mailtoUrl = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(
    `[Chukta ${type.toUpperCase()}] ${subject.trim() || "Support"}`,
  )}&body=${encodeURIComponent(
    `${message.trim()}\n\n---\nUser: ${user.name} (${user.email})\nID: ${user.id}`,
  )}`;

  return (
    <Sheet open={open} onClose={handleClose} label={t("feedback.title")}>
      <div className="flex flex-col max-h-[85dvh]">
        {/* Header */}
        <div className="mb-4 flex items-center justify-between border-b border-line pb-3">
          <div className="flex items-center gap-2.5">
            <span className="flex size-9 items-center justify-center rounded-xl bg-brand-50 text-brand-800 dark:bg-brand-900/40 dark:text-brand-300">
              <ChatCircleDotsIcon size={22} weight="duotone" />
            </span>
            <div>
              <h2 className="text-xl font-extrabold tracking-tight text-ink">{t("feedback.title")}</h2>
              <p className="text-xs text-muted">
                {isHi ? "अपनी राय या समस्या सीधे हमें भेजें" : "Send suggestions, bugs, or questions"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label={t("common.close")}
            className="-mr-1 inline-flex size-9 items-center justify-center rounded-full text-muted hover:bg-line/60 hover:text-ink transition"
          >
            <XIcon size={20} weight="bold" />
          </button>
        </div>

        {submitted ? (
          /* Success Screen */
          <div className="py-6 text-center space-y-4">
            <div className="mx-auto flex size-14 items-center justify-center rounded-full bg-owed-50 text-owed-700 dark:bg-owed-900/30 dark:text-owed-400">
              <CheckCircleIcon size={36} weight="fill" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-ink">
                {getSuccessTitle()}
              </h3>
              <p className="mt-1 text-sm text-muted max-w-sm mx-auto">
                {getSuccessMessage()}
              </p>
            </div>
            <div className="pt-2">
              <button
                type="button"
                onClick={handleClose}
                className="w-full rounded-2xl bg-brand-800 py-3 text-sm font-bold text-white shadow-sm hover:bg-brand-700 transition dark:bg-[#4a44c6]"
              >
                {t("common.done")}
              </button>
            </div>
          </div>
        ) : (
          /* Feedback Form */
          <form onSubmit={handleSubmit} className="overflow-y-auto pr-1 space-y-4 [scrollbar-width:thin]">
            {/* Feedback Type Tabs */}
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setType("suggestion")}
                className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-bold transition active:scale-95 ${
                  type === "suggestion"
                    ? "border-brand-600 bg-brand-50 text-brand-900 dark:bg-brand-900/30 dark:text-brand-300 dark:border-brand-400 shadow-sm"
                    : "border-line bg-surface text-muted hover:border-brand-300 hover:text-ink"
                }`}
              >
                <LightbulbIcon size={16} weight={type === "suggestion" ? "fill" : "bold"} />
                <span>{isHi ? "सुझाव" : "Suggestion"}</span>
              </button>

              <button
                type="button"
                onClick={() => setType("bug")}
                className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-bold transition active:scale-95 ${
                  type === "bug"
                    ? "border-owe-600 bg-owe-50 text-owe-700 dark:bg-owe-900/30 dark:text-owe-400 dark:border-owe-500 shadow-sm"
                    : "border-line bg-surface text-muted hover:border-owe-300 hover:text-ink"
                }`}
              >
                <BugIcon size={16} weight={type === "bug" ? "fill" : "bold"} />
                <span>{isHi ? "समस्या" : "Bug Report"}</span>
              </button>

              <button
                type="button"
                onClick={() => setType("query")}
                className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-bold transition active:scale-95 ${
                  type === "query"
                    ? "border-brand-600 bg-brand-50 text-brand-900 dark:bg-brand-900/30 dark:text-brand-300 dark:border-brand-400 shadow-sm"
                    : "border-line bg-surface text-muted hover:border-brand-300 hover:text-ink"
                }`}
              >
                <QuestionIcon size={16} weight={type === "query" ? "fill" : "bold"} />
                <span>{isHi ? "सवाल" : "Question"}</span>
              </button>
            </div>

            {/* Subject Input */}
            <div>
              <label htmlFor="feedback-subject" className="block text-xs font-bold uppercase tracking-wider text-muted mb-1.5">
                {isHi ? "विषय" : "Subject"}
              </label>
              <input
                id="feedback-subject"
                type="text"
                maxLength={120}
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder={getSubjectPlaceholder()}
                className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm font-medium text-ink placeholder:text-muted/60 focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500 shadow-sm"
              />
            </div>

            {/* Message Textarea */}
            <div>
              <label htmlFor="feedback-message" className="block text-xs font-bold uppercase tracking-wider text-muted mb-1.5">
                {isHi ? "विवरण" : "Message"}
              </label>
              <textarea
                id="feedback-message"
                rows={4}
                maxLength={3000}
                required
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder={getMessagePlaceholder()}
                className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm font-medium text-ink placeholder:text-muted/60 focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500 shadow-sm resize-none"
              />
            </div>

            {/* User sender banner */}
            <div className="flex items-center gap-2 rounded-xl bg-canvas p-2.5 text-xs text-muted border border-line/60">
              <EnvelopeSimpleIcon size={16} className="shrink-0 text-muted" />
              <span className="truncate">
                {isHi ? "प्रेषक: " : "From: "}
                <strong className="text-ink font-semibold">{user.name}</strong> ({user.email})
              </span>
            </div>

            {/* Error Message if any */}
            {errorMessage && (
              <div className="rounded-xl bg-owe-50 p-3 text-xs text-owe-600 space-y-1.5">
                <p>{errorMessage}</p>
                <p>
                  <a href={mailtoUrl} className="font-bold underline">
                    {isHi ? "ईमेल ऐप में खोलें" : "Open in email app"}
                  </a>{" "}
                  ({SUPPORT_EMAIL})
                </p>
              </div>
            )}

            {/* Submit Button */}
            <div className="pt-2">
              <button
                type="submit"
                disabled={sendFeedback.isPending || !subject.trim() || !message.trim()}
                className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-brand-800 py-3 text-sm font-bold text-white shadow-sm hover:bg-brand-700 active:scale-98 disabled:opacity-50 transition dark:bg-[#4a44c6]"
              >
                {sendFeedback.isPending ? (
                  <span className="size-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                ) : (
                  <PaperPlaneRightIcon size={18} weight="bold" />
                )}
                <span>
                  {sendFeedback.isPending ? getPendingLabel() : getButtonLabel()}
                </span>
              </button>
            </div>

            {/* Direct Email Alternate Option */}
            <p className="text-center text-xs text-muted pt-1">
              {isHi ? (
                <>
                  या सीधे हमें{" "}
                  <a
                    href={`mailto:${SUPPORT_EMAIL}`}
                    className="font-bold text-brand-800 hover:underline dark:text-brand-300"
                  >
                    {SUPPORT_EMAIL}
                  </a>{" "}
                  पर ईमेल भेजें
                </>
              ) : (
                <>
                  Or send directly to us at{" "}
                  <a
                    href={`mailto:${SUPPORT_EMAIL}`}
                    className="font-bold text-brand-800 hover:underline dark:text-brand-300"
                  >
                    {SUPPORT_EMAIL}
                  </a>
                </>
              )}
            </p>
          </form>
        )}
      </div>
    </Sheet>
  );
}
