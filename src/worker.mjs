// agent-hub companion for Orca: the trusted worker (#1198 O1). `createCompanion` holds every decision and takes its ports as arguments, so the tests run it against the O0 fixtures; the
// default export is the thin `activate(orca)` that Orca calls, wired to the real host, the real filesystem and the real child process. See README.md for what is and is not proven.
import { spawn } from "node:child_process";
import { STATUS_SENTENCES, classifyStatusRun, projectHubs, projectStatus, versionAtLeast } from "./status.mjs";
import { REMOTE_COMMAND, REFUSALS, CLI_LIMITS, ENTRY_KINDS, HOOK_BUDGET_MS, LAUNCH_KINDS, LAUNCH_LIMITS, LAUNCH_LINE_SINCE, MIN_RUN_MS, RECHECK_MS, plainLaunch, withAhubPath, bindWorkspace, canonicalizeHere, entryFor, parseSettings, readInventory, readLaunchLine, readSnapshot, refuse, runCli, same, terminalCommand, verifyBinding } from "./companion.mjs";

const HANDLERS = Object.freeze(["workspaces.list", "workspace.bind", "entry.open", "status.read", "projects.read", "selection.remember", "selection.recall", "join.get", "join.set"]);
/** The palette commands (orca-plugin.json `contributes.commands`), each acting on the remembered selection. */
export const COMMANDS = Object.freeze({ "open-console": "console", "open-dashboard": "dashboard", "show-status": "status" });
// ponytail: `ahub projects --json` prints every registered project with a nested status (about 16 KB each when running), so it gets its own cap; raise it, or ask ahub for a lean form, if 4 MB is ever reached.
const PROJECTS_LIMITS = Object.freeze({ timeoutMs: 15_000, maxOutputBytes: 4 * 1024 * 1024 });
/** What `ahub` prints, as its first words, when no hub runs for the project (src/hub/control-client.ts). Tested as a prefix and never returned. */
const NO_HUB_PREFIX = "ahub: no hub running for ";
/** What an open of a console says, by status. The panel holds the same words. */
export const TERMINAL_SENTENCES = Object.freeze({
  terminal_created: "A terminal was created in the workspace and is running the command. Select its tab to see it.",
  terminal_focused: "The console terminal this panel opened earlier is still open; it is now shown.",
  terminal_open: "The console terminal this panel opened earlier is still open in the workspace. Select its tab to see it.",
});
/** The one notice a launch that was left unchanged leaves for the panel (#17 AC3), by closed cause. */
export const JOIN_NOTICES = Object.freeze({
  has_options: "An agent started here was not joined to agent-hub: Orca started it with its own options (a model, an effort or a session), which joining would drop. It started as usual.",
  host_slow: "An agent started here was not joined to agent-hub: Orca did not answer the plugin in time. It started as usual.",
  cli_missing: "An agent started here was not joined to agent-hub: the ahub command was not found. It started as usual.",
  cli_failed: "An agent started here was not joined to agent-hub: `ahub launch-line` did not succeed (is the hub running? `ahub up`). It started as usual.",
  cli_timeout: "An agent started here was not joined to agent-hub: `ahub launch-line` did not answer in time. It started as usual.",
  unrecognized_output: "An agent started here was not joined to agent-hub: `ahub launch-line` answered in a form this companion does not recognize. It started as usual.",
});
/** Why turning joining on was refused, beyond the shared refusals. */
export const JOIN_SENTENCES = Object.freeze({
  needs_v2: "This project's agent-hub is older than " + LAUNCH_LINE_SINCE + ", which is the first that can join an agent started from Orca. Upgrade it yourself with `ahub upgrade`; nothing was changed.",
  offline: "No agent-hub is running for this project, so joining was not turned on. Start it yourself with `ahub up`, then try again.",
});
const MAX_JOINED = 64, MAX_PANES = 1024;

/** Strict input: exactly these keys, each a plain own data property. A panel is the plugin's own code, but a request is still untrusted until read. */
function exact(value, keys) {
  if (!value || typeof value !== "object" || Array.isArray(value) || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) return undefined;
  const own = Object.getOwnPropertyNames(value);
  if (own.length !== keys.length || !keys.every(key => own.includes(key))) return undefined;
  if (own.some(key => !("value" in Object.getOwnPropertyDescriptor(value, key)))) return undefined;
  return value;
}

/**
 * @param {{ host: { call(method: string, params?: unknown): Promise<any>, has(method: string): boolean },
 *           readSettings(): Promise<unknown>, spawnCli(call: any): Promise<any>, canonicalize?: (path: string) => string, log?: (line: string) => void }} ports
 */
