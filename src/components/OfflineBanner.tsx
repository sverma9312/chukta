import { ArrowsClockwiseIcon, CheckCircleIcon, WifiSlashIcon } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { onSyncSuccess, useOnlineStatus } from "../lib/offlineSync";

export function OfflineBanner() {
  const { t } = useTranslation();
  const { isOnline, isSyncing, pendingCount } = useOnlineStatus();
  const [showSyncedToast, setShowSyncedToast] = useState(false);
  const [prevOnline, setPrevOnline] = useState(isOnline);

  useEffect(() => {
    const unsub = onSyncSuccess(() => {
      setShowSyncedToast(true);
      const timer = setTimeout(() => setShowSyncedToast(false), 3500);
      return () => clearTimeout(timer);
    });
    return () => {
      unsub();
    };
  }, []);

  useEffect(() => {
    // Flash green banner when transitioning from offline to online
    if (!prevOnline && isOnline) {
      setShowSyncedToast(true);
      const timer = setTimeout(() => setShowSyncedToast(false), 3500);
      return () => clearTimeout(timer);
    }
    setPrevOnline(isOnline);
  }, [isOnline, prevOnline]);

  if (isOnline && !isSyncing && !showSyncedToast) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className={`sticky top-0 z-50 flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-semibold shadow-md transition-all duration-200 ${
        showSyncedToast
          ? "bg-owed-700 text-white"
          : isSyncing
            ? "bg-brand-800 text-white"
            : "bg-saffron-400 text-ink dark:bg-amber-400 dark:text-black"
      }`}
    >
      {showSyncedToast ? (
        <>
          <CheckCircleIcon size={16} weight="bold" />
          <span>{t("offline.synced")}</span>
        </>
      ) : isSyncing ? (
        <>
          <ArrowsClockwiseIcon size={16} weight="bold" className="animate-spin" />
          <span>{t("offline.syncing")}</span>
        </>
      ) : (
        <>
          <WifiSlashIcon size={16} weight="bold" />
          <span>
            {t("offline.banner")} •{" "}
            {pendingCount > 0
              ? `${t("offline.pendingNotice", { count: pendingCount })} (${t("offline.autoSync")})`
              : t("offline.cachedNotice")}
          </span>
        </>
      )}
    </div>
  );
}
