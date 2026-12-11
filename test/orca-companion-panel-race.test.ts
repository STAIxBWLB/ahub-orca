import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createContext, runInContext } from "node:vm";

// Run the actual panel script with only DOM/host ports replaced. No Orca, CLI, browser, storage or real timers.
class Element {
  children: Element[] = [];
  textContent = "";
  className = "";
  type = "";
  disabled = false;
  hidden = false;
  value = "";
  tabIndex = 0;
  focused = false;
  removed = false;
  [key: string]: any;
  attributes = new Map<string, string>();
  listeners = new Map<string, (event?: any) => unknown>();
  parent: Element | null = null;
  append(...nodes: Element[]) { for (const node of nodes) node.parent = this; this.children.push(...nodes); }
  replaceChildren(...nodes: Element[]) { this.children = nodes; }
  setAttribute(key: string, value: string) { this.attributes.set(key, value); }
  getAttribute(key: string) { return this.attributes.get(key) ?? null; }
  addEventListener(event: string, listener: (event?: any) => unknown) { this.listeners.set(event, listener); }
  click() { return Promise.resolve(this.listeners.get("click")?.()); }
  change() { return Promise.resolve(this.listeners.get("change")?.()); }
  focus() { this.focused = true; }
  select() {}
  remove() { this.removed = true; if (this.parent) this.parent.children = this.parent.children.filter(child => child !== this); }
  key(key: string, target: Element) { let prevented = false; this.listeners.get("keydown")?.({ key, target, preventDefault: () => { prevented = true; } }); return prevented; }
  input(value: string) { this.value = value; this.listeners.get("input")?.(); }
}
function deferred() {
  let resolve!: (value: unknown) => void, reject!: (error: Error) => void;
  const promise = new Promise<unknown>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
const workspaces = ["a", "b"].map(id => ({ id, name: id, branch: "main", root: `/fixture/${id}`, hostId: "local", kind: "worktree", selectable: true }));
function fixture() {
  const elements = new Map(["rows", "status", "link", "refresh", "dashboard", "console", "family", "statusbtn", "join-control", "join-toggle", "join-notice", "statusbox", "statusline", "statuspeers", "statusnote",
    "filter", "offrows", "unavailable", "offcount", "cmdbox", "cmd", "copy", "statebadge", "setup", "help", "troubleshoot", "issues", "footver"].map(id => [id, new Element()]));
  for (const id of ["dashboard", "console", "family", "statusbtn"]) elements.get(id)!.disabled = true;
  elements.get("link")!.hidden = true;
  elements.get("statusbox")!.hidden = true;
  const requests: { name: string; input: any; reply: ReturnType<typeof deferred> }[] = [];
  const external: { url: string; reply: ReturnType<typeof deferred> }[] = [];
  const timers = new Map<number, () => void>(); let nextTimer = 0;
  const documentEvents = new Map<string, () => void>(), windowEvents = new Map<string, () => void>();
  let now = 100000;
  const events = new Map<string, (payload?: unknown) => void>();
  const copies: string[] = []; let copyWorks = true; const selections: Element[] = []; const body = new Element();
  const context = createContext({
    document: { hidden: false, body, getElementById: (id: string) => elements.get(id), createElement: () => new Element(), addEventListener: (name: string, handler: () => void) => documentEvents.set(name, handler),
      execCommand: (command: string) => { if (command !== "copy" || !copyWorks) return false; copies.push(body.children.filter(child => !child.removed).at(-1)?.value ?? body.children.at(-1)!.value); return true; } },
    window: { addEventListener: (name: string, handler: () => void) => windowEvents.set(name, handler), getSelection: () => ({ selectAllChildren: (node: Element) => selections.push(node) }) },
    Date: { now: () => now },
    orca: { host: { has: (method: string) => method === "shell.openExternal" }, on: (name: string, handler: (payload?: unknown) => void) => { events.set(name, handler); },
      plugin: { request(name: string, input: unknown) { const reply = deferred(); requests.push({ name, input, reply }); return reply.promise; } },
      shell: { openExternal(url: string) { const reply = deferred(); external.push({ url, reply }); return reply.promise; } } },
    setTimeout(callback: () => void) { const id = ++nextTimer; timers.set(id, callback); return id; },
    clearTimeout(id: number) { timers.delete(id); },
  });
  const html = readFileSync(join(import.meta.dir, "../panel/index.html"), "utf8");
  const script = /<script type="module">([\s\S]*?)<\/script>/.exec(html)?.[1];
  if (!script || !/\nrefresh\(\);\s*$/.test(script)) throw Error("actual panel entry point missing");
  // Expose only the initial call's completion, without changing any panel decision or asynchronous branch.
  runInContext(script.replace(/\nrefresh\(\);\s*$/, "\nglobalThis.initialRefresh = refresh();"), context);
  const get = (id: string) => elements.get(id)!;
  const choose = (index: number) => get("rows").children[index]!.click();
  const state = () => runInContext("({selected, pendingLink, generation, joinGeneration, joinOn, reading})", context) as { selected: { id: string } | null; pendingLink: string | null; generation: number; joinGeneration: number; joinOn: boolean; reading: unknown };
  const initial = async () => { requests[0]!.reply.resolve({ ok: true, rows: workspaces }); await context.initialRefresh; };
  return { requests, external, timers, get, choose, state, initial, copies, selections, breakCopy: () => { copyWorks = false; }, listWith: async (rows: unknown[]) => { requests[0]!.reply.resolve({ ok: true, rows }); await context.initialRefresh; }, setNow: (value: number) => { now = value; }, emit: (name: string, payload?: unknown) => events.get(name)!(payload), events, focus: () => windowEvents.get("focus")?.(), visible: () => documentEvents.get("visibilitychange")?.() };
}
const linkReply = { ok: true, status: "link", url: "http://127.0.0.1:43111/auth?ticket=fixture-only" };
function noLink(f: ReturnType<typeof fixture>) {
  expect(f.state().pendingLink).toBeNull(); expect(f.get("link").hidden).toBe(true); expect(f.timers.size).toBe(0);
}
const flush = async () => { await Promise.resolve(); await Promise.resolve(); await Bun.sleep(0); };

for (const result of ["link", "terminal", "refusal", "error"] as const) test(`actual Orca panel discards delayed A ${result} after B selection, including finally`, async () => {
  const f = fixture(); await f.initial(); await f.choose(0);
  const first = f.get("dashboard").click(), a = f.requests.at(-1)!;
  expect(a.name).toBe("entry.open"); expect(a.input.snapshot.id).toBe("a"); expect(Object.isFrozen(a.input.snapshot)).toBe(true);
  await f.choose(1);
  const second = f.get("console").click(), b = f.requests.at(-1)!;
  expect(b.input.snapshot.id).toBe("b"); expect(a.input.snapshot.id).toBe("a");
  if (result === "error") a.reply.reject(Error("fixture failure"));
  else a.reply.resolve(result === "link" ? linkReply : result === "terminal" ? { ok: true, status: "terminal_created" } : { ok: false, guidance: "OLD A FAILURE", command: "old command" });
  await first;
  expect(f.state().selected?.id).toBe("b"); expect(f.get("status").textContent).toBe("Opening...");
  for (const id of ["dashboard", "console", "family"]) expect(f.get(id).disabled).toBe(true);
  noLink(f); expect(f.external).toEqual([]);
  b.reply.resolve({ ok: true, status: "terminal_created" }); await second;
  expect(f.get("status").textContent).toContain("A terminal was created"); expect(f.get("console").disabled).toBe(false);
});

test("actual panel refresh invalidates selection immediately and rejects a late dashboard ticket", async () => {
  const f = fixture(); await f.initial(); await f.choose(0);
  const opening = f.get("dashboard").click(), old = f.requests.at(-1)!;
  const refresh = f.get("refresh").click(), listing = f.requests.at(-1)!;
  expect(f.state().selected).toBeNull(); expect(f.get("console").disabled).toBe(true);
  old.reply.resolve(linkReply); await opening;
  expect(f.get("status").textContent).toBe("Reading Orca's workspaces..."); noLink(f);
  listing.reply.resolve({ ok: true, rows: workspaces }); await refresh; await f.choose(1);
  expect(f.state().selected?.id).toBe("b"); expect(f.get("status").textContent).toBe("Selected. Choose a screen to open, or show its status.");
});

test("a new open invalidates the previous request even for the same selection", async () => {
  const f = fixture(); await f.initial(); await f.choose(0);
  const first = f.get("dashboard").click(), old = f.requests.at(-1)!;
  const second = f.get("family").click(), current = f.requests.at(-1)!;
  old.reply.resolve(linkReply); await first;
  expect(f.get("status").textContent).toBe("Opening..."); expect(f.get("family").disabled).toBe(true); noLink(f);
  current.reply.resolve({ ok: true, status: "terminal_created" }); await second;
  expect(f.get("status").textContent).toContain("A terminal was created");
});

test("join reads and notices stay scoped to their workspace and separate from screen and copy state", async () => {
  const f = fixture(); await f.initial(); await f.choose(0);
  const aJoin = f.requests.at(-1)!;
  expect(aJoin.name).toBe("join.get");
  await f.choose(1);
  const bJoin = f.requests.at(-1)!;
  expect(bJoin.name).toBe("join.get");
  aJoin.reply.resolve({ ok: true, on: true, notice: "OLD A NOTICE", noticeId: 1 });
  await flush();
  expect(f.state().selected?.id).toBe("b");
  expect(f.get("join-toggle").checked).toBe(false);
  expect(f.get("join-notice").textContent).toBe("");
  bJoin.reply.resolve({ ok: true, on: false });
  await flush();
  expect(f.get("join-toggle").checked).toBe(false);

  const turningOn = f.get("join-toggle").change(), setting = f.requests.at(-1)!;
  expect(setting.name).toBe("join.set");
  const opening = f.get("dashboard").click(), openRequest = f.requests.at(-1)!;
  expect(openRequest.name).toBe("entry.open");
  expect(f.get("status").textContent).toBe("Opening...");
  const screenGeneration = f.state().generation;
  setting.reply.resolve({ ok: true, on: true }); await turningOn;
  const refreshed = f.requests.at(-1)!;
  expect(refreshed.name).toBe("join.get");
  expect(f.get("status").textContent).toBe("Opening...");
  expect(f.state().generation).toBe(screenGeneration);
  refreshed.reply.resolve({ ok: true, on: true, notice: "Agent started as usual.", noticeId: 2 });
  await flush();
  expect(f.get("join-notice").textContent).toBe("Agent started as usual.");
  expect(f.get("cmdbox").hidden).toBe(true);
  expect(f.get("cmd").textContent).toBe("");
  expect(f.get("status").textContent).toBe("Opening...");

  f.emit("agent.status.changed", { workspaceListId: "b" });
  const afterLaunch = f.requests.at(-1)!;
  expect(afterLaunch.name).toBe("join.get");
  afterLaunch.reply.resolve({ ok: true, on: true, notice: "A later launch notice.", noticeId: 3 });
  await flush();
  expect(f.get("join-notice").textContent).toBe("A later launch notice.");
  // An Orca before host API 1.7 sends only the raw workspaceId; for a folder workspace it is the workspace.list id.
  f.emit("agent.status.changed", { workspaceId: "b" });
  const olderOrca = f.requests.at(-1)!;
  expect(olderOrca).not.toBe(afterLaunch);
  expect(olderOrca.name).toBe("join.get");
  olderOrca.reply.resolve({ ok: true, on: true, notice: "An older Orca notice." });
  await flush();
  expect(f.get("join-notice").textContent).toBe("An older Orca notice.");
  expect(f.get("status").textContent).toBe("Opening...");
  openRequest.reply.resolve({ ok: true, status: "terminal_created" }); await opening;
  expect(f.get("status").textContent).toContain("A terminal was created");
});

test("an expired old link callback and delayed external-open reply cannot alter the new selection", async () => {
  const f = fixture(); await f.initial(); await f.choose(0);
  const opening = f.get("dashboard").click(); f.requests.at(-1)!.reply.resolve(linkReply); await opening;
  expect(f.get("link").hidden).toBe(false); const oldTimer = [...f.timers.values()][0]!;
  const navigation = f.get("link").click(); expect(f.external.map(value => value.url)).toEqual([linkReply.url]);
  await f.choose(1); const current = f.get("console").click();
  oldTimer(); f.external[0]!.reply.resolve({ opened: true }); await navigation;
  expect(f.get("status").textContent).toBe("Opening..."); expect(f.get("console").disabled).toBe(true); noLink(f);
  f.requests.at(-1)!.reply.resolve({ ok: true, status: "terminal_created" }); await current;
  expect(f.get("status").textContent).toContain("A terminal was created");
});

test("a delayed failed refresh cannot erase a newer refresh and its selection", async () => {
  const f = fixture(); await f.initial();
  const oldRefresh = f.get("refresh").click(), old = f.requests.at(-1)!;
  const freshRefresh = f.get("refresh").click(); f.requests.at(-1)!.reply.resolve({ ok: true, rows: workspaces }); await freshRefresh;
  await f.choose(1); old.reply.reject(Error("fixture failure")); await oldRefresh;
  expect(f.get("rows").children).toHaveLength(2); expect(f.state().selected?.id).toBe("b");
  expect(f.get("status").textContent).toBe("Selected. Choose a screen to open, or show its status."); expect(f.get("console").disabled).toBe(false); noLink(f);
});

const statusReply = (tasks: number) => ({ ok: true, state: "running", version: "0.35.0", tasks: { pending: tasks }, peers: [{ id: "codex", state: "idle", attached: true, queued: 0 }], missing: [], fetchedAt: 100000 });
function settleStatus(request: ReturnType<typeof fixture>["requests"][number], outcome: "success" | "refusal" | "error") {
  if (outcome === "error") request.reply.reject(Error("old status fixture failure"));
  else request.reply.resolve(outcome === "success" ? statusReply(41) : { ok: false, guidance: "OLD STATUS REFUSAL" });
}
for (const boundary of ["selection", "refresh", "new-status"] as const) {
  for (const outcome of ["success", "refusal", "error"] as const) test(`actual panel discards delayed status ${outcome} after ${boundary}`, async () => {
    const f = fixture(); await f.initial(); await f.choose(0);
    const first = f.get("statusbtn").click(), old = f.requests.at(-1)!;
    expect(old.name).toBe("status.read"); expect(old.input.snapshot.id).toBe("a"); expect(Object.isFrozen(old.input.snapshot)).toBe(true);
    if (boundary === "refresh") {
      const refreshing = f.get("refresh").click(), listing = f.requests.at(-1)!;
      settleStatus(old, outcome); await first;
      expect(f.state().selected).toBeNull(); expect(f.state().reading).toBeNull(); expect(f.get("statusbox").hidden).toBe(true);
      expect(f.get("status").textContent).toBe("Reading Orca's workspaces..."); expect(f.get("statusbtn").disabled).toBe(true); noLink(f);
      listing.reply.resolve({ ok: true, rows: workspaces }); await refreshing;
      return;
    }
    if (boundary === "selection") await f.choose(1);
    const current = f.get("statusbtn").click(), fresh = f.requests.at(-1)!;
    expect(fresh.input.snapshot.id).toBe(boundary === "selection" ? "b" : "a"); expect(old.input.snapshot.id).toBe("a");
    fresh.reply.resolve(statusReply(7)); await current;
    const line = f.get("statusline").textContent;
    expect(line).toContain("7 pending"); expect(f.get("statusbox").hidden).toBe(false);
    settleStatus(old, outcome); await first;
    expect<unknown>(f.state().reading).toEqual(statusReply(7)); expect(f.get("statusline").textContent).toBe(line);
    expect(f.get("statusbox").hidden).toBe(false); expect(f.get("statuspeers").children).toHaveLength(1);
    expect(f.get("status").textContent).toBe("Status read."); expect(f.get("status").className).toBe("");
    expect(f.get("statusbtn").disabled).toBe(false); noLink(f);
  });
}
for (const outcome of ["success", "refusal", "error"] as const) test(`old status ${outcome} cannot enable controls while B status is pending`, async () => {
  const f = fixture(); await f.initial(); await f.choose(0);
  const first = f.get("statusbtn").click(), old = f.requests.at(-1)!;
  await f.choose(1); const current = f.get("statusbtn").click(), fresh = f.requests.at(-1)!;
  settleStatus(old, outcome); await first;
  expect(f.get("status").textContent).toBe("Reading status..."); expect(f.state().reading).toBeNull(); expect(f.get("statusbox").hidden).toBe(true);
  for (const id of ["dashboard", "console", "family", "statusbtn"]) expect(f.get(id).disabled).toBe(true);
  fresh.reply.resolve(statusReply(7)); await current; expect(f.get("statusbtn").disabled).toBe(false);
});

test("starting status drops the previous generation's ticket; its cleared timer cannot affect status", async () => {
  const f = fixture(); await f.initial(); await f.choose(0);
  const opening = f.get("dashboard").click(); f.requests.at(-1)!.reply.resolve(linkReply); await opening;
  const expired = [...f.timers.values()][0]!;
  const reading = f.get("statusbtn").click(); noLink(f); expired();
  expect(f.get("status").textContent).toBe("Reading status..."); expect(f.external).toEqual([]);
  f.requests.at(-1)!.reply.resolve(statusReply(7)); await reading; expect(f.get("status").textContent).toBe("Status read.");
});

test("status aging is context driven and refresh clears the old reading immediately without polling", async () => {
  const f = fixture(); await f.initial(); await f.choose(0);
  const reading = f.get("statusbtn").click(); f.requests.at(-1)!.reply.resolve(statusReply(7)); await reading;
  const requests = f.requests.length; f.setNow(161001); f.focus(); f.visible();
  expect(f.get("statusline").textContent).toContain("stale"); expect(f.get("statusnote").textContent).toContain("Click Show status");
  expect(f.requests).toHaveLength(requests); expect(f.timers.size).toBe(0);
  const refreshing = f.get("refresh").click(); expect(f.state().reading).toBeNull(); expect(f.get("statusbox").hidden).toBe(true);
  f.requests.at(-1)!.reply.resolve({ ok: true, rows: workspaces }); await refreshing;
});

// #5 U2: keyboard selection, filter, copy command, the unavailable fold and the version label.
const many = Array.from({ length: 10 }, (_, i) => ({ id: "w" + i, name: i === 7 ? "billing api" : "w" + i, branch: "main", root: `/fixture/w${i}`, hostId: "local", kind: "worktree", selectable: true }));
const remoteRow = { id: "r", name: "remote one", branch: null, root: "/srv/r", hostId: "ssh-box", kind: "worktree", selectable: false, refusal: "remote", guidance: "This workspace is on another host.", command: "'ahub' 'console'" };

test("U2: arrow keys move focus between rows and Enter selects exactly as a click does", async () => {
  const f = fixture(); await f.initial();
  const rows = f.get("rows"), [a, b] = rows.children as any[];
  expect(a.tabIndex).toBe(0); expect(b.tabIndex).toBe(-1); expect(a.attributes.get("role")).toBe("option");
  expect(rows.key("ArrowDown", a)).toBe(true); expect(b.focused).toBe(true); expect(b.tabIndex).toBe(0); expect(a.tabIndex).toBe(-1);
  expect(rows.key("ArrowDown", b)).toBe(true); expect(b.tabIndex).toBe(0); // stays on the last row
  expect(f.state().selected).toBeNull();
  rows.key("Enter", b);
  expect(f.state().selected?.id).toBe("b"); expect(b.attributes.get("aria-selected")).toBe("true"); expect(a.attributes.get("aria-selected")).toBe("false");
  expect(f.get("console").disabled).toBe(false); expect(f.requests.map(r => r.name)).toEqual(["workspaces.list", "projects.read", "selection.recall", "selection.remember", "join.get"]);
  rows.key(" ", a); expect(f.state().selected?.id).toBe("a");
  expect(rows.key("x", a)).toBe(false);
});

test("U2: the filter appears only for more than 8 rows and hides rows that do not match every word", async () => {
  const small = fixture(); await small.initial(); expect(small.get("filter").hidden).toBe(true);
  const f = fixture(); await f.listWith(many);
  const filter = f.get("filter"), rows = f.get("rows").children;
  expect(filter.hidden).toBe(false);
  filter.input("BILLING api"); expect(rows.filter(li => !li.hidden).map(li => li.searchText)).toEqual([expect.stringContaining("billing api")]);
  filter.input("w3 /fixture"); expect(rows.filter(li => !li.hidden)).toHaveLength(1);
  filter.input(""); expect(rows.filter(li => !li.hidden)).toHaveLength(10);
  // a filtered-out row is skipped by the arrow keys
  filter.input("w1"); const visible = rows.filter(li => !li.hidden); expect(visible).toHaveLength(1);
  f.get("rows").key("ArrowDown", visible[0]!); expect(visible[0]!.focused).toBe(true);
});

test("U2: after every filter change exactly one visible row is the Tab stop, the selected one when shown", async () => {
  const f = fixture(); await f.listWith(many);
  const filter = f.get("filter"), rows = f.get("rows").children;
  const stops = () => rows.filter(li => li.tabIndex === 0);
  expect(stops()).toEqual([rows[0]]);
  filter.input("w3"); expect(stops()).toEqual([rows[3]]); expect(rows[3]!.hidden).toBe(false); // the old stop (w0) is hidden; Tab from the search box reaches w3
  f.get("rows").key("Enter", rows[3]!); expect(f.state().selected?.id).toBe("w3");
  filter.input("w"); expect(stops()).toEqual([rows[3]]); // the selected row stays the stop while shown
  filter.input("billing"); expect(stops()).toEqual([rows[7]]);
  filter.input("nothing matches"); expect(stops()).toEqual([]);
});

test("U2: rows that cannot be opened fold away with their reason and a copy of the worker's command", async () => {
  const f = fixture(); await f.listWith([workspaces[0], remoteRow]);
  expect(f.get("rows").children).toHaveLength(1); expect(f.get("unavailable").hidden).toBe(false);
  expect(f.get("offcount").textContent).toBe("1 not available on this Mac");
  const off = f.get("offrows").children[0]!, line = off.children.at(-1)!, [command, copy] = line.children as [Element, Element];
  expect(off.children.map(c => c.textContent)).toContain("This workspace is on another host.");
  expect(command.textContent).toBe("'ahub' 'console'"); expect(copy.textContent).toBe("Copy command");
  await copy.click(); expect(f.copies).toEqual(["'ahub' 'console'"]); expect(copy.textContent).toBe("Copied");
  // a failed copy keeps the command visible and selects it for Cmd+C
  f.breakCopy(); await copy.click();
  expect(f.copies).toHaveLength(1); expect(f.selections).toEqual([command]); expect(command.textContent).toBe("'ahub' 'console'"); expect(copy.textContent).toBe("Press Cmd+C to copy");
  expect(f.requests.map(r => r.name)).toEqual(["workspaces.list", "projects.read", "selection.recall"]); // copying asks the worker nothing and runs nothing
  const none = fixture(); await none.listWith([remoteRow]);
  expect(none.get("status").textContent).toContain("No workspace can be opened on this Mac");
});

test("U2: a refusal that carries a command shows it with Copy command; a failed copy leaves it selected", async () => {
  const f = fixture(); await f.initial(); await f.choose(0);
  const opening = f.get("console").click(); f.requests.at(-1)!.reply.resolve({ ok: false, refusal: "remote", guidance: "This workspace is on another host.", command: "'ahub' 'console'" }); await opening;
  expect(f.get("status").className).toBe("bad"); expect(f.get("cmdbox").hidden).toBe(false); expect(f.get("cmd").textContent).toBe("'ahub' 'console'");
  await f.get("copy").click(); expect(f.copies).toEqual(["'ahub' 'console'"]); expect(f.get("copy").textContent).toBe("Copied");
  f.breakCopy(); await f.get("copy").click();
  expect(f.copies).toHaveLength(1); expect(f.selections).toEqual([f.get("cmd")]); expect(f.get("copy").textContent).toBe("Press Cmd+C to copy");
  // the next message drops the command
  await f.choose(1); expect(f.get("cmdbox").hidden).toBe(true); expect(f.get("cmd").textContent).toBe("");
});

test("U2: the status state is a badge, and the header shows the manifest version", async () => {
  const f = fixture(); await f.initial(); await f.choose(0);
  const reading = f.get("statusbtn").click(); f.requests.at(-1)!.reply.resolve(statusReply(3)); await reading;
  expect(f.get("statebadge").textContent).toBe("running"); expect(f.get("statebadge").className).toBe("badge good");
  expect(f.get("statuspeers").children[0]!.children.map(c => c.textContent)).toEqual(["codex ", "idle", "0 queued"]);
  f.setNow(161001); f.focus(); expect(f.get("statebadge").textContent).toBe("stale"); expect(f.get("statebadge").className).toBe("badge");
  const html = readFileSync(join(import.meta.dir, "../panel/index.html"), "utf8");
  const version = JSON.parse(readFileSync(join(import.meta.dir, "../orca-plugin.json"), "utf8")).version;
  expect(/<span class="ver">([^<]+)<\/span>/.exec(html)?.[1]).toBe(version);
});

// #5 U3: hub badges from projects.read, the setup notice, and the help links.
const hubsOf = (f: ReturnType<typeof fixture>) => f.get("rows").children.map(li => li.firstTitle.children.slice(2).map((c: Element) => [c.textContent, c.className]));
const projectsRequest = (f: ReturnType<typeof fixture>) => f.requests.find(r => r.name === "projects.read")!;
const hub = (id: string, state: string, change: Record<string, unknown> = {}) => ({ id, hostId: "local", root: `/fixture/${id}`, kind: "worktree", state, ...change });

test("U3: a badge goes only on a row whose drawn binding is the one the worker matched", async () => {
  const f = fixture(); await f.initial();
  projectsRequest(f).reply.resolve({ ok: true, hubs: [hub("a", "running", { root: "/fixture/replaced" }), hub("b", "running", { hostId: "other" }), hub("a", "stopped", { kind: "folder" })] });
  await Promise.resolve(); await Promise.resolve();
  expect(hubsOf(f)).toEqual([[], []]); // same ids, but a different root, host or kind: the rows drawn are not those bindings
});

test("U3: after a list with openable rows the panel asks projects.read once and badges the matching rows", async () => {
  const f = fixture(); await f.initial();
  const asked = f.requests.filter(r => r.name === "projects.read"); expect(asked).toHaveLength(1); expect(asked[0]!.input).toBeUndefined();
  asked[0]!.reply.resolve({ ok: true, hubs: [hub("a", "running"), hub("b", "unknown")] }); await Promise.resolve(); await Promise.resolve();
  expect(hubsOf(f)).toEqual([[["hub running", "badge good"]], [["hub", "badge"]]]);
  f.get("filter").input("running"); expect(f.get("rows").children.map(li => li.hidden)).toEqual([false, true]);
  expect(f.get("setup").hidden).toBe(true);
});

test("U3: a query typed before the badges arrive is applied again when they do, with one visible Tab stop", async () => {
  const f = fixture(); await f.listWith(many); const ask = projectsRequest(f);
  f.get("filter").input("running"); expect(f.get("rows").children.every(li => li.hidden)).toBe(true);
  ask.reply.resolve({ ok: true, hubs: [hub("w4", "running", { root: "/fixture/w4" })] }); await Promise.resolve(); await Promise.resolve();
  const rows = f.get("rows").children;
  expect(rows.filter(li => !li.hidden)).toEqual([rows[4]]); expect(rows.filter(li => li.tabIndex === 0)).toEqual([rows[4]]);
});

test("U3: a projects reply for an older list is dropped; a selection made meanwhile keeps its badges and stays selected", async () => {
  const f = fixture(); await f.initial(); const first = projectsRequest(f);
  await f.choose(1); first.reply.resolve({ ok: true, hubs: [hub("b", "stopped")] }); await Promise.resolve(); await Promise.resolve();
  expect(hubsOf(f)).toEqual([[], [["hub stopped", "badge"]]]); expect(f.state().selected?.id).toBe("b");
  const again = f.get("refresh").click(); f.requests.at(-1)!.reply.resolve({ ok: true, rows: workspaces }); await again;
  const late = f.requests.filter(r => r.name === "projects.read");
  expect(late).toHaveLength(2);
  first.reply.resolve({ ok: true, hubs: [hub("a", "running")] }); await Promise.resolve();
  expect(hubsOf(f)).toEqual([[], []]); // the new list's rows got nothing from the old reply
});

test("U3: a missing ahub is a setup notice; any other projects failure shows nothing", async () => {
  const f = fixture(); await f.initial();
  projectsRequest(f).reply.resolve({ ok: false, refusal: "cli_missing", guidance: "The ahub command was not found." }); await Promise.resolve(); await Promise.resolve();
  expect(f.get("setup").hidden).toBe(false); expect(f.get("setup").textContent).toBe("The ahub command was not found."); expect(hubsOf(f)).toEqual([[], []]);
  const g = fixture(); await g.initial();
  projectsRequest(g).reply.resolve({ ok: false, refusal: "cli_failed", guidance: "ahub did not succeed." }); await Promise.resolve(); await Promise.resolve();
  expect(g.get("setup").hidden).toBe(true); expect(g.get("status").className).toBe("");
  const h = fixture(); await h.initial(); projectsRequest(h).reply.reject(Error("no answer")); await Promise.resolve(); await Promise.resolve();
  expect(h.get("setup").hidden).toBe(true);
});

test("U3: a list with nothing openable asks nothing more and names the setting to change", async () => {
  const unknown = { ...remoteRow, hostId: null, refusal: "host_unknown", guidance: "Orca did not say which machine this workspace is on.", command: undefined };
  const f = fixture(); await f.listWith([unknown, { ...unknown, id: "u2" }]);
  expect(f.requests.map(r => r.name)).toEqual(["workspaces.list"]);
  expect(f.get("setup").textContent).toContain("Treat a missing host id as this Mac");
  const g = fixture(); await g.listWith([remoteRow, unknown]);
  expect(g.get("setup").textContent).toContain("Other host ids that mean this Mac"); // a mixed list names both settings
  expect(g.get("setup").textContent).toContain("Treat a missing host id as this Mac");
  const r = fixture(); await r.listWith([remoteRow, { ...remoteRow, id: "r2" }]);
  expect(r.get("setup").textContent).toContain("Other host ids that mean this Mac");
  expect(r.get("setup").textContent).not.toContain("Treat a missing host id");
  const h = fixture(); await h.listWith([{ ...remoteRow, refusal: "unreal_root" }]);
  expect(h.get("setup").hidden).toBe(true); // a reason that is not about settings stays on its row
  const refreshing = h.get("refresh").click(); h.requests.at(-1)!.reply.resolve({ ok: true, rows: workspaces }); await refreshing;
  expect(h.get("setup").hidden).toBe(true);
});

test("U3: help links open fixed repository pages on a click, and the footer shows the manifest version", async () => {
  const f = fixture(); await f.initial();
  void f.get("help").click(); void f.get("troubleshoot").click(); void f.get("issues").click(); // the open replies stay pending: a click asks the worker nothing
  expect(f.external.map(e => e.url)).toEqual(["https://github.com/STAIxBWLB/ahub-orca#readme", "https://github.com/STAIxBWLB/ahub-orca#troubleshooting", "https://github.com/STAIxBWLB/ahub-orca/issues"]);
  expect(f.requests.map(r => r.name)).toEqual(["workspaces.list", "projects.read", "selection.recall"]);
  const html = readFileSync(join(import.meta.dir, "../panel/index.html"), "utf8");
  const version = JSON.parse(readFileSync(join(import.meta.dir, "../orca-plugin.json"), "utf8")).version;
  expect(/<span id="footver">([^<]+)<\/span>/.exec(html)?.[1]).toBe(version);
});

// #5 U4: the remembered selection, Orca's workspace events and the focused-row hint.
const named = (f: ReturnType<typeof fixture>, name: string) => f.requests.filter(r => r.name === name);
const titleWords = (li: any) => li.firstTitle.children.map((c: Element) => c.textContent);

test("U4: choosing a row asks the worker to remember exactly its four binding fields; a failed remember changes nothing", async () => {
  const f = fixture(); await f.initial(); await f.choose(1);
  const [remember] = named(f, "selection.remember");
  expect(remember!.input).toEqual({ snapshot: { id: "b", hostId: "local", root: "/fixture/b", kind: "worktree" } }); expect(Object.isFrozen(remember!.input.snapshot)).toBe(true);
  remember!.reply.reject(Error("no storage")); await Promise.resolve();
  expect(f.state().selected?.id).toBe("b"); expect(f.get("console").disabled).toBe(false); expect(f.get("status").className).toBe("");
});

test("U4: the recalled workspace is selected only when its exact binding is drawn and nothing happened since", async () => {
  const f = fixture(); await f.initial();
  named(f, "selection.recall")[0]!.reply.resolve({ ok: true, selection: { id: "b", hostId: "local", root: "/fixture/b", kind: "worktree" } }); await Promise.resolve(); await Promise.resolve();
  expect(f.state().selected?.id).toBe("b"); expect(f.get("status").textContent).toContain("you chose last time");
  expect(named(f, "selection.remember")).toEqual([]); // recalled, not written again
  const g = fixture(); await g.initial(); await g.choose(0); // the person chose first: a late recall is ignored
  named(g, "selection.recall")[0]!.reply.resolve({ ok: true, selection: { id: "b", hostId: "local", root: "/fixture/b", kind: "worktree" } }); await Promise.resolve(); await Promise.resolve();
  expect(g.state().selected?.id).toBe("a");
  const h = fixture(); await h.initial(); // same id, another root: not this row
  named(h, "selection.recall")[0]!.reply.resolve({ ok: true, selection: { id: "b", hostId: "local", root: "/elsewhere", kind: "worktree" } }); await Promise.resolve(); await Promise.resolve();
  expect(h.state().selected).toBeNull();
  const d = fixture(); await d.initial();
  named(d, "selection.recall")[0]!.reply.resolve({ ok: true, selection: null, dropped: "That workspace is no longer in Orca's list. Select again." }); await Promise.resolve(); await Promise.resolve();
  expect(d.state().selected).toBeNull(); expect(d.get("status").textContent).toContain("was forgotten");
});

test("U4: Orca's workspace events redraw the list, keep a selection still drawn with the same binding, and never run the CLI", async () => {
  const f = fixture(); await f.initial();
  named(f, "projects.read")[0]!.reply.resolve({ ok: true, hubs: [{ id: "a", hostId: "local", root: "/fixture/a", kind: "worktree", state: "running" }] }); await Promise.resolve(); await Promise.resolve();
  await f.choose(1); const before = f.requests.length;
  f.emit("workspace.created", { workspace: { id: "c" } }); f.requests.at(-1)!.reply.resolve({ ok: true, rows: workspaces }); await Bun.sleep(0);
  expect(f.requests.slice(before).map(r => r.name)).toEqual(["workspaces.list", "join.get"]); // no projects.read, recall or remember
  expect(f.state().selected?.id).toBe("b"); expect(f.get("status").textContent).toBe("Orca's workspaces changed. Your selection is still there.");
  expect(titleWords(f.get("rows").children[0])).toContain("hub running"); // the badge comes back from the last reading
  f.emit("workspace.removed", { workspaceId: "b" }); f.requests.at(-1)!.reply.resolve({ ok: true, rows: workspaces.slice(0, 1) }); await Bun.sleep(0);
  expect(f.state().selected).toBeNull(); expect(f.get("status").textContent).toBe("That workspace is no longer in Orca's list. Select again."); expect(f.get("console").disabled).toBe(true);
  expect(f.requests.slice(before).map(r => r.name)).toEqual(["workspaces.list", "join.get", "workspaces.list"]);
});

test("U4: the focused-row hint marks only a single exact match, moves the Tab stop only while nothing is selected, and never selects or focuses", async () => {
  const f = fixture(); await f.initial();
  const [a, b] = f.get("rows").children as any[];
  f.emit("workspace.changed", { context: { displayName: "b", branch: "main", terminals: [] } });
  expect(titleWords(b)).toContain("focused in Orca?"); expect(b.tabIndex).toBe(0); expect(a.tabIndex).toBe(-1);
  expect(f.state().selected).toBeNull(); expect(a.focused || b.focused).toBe(false);
  f.emit("workspace.changed", { context: { displayName: "b", branch: "other", terminals: [] } }); // zero matches
  expect(titleWords(b)).not.toContain("focused in Orca?"); expect(a.tabIndex).toBe(0);
  f.emit("workspace.changed", { context: null });
  expect([a, b].some(li => titleWords(li).includes("focused in Orca?"))).toBe(false);
  const twins = fixture(); await twins.listWith(["x", "y"].map(id => ({ ...workspaces[0], id, root: `/fixture/${id}` }))); // several matches
  twins.emit("workspace.changed", { context: { displayName: "a", branch: "main", terminals: [] } });
  expect((twins.get("rows").children as any[]).some(li => titleWords(li).includes("focused in Orca?"))).toBe(false);
  await f.choose(0); f.emit("workspace.changed", { context: { displayName: "b", branch: "main", terminals: [] } });
  expect(titleWords(b)).toContain("focused in Orca?"); expect(a.tabIndex).toBe(0); expect(b.tabIndex).toBe(-1); expect(f.state().selected?.id).toBe("a");
});

test("U4: two workspace events before the first list reply still keep a selection whose binding is drawn again", async () => {
  const f = fixture(); await f.initial(); await f.choose(1); const before = f.requests.length;
  f.emit("workspace.created", { workspace: { id: "c" } }); const first = f.requests.at(-1)!;
  f.emit("workspace.created", { workspace: { id: "d" } }); const second = f.requests.at(-1)!;
  second.reply.resolve({ ok: true, rows: workspaces }); first.reply.resolve({ ok: true, rows: workspaces }); await Bun.sleep(0);
  expect(f.requests.slice(before).map(r => r.name)).toEqual(["workspaces.list", "workspaces.list", "join.get"]);
  expect(f.state().selected?.id).toBe("b"); expect(f.get("console").disabled).toBe(false);
  expect(f.get("status").textContent).toBe("Orca's workspaces changed. Your selection is still there.");
  const refreshing = f.get("refresh").click(); f.requests.at(-1)!.reply.resolve({ ok: true, rows: workspaces }); await refreshing; // a refresh the person asks for starts clean
  f.emit("workspace.removed", { workspaceId: "x" }); f.requests.at(-1)!.reply.resolve({ ok: true, rows: workspaces }); await Bun.sleep(0);
  expect(f.state().selected).toBeNull();
});

test("#17: the status view marks a peer Orca runs here, and nothing else about its pane", async () => {
  const f = fixture(); await f.initial(); await f.choose(0);
  const reading = f.get("statusbtn").click();
  f.requests.at(-1)!.reply.resolve({ ok: true, state: "running", version: "0.53.0", tasks: {}, peers: [{ id: "claude", state: "busy", queued: 0, attached: true, orcaPane: true }, { id: "codex", state: "idle", queued: 0, attached: true, orcaPane: false }], missing: [], ageMs: 0, fetchedAt: Date.now() });
  await reading;
  const rows = f.get("statuspeers").children.map((li: any) => li.children.map((c: any) => c.textContent).join("|"));
  expect(rows[0]).toContain("Orca agent here"); expect(rows[1]).not.toContain("Orca agent here");
});
