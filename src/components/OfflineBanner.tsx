import { ArrowsClockwiseIcon, CheckCircleIcon, WifiSlashIcon } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useOnlineStatus } from "../lib/offlineSync";

export function OfflineBanner() {
  const { t } = useTranslation();
  const { isOnline, isSyncing, pendingCount } = useOnlineStatus();
  const [showSyncedToast, setShowSyncedToast] = useState(false);
  const [prevSyncing, setPrevSyncing] = useState(false);

  useEffect(() => {
    // When syncing transitions from true -> false while online, flash a temporary "All changes synced" confirmation
    if (prevSyncing && !isSyncing && isOnline && pendingCount === 0) {
      setShowSyncedToast(true);
      const timer = setTimeout(() => setShowSyncedToast(false), 3000);
      return () => clearTimeout(timer);
    }
    setPrevSyncing(isSyncing);
  }, [isSyncing, isOnline, pendingCount, prevSyncing]);

  if (isOnline && !isSyncing && !showSyncedToast) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className={`relative z-40 flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-semibold shadow-sm transition-all duration-200 ${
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
