import { QueryClientProvider } from "@tanstack/react-query";
import { StrictMode, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from "react-router";
import { LoadError, Loading } from "./components/feedback";
import { OfflineBanner } from "./components/OfflineBanner";
import { hasSavedLanguage, setLanguage } from "./i18n";
import "./index.css";
import { queryClient } from "./lib/api";
import { initOfflineSupport } from "./lib/offlineSync";
import { useMe } from "./lib/queries";
import { Account } from "./screens/Account";
import { Activity } from "./screens/Activity";
import { ExpenseScreen, NewExpenseRedirect } from "./screens/AddExpense";
import { GroupDetail } from "./screens/GroupDetail";
import { Groups } from "./screens/Groups";
import { Home } from "./screens/Home";
import { Join } from "./screens/Join";
import { Login } from "./screens/Login";
import { NewGroup } from "./screens/NewGroup";
import { SettleUp } from "./screens/SettleUp";

// Initialize offline PWA support and IndexedDB cache hydration
initOfflineSupport(queryClient);

/** Everything inside needs a signed-in user; others are sent to sign in and back. */
function RequireAuth() {
  const me = useMe();
  const location = useLocation();
  const lang = me.data?.lang;

  // On a device with no saved choice, use the language saved on the account.
  useEffect(() => {
    if (lang && !hasSavedLanguage()) setLanguage(lang);
  }, [lang]);

  if (me.isPending) return <Loading className="min-h-dvh items-center" />;
  if (me.isError) return <LoadError error={me.error} onRetry={() => void me.refetch()} />;
  if (!me.data) {
    const next = location.pathname + location.search;
    const isHomeOrAccount = next === "/" || next.startsWith("/account");
    return <Navigate to={isHomeOrAccount ? "/login" : `/login?next=${encodeURIComponent(next)}`} replace />;
  }
  return <Outlet />;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <OfflineBanner />
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route element={<RequireAuth />}>
            <Route path="/" element={<Home />} />
            <Route path="/groups" element={<Groups />} />
            <Route path="/groups/new" element={<NewGroup />} />
            <Route path="/groups/:id" element={<GroupDetail />} />
            <Route path="/groups/:id/expenses/new" element={<ExpenseScreen />} />
            <Route path="/groups/:id/expenses/:expenseId" element={<ExpenseScreen />} />
            <Route path="/groups/:id/settle" element={<SettleUp />} />
            <Route path="/expense/new" element={<NewExpenseRedirect />} />
            <Route path="/join/:token" element={<Join />} />
            <Route path="/activity" element={<Activity />} />
            <Route path="/account" element={<Account />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
