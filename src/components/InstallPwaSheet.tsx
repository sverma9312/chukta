import {
  AppleLogoIcon,
  AndroidLogoIcon,
  DesktopIcon,
  DeviceMobileIcon,
  ExportIcon,
  DotsThreeVerticalIcon,
  DownloadSimpleIcon,
  LightningIcon,
  CheckCircleIcon,
  XIcon,
} from "@phosphor-icons/react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Sheet } from "./feedback";

export function InstallPwaSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const isHi = i18n.language === "hi";
  const [platform, setPlatform] = useState<"ios" | "android" | "desktop">(() => {
    if (typeof navigator === "undefined") return "android";
    const ua = navigator.userAgent.toLowerCase();
    if (/iphone|ipad|ipod/.test(ua)) return "ios";
    if (/android/.test(ua)) return "android";
    return "android";
  });

  return (
    <Sheet open={open} onClose={onClose} label={isHi ? "ऐप इंस्टॉल करें (PWA)" : "Install Chukta (PWA)"}>
      <div className="flex flex-col max-h-[82dvh]">
        {/* Header */}
        <div className="mb-4 flex items-center justify-between border-b border-line pb-3">
          <div className="flex items-center gap-2.5">
            <span className="flex size-9 items-center justify-center rounded-xl bg-brand-50 text-brand-800 dark:bg-brand-900/40 dark:text-brand-300">
              <DeviceMobileIcon size={22} weight="duotone" />
            </span>
            <div>
              <h2 className="text-xl font-extrabold tracking-tight text-ink">
                {isHi ? "होम स्क्रीन पर इंस्टॉल करें" : "Install as App (PWA)"}
              </h2>
              <p className="text-xs text-muted">
                {isHi ? "बिना ब्राउज़र एड्रेस बार • 100% ऑफ़लाइन काम करता है" : "Full-screen app • Works 100% offline"}
              </p>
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

        {/* Scrollable Content */}
        <div className="overflow-y-auto pr-1 space-y-4 text-sm leading-relaxed text-muted [scrollbar-width:thin]">
          {/* Highlights */}
          <div className="rounded-2xl border border-brand-200 bg-brand-50/60 p-3.5 space-y-2 dark:border-brand-900/50 dark:bg-brand-950/40">
            <div className="flex items-center gap-2 font-bold text-brand-900 dark:text-brand-200 text-sm">
              <LightningIcon size={18} weight="fill" className="text-saffron-700 dark:text-saffron-400" />
              <span>{isHi ? "PWA ऐप के रूप में क्यों इस्तेमाल करें?" : "Why install Chukta as an App?"}</span>
            </div>
            <ul className="space-y-1.5 text-xs text-ink/80 dark:text-white/80">
              <li className="flex items-start gap-2">
                <CheckCircleIcon size={15} weight="bold" className="shrink-0 text-owed-700 mt-0.5" />
                <span>
                  <strong>{isHi ? "पूर्ण ऑफ़लाइन पहुंच: " : "Full Offline Access: "}</strong>
                  {isHi
                    ? "फ़्लाइट, पहाड़ों या बिना नेटवर्क वाली जगहों पर भी खर्च जोड़ें।"
                    : "Add expenses and check balances anywhere with zero network or signal."}
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircleIcon size={15} weight="bold" className="shrink-0 text-owed-700 mt-0.5" />
                <span>
                  <strong>{isHi ? "तेज़ और सुविधाजनक: " : "Instant 1-Tap Launch: "}</strong>
                  {isHi
                    ? "ब्राउज़र बार के बिना असली मोबाइल ऐप जैसा फुल-स्क्रीन अनुभव।"
                    : "Opens from your home screen like a native mobile app without browser bars."}
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircleIcon size={15} weight="bold" className="shrink-0 text-owed-700 mt-0.5" />
                <span>
                  <strong>{isHi ? "स्वचालित क्लाउड सिंक: " : "Automatic Cloud Sync: "}</strong>
                  {isHi
                    ? "नेटवर्क आते ही आपके सभी ऑफ़लाइन खर्च अपने आप दोस्तों के साथ सिंक हो जाते हैं।"
                    : "Everything you record offline syncs automatically the moment you reconnect."}
                </span>
              </li>
            </ul>
          </div>

          {/* Platform Tabs */}
          <div>
            <p className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">
              {isHi ? "अपना डिवाइस चुनें" : "Select your device"}
            </p>
            <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-line bg-surface p-1">
              <button
                type="button"
                onClick={() => setPlatform("ios")}
                className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold transition ${
                  platform === "ios"
                    ? "bg-brand-800 text-white shadow-sm dark:bg-brand-600"
                    : "text-muted hover:text-ink"
                }`}
              >
                <AppleLogoIcon size={16} weight="fill" />
                <span>iPhone / iPad</span>
              </button>
              <button
                type="button"
                onClick={() => setPlatform("android")}
                className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold transition ${
                  platform === "android"
                    ? "bg-brand-800 text-white shadow-sm dark:bg-brand-600"
                    : "text-muted hover:text-ink"
                }`}
              >
                <AndroidLogoIcon size={16} weight="fill" />
                <span>Android</span>
              </button>
              <button
                type="button"
                onClick={() => setPlatform("desktop")}
                className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold transition ${
                  platform === "desktop"
                    ? "bg-brand-800 text-white shadow-sm dark:bg-brand-600"
                    : "text-muted hover:text-ink"
                }`}
              >
                <DesktopIcon size={16} weight="fill" />
                <span>Desktop</span>
              </button>
            </div>
          </div>

          {/* Step-by-Step Instructions */}
          <div className="rounded-2xl border border-line bg-surface p-4 space-y-3">
            {platform === "ios" && (
              <>
                <div className="flex items-center gap-2 font-bold text-ink text-sm">
                  <AppleLogoIcon size={18} weight="fill" className="text-ink" />
                  <span>{isHi ? "iPhone / iPad (Safari) पर इंस्टॉल करें" : "How to install on iPhone & iPad (Safari)"}</span>
                </div>
                <ol className="space-y-3 text-xs sm:text-sm pl-1">
                  <li className="flex items-start gap-2.5">
                    <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-100 dark:bg-brand-900/60 font-bold text-brand-900 dark:text-brand-200 text-xs">
                      1
                    </span>
                    <div>
                      <p className="font-semibold text-ink">
                        {isHi ? "शेयर (Share) बटन पर टैप करें" : "Tap the Share button"}
                      </p>
                      <p className="text-muted mt-0.5">
                        {isHi
                          ? "सफ़ारी (Safari) ब्राउज़र के नीचे बीच में शेयर आइकन (तीर वाला बॉक्स) पर टैप करें।"
                          : "In Safari, tap the Share icon (square with an arrow pointing up) at the bottom bar."}
                      </p>
                    </div>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-100 dark:bg-brand-900/60 font-bold text-brand-900 dark:text-brand-200 text-xs">
                      2
                    </span>
                    <div>
                      <p className="font-semibold text-ink flex items-center gap-1.5">
                        <ExportIcon size={16} className="text-brand-700" />
                        <span>{isHi ? "“Add to Home Screen” चुनें" : "Tap “Add to Home Screen”"}</span>
                      </p>
                      <p className="text-muted mt-0.5">
                        {isHi
                          ? "शेयर मेनू में थोड़ा नीचे स्क्रॉल करें और “Add to Home Screen” (होम स्क्रीन पर जोड़ें) चुनें।"
                          : "Scroll down the share sheet and select “Add to Home Screen”."}
                      </p>
                    </div>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-100 dark:bg-brand-900/60 font-bold text-brand-900 dark:text-brand-200 text-xs">
                      3
                    </span>
                    <div>
                      <p className="font-semibold text-ink">{isHi ? "“Add” पर टैप करें" : "Tap “Add” in top right"}</p>
                      <p className="text-muted mt-0.5">
                        {isHi
                          ? "ऊपर दाईं ओर “Add” पर टैप करें। चुकता का आइकन आपकी होम स्क्रीन पर दिखाई देगा।"
                          : "Confirm by tapping “Add”. Chukta will now appear as an app icon on your home screen!"}
                      </p>
                    </div>
                  </li>
                </ol>
              </>
            )}

            {platform === "android" && (
              <>
                <div className="flex items-center gap-2 font-bold text-ink text-sm">
                  <AndroidLogoIcon size={18} weight="fill" className="text-owed-700" />
                  <span>
                    {isHi ? "Android (Chrome / Brave / Samsung) पर इंस्टॉल करें" : "How to install on Android (Chrome / Brave)"}
                  </span>
                </div>
                <ol className="space-y-3 text-xs sm:text-sm pl-1">
                  <li className="flex items-start gap-2.5">
                    <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-100 dark:bg-brand-900/60 font-bold text-brand-900 dark:text-brand-200 text-xs">
                      1
                    </span>
                    <div>
                      <p className="font-semibold text-ink flex items-center gap-1.5">
                        <DotsThreeVerticalIcon size={16} className="text-brand-700" />
                        <span>{isHi ? "तीन बिंदुओं वाले मेनू (⋮) पर टैप करें" : "Tap the three dots menu (⋮)"}</span>
                      </p>
                      <p className="text-muted mt-0.5">
                        {isHi
                          ? "ब्राउज़र के ऊपर दाईं ओर दिए गए तीन बिंदुओं (⋮) पर टैप करें।"
                          : "In Chrome or Brave, tap the three dots (⋮) in the top right corner."}
                      </p>
                    </div>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-100 dark:bg-brand-900/60 font-bold text-brand-900 dark:text-brand-200 text-xs">
                      2
                    </span>
                    <div>
                      <p className="font-semibold text-ink flex items-center gap-1.5">
                        <DownloadSimpleIcon size={16} className="text-brand-700" />
                        <span>{isHi ? "“Install app” या “Add to Home screen” चुनें" : "Tap “Install app” or “Add to Home screen”"}</span>
                      </p>
                      <p className="text-muted mt-0.5">
                        {isHi
                          ? "मेनू में “Install app” या “होम स्क्रीन पर जोड़ें” विकल्प चुनें।"
                          : "Select “Install app” or “Add to Home screen” from the dropdown menu."}
                      </p>
                    </div>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-100 dark:bg-brand-900/60 font-bold text-brand-900 dark:text-brand-200 text-xs">
                      3
                    </span>
                    <div>
                      <p className="font-semibold text-ink">{isHi ? "“Install” पर पुष्टि करें" : "Tap “Install” to confirm"}</p>
                      <p className="text-muted mt-0.5">
                        {isHi
                          ? "पॉप-अप में “Install” पर टैप करें। ऐप आपके फ़ोन में इंस्टॉल हो जाएगी।"
                          : "Confirm in the prompt. Chukta will be installed and open in its own standalone window!"}
                      </p>
                    </div>
                  </li>
                </ol>
              </>
            )}

            {platform === "desktop" && (
              <>
                <div className="flex items-center gap-2 font-bold text-ink text-sm">
                  <DesktopIcon size={18} weight="fill" className="text-brand-700" />
                  <span>
                    {isHi ? "कंप्यूटर / लैपटॉप (Chrome / Edge / Brave)" : "How to install on Computer (Chrome / Edge / Brave)"}
                  </span>
                </div>
                <ol className="space-y-3 text-xs sm:text-sm pl-1">
                  <li className="flex items-start gap-2.5">
                    <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-100 dark:bg-brand-900/60 font-bold text-brand-900 dark:text-brand-200 text-xs">
                      1
                    </span>
                    <div>
                      <p className="font-semibold text-ink">
                        {isHi ? "एड्रेस बार में इंस्टॉल आइकन देखें" : "Look at the address bar"}
                      </p>
                      <p className="text-muted mt-0.5">
                        {isHi
                          ? "ब्राउज़र के एड्रेस बार के दाईं ओर (URL के पास) मॉनिटर या डाउनलोड आइकन पर क्लिक करें।"
                          : "Click the computer/install icon located on the right side of the address bar."}
                      </p>
                    </div>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-100 dark:bg-brand-900/60 font-bold text-brand-900 dark:text-brand-200 text-xs">
                      2
                    </span>
                    <div>
                      <p className="font-semibold text-ink">{isHi ? "“Install” पर क्लिक करें" : "Click “Install”"}</p>
                      <p className="text-muted mt-0.5">
                        {isHi
                          ? "“Install Chukta” पर क्लिक करें। ऐप डेस्कटॉप पर अलग विंडो में खुल जाएगी।"
                          : "Click “Install”. Chukta will launch in its own clean desktop window."}
                      </p>
                    </div>
                  </li>
                </ol>
              </>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="mt-4 pt-3 border-t border-line">
          <button
            type="button"
            onClick={onClose}
            className="w-full rounded-2xl bg-brand-800 py-3 font-bold text-white transition hover:bg-brand-700 dark:bg-brand-600 dark:hover:bg-brand-500"
          >
            {isHi ? "समझ गया" : "Got it"}
          </button>
        </div>
      </div>
    </Sheet>
  );
}
