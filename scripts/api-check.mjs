// End-to-end API check with several users. Needs the dev server running with
// DEV_LOGIN=1 in .dev.vars:  npm run dev  then  npm run check:api
const BASE = process.argv[2] ?? "http://localhost:5173";
let failed = 0;
const check = (name, ok, extra = "") => { if (!ok) failed++; console.log(`${ok ? "ok  " : "FAIL"} ${name} ${ok ? "" : extra}`); };

function client() {
  let cookie = "";
  return async (method, path, body, headers = {}) => {
    const res = await fetch(BASE + "/api" + path, {
      method,
      headers: { ...(body ? { "Content-Type": "application/json" } : {}), Origin: BASE, Cookie: cookie, ...headers },
      body: body ? JSON.stringify(body) : undefined,
    });
    const set = res.headers.get("set-cookie");
    if (set) cookie = set.split(";")[0];
    return { status: res.status, body: await res.json().catch(() => null) };
  };
}
async function login(api, email) {
  const start = await api("POST", "/auth/email/start", { email, lang: "en" });
  const v = await api("POST", "/auth/email/verify", { email, code: start.body.devCode });
  return v.body;
}
const tag = Date.now();
const A = client(), B = client(), anon = client();

check("config", (await anon("GET", "/config")).body.emailLogin === true);
check("me without session is 401", (await anon("GET", "/me")).status === 401);
check("groups without session is 401", (await anon("GET", "/groups")).status === 401);
check("cross-site POST refused", (await anon("POST", "/auth/logout", {}, { Origin: "https://evil.example" })).status === 403);

const soon = client(); await soon("POST", "/auth/email/start", { email: `soon.${tag}@example.com` });
check("resend too soon is 429", (await soon("POST", "/auth/email/start", { email: `soon.${tag}@example.com` })).status === 429);
const a = await login(A, `asha.${tag}@example.com`);
check("login creates user with name from email", a?.name === `Asha ${tag}`, JSON.stringify(a));
const wrong = client();
await wrong("POST", "/auth/email/start", { email: `w.${tag}@example.com` });
check("wrong code rejected", (await wrong("POST", "/auth/email/verify", { email: `w.${tag}@example.com`, code: "000000" })).body.error === "code_wrong");

const g = await A("POST", "/groups", { name: "Goa Trip", type: "trip", currency: "INR" });
check("create group", g.status === 201);
const gid = g.body.id;
const bEmail = `bala.${tag}@example.com`;
check("add placeholder with email", (await A("POST", `/groups/${gid}/members`, { name: "Bala", email: bEmail })).status === 201);
check("duplicate email refused", (await A("POST", `/groups/${gid}/members`, { name: "Bala2", email: bEmail })).status === 409);
const c = await A("POST", `/groups/${gid}/members`, { name: "Chitra" });
const d = await A("POST", `/groups/${gid}/members`, { name: "Mistake" });
check("remove unused placeholder", (await A("DELETE", `/groups/${gid}/members/${d.body.id}`)).status === 200);

let detail = (await A("GET", `/groups/${gid}`)).body;
check("3 members", detail.members.length === 3, JSON.stringify(detail.members));
const [mA, mB, mC] = detail.members.map((m) => m.id);
check("B cannot see group before joining", (await B("GET", `/groups/${gid}`)).status === 401);

const b = await login(B, bEmail);
check("B auto-claims seat by email", (await B("GET", `/groups/${gid}`)).body?.myMemberId === mB);

const exp = { description: "Villa", category: "stay", currency: "INR", amount: 900000, date: "2026-11-21", splitMode: "equal",
  shares: [{ memberId: mA, paid: 900000, owed: 300000 }, { memberId: mB, paid: 0, owed: 300000 }, { memberId: mC, paid: 0, owed: 300000 }] };
const e1 = await A("POST", `/groups/${gid}/expenses`, exp);
check("add expense", e1.status === 201, JSON.stringify(e1.body));
check("shares must add up", (await A("POST", `/groups/${gid}/expenses`, { ...exp, amount: 900001 })).body.error === "shares_do_not_add_up");
check("bad member refused", (await A("POST", `/groups/${gid}/expenses`, { ...exp, shares: [{ memberId: "nope", paid: 900000, owed: 900000 }] })).status === 400);
check("bad date refused", (await A("POST", `/groups/${gid}/expenses`, { ...exp, date: "2026-02-31" })).status === 400);
check("float amount refused", (await A("POST", `/groups/${gid}/expenses`, { ...exp, amount: 10.5 })).status === 400);

let listA = (await A("GET", "/groups")).body, listB = (await B("GET", "/groups")).body;
check("A is owed 6000", listA[0].mine.INR === 600000, JSON.stringify(listA));
check("B owes 3000", listB[0].mine.INR === -300000, JSON.stringify(listB));