export function createCompanion(ports) {
  const canonicalize = ports.canonicalize ?? canonicalizeHere;
  // The only log lines: a handler name and a closed code. Never a path, a workspace name, a CLI line or a link.
  const log = code => { try { ports.log?.(code); } catch { /* logging never changes an outcome */ } };
  const context = async () => {
    let raw;
    try { raw = await ports.readSettings(); } catch { raw = {}; }
    return { settings: parseSettings(raw), canonicalize, platform: ports.platform ?? process.platform };
  };
  const inventory = async () => {
    if (!ports.host.has("workspace.list")) return undefined;
    try { return await ports.host.call("workspace.list"); } catch { return undefined; }
  };
  const done = (handler, outcome) => { log(`${handler}: ${outcome.ok ? "ok" : outcome.refusal}`); return outcome; };

  async function list() {
    const ctx = await context();
    if (ctx.settings.ahubInvalid) return done("workspaces.list", refuse("invalid_setting"));
    const raw = await inventory();
    if (raw === undefined) return done("workspaces.list", refuse(ports.host.has("workspace.list") ? "inventory_unavailable" : "not_offered"));
    const read = readInventory(raw);
    if (!read.ok) return done("workspaces.list", read);
    // Display only: names and branches label a row, they never select one. A row that cannot be bound says why, so it can still be seen but not chosen.
    const rows = read.rows.map(row => {
      const bound = bindWorkspaceRow(row, ctx);
      return { id: row.id, name: row.name, branch: row.branch, kind: row.kind, hostId: row.hostId, root: bound.ok ? bound.binding.root : row.path, selectable: bound.ok, ...(bound.ok ? {} : (({ refusal, guidance, command }) => command ? { refusal, guidance, command } : { refusal, guidance })(withCommand(bound))) };
    });
    return done("workspaces.list", { ok: true, rows });
  }
  const bindWorkspaceRow = (row, ctx) => bindWorkspace({ workspaces: [row], truncated: false }, row.id, ctx);
  // The refusals whose sentence tells the person to run the console themselves carry that command, so the panel can offer to copy it without holding any command text of its own. A remote
  // refusal already names its row's folder (bindRow, #16); an unsupported platform gets the plain words, because POSIX quoting is not right for its shell.
  const withCommand = refusal => refusal.command || !(refusal.refusal === "remote" || refusal.refusal === "unsupported_platform") ? refusal : { ...refusal, command: REMOTE_COMMAND };

  // The consoles this worker created in this session, by entry kind and workspace id, with the binding they were created for (#16). Held in worker memory: never written to storage, a setting or this plugin's log, and never returned to the panel (Orca's own audit log records the host calls, ids included). Each key
  // keeps the ids it created, newest last, until a complete `terminal.list` of that workspace no longer lists them, so an id an incomplete list could not rule out stays a candidate.
  const consoles = new Map();
  // Keyed by kind and the whole binding, so a workspace id that moves away and back still finds the consoles made for its original binding.
  const consoleKey = (kind, binding) => JSON.stringify([kind, binding.id, binding.hostId, binding.root, binding.kind]);
  const RECHECK = Symbol("recheck");
  const verifiedNow = async binding => {
    const ctx = await context();
    if (ctx.settings.ahubInvalid) return refuse("invalid_setting");
    const raw = await inventory();
    if (raw === undefined) return refuse("inventory_unavailable");
    return verifyBinding(binding, raw, ctx);
  };
  // Focus-or-create runs one at a time per kind and workspace, so a panel click and a palette command that overlap cannot both create a console.
  const turns = new Map();
  const oneAtATime = (key, fn) => {
    const waited = turns.has(key), go = () => fn(waited);
    const run = (turns.get(key) ?? Promise.resolve()).then(go, go);
    const settled = run.then(() => {}, () => {});
    turns.set(key, settled);
    void settled.then(() => { if (turns.get(key) === settled) turns.delete(key); });
    return run;
  };
  /**
   * Focus the newest console this worker made for the same kind and binding that Orca still lists in that workspace. Returns an outcome or a refusal; `undefined` to create one, with
   * nothing asked of the host or the binding just verified; or RECHECK to create one after a host answer that came with no verification, because the workspace can change while the host
   * answers. For the same reason the binding is verified right after the list, before any id is pruned or focused.
   */
  async function focusKnown(kind, binding) {
    const key = consoleKey(kind, binding), known = consoles.get(key);
    if (!known) return undefined;
    if (!ports.host.has("terminal.list") || !ports.host.has("terminal.focus")) return undefined;
    let got;
    try { got = await ports.host.call("terminal.list", { workspaceId: binding.id }); } catch { return RECHECK; }
    // The list belongs to this binding only if the binding still holds once it is answered: verify before anything is pruned or focused.
    const fresh = await verifiedNow(binding);
    if (!fresh.ok) return fresh;
    if (!got || !Array.isArray(got.terminals)) return undefined;
    const ids = new Set(got.terminals.filter(t => t && typeof t.id === "string").map(t => t.id));
    if (got.truncated === false) known.ids = known.ids.filter(id => ids.has(id));
    if (!known.ids.length) { consoles.delete(key); return undefined; }
    const terminalId = [...known.ids].reverse().find(id => ids.has(id));
    if (!terminalId) return undefined;
    let result;
    // A failed focus does not show the terminal closed, so its id stays a candidate until a complete list no longer shows it.
    try { result = await ports.host.call("terminal.focus", { terminalId }); } catch { return RECHECK; }
    // `focused: false` means a newer focus request won or the window did not move: the terminal is still open, so a second console is never created for it.
    return { ok: true, status: result?.focused === true ? "terminal_focused" : "terminal_open" };
  }
  const track = (kind, binding, terminalId) => {
    // An Orca that cannot list or focus terminals could never use or prune the id, so nothing is kept there.
    if (typeof terminalId !== "string" || terminalId.length === 0 || !ports.host.has("terminal.list") || !ports.host.has("terminal.focus")) return;
    const key = consoleKey(kind, binding), ids = (consoles.get(key)?.ids ?? []).filter(id => id !== terminalId);
    // No cap: an id leaves only when a complete list no longer shows it, so one still open is never forgotten. The list grows only by the person's clicks while Orca's lists stay cut short.
    consoles.set(key, { ids: [...ids, terminalId] });
  };

  async function bind(input) {
    const value = exact(input, ["id"]);
    if (!value) return done("workspace.bind", refuse("bad_request"));
    const ctx = await context();
    const raw = await inventory();
    if (raw === undefined) return done("workspace.bind", refuse("inventory_unavailable"));
    const bound = bindWorkspace(raw, value.id, ctx);
    return done("workspace.bind", bound.ok ? { ok: true, binding: bound.binding } : bound);
  }

  async function open(input) {
    const value = exact(input, ["kind", "snapshot"]);
    if (!value || !ENTRY_KINDS.includes(value.kind) || !readSnapshot(value.snapshot)) return done("entry.open", refuse("bad_request"));
    const ctx = await context();
    if (ctx.settings.ahubInvalid) return done("entry.open", refuse("invalid_setting"));
    // Re-read a complete inventory and require the same id, host, kind and real root as the person selected, before anything is run or opened.
    const raw = await inventory();
    if (raw === undefined) return done("entry.open", refuse("inventory_unavailable"));
    const verified = verifyBinding(value.snapshot, raw, ctx);
    // A workspace on another host is never run here and its loopback link is never opened here: the person gets the existing remote console command to run there.
    if (!verified.ok) return done("entry.open", withCommand(verified));
    const entry = entryFor(value.kind, verified.binding, ctx.settings);
    if (entry.via === "cli") {
      const result = await runCli(ports.spawnCli, entry);
      return done("entry.open", result);
    }
    // Console and family console: a console this worker already made for the same binding is shown again instead of a second one (#16).
    const key = value.kind + "\n" + verified.binding.id;
    // A workspace that turned remote while this waited or ran still gets the command to run there.
    return done("entry.open", withCommand(await oneAtATime(key, waited => openConsole(value.kind, verified.binding, entry, waited))));
  }

  async function openConsole(kind, binding, entry, waited) {
    // A request that waited behind another one for this key verifies the workspace again before anything is shown, focused or created.
    if (waited) { const now = await verifiedNow(binding); if (!now.ok) return now; }
    const again = await focusKnown(kind, binding);
    if (again === RECHECK) { const now = await verifiedNow(binding); if (!now.ok) return now; }
    else if (again) return again;
    // Otherwise show the workspace, then create a terminal in it that runs fixed words. Orca creates it in the background, so the person still selects its tab.
    if (!ports.host.has("workspace.open") || !ports.host.has("terminal.create")) return { ...refuse("not_offered"), command: terminalCommand(entry.argv) };
    try {
      await ports.host.call("workspace.open", { workspaceId: entry.workspaceId });
      // Opening the workspace yields to the host. Its identity or local-host settings may change during that await.
      const freshContext = await context();
      if (freshContext.settings.ahubInvalid) return refuse("invalid_setting");
      const freshInventory = await inventory();
      if (freshInventory === undefined) return refuse("inventory_unavailable");
      const fresh = verifyBinding(binding, freshInventory, freshContext);
      if (!fresh.ok) return fresh;
      const terminal = entryFor(kind, fresh.binding, freshContext.settings);
      const created = await ports.host.call("terminal.create", { workspaceId: terminal.workspaceId, title: terminal.title, command: terminalCommand(terminal.argv) });
      track(kind, fresh.binding, created?.terminalId);
    } catch { return { ...refuse("not_offered"), command: terminalCommand(entry.argv) }; }
    return { ok: true, status: "terminal_created" };
  }

  /**
   * Read the project's public status, on a user action only: re-verify the exact binding, then run `ahub status --json` (the folder is the working directory, nothing else) and project a closed
   * allowlist of its fields. No poller, no transcript read, no write. Offline, an older hub and a failed run stay distinct, and nothing of the output or stderr is returned.
   */
  async function readStatus(input) {
    const value = exact(input, ["snapshot"]);
    if (!value || !readSnapshot(value.snapshot)) return done("status.read", refuse("bad_request"));
    const ctx = await context();
    if (ctx.settings.ahubInvalid) return done("status.read", refuse("invalid_setting"));
    const raw = await inventory();
    if (raw === undefined) return done("status.read", refuse("inventory_unavailable"));
    const verified = verifyBinding(value.snapshot, raw, ctx);
    if (!verified.ok) return done("status.read", verified);
    let result;
    try { result = await ports.spawnCli({ executable: ctx.settings.ahubPath ?? "ahub", argv: ["status", "--json"], cwd: verified.binding.root, hostId: verified.binding.hostId, ...CLI_LIMITS }); }
    catch (error) { return done("status.read", refuse(error && typeof error === "object" && error.code === "ENOENT" ? "cli_missing" : "cli_failed")); }
    const ran = classifyStatusRun(result, result?.stderrSaysNoHub === true);
    if (ran.kind === "offline") return done("status.read", { ok: true, state: "offline", ...fixedReading() });
    if (ran.kind !== "ok") return done("status.read", refuse(ran.kind === "timeout" ? "cli_timeout" : ran.kind === "too_large" ? "cli_output_too_large" : "cli_failed"));
    let parsed;
    try { parsed = JSON.parse(result.stdout); } catch { return done("status.read", refuse("unrecognized_output")); }
    // `ahub status --json` prints the status object itself.
    const fetchedAt = Date.now();
    const reading = projectStatus(parsed, fetchedAt, fetchedAt, key => panes.get(key) === verified.binding.id);
    return done("status.read", reading.ok ? { ...reading, fetchedAt } : reading);
  }
  const fixedReading = () => ({ version: null, tasks: null, peers: null, missing: [], ageMs: 0, fetchedAt: Date.now() });

  /**
   * Which listed workspaces are agent-hub projects and whether their hub runs, for the row badges and the setup check. The panel asks after it has drawn a list; this re-reads and re-binds
   * the inventory itself and runs `ahub projects --json` only when a workspace binds on this Mac (in the first one's folder), so a remote-only or unsupported list runs nothing. Only the
   * matched bindings and their states leave, so the panel can badge only a row whose binding is still the same; a missing executable is `cli_missing`, a setup problem for the panel.
   */
  async function readProjects(input) {
    if (input !== undefined) return done("projects.read", refuse("bad_request"));
    const ctx = await context();
    if (ctx.settings.ahubInvalid) return done("projects.read", refuse("invalid_setting"));
    const raw = await inventory();
    if (raw === undefined) return done("projects.read", refuse("inventory_unavailable"));
    const read = readInventory(raw);
    if (!read.ok) return done("projects.read", read);
    const bound = read.rows.map(row => bindWorkspaceRow(row, ctx)).filter(b => b.ok).map(b => b.binding);
    if (!bound.length) return done("projects.read", { ok: true, hubs: [] });
    let result;
    try { result = await ports.spawnCli({ executable: ctx.settings.ahubPath ?? "ahub", argv: ["projects", "--json"], cwd: bound[0].root, hostId: bound[0].hostId, ...PROJECTS_LIMITS }); }
    catch (error) { return done("projects.read", refuse(error && typeof error === "object" && error.code === "ENOENT" ? "cli_missing" : "cli_failed")); }
    if (!result || typeof result !== "object") return done("projects.read", refuse("cli_failed"));
    if (result.timedOut === true) return done("projects.read", refuse("cli_timeout"));
    if (result.truncated === true) return done("projects.read", refuse("cli_output_too_large"));
    if (result.exitCode !== 0) return done("projects.read", refuse("cli_failed"));
    let list;
    try { list = JSON.parse(result.stdout); } catch { return done("projects.read", refuse("unrecognized_output")); }
    return done("projects.read", projectHubs(list, bound, ctx.canonicalize));
  }

  // The remembered selection (#5 D1): one key in the plugin's own store, holding only the four binding fields, written only after it verifies against a fresh inventory, and re-verified
  // before every use. A stored value that no longer names the same workspace is dropped. It is the only thing this plugin stores.
  const SELECTION_KEY = "selection";
  const STALE = new Set(["missing", "changed", "remote", "host_unknown", "unreal_root", "unsupported_platform", "duplicate", "bad_request"]);
  const store = {
    async get() { if (!ports.host.has("storage.get")) return undefined; try { const got = await ports.host.call("storage.get", { key: SELECTION_KEY }); return got?.value ?? null; } catch { return undefined; } },
    async set(value) { if (!ports.host.has("storage.set")) return false; try { await ports.host.call("storage.set", { key: SELECTION_KEY, value }); return true; } catch { return false; } },
    async drop() { if (!ports.host.has("storage.delete")) return; try { await ports.host.call("storage.delete", { key: SELECTION_KEY }); } catch { /* the next recall verifies it again */ } },
  };

  // Store reads and writes run one at a time in call order, so the last choice is the one kept even when an earlier one's inventory read is slower, and a recall cannot drop a newer write.
  let storeTurn = Promise.resolve();
  const serial = fn => { const run = storeTurn.then(fn, fn); storeTurn = run.catch(() => {}); return run; };

  const remember = input => serial(() => remembered(input));
  async function remembered(input) {
    const value = exact(input, ["snapshot"]);
    if (!value || !readSnapshot(value.snapshot)) return done("selection.remember", refuse("bad_request"));
    const ctx = await context();
    const raw = await inventory();
    if (raw === undefined) return done("selection.remember", refuse("inventory_unavailable"));
    const verified = verifyBinding(value.snapshot, raw, ctx);
    if (!verified.ok) return done("selection.remember", verified);
    const { id, hostId, root, kind } = verified.binding;
    return done("selection.remember", await store.set({ id, hostId, root, kind }) ? { ok: true } : refuse("not_offered"));
  }

  /** The remembered selection, verified now: `{ ok: true, selection }` (null when none), or the refusal of one that no longer verifies, which is dropped when it names a different workspace. */
  const recalled = () => serial(recalledNow);
  async function recalledNow() {
    const stored = await store.get();
    if (stored === undefined) return refuse("not_offered");
    if (stored === null) return { ok: true, selection: null };
    const snapshot = readSnapshot(stored);
    if (!snapshot) { await store.drop(); return { ok: true, selection: null }; }
    const raw = await inventory();
    if (raw === undefined) return refuse("inventory_unavailable");
    const verified = verifyBinding(snapshot, raw, await context());
    if (!verified.ok) { if (STALE.has(verified.refusal)) await store.drop(); return verified; }
    return { ok: true, selection: snapshot };
  }
  async function recall(input) {
    if (input !== undefined) return done("selection.recall", refuse("bad_request"));
    const result = await recalled();
    return done("selection.recall", result.ok || !STALE.has(result.refusal) ? result : { ok: true, selection: null, dropped: result.guidance });
  }

  // Joining (#17): the workspaces where the person turned on "join agents started here", as bindings in one key of the plugin's own store, off for every workspace until then. Each entry is
  // written only after the binding verifies and the hub answers with a version that has `launch-line`, and an entry is used only while the same binding still verifies.
  const JOIN_KEY = "join";
  const joined = {
    // undefined when the store could not be read: the hook then runs nothing, and a write is refused rather than built on a list it never saw
    async get() { if (!ports.host.has("storage.get")) return undefined; try { const got = await ports.host.call("storage.get", { key: JOIN_KEY }); return got?.value == null ? [] : Array.isArray(got.value) ? got.value.map(readSnapshot).filter(Boolean).slice(0, MAX_JOINED) : []; } catch { return undefined; } },
    async set(value) { if (!ports.host.has("storage.set")) return false; try { await ports.host.call("storage.set", { key: JOIN_KEY, value }); return true; } catch { return false; } },
  };
  // The last launch this worker left unchanged for a reason the person can act on, by workspace id, with a number. Memory only; it stays until the panel says it showed that number.
  const notices = new Map();
  let noticeSeq = 0;

  /** The stored setting of one binding and its pending notice. `shown`, the number of a notice the panel has shown, clears that notice and nothing newer. */
  // Reads wait behind a write already asked for (the same queue as join.set), so a panel that reselects a workspace while its write is pending reads what the write left.
  const joinGet = input => serial(() => joinGetNow(input));
  async function joinGetNow(input) {
    const value = exact(input, ["snapshot"]) ?? exact(input, ["snapshot", "shown"]);
    const snapshot = value && readSnapshot(value.snapshot);
    if (!snapshot || "shown" in value && !Number.isSafeInteger(value.shown)) return done("join.get", refuse("bad_request"));
    const key = snapshot.id;
    if ("shown" in value && notices.get(key)?.seq === value.shown) notices.delete(key);
    const stored = await joined.get();
    if (stored === undefined) return done("join.get", refuse("not_offered"));
    const notice = notices.get(key);
    return done("join.get", { ok: true, on: stored.some(b => same(b, snapshot)), ...(notice ? { notice: JOIN_NOTICES[notice.code], noticeId: notice.seq } : {}) });
  }
  const joinSet = input => serial(() => joinSetNow(input));
  async function joinSetNow(input) {
    const value = exact(input, ["snapshot", "on"]);
    if (!value || typeof value.on !== "boolean" || !readSnapshot(value.snapshot)) return done("join.set", refuse("bad_request"));
    const stored = await joined.get();
    if (stored === undefined) return done("join.set", refuse("not_offered"));
    const rest = stored.filter(b => !same(b, value.snapshot));
    // Turning it off needs nothing but the store: the person can always stop a rewrite, even of a workspace that is gone.
    if (!value.on) return done("join.set", await joined.set(rest) ? { ok: true, on: false } : refuse("not_offered"));
    // Turning it on: the same binding checks as an open, then this project's own hub must say it has `launch-line`.
    const reading = await readStatus({ snapshot: value.snapshot });
    if (!reading.ok) return done("join.set", reading);
    if (reading.state === "offline") return done("join.set", { ok: false, refusal: "offline", guidance: JOIN_SENTENCES.offline });
    if (!versionAtLeast(reading.version, LAUNCH_LINE_SINCE)) return done("join.set", { ok: false, refusal: "needs_v2", guidance: JOIN_SENTENCES.needs_v2 });
    if (rest.length >= MAX_JOINED) return done("join.set", refuse("bad_request"));
    return done("join.set", await joined.set([...rest, readSnapshot(value.snapshot)]) ? { ok: true, on: true } : refuse("not_offered"));
  }

  /**
   * Orca's `agent.launch.before` (#17): the command and environment `ahub launch-line` prints for a Claude or Codex launch in a workspace the person opted in, or undefined to leave the
   * launch exactly as it was. Nothing is run unless the workspace is opted in, its row in a complete inventory binds on this Mac (a remote or unknown host never does) and is the same
   * binding the person opted in. A failed, slow or unreadable answer leaves the launch unchanged and one notice for the panel. It never refuses a launch.
   */
  async function launch(event) {
    const now = ports.now ?? Date.now, started = now(), left = () => HOOK_BUDGET_MS - (now() - started);
    if (!event || typeof event !== "object" || !LAUNCH_KINDS.includes(event.agent) || typeof event.workspaceId !== "string") return undefined;
    const id = event.workspaceId;
    // Every host read is bounded by the hook's own deadline, so a slow Orca still ends here first and can say why the launch was not joined.
    const optedIn = await inTime(joined.get(), left());
    if (optedIn === LATE || !optedIn?.some(b => b.id === id)) return undefined;
    const current = async () => { const ctx = await context(); if (ctx.settings.ahubInvalid) return { ctx, bound: refuse("invalid_setting") }; const raw = await inventory(); return { ctx, bound: raw === undefined ? refuse("inventory_unavailable") : bindWorkspace(raw, id, ctx) }; };
    const first = await inTime(current(), left());
    if (first === LATE) return unchanged(id, "host_slow");
    const { ctx, bound } = first;
    if (!bound.ok || !optedIn.some(b => same(b, bound.binding))) return undefined;
    const binding = bound.binding;
    // `ahub launch-line` gives the plain agent command. A launch Orca gave its own options (a model, an effort, a resume) would lose them, so it is passed on as it is.
    if (!plainLaunch(event.command, event.agent)) return unchanged(id, "has_options");
    const runMs = Math.min(LAUNCH_LIMITS.timeoutMs, Math.floor(left() - RECHECK_MS));
    if (runMs < MIN_RUN_MS) return unchanged(id, "cli_timeout");
    let result;
    try { result = await ports.spawnCli({ executable: ctx.settings.ahubPath ?? "ahub", argv: ["launch-line", event.agent, "--json"], cwd: binding.root, hostId: binding.hostId, ...LAUNCH_LIMITS, timeoutMs: runMs }); }
    catch (error) { return unchanged(id, error && typeof error === "object" && error.code === "ENOENT" ? "cli_missing" : "cli_failed"); }
    if (!result || typeof result !== "object") return unchanged(id, "cli_failed");
    if (result.timedOut === true) return unchanged(id, "cli_timeout");
    if (result.truncated === true) return unchanged(id, "unrecognized_output");
    if (result.exitCode !== 0) return unchanged(id, "cli_failed");
    const line = readLaunchLine(result.stdout);
    if (!line) return unchanged(id, "unrecognized_output");
    // The workspace and the opt-in may have changed while ahub answered: both must still be exactly as they were, or the launch is passed on as it is.
    const again = await inTime(Promise.all([joined.get(), current()]), left());
    if (again === LATE) return unchanged(id, "host_slow");
    const [stillOptedIn, now_] = again;
    if (!stillOptedIn?.some(b => same(b, binding)) || !now_.bound.ok || !same(now_.bound.binding, binding) || now_.ctx.settings.ahubPath !== ctx.settings.ahubPath) return undefined;
    log("launch.join: ok");
    return { command: withAhubPath(line.command, ctx.settings.ahubPath), env: { ...(event.env && typeof event.env === "object" ? event.env : {}), ...line.env } };
  }
  const unchanged = (id, code) => { notices.set(id, { code, seq: ++noticeSeq }); log("launch.join: " + code); return undefined; };
  const LATE = Symbol("late");
  const inTime = (promise, ms) => {
    if (!(ms > 0)) return Promise.resolve(LATE);
    let timer;
    return Promise.race([promise, new Promise(resolve => { timer = setTimeout(() => resolve(LATE), ms); })]).finally(() => clearTimeout(timer));
  };

  // Which Orca pane is in which workspace, from Orca's own `agent.status.changed` events: Orca's agent list carries no pane key, and a hub peer's `orcaPaneKey` is that key. Memory only,
  // the newest MAX_PANES panes; a pane no event has named yet is simply not marked.
  const panes = new Map();
  function notePane(payload) {
    if (!payload || typeof payload !== "object" || typeof payload.paneKey !== "string" || payload.paneKey.length > 2048) return;
    const id = typeof payload.workspaceListId === "string" ? payload.workspaceListId : typeof payload.workspaceId === "string" ? payload.workspaceId : null;
    panes.delete(payload.paneKey);
    if (id === null) return;
    panes.set(payload.paneKey, id);
    if (panes.size > MAX_PANES) panes.delete(panes.keys().next().value);
  }

  /**
   * A palette command: the same open or status read as the panel's buttons, on the remembered selection, answered as one sentence for Orca to show. A one-time dashboard link holds a
   * ticket and needs the panel's click to open, so it is never returned here.
   */
  async function runCommand(id) {
    const kind = COMMANDS[id];
    if (!kind) return "Unknown agent-hub command.";
    const recall_ = await recalled();
    if (!recall_.ok) return sentence(withCommand(recall_));
    if (!recall_.selection) return "Select a workspace in the agent-hub panel first. Nothing was run.";
    if (kind === "status") {
      const reading = await readStatus({ snapshot: recall_.selection });
      if (!reading.ok) return sentence(reading);
      if (reading.state === "offline" || reading.state === "unavailable_version") return STATUS_SENTENCES[reading.state];
      const tasks = reading.tasks ? Object.entries(reading.tasks).map(([k, n]) => n + " " + k).join(", ") || "none" : "unknown";
      const peers = reading.peers ? reading.peers.map(p => p.id + " " + p.state + (p.queued ? " (" + p.queued + " queued)" : "")).join(", ") || "none" : "unknown";
      return "agent-hub " + (reading.version ?? "(version not reported)") + ": " + reading.state + ". Tasks: " + tasks + ". Peers: " + peers + ".";
    }
    const result = await open({ kind, snapshot: recall_.selection });
    if (!result.ok) return sentence(result);
    if (TERMINAL_SENTENCES[result.status]) return TERMINAL_SENTENCES[result.status];
    if (result.status === "link") return "ahub printed a one-time link, which a command cannot open. Open the dashboard from the agent-hub panel.";
    return "The dashboard was opened by ahub in your browser.";
  }
  const sentence = refusal => refusal.guidance + (refusal.command ? " Command: " + refusal.command : "");

  return { list, bind, open, status: readStatus, projects: readProjects, remember, recall, runCommand, launch, notePane,
    handlers: { "workspaces.list": list, "workspace.bind": bind, "entry.open": open, "status.read": readStatus, "projects.read": readProjects, "selection.remember": remember, "selection.recall": recall,
      "join.get": joinGet, "join.set": joinSet } };
}

