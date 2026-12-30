"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import {
  CalendarDays, Clock, Inbox, Repeat2, Users, ChartNoAxesColumn,
  Link2, Command, Ellipsis, Plus, Check, ChevronDown, LoaderCircle,
} from "lucide-react";
import { BrandMark } from "@/app/components/BrandMark";
import { Horizon } from "@/app/components/Horizon";
import { ThemeSwitch } from "@/app/components/ThemeSwitch";
import { api, type EventResult, type Plan } from "@/app/lib/api";
import { DayPlanner } from "@/app/planner/DayPlanner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import styles from "./Surfaces.module.css";

const NAV = [
  { href: "/time", label: "Time", icon: Clock },
  { href: "/planner", label: "Planner", icon: CalendarDays },
  { href: "/inbox", label: "Task inbox", icon: Inbox },
  { href: "/habits", label: "Habits", icon: Repeat2 },
  { href: "/meetings", label: "Meetings", icon: Users },
  { href: "/analytics", label: "Analytics", icon: ChartNoAxesColumn },
  { href: "/connect", label: "Calendars", icon: Link2 },
] as const;

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/" className="flex w-fit items-center gap-3 rounded-control text-fg">
      <BrandMark className={compact ? "size-8" : "size-9"} />
      <span className="text-[22px] font-bold leading-none tracking-[-0.04em]">Horolog</span>
    </Link>
  );
}