const pay = await B("POST", `/groups/${gid}/settlements`, { currency: "INR", from: mB, to: mA, amount: 100000, date: "2026-11-25", method: "upi" });
check("record payment", pay.status === 201, JSON.stringify(pay.body));
check("self payment refused", (await B("POST", `/groups/${gid}/settlements`, { currency: "INR", from: mB, to: mB, amount: 1, date: "2026-11-25", method: "upi" })).status === 400);
listA = (await A("GET", "/groups")).body; listB = (await B("GET", "/groups")).body;
check("after payment A owed 5000", listA[0].mine.INR === 500000);
check("after payment B owes 2000", listB[0].mine.INR === -200000);

const upd = await B("PUT", `/expenses/${e1.body.id}`, { ...exp, amount: 600000, splitMode: "exact",
  shares: [{ memberId: mA, paid: 600000, owed: 100000 }, { memberId: mB, paid: 0, owed: 200000 }, { memberId: mC, paid: 0, owed: 300000 }] });
check("edit expense", upd.status === 200, JSON.stringify(upd.body));
detail = (await A("GET", `/groups/${gid}`)).body;
check("edit replaced shares", detail.expenses.length === 1 && detail.expenses[0].amount === 600000 && detail.expenses[0].shares.length === 3);
const pct = await A("POST", `/groups/${gid}/expenses`, { ...exp, amount: 1000, splitMode: "percent", splitInputs: { [mA]: 50, [mB]: 50 },
  shares: [{ memberId: mA, paid: 1000, owed: 500 }, { memberId: mB, paid: 0, owed: 500 }] });
const saved = (await A("GET", `/groups/${gid}`)).body.expenses.find((e) => e.id === pct.body.id);
check("percent inputs are kept", saved?.splitInputs?.[mA] === 50 && saved.splitMode === "percent", JSON.stringify(saved));
check("split inputs for unknown member refused", (await A("POST", `/groups/${gid}/expenses`, { ...exp, splitMode: "shares", splitInputs: { nope: 1 } })).status === 400);
await A("DELETE", `/expenses/${pct.body.id}`);
check("B owes 1000 after edit", (await B("GET", "/groups")).body[0].mine.INR === -100000);

// Outsider cannot touch anything.
const X = client(); await login(X, `x.${tag}@example.com`);
check("outsider cannot read group", (await X("GET", `/groups/${gid}`)).status === 404);
check("outsider cannot edit expense", (await X("PUT", `/expenses/${e1.body.id}`, exp)).status === 404);
check("outsider cannot delete payment", (await X("DELETE", `/settlements/${pay.body.id}`)).status === 404);
check("outsider cannot add member", (await X("POST", `/groups/${gid}/members`, { name: "Z" })).status === 404);

// Invite link: X joins by claiming Chitra's seat.
const inv = await X("GET", `/invites/${detail.inviteToken}`);
check("invite shows open seat", inv.body.openSeats.length === 1 && inv.body.openSeats[0].name === "Chitra", JSON.stringify(inv.body));
check("join claiming seat", (await X("POST", `/invites/${detail.inviteToken}/join`, { memberId: mC })).status === 200);
check("X now owes 3000", (await X("GET", "/groups")).body[0].mine.INR === -300000);
check("seat cannot be claimed twice", (await client()("POST", `/invites/${detail.inviteToken}/join`, { memberId: mC })).status === 401);
check("bad invite 404", (await X("GET", "/invites/nope")).status === 404);
check("claimed member cannot be removed", (await A("DELETE", `/groups/${gid}/members/${mC}`)).status === 409);

check("delete payment", (await A("DELETE", `/settlements/${pay.body.id}`)).status === 200);
check("delete expense", (await A("DELETE", `/expenses/${e1.body.id}`)).status === 200);
check("all settled after deletes", Object.keys((await A("GET", "/groups")).body[0].mine).length === 0);
const feed = (await A("GET", "/activity")).body;
check("activity feed has events", feed.length === 12 && feed[0].type === "expense_deleted", feed.map((f) => f.type).join(","));

check("simplify toggle", (await A("PATCH", `/groups/${gid}`, { simplify: false })).status === 200 && (await A("GET", `/groups/${gid}`)).body.simplify === false);
check("update profile", (await A("PATCH", "/me", { name: "Asha K", lang: "hi", currency: "USD", notifyExpense: false })).body.notifyExpense === false);
check("bad currency refused", (await A("PATCH", "/me", { currency: "ZZZ" })).status === 400);
check("outsider cannot delete group", (await X("DELETE", `/groups/${gid}`)).status === 404);
check("member B deletes group", (await B("DELETE", `/groups/${gid}`)).status === 200 && (await B("GET", "/groups")).body.length === 0);
const feedAfterDel = (await A("GET", "/activity")).body;
check("group_deleted in activity feed", feedAfterDel[0]?.type === "group_deleted");
check("revert group deletion", (await A("POST", `/activity/${feedAfterDel[0].id}/revert`)).status === 200 && (await A("GET", "/groups")).body.length === 1);
check("delete group again", (await A("DELETE", `/groups/${gid}`)).status === 200 && (await A("GET", "/groups")).body.length === 0);
check("logout", (await A("POST", "/auth/logout", {})).status === 200 && (await A("GET", "/me")).status === 401);
console.log(failed ? `\n${failed} FAILED` : "\nall passed");
process.exit(failed ? 1 : 0);