/**
 * The real child-process port: fixed executable and argv, no shell, a hard timeout, a byte cap, and no ORCA_ variable passed on. The child leads its own process group so a timeout kills
 * everything it started (a script's own children keep the pipe open, and would otherwise outlive the answer), and the answer is settled on the timer, not on the pipe closing.
 */
export function realSpawnCli(call) {
  return new Promise((resolve, reject) => {
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("ORCA_")));
    let child;
    try { child = spawn(call.executable, [...call.argv], { cwd: call.cwd, env, stdio: ["ignore", "pipe", "pipe"], shell: false, detached: process.platform !== "win32" }); }
    catch (error) { reject(error); return; }
    let out = "", used = 0, truncated = false, timedOut = false, settled = false;
    const stop = () => {
      try { if (process.platform !== "win32" && child.pid) process.kill(-child.pid, "SIGKILL"); else child.kill("SIGKILL"); }
      catch { try { child.kill("SIGKILL"); } catch { /* already gone */ } }
    };
    const finish = result => { if (settled) return; settled = true; clearTimeout(timer); resolve(result); };
    const take = chunk => {
      const room = call.maxOutputBytes - used;
      if (room <= 0) { truncated = true; stop(); return; }
      const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      if (bytes.length > room) { truncated = true; out += bytes.subarray(0, room).toString("utf8"); used += room; stop(); return; }
      out += bytes.toString("utf8"); used += bytes.length;
    };
    child.stdout.on("data", take);
    // stderr is never kept. Only its first 64 bytes are tested, once, against ahub's own fixed no-hub prefix, and the answer is a boolean: stderr can hold a path, and nothing needs it.
    let head = "";
    child.stderr.on("data", chunk => { if (head.length < 64) head += Buffer.from(chunk).toString("utf8", 0, 64 - head.length); });
    const timer = setTimeout(() => { timedOut = true; stop(); finish({ stdout: "", stderr: "", exitCode: null, timedOut: true, truncated }); }, call.timeoutMs);
    child.once("error", error => { if (!settled) { settled = true; clearTimeout(timer); reject(error); } });
    child.once("close", code => finish({ stdout: out, stderr: "", exitCode: timedOut ? null : code, timedOut, truncated, stderrSaysNoHub: head.startsWith(NO_HUB_PREFIX) }));
  });
}

/** Orca calls this once when the worker starts. */
export default async function activate(orca) {
  const companion = createCompanion({
    host: { call: (method, params) => orca.host.call(method, params), has: method => orca.host.has(method) },
    readSettings: async () => (await orca.host.call("settings.get")).settings,
    spawnCli: realSpawnCli,
    log: line => orca.log(line),
  });
  const disposables = HANDLERS.map(name => orca.panels.handle(name, input => companion.handlers[name](input)));
  for (const id of Object.keys(COMMANDS)) disposables.push(orca.commands.register(id, () => companion.runCommand(id)));
  // #17: an Orca without plugin hooks or events simply never calls these; returning nothing passes the launch on as it was.
  if (orca.hooks?.on) disposables.push(orca.hooks.on("agent.launch.before", async (event, next) => { const change = await companion.launch(event); return change ? next({ ...event, ...change }) : undefined; }));
  if (orca.events?.on) disposables.push(orca.events.on("agent.status.changed", payload => companion.notePane(payload)));
  void REFUSALS; void CLI_LIMITS;
  return { dispose() { for (const d of disposables) d?.dispose?.(); } };
}

export async function deactivate() { /* nothing is held: no state, no child, no timer */ }
