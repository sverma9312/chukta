import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import "./i18n";
import "./index.css";
import { Account } from "./screens/Account";
import { Activity } from "./screens/Activity";
import { AddExpense } from "./screens/AddExpense";
import { GroupDetail } from "./screens/GroupDetail";
import { Groups } from "./screens/Groups";
import { Home } from "./screens/Home";
import { Login } from "./screens/Login";
import { SettleUp } from "./screens/SettleUp";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/" element={<Home />} />
        <Route path="/groups" element={<Groups />} />
        <Route path="/groups/:id" element={<GroupDetail />} />
        <Route path="/groups/:id/settle" element={<SettleUp />} />
        <Route path="/expense/new" element={<AddExpense />} />
        <Route path="/activity" element={<Activity />} />
        <Route path="/account" element={<Account />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
);
