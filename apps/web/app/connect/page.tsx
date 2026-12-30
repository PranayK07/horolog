"use client";

import { useCallback, useEffect, useState } from "react";
import { control, pageTitle, PendingIcon, primary } from "@/app/components/IntentControls";
import { Skeleton } from "@/app/components/Skeleton";
import { Shell } from "@/app/components/Shell";
import { api, calendarPush, connections, sync, type Plan, type Provider } from "@/app/lib/api";
import { motion, useReducedMotion } from "framer-motion";
import {
  AlertCircle, ArrowUpRight, Calendar, Check, CheckCircle2,
  ChevronsUp, CircleSlash2, Copy, Diamond, Download, GitPullRequest,
  ListChecks, Notebook, Server, Unplug, UploadCloud, type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

const panel = "min-w-0 rounded-2xl border border-line bg-surface p-4 shadow-sm sm:p-6";
const field = cn(control, "font-normal placeholder:text-sm");
const action = cn(primary, "min-h-11 shrink-0 px-4 text-sm disabled:bg-sunk disabled:text-fg-muted");
const secondary = "inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-line bg-surface px-3 text-sm font-semibold transition-colors hover:border-accent/50 hover:bg-ai-soft hover:text-ai-ink disabled:opacity-60";
const iconAction = "grid size-11 shrink-0 place-items-center rounded-xl border border-line bg-surface text-fg-muted transition-colors disabled:opacity-60";

type Result =
  | { ok: true; count: number; label: string; kind?: "sync" | "push" }
  | { ok: false; message: string }
  | null;

const CALENDAR_PROVIDERS: { id: "google" | "outlook"; label: string; icon: React.ReactNode }[] = [
  {
    id: "google",
    label: "Google Calendar",
    icon: (
      <svg viewBox="0 0 24 24" width="18" height="18" className="shrink-0">
        <path d="M21.35,11.1H12v2.7h5.38c-0.24,1.28 -0.96,2.37 -2.04,3.1v2.58h3.3c1.93,-1.78 3.04,-4.4 3.04,-7.48c0,-0.61 -0.05,-1.2 -0.15,-1.78Z" fill="#4285F4" />
        <path d="M12,20.6c2.43,0 4.47,-0.8 5.96,-2.18l-3.3,-2.58c-0.91,0.61 -2.08,0.98 -3.3,0.98c-2.35,0 -4.34,-1.58 -5.05,-3.72H2.9v2.66c1.48,2.94 4.51,4.84 8.02,4.84Z" fill="#34A853" />
        <path d="M6.95,13.1c-0.18,-0.54 -0.28,-1.11 -0.28,-1.7c0,-0.59 0.1,-1.16 0.28,-1.7V7.04H2.9C2.29,8.27 1.95,9.65 1.95,11.1c0,1.45 0.34,2.83 0.95,4.06l3.1,-2.42c-0.08,-0.22 -0.08,-0.42 -0.08,-0.64Z" fill="#FBBC05" />
        <path d="M12,4.18c1.32,0 2.5,0.45 3.44,1.35l2.58,-2.58C16.46,1.46 14.43,0.6 12,0.6C8.49,0.6 5.46,2.5 3.98,5.44l3.1,2.42c0.71,-2.14 2.7,-3.72 5.05,-3.72Z" fill="#EA4335" />
      </svg>
    ),
  },
  {
    id: "outlook",
    label: "Outlook / Microsoft 365",
    icon: (
      <svg viewBox="0 0 23 23" width="18" height="18" className="shrink-0">
        <rect x="0" y="0" width="11" height="11" fill="#F25022" />
        <rect x="12" y="0" width="11" height="11" fill="#7FBA00" />
        <rect x="0" y="12" width="11" height="11" fill="#00A1F1" />
        <rect x="12" y="12" width="11" height="11" fill="#FFB900" />
      </svg>
    ),
  },
];

const TRACKER_PROVIDERS: {
  id: Provider;
  label: string;
  icon: LucideIcon;
  /** No OAuth app exists for this provider (see integrations/<id>.py's
   *  docstring for why) — render the paste-a-credential input only, never
   *  the OAuth "Connect" button, which would point at a route that doesn't
   *  exist. */
  keyOnly?: boolean;
  placeholder?: string;
}[] = [
  { id: "linear", label: "Linear", icon: CircleSlash2 },
  { id: "todoist", label: "Todoist", icon: ListChecks },
  { id: "github", label: "GitHub (public issues)", icon: GitPullRequest },
  {
    id: "notion",
    label: "Notion",
    icon: Notebook,
    keyOnly: true,
    placeholder: "database_id:integration_token",
  },
  {
    id: "clickup",
    label: "ClickUp",
    icon: ChevronsUp,
    keyOnly: true,
    placeholder: "team_id:api_token",
  },
  {
    id: "jira",
    label: "Jira",
    icon: Diamond,
    keyOnly: true,
    placeholder: "site:email:api_token",
  },
];

export default function Connect() {
  const reduced = useReducedMotion();
  const [google, setGoogle] = useState<{
    enabled: boolean; authorized: boolean; minutes: number; pending: number;
  } | null>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [connected, setConnected] = useState<Record<string, boolean>>({});
  const [icsUrl, setIcsUrl] = useState("");
  const [dav, setDav] = useState({ url: "", username: "", password: "" });
  const [trackerKeys, setTrackerKeys] = useState<Record<string, string>>({});
  const [pending, setPending] = useState<string | null>(null);
  const [feedUrl, setFeedUrl] = useState("");
  const [copied, setCopied] = useState(false);
  const [result, setResult] = useState<Result>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    // Two independent calls, so one failing doesn't have to take down a page
    // that's still partly usable — but a failure has to be visible somewhere,
    // or the API being down looks identical to a healthy fresh install with
    // nothing connected yet.
    let failure: string | null = null;
    try {
      setPlan(await api.plan());
    } catch (caught) {
      failure = caught instanceof Error ? caught.message : "Could not reach the scheduler.";
    }
    try {
      setConnected(await connections.list());
      const status = await fetch("/api/calendar/google/status", {cache: "no-store"});
      if (!status.ok) throw new Error("Could not check Google Calendar access.");
      setGoogle(await status.json());
    } catch (caught) {
      failure ??= caught instanceof Error ? caught.message : "Could not reach the scheduler.";
    }
    setLoadError(failure);
  }, []);

  useEffect(() => {
    void load();
    setFeedUrl(`${window.location.origin}/api/plan.ics`);

    const params = new URLSearchParams(window.location.search);
    const status = params.get("status");
    const provider = params.get("provider");
    if (status) {
      window.history.replaceState({}, document.title, window.location.pathname);
      if (status === "success" && provider) {
        void runSync(provider as Provider);
      } else if (status === "credentials_missing" && provider) {
        setResult({
          ok: false,
          message: `${provider} has no OAuth app configured on this server. Add HOROLOG_${provider.toUpperCase()}_CLIENT_ID / _SECRET to .env, or use a pasted key below if this provider supports one.`,
        });
      } else if (status === "error") {
        setResult({ ok: false, message: params.get("error") || "Authentication failed." });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load]);

  async function runSync(provider: Provider, credential?: string) {
    setPending(provider);
    setResult(null);
    try {
      let count = 0;
      let label = "events";
      if (provider === "google") {
        const report = await sync.google();
        count = report.events;
        label = count === 1 ? "primary calendar event" : "primary calendar events";
        if (report.created !== undefined) {
          label += `. Horolog calendar changes · ${report.created} added, ${report.moved ?? 0} updated, ${report.removed ?? 0} removed`;
        }
      } else if (provider === "outlook") {
        count = (await sync.outlook()).events;
      } else if (provider === "linear") {
        count = (await sync.linear(credential)).issues;
        label = "issues";
      } else if (provider === "todoist") {
        count = (await sync.todoist(credential)).tasks;
        label = "tasks";
      } else if (provider === "github") {
        count = (await sync.github(credential)).issues;
        label = "issues";
      } else if (provider === "notion") {
        count = (await sync.notion(credential ?? "")).tasks;
        label = "tasks";
      } else if (provider === "clickup") {
        count = (await sync.clickup(credential ?? "")).tasks;
        label = "tasks";
      } else if (provider === "jira") {
        count = (await sync.jira(credential ?? "")).issues;
        label = "issues";
      }
      setResult({ ok: true, count, label });
      await load();
    } catch (caught) {
      await load();
      setResult({ ok: false, message: caught instanceof Error ? caught.message : "Sync failed." });
    } finally {
      setPending(null);
    }
  }

  async function pushCalendar(provider: "google" | "outlook") {
    setPending(`push-${provider}`);
    setResult(null);
    try {
      const out = await calendarPush.push(provider);
      setResult({
        ok: true,
        count: out.created + out.moved + out.removed,
        label: `${out.created} created, ${out.moved} moved, ${out.removed} removed`,
        kind: "push",
      });
    } catch (caught) {
      setResult({ ok: false, message: caught instanceof Error ? caught.message : "Push failed." });
    } finally {
      setPending(null);
    }
  }

  async function disconnect(provider: Provider) {
    setPending(provider);
    try {
      await connections.disconnect(provider);
      await load();
    } finally {
      setPending(null);
    }
  }

  async function runIcs() {
    setPending("ics");
    setResult(null);
    try {
      const out = await sync.ics(icsUrl.trim());
      setResult({ ok: true, count: out.events, label: "events" });
      await load();
    } catch (caught) {
      setResult({ ok: false, message: caught instanceof Error ? caught.message : "Sync failed." });
    } finally {
      setPending(null);
    }
  }

  async function runCaldav() {
    setPending("caldav");
    setResult(null);
    try {
      const out = await sync.caldav(dav.url.trim(), dav.username, dav.password);
      setResult({ ok: true, count: out.events, label: "events" });
      await load();
    } catch (caught) {
      setResult({ ok: false, message: caught instanceof Error ? caught.message : "Sync failed." });
    } finally {
      setPending(null);
    }
  }

  function handleCopy() {
    if (!feedUrl) return;
    navigator.clipboard.writeText(feedUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  const mirrored = plan?.busy.filter((e) => e.source !== "fixed").length ?? 0;
  const bySource = (plan?.busy ?? []).reduce<Record<string, number>>((acc, event) => {
    if (event.source === "fixed") return acc;
    acc[event.source] = (acc[event.source] ?? 0) + 1;
    return acc;
  }, {});

  const sourceCount = Object.keys(bySource).length;

  function disconnectButton(id: Provider, label: string) {
    return (
      <button type="button" onClick={() => disconnect(id)} disabled={pending !== null}
        aria-label={`Disconnect ${label}`} title={`Disconnect ${label}`}
        className={cn(iconAction, "hover:bg-danger-soft hover:text-danger")}>
        <Unplug size={17} aria-hidden />
      </button>
    );
  }

  return (
    <Shell onPlanChange={load}>
      <main className="@container mx-auto max-w-[1340px] space-y-5 px-4 py-5 text-fg sm:px-7 sm:py-7">
        <header className="mb-6">
          <h1 className={pageTitle}>Calendars &amp; sync</h1>
          {plan ? (
            <p className="mt-1 text-[15px] text-fg-muted tabular-nums">
              {mirrored > 0
                ? `${mirrored} ${mirrored === 1 ? "event" : "events"} synced from ${sourceCount} ${sourceCount === 1 ? "source" : "sources"}`
                : "No external events synced yet"}
            </p>
          ) : !loadError && <Skeleton className="mt-1 h-6 w-52" />}
        </header>

        {loadError && (
          <div role="alert" className="flex items-center gap-2.5 rounded-2xl bg-danger-soft p-4 text-sm font-medium text-danger [overflow-wrap:anywhere]">
            <AlertCircle size={18} className="shrink-0" aria-hidden />
            <span>{loadError} — sync status below may be stale.</span>
          </div>
        )}

        {result && (
          <motion.div
            role={result.ok ? "status" : "alert"}
            initial={reduced ? false : { y: -6 }}
            animate={{ y: 0 }}
            transition={{ type: "spring", stiffness: 440, damping: 30 }}
            className={cn(
              "sticky top-2 z-10 flex max-h-[30dvh] items-center gap-2.5 overflow-y-auto rounded-2xl p-4 text-sm font-medium shadow-sm [overflow-wrap:anywhere]",
              result.ok ? "bg-ok-soft text-ok" : "bg-danger-soft text-danger",
            )}
          >
            {result.ok ? (
              <CheckCircle2 size={18} className="shrink-0" aria-hidden />
            ) : (
              <AlertCircle size={18} className="shrink-0" aria-hidden />
            )}
            <span>
              {result.ok
                ? result.kind === "push"
                  ? `Pushed to the calendar: ${result.label}.`
                  : `Synced ${result.count} ${result.label}. Your plan has been rebuilt around them.`
                : result.message}
            </span>
          </motion.div>
        )}

        <div className="grid gap-5 @min-[54rem]:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
          <section className={cn(panel, "@container/calendar flex flex-col justify-between gap-5")}>
            <div>
              <h2 className="text-xl font-semibold tracking-tight">Connect a calendar</h2>
              <p className="mt-1.5 text-[15px] leading-relaxed text-fg-muted">
                Horolog reads your primary Google calendar. Two-way sync saves events to a separate Horolog calendar.
              </p>
            </div>
            <div className="space-y-2.5">
              {CALENDAR_PROVIDERS.map((p) => {
                const isConnected = connected[p.id];
                return (
                  <div key={p.id}>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => (isConnected ? runSync(p.id) : (window.location.href = `/api/auth/${p.id}`))}
                        disabled={pending !== null}
                        className={cn(
                          secondary, "min-h-12 min-w-0 flex-1 justify-start gap-3 py-2 text-left",
                          !isConnected && p.id === "google" && "border-accent/40 bg-ai-soft text-ai-ink enabled:hover:border-accent",
                        )}
                      >
                        <span aria-hidden>{p.icon}</span>
                        <span className="grow">
                          {pending === p.id
                            ? "Working…"
                            : isConnected
                              ? `Re-sync ${p.label}`
                              : `Connect ${p.label}`}
                        </span>
                        {pending === p.id ? <PendingIcon /> : isConnected
                          ? <CheckCircle2 size={17} className="shrink-0 text-ok" aria-hidden />
                          : <ArrowUpRight size={17} className="shrink-0 text-fg-muted" aria-hidden />}
                      </button>
                      {isConnected && (
                        <>
                          <button
                            type="button"
                            onClick={() => pushCalendar(p.id)}
                            disabled={pending !== null}
                            aria-label={`Push the plan to ${p.label}`}
                            title={`Sync scheduled blocks with the Horolog calendar on ${p.label}`}
                            className={cn(iconAction, "hover:bg-ai-soft hover:text-ai-ink")}
                          >
                            {pending === `push-${p.id}`
                              ? <PendingIcon />
                              : <UploadCloud size={17} aria-hidden />}
                          </button>
                          {disconnectButton(p.id, p.label)}
                        </>
                      )}
                    </div>
                    {p.id === "google" && google && isConnected && (
                      <div className={cn("mt-2.5 rounded-xl p-4 text-sm tabular-nums", google.enabled && google.authorized ? "bg-ok-soft text-ok" : "bg-task-soft text-task-ink")}>
                        <strong className="font-semibold">{google.enabled && google.authorized ? "Google two-way sync on" : "Google read-only access"}</strong>
                        <p className="mt-1 text-fg">
                          {google.enabled && google.authorized
                            ? `Direct events sync on save. Google changes refresh every ${google.minutes} minutes or when you re-sync.`
                            : google.enabled ? "Allow Horolog to manage calendars it creates. Your primary calendar stays read-only." : "Writing to Google is disabled."}
                        </p>
                        {google.enabled && google.pending > 0 && <p className="mt-1">{google.pending} pending Google changes</p>}
                        {google.enabled && (
                          <a className="mt-2 inline-flex items-center gap-1 font-semibold underline underline-offset-4" href="/api/auth/google">
                            {google.authorized ? "Renew Google access" : "Enable Google two-way sync"}
                            <ArrowUpRight size={15} aria-hidden />
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <form className="border-t border-line pt-5" onSubmit={(event) => { event.preventDefault(); void runIcs(); }}>
              <label htmlFor="ics-url" className="mb-3 flex items-center gap-2 text-[15px] font-semibold">
                <Calendar size={17} className="shrink-0 text-fixed" aria-hidden />
                iCal feed (.ics)
              </label>
              <div className="grid gap-2.5 @min-[21rem]/calendar:grid-cols-[1fr_auto]">
                <input
                  id="ics-url"
                  inputMode="url"
                  value={icsUrl}
                  onChange={(e) => setIcsUrl(e.target.value)}
                  placeholder="https://example.com/calendar.ics"
                  className={field}
                />
                <button type="submit" disabled={!icsUrl.trim() || pending !== null} className={action}>
                  {pending === "ics" ? "Syncing…" : "Sync feed"}
                </button>
              </div>
            </form>

            <form className="border-t border-line pt-5" onSubmit={(event) => { event.preventDefault(); void runCaldav(); }}>
              <h3 className="mb-3 flex items-center gap-2 text-[15px] font-semibold">
                <Server size={17} className="shrink-0 text-habit" aria-hidden />
                CalDAV server
              </h3>
              <div className="grid gap-2.5 @min-[21rem]/calendar:grid-cols-2">
                <input
                  aria-label="CalDAV server URL"
                  inputMode="url"
                  value={dav.url}
                  onChange={(e) => setDav({ ...dav, url: e.target.value })}
                  placeholder="https://dav.example.com/"
                  className={cn(field, "col-span-full")}
                />
                <input
                  aria-label="CalDAV username"
                  value={dav.username}
                  onChange={(e) => setDav({ ...dav, username: e.target.value })}
                  placeholder="Username"
                  autoComplete="username"
                  className={field}
                />
                <input
                  aria-label="CalDAV app password"
                  type="password"
                  value={dav.password}
                  onChange={(e) => setDav({ ...dav, password: e.target.value })}
                  placeholder="App password"
                  autoComplete="current-password"
                  className={field}
                />
                <button type="submit" disabled={!dav.url.trim() || pending !== null} className={cn(action, "col-span-full")}>
                  {pending === "caldav" ? "Connecting…" : "Connect"}
                </button>
              </div>
            </form>
          </section>

          <section className={cn(panel, "@container/trackers")}>
            <h2 className="text-xl font-semibold tracking-tight">Task trackers</h2>
            <p className="mt-1.5 text-[15px] leading-relaxed text-fg-muted">
              Horolog schedules started issues and open tasks around your calendar.
            </p>
            <div className="mt-4 divide-y divide-line">
              {TRACKER_PROVIDERS.map(({ icon: Icon, ...p }) => {
                const isConnected = connected[p.id];
                const inputId = `${p.id}-credential`;
                return (
                  <div key={p.id} className={cn(
                    "grid items-center gap-2.5 py-3 first:pt-0 last:pb-0",
                    p.keyOnly && "@min-[25rem]/trackers:grid-cols-[7rem_1fr]",
                  )}>
                    <div className="flex min-w-0 items-center gap-2">
                      {p.keyOnly ? (
                        <label htmlFor={inputId} className="flex items-center gap-2.5 text-sm font-semibold">
                          <span className="grid size-8 place-items-center text-fg-muted">
                            <Icon size={17} aria-hidden />
                          </span>
                          {p.label}
                        </label>
                      ) : (
                        <button
                          type="button"
                          onClick={() => (isConnected ? runSync(p.id) : (window.location.href = `/api/auth/${p.id}`))}
                          disabled={pending !== null}
                          className={cn(
                            secondary, "min-w-0 flex-1 justify-start gap-3 py-2 text-left",
                          )}
                        >
                          <Icon size={18} className="shrink-0 text-ai-ink" aria-hidden />
                          <span className="grow">
                            {pending === p.id
                              ? "Working…"
                              : isConnected
                                ? `Re-sync ${p.label}`
                                : `Connect ${p.label}`}
                          </span>
                          {pending === p.id ? <PendingIcon /> : isConnected
                            ? <CheckCircle2 size={16} className="shrink-0" aria-hidden />
                            : <ArrowUpRight size={16} className="shrink-0" aria-hidden />}
                        </button>
                      )}
                      {isConnected && disconnectButton(p.id, p.label)}
                    </div>
                    {p.id === "github" && (
                      <p className="text-sm text-fg-muted">
                        For private issues, use a fine-grained token with read access to Issues for selected repositories.
                      </p>
                    )}
                    <form className="flex min-w-0 items-center gap-2"
                      onSubmit={(event) => { event.preventDefault(); void runSync(p.id, trackerKeys[p.id]); }}>
                      {!p.keyOnly && <span className="text-sm text-fg-muted">or</span>}
                      <input
                        id={inputId}
                        aria-label={`${p.label} ${p.placeholder ?? "personal API key"}`}
                        type="password"
                        autoComplete="off"
                        value={trackerKeys[p.id] ?? ""}
                        onChange={(e) => setTrackerKeys({ ...trackerKeys, [p.id]: e.target.value })}
                        placeholder={p.placeholder ?? "Personal API key"}
                        className={field}
                      />
                      <button
                        type="submit"
                        aria-label={`Sync ${p.label}`}
                        disabled={!trackerKeys[p.id]?.trim() || pending !== null}
                        className={action}
                      >
                        {pending === p.id && p.keyOnly ? <PendingIcon /> : "Sync"}
                      </button>
                    </form>
                  </div>
                );
              })}
            </div>
          </section>

          <section className={cn(panel, "col-span-full")}>
            <h2 className="text-xl font-semibold tracking-tight">Subscribe to your plan</h2>
            <p className="mt-1.5 text-[15px] leading-relaxed text-fg-muted">
              Add this read-only feed to Apple Calendar, Google Calendar, or Outlook.
            </p>
            <div className="mt-4 grid gap-2.5 @min-[42rem]:grid-cols-[1fr_auto_auto]">
              <code className="flex min-w-0 items-center rounded-xl bg-sunk px-3 py-2.5 font-sans text-sm text-fg select-all [overflow-wrap:anywhere]">
                {feedUrl || "/api/plan.ics"}
              </code>
              <button type="button" onClick={handleCopy} className={secondary} aria-live="polite">
                {copied ? <Check size={16} className="text-ok" aria-hidden /> : <Copy size={16} aria-hidden />}
                {copied ? "Copied!" : "Copy feed link"}
              </button>
              <a href="/api/plan.ics" className={action}>
                <Download size={16} aria-hidden /> Download .ics
              </a>
            </div>
          </section>
        </div>
      </main>
    </Shell>
  );
}