function SidebarLinks() {
  const pathname = usePathname();
  const [hovered, setHovered] = useState<string | null>(null);
  const reducedMotion = useReducedMotion();

  return (
    <nav aria-label="Workspace" className="flex flex-col gap-1" onPointerLeave={() => setHovered(null)}>
      {NAV.map(({ href, label, icon: Icon }) => {
        const active = pathname === href;
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            onPointerEnter={(event) => { if (event.pointerType === "mouse") setHovered(href); }}
            className={cn(
              "relative isolate flex h-10 items-center gap-3 rounded-control px-3 text-body font-medium transition-colors pointer-coarse:h-11",
              active ? "font-semibold text-ai-ink" : "text-fg-muted hover:text-fg focus-visible:text-fg",
            )}
          >
            {active && <span aria-hidden className={cn(styles.selection, "absolute inset-0 -z-10 rounded-control bg-ai-soft")} />}
            {hovered === href && (
              <motion.span
                aria-hidden
                layoutId={reducedMotion ? undefined : "navigation-hover"}
                className="absolute inset-0 -z-10 rounded-control bg-fg/5"
                initial={false}
                transition={{ type: "spring", stiffness: 560, damping: 39 }}
              />
            )}
            <Icon size={18} aria-hidden />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

const tab = "flex min-h-14 min-w-0 flex-col items-center justify-center gap-1 rounded-control text-[11px] min-[360px]:text-xs font-medium leading-tight text-fg-muted aria-[current=page]:bg-ai-soft aria-[current=page]:font-semibold aria-[current=page]:text-ai-ink";

function MobileNav({ onAddTime, loading }: { onAddTime: () => void; loading: boolean }) {
  const pathname = usePathname();
  const overflow = NAV.slice(3);
  const current = overflow.find(({ href }) => href === pathname);
  const MoreIcon = current?.icon ?? Ellipsis;

  function link({ href, label, icon: Icon }: (typeof NAV)[number], className?: string) {
    return (
      <Link key={href} href={href} className={cn(tab, className)} aria-current={href === pathname ? "page" : undefined}>
        <Icon size={20} aria-hidden />
        {label}
      </Link>
    );
  }

  return (
    <nav
      aria-label="Workspace"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-lg lg:hidden"
    >
      <div className="mx-auto grid max-w-4xl grid-cols-5 gap-0.5 px-1.5 py-1.5 sm:grid-cols-8">
        {link(NAV[0])}
        {link(NAV[1])}
        <button type="button" onClick={onAddTime} aria-keyshortcuts="Meta+k Control+k"
          aria-disabled={loading} aria-busy={loading}
          className={cn(tab, "gap-0.5 font-semibold text-ai-ink")}>
          <span className="grid h-8 w-11 place-items-center rounded-control bg-accent text-on-accent motion-safe:transition-transform motion-safe:active:scale-95">
            {loading ? <LoaderCircle size={20} className="motion-safe:animate-spin" aria-hidden /> : <Plus size={20} aria-hidden />}
          </span>
          Add time
        </button>
        {link(NAV[2])}
        {overflow.map((item) => link(item, "hidden sm:flex"))}
        <DropdownMenu>
          <DropdownMenuTrigger
            className={cn(tab, "sm:hidden data-[state=open]:bg-sunk", current && "bg-ai-soft font-semibold text-ai-ink")}
            aria-label={current ? current.label + ", more pages" : "More pages"}
          >
            <MoreIcon size={20} aria-hidden />
            <span className="flex items-center">
              {current?.label ?? "More"}
              {current && <ChevronDown size={10} aria-hidden />}
            </span>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" side="top" sideOffset={12} className="w-52">
            {overflow.map(({ href, label, icon: Icon }) => (
              <DropdownMenuItem key={href} asChild>
                <Link href={href} aria-current={pathname === href ? "page" : undefined}
                  className="min-h-11 gap-3 px-3 aria-[current=page]:text-ai-ink">
                  <Icon size={18} aria-hidden />
                  {label}
                  {pathname === href && <Check size={16} aria-hidden className="ml-auto" />}
                </Link>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </nav>
  );
}

export function Shell({
  children,
  onPlanChange,
  onAddTime,
}: {
  children: React.ReactNode;
  onPlanChange?: () => void;
  onAddTime?: () => void;
}) {
  const [quickPlan, setQuickPlan] = useState<Plan | null>(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [appleKeys, setAppleKeys] = useState(true);
  const [pulse, setPulse] = useState(false);
  const [live, setLive] = useState<boolean | null>(null);

  const addTime = useCallback(async () => {
    if (loading) return;
    if (onAddTime) { onAddTime(); return; }
    setLoading(true);
    setMessage("");
    try {
      setQuickPlan(await api.plan());
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Couldn’t load your schedule.");
    } finally {
      setLoading(false);
    }
  }, [loading, onAddTime]);

  useEffect(() => {
    setAppleKeys(/Mac|iPhone|iPad/.test(navigator.platform));
  }, []);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (!event.repeat && !document.querySelector('[role="dialog"], [role="menu"]')) void addTime();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [addTime]);

  useEffect(() => {
    const stream = new EventSource("/api/stream");
    let settle: ReturnType<typeof setTimeout>;
    stream.addEventListener("plan", () => {
      setPulse(true);
      clearTimeout(settle);
      settle = setTimeout(() => setPulse(false), 1200);
      onPlanChange?.();
    });
    stream.onerror = () => setLive(false);
    stream.onopen = () => setLive(true);
    return () => { stream.close(); clearTimeout(settle); };
  }, [onPlanChange]);

  const status = (
    <div className="flex items-center gap-related text-xs text-fg-muted lg:text-caption">
      <span aria-hidden className={cn("relative size-2 rounded-full",
        live === null ? "bg-fg-subtle" : !live ? "bg-danger" : pulse ? "bg-accent" : "bg-ok")}>
        {pulse && live && <span className="absolute inset-0 rounded-full bg-accent motion-safe:animate-ping" />}
      </span>
      {live === null ? "Connecting…" : !live ? "Reconnecting…" : pulse ? "Optimizing…" : "Engine steady"}
    </div>
  );

  return (
    <div className="workspace studio min-h-dvh lg:flex">
      <aside className="sticky top-0 hidden h-dvh w-[228px] shrink-0 flex-col overflow-y-auto painted-rail border-r border-line px-4 py-6 lg:flex">
        <div className="px-2"><Brand /></div>
        <Button type="button" onClick={addTime} aria-keyshortcuts="Meta+k Control+k"
          aria-disabled={loading} aria-busy={loading}
          className="my-6 h-11 shrink-0 justify-start gap-3 px-3">
          {loading ? <LoaderCircle className="size-[18px] motion-safe:animate-spin" aria-hidden /> : <Plus className="size-[18px]" aria-hidden />}
          Add time
          <kbd aria-hidden className="ml-auto flex items-center gap-0.5 font-sans text-caption font-medium opacity-90">
            {appleKeys ? <Command className="size-3" /> : "Ctrl+"}K
          </kbd>
        </Button>
        <SidebarLinks />
        <div className="mt-auto flex flex-col gap-4 pt-4">
          <div className="hidden [@media(min-height:716px)]:block"><Horizon /></div>
          <div className="flex flex-col items-center gap-4">
            <ThemeSwitch />
            {status}
          </div>
        </div>
      </aside>

      <div className="flex items-center justify-between border-b border-line/60 bg-surface/45 px-4 py-1.5 lg:hidden">
        <Brand compact />
        <div className="flex items-center gap-3">{status}<ThemeSwitch compact /></div>
      </div>
      <MobileNav onAddTime={addTime} loading={loading} />
      {loading && <span className="sr-only" role="status">Loading schedule…</span>}

      {/* Each page supplies its own main landmark. */}
      <div id="main" tabIndex={-1} className="min-w-0 flex-1 pb-[calc(5rem+env(safe-area-inset-bottom))] focus:outline-none lg:pb-0">{children}</div>
      {quickPlan && (
        <DayPlanner
          initialDay={quickPlan.origin.slice(0, 10)}
          plan={quickPlan}
          onDismiss={() => setQuickPlan(null)}
          onSaved={async (result: EventResult) => {
            setMessage(result.message);
            onPlanChange?.();
          }}
        />
      )}
      {message && (
        <div role="status" className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] left-1/2 z-40 flex w-max max-w-[calc(100%-2rem)] -translate-x-1/2 items-center gap-4 rounded-card border border-line bg-surface px-4 py-2 text-body shadow-lg lg:bottom-6">
          <span className="min-w-0 break-words">{message}</span>
          <button type="button" className="min-h-11 text-ai-ink underline underline-offset-2" onClick={() => setMessage("")}>Dismiss</button>
        </div>
      )}
    </div>
  );
}
