import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { DEFAULT_CURRENCY } from "../../shared/currencies";
import { formatMoney } from "../../shared/money";
import { GroupRow } from "../components/GroupRow";
import { LogoArcs } from "../components/Logo";
import { Card, Screen, SectionTitle } from "../components/Screen";
import { firstName } from "../lib/format";
import { groupLedger, sumByCurrency } from "../lib/ledger";
import { ME, expenses, groups, payments, people } from "../sample/data";

export function Home() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const ledgers = groups.map((g) => ({ group: g, ledger: groupLedger(g, expenses, payments, ME) }));

  // Totals per currency, split into what I'm owed and what I owe.
  const owed: Record<string, number> = {};
  const owe: Record<string, number> = {};
  for (const { ledger } of ledgers) {
    for (const [cur, v] of Object.entries(ledger.mine)) {
      if (v > 0) owed[cur] = (owed[cur] ?? 0) + v;
      else owe[cur] = (owe[cur] ?? 0) - v;
    }
  }
  const net = sumByCurrency(ledgers.map((l) => l.ledger.mine));
  const main = DEFAULT_CURRENCY;
  const mainNet = net[main] ?? 0;
  const others = Object.entries(net).filter(([cur, v]) => cur !== main && v !== 0);

  return (
    <Screen tabs addExpenseFor>
      <p className="px-1 text-sm font-medium text-muted">
        {t("home.greeting", { name: firstName(people[ME]!.name) })}
      </p>

      <div className="relative mt-3 overflow-hidden rounded-card bg-brand-800 p-5 text-white shadow-float">
        <LogoArcs className="pointer-events-none absolute -right-14 -top-16 size-56 text-white/[0.045]" />
        <p className="text-sm font-medium text-brand-200">
          {mainNet === 0 ? t("home.allSettled") : mainNet > 0 ? t("home.overall") : t("home.overallOwe")}
        </p>
        <p className="num mt-1 text-4xl font-extrabold tracking-tight">
          {formatMoney(Math.abs(mainNet), main, lang)}
        </p>

        <div className="mt-5 grid grid-cols-2 gap-3">
          <div className="rounded-2xl bg-white/[0.08] px-3.5 py-3">
            <p className="text-xs font-medium text-brand-200">{t("home.youAreOwed")}</p>
            <p className="num mt-0.5 text-lg font-bold text-owed-300">
              {formatMoney(owed[main] ?? 0, main, lang)}
            </p>
          </div>
          <div className="rounded-2xl bg-white/[0.08] px-3.5 py-3">
            <p className="text-xs font-medium text-brand-200">{t("home.youOwe")}</p>
            <p className="num mt-0.5 text-lg font-bold text-owe-300">{formatMoney(owe[main] ?? 0, main, lang)}</p>
          </div>
        </div>

        {others.length > 0 && (
          <p className="mt-4 flex flex-wrap items-center gap-2 text-xs text-brand-200">
            {t("home.otherCurrencies")}
            {others.map(([cur, v]) => (
              <span
                key={cur}
                className={`num rounded-full bg-white/[0.08] px-2.5 py-1 font-bold ${v > 0 ? "text-owed-300" : "text-owe-300"}`}
              >
                {formatMoney(v, cur, lang, { signed: true })}
              </span>
            ))}
          </p>
        )}
      </div>

      <SectionTitle
        aside={
          <Link to="/groups" className="text-sm font-semibold text-brand-700 hover:underline">
            {t("home.seeAll")}
          </Link>
        }
      >
        {t("home.groups")}
      </SectionTitle>
      <Card className="divide-y divide-line overflow-hidden">
        {ledgers.map(({ group, ledger }) => (
          <GroupRow key={group.id} group={group} mine={ledger.mine} />
        ))}
      </Card>

      <p className="mt-6 text-center text-xs text-muted">{t("common.sample")}</p>
    </Screen>
  );
}
