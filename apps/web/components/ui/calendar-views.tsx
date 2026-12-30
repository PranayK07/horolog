"use client"

import React, { useEffect, useRef, useState } from "react"
import * as Tooltip from "@radix-ui/react-tooltip"
import { CalendarDays, ChevronRight, Clock, Lock, Plus, Sparkles } from "lucide-react"
import { Glyph, KIND_LABEL } from "@/app/components/Glyph"
import { PRIORITY_NAME, formatDuration, type IntentKind } from "@/app/lib/api"
import { cn } from "@/lib/utils"
import { tone as eventTone } from "@/app/lib/calendarEvents"
import type { Event, EventManagerProps } from "./event-manager"

export type CalendarView = NonNullable<EventManagerProps["defaultView"]>

interface CalendarProps {
  currentDate: Date
  events: Event[]
  now: Date
  onEventClick: (event: Event) => void
  onPlanDay?: (day: string) => void
  onOpenDay?: (day: Date) => void
  onCreateAt?: (date: string, hour: number) => void
  onDragStart?: (event: Event) => void
  onDragEnd?: () => void
  onDrop?: (date: Date, hour?: number) => void
  dragging?: Event | null
  selectedId?: string | null
}

export function dateKey(day: Date) {
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`
}

export function shiftDay(day: Date, days: number) {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate() + days)
}

export function weekStart(day: Date) {
  return shiftDay(day, -day.getDay())
}

const clock = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" })
const fullDate = new Intl.DateTimeFormat("en-US", { dateStyle: "long" })
const shortDate = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric" })
const weekday = new Intl.DateTimeFormat("en-US", { weekday: "short" })

function eventTime(event: Event) {
  const { startTime, endTime } = event
  const endDay = dateKey(startTime) === dateKey(endTime) ? "" : shortDate.format(endTime) + " "
  return `${clock.format(startTime)} – ${endDay}${clock.format(endTime)}`
}

function compactRange({startTime, endTime}: Event) {
  const hour = (date: Date) => date.getHours() % 12 || 12
  const minute = (date: Date) => date.getMinutes() ? ":" + String(date.getMinutes()).padStart(2, "0") : ""
  const period = (date: Date) => date.getHours() < 12 ? " AM" : " PM"
  const start = hour(startTime) + minute(startTime)
  const end = hour(endTime) + minute(endTime)
  return start + (period(startTime) === period(endTime) ? "" : period(startTime)) + "–" + end + period(endTime)
}

function eventsOn(day: Date, events: Event[]) {
  const from = shiftDay(day, 0)
  const to = shiftDay(day, 1)
  return events.filter(event => event.startTime < to && event.endTime > from)
}

function iconKind(event: Event) {
  return event.kind ?? (Object.keys(KIND_LABEL) as IntentKind[]).find(kind => KIND_LABEL[kind] === event.category)
}

function EventButton({
  event, calendar, variant, style,
}: {
  event: Event
  calendar: CalendarProps
  variant: "month" | "week" | "day" | "list"
  style?: React.CSSProperties
}) {
  const kind = iconKind(event)
  const title = event.title
  const priority = event.priority && PRIORITY_NAME[event.priority]
  const tone = eventTone(event)
  const time = eventTime(event)
  const month = variant === "month"
  const list = variant === "list"
  const duration = Math.round((event.endTime.getTime() - event.startTime.getTime()) / 60000)
  const showTime = !month && !list && duration >= 42
  const content = (
    <button type="button"
      data-calendar-event
      data-current-event={event.startTime <= calendar.now && calendar.now < event.endTime || undefined}
      aria-keyshortcuts="j k"
      aria-pressed={calendar.selectedId !== undefined ? event.id === calendar.selectedId : undefined}
      onClick={() => calendar.onEventClick(event)}
      draggable={!!event.editable && !!calendar.onDragStart && !list}
      onDragStart={(e) => {
        if (!event.editable || list) return
        e.dataTransfer.effectAllowed = "move"
        e.dataTransfer.setData("text/plain", event.id)
        calendar.onDragStart?.(event)
      }}
      onDragEnd={calendar.onDragEnd}
      className={cn(
        "@container/event block w-full min-w-0 overflow-hidden rounded-md border-l-[3px] text-left text-xs font-medium transition-[box-shadow,opacity,filter] duration-150 hover:z-10 hover:shadow-md hover:brightness-[.97] focus-visible:z-10",
        event.tags?.includes("Moved") && "border-dashed",
        calendar.dragging?.id === event.id && "opacity-40",
        calendar.selectedId === event.id && "ring-2 ring-inset ring-accent",
        list ? "rounded-panel-inner p-panel" : month ? "h-6 px-1.5 text-caption" : "absolute rounded-card-inner px-1.5 py-0.5 align-top",
        showTime && "pt-1.5",
      )}
      style={{
        backgroundColor: `var(--color-${tone}-soft)`,
        backgroundImage: tone === "buffer" ? "repeating-linear-gradient(125deg, transparent 0 5px, color-mix(in srgb, var(--color-buffer) 9%, transparent) 5px 7px)" : undefined,
        color: `var(--color-${tone}-ink)`,
        borderColor: `var(--color-${tone})`,
        ...style,
      }}
    >
      <span className={cn("block min-w-0", !list && !month && "h-full overflow-hidden")}>
        <span className={cn("flex min-w-0 items-center gap-1", !month && "gap-1.5 text-sm font-semibold", list && "gap-related text-base")}>
          <span className="hidden shrink-0 @[78px]/event:block">
            {kind ? <Glyph kind={kind} size={list ? 18 : 14} /> : <Lock aria-hidden size={list ? 16 : 14} />}
          </span>
          <span className={list ? "min-w-0 [overflow-wrap:anywhere]" : variant === "week" && duration >= 60 ? "line-clamp-2 leading-4 [overflow-wrap:anywhere]" : "truncate"}>{title}</span>
          {priority && !list && (
            <span aria-hidden className="ml-auto hidden size-1.5 shrink-0 rounded-full @[72px]/event:block" style={{backgroundColor: `var(--color-${priority.toLowerCase()})`}} />
          )}
          {list && <ChevronRight size={15} className="ml-auto shrink-0" />}
        </span>
        {(showTime || list) && (
          <span className="mt-1 flex items-center gap-1.5 text-xs font-normal tabular @[160px]/event:text-caption">
            {list && <Clock size={13} className="shrink-0" aria-hidden />}
            <span className={list ? "" : "truncate"}>{variant === "week" && dateKey(event.startTime) === dateKey(event.endTime) ? compactRange(event) : time}</span>
          </span>
        )}
        {((list && !event.kind && !event.readOnly) || (variant === "day" && duration >= 70)) && event.description && (
          <span className="mt-1 line-clamp-2 text-caption font-normal [overflow-wrap:anywhere]">{event.description}</span>
        )}
        {list && (
          <span className="mt-1 block text-caption font-normal [overflow-wrap:anywhere]">
            {[event.kind || event.readOnly ? event.description : event.category, ...(event.tags ?? [])].filter(Boolean).join(" · ")}
          </span>
        )}
      </span>
      <span className="sr-only">
        {[
          shortDate.format(event.startTime),
          !showTime && !list && time,
          !list && event.category,
          !list && priority && priority + " priority",
        ].filter(Boolean).join(", ")}
      </span>
    </button>
  )
  if (list) return content
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>{content}</Tooltip.Trigger>
      {!calendar.dragging && <Tooltip.Portal>
        <Tooltip.Content sideOffset={6} collisionPadding={10}
          className="z-50 max-w-64 space-y-1.5 rounded-xl border border-line bg-surface p-3 text-xs text-fg-muted shadow-lg">
          <div className="break-words text-sm font-semibold text-fg">{title}</div>
          <div className="tabular-nums">{time} · {formatDuration(duration)}</div>
          <div className="font-medium" style={{color: `var(--color-${tone}-ink)`}}>
            {[event.category, priority && priority + " priority", ...(event.tags ?? []).filter(tag => tag !== priority)].filter(Boolean).join(" · ")}
          </div>
          {event.description && <div className="line-clamp-3 break-words">{event.description}</div>}
        </Tooltip.Content>
      </Tooltip.Portal>}
    </Tooltip.Root>
  )
}

function MonthView({ calendar }: { calendar: CalendarProps }) {
  const { currentDate, events, now, onOpenDay, onPlanDay } = calendar
  const [target, setTarget] = useState("")
  const first = new Date(currentDate.getFullYear(), currentDate.getMonth(), 1)
  const start = weekStart(first)
  const count = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()
  const weeks = Math.ceil((count + first.getDay()) / 7)
  return (
    <>
      <div className="grid grid-cols-7 bg-sunk/60 text-center text-[11px] font-semibold uppercase tracking-wider text-fg-muted sm:text-xs">
        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map(day => (
          <div key={day} className="py-2.5">{day}</div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {Array.from({ length: weeks * 7 }, (_, index) => {
          const day = shiftDay(start, index)
          const key = dateKey(day)
          const dayEvents = eventsOn(day, events)
          const today = key === dateKey(now)
          const inMonth = day.getMonth() === currentDate.getMonth()
          const isTarget = calendar.dragging && target === key
          const label = fullDate.format(day)
          return (
            <div
              key={key}
              className={cn(
                "group/day relative min-h-16 border-t border-line transition-colors duration-150 sm:min-h-[clamp(98px,12dvh,152px)] sm:p-1.5",
                index % 7 !== 6 && "border-r",
                !inMonth ? "bg-sunk/60 text-fg-muted" : [0,6].includes(day.getDay()) ? "bg-sunk/25" : "bg-surface",
                today && "bg-accent/[.07]",
                isTarget ? "bg-accent/15 ring-2 ring-accent ring-inset" : "hover:bg-accent/[.05]",
              )}
              onDragOver={e => { if (calendar.dragging) { e.preventDefault(); setTarget(key) } }}
              onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setTarget("") }}
              onDrop={() => { setTarget(""); calendar.onDrop?.(day) }}
            >
              <div className="mb-0.5 flex items-center justify-center sm:mb-1 sm:justify-between">
                <button
                  type="button"
                  onClick={() => onOpenDay?.(day)}
                  aria-label={`View ${label}${dayEvents.length ? ", " + dayEvents.length + " events" : ""}`}
                  aria-current={today ? "date" : undefined}
                  className={cn(
                    "flex h-11 w-full items-center justify-center rounded-full text-sm font-medium tabular-nums sm:size-7",
                    today ? "font-semibold text-on-accent" : "hover:bg-accent/10 hover:text-accent",
                  )}
                >
                  <span className={cn("grid size-7 place-items-center rounded-full", today && "bg-accent shadow-sm")}>{day.getDate()}</span>
                </button>
                {onPlanDay && (
                  <button type="button" aria-label={`Plan ${label}`} title={`Plan ${label}`}
                    onClick={() => onPlanDay(key)}
                    className="hidden size-7 items-center justify-center rounded-lg text-accent transition-opacity hover:bg-accent/10 sm:flex sm:pointer-fine:opacity-0 sm:pointer-fine:group-hover/day:opacity-100 sm:pointer-fine:focus-visible:opacity-100">
                    <Sparkles size={14} />
                  </button>
                )}
              </div>
              {dayEvents.length > 0 && (
                <>
                  <div className="hidden space-y-0.5 sm:block">
                    {dayEvents.slice(0, 3).map(event => <EventButton key={event.id} calendar={calendar} event={event} variant="month" />)}
                    {dayEvents.length > 3 && (
                      <button type="button" onClick={() => onOpenDay?.(day)}
                        aria-label={`+${dayEvents.length - 3} more on ${label}`}
                        className="w-full rounded-md px-1.5 text-left text-xs font-medium text-fg-muted hover:text-accent">
                        +{dayEvents.length - 3} more
                      </button>
                    )}
                  </div>
                  <div aria-hidden className="pointer-events-none flex justify-center gap-0.5 sm:hidden">
                    {dayEvents.slice(0, 3).map(event => (
                      <span key={event.id} className="size-1.5 rounded-full" style={{background: `var(--color-${eventTone(event)})`}} />
                    ))}
                  </div>
                </>
              )}
            </div>
          )
        })}
      </div>
    </>
  )
}

// Lay out overlapping intervals in separate lanes. A connected group shares
// column widths, then the next free stretch regains the full day column.
const hourHeight = 72
const minutesInDay = 1440
const minMinutes = 22
const minutes = (time: Date) => time.getHours() * 60 + time.getMinutes()
function arrange(events: Event[], day: Date) {
  const start = shiftDay(day, 0)
  const end = shiftDay(day, 1)
  const ordered = eventsOn(day, events).map(event => {
    const from = event.startTime <= start ? 0 : Math.min(minutes(event.startTime), minutesInDay - minMinutes)
    const to = event.endTime >= end ? minutesInDay : minutes(event.endTime)
    return { event, from, to: Math.max(from + minMinutes, to), lane: 0, lanes: 1 }
  }).sort((a, b) => a.from - b.from || b.to - a.to)
  let groupStart = 0
  let groupEnd = 0
  let occupied: number[] = []
  const finishGroup = (endIndex: number) => {
    for (const item of ordered.slice(groupStart, endIndex)) item.lanes = occupied.length
  }
  ordered.forEach((item, index) => {
    if (item.from >= groupEnd) {
      finishGroup(index)
      groupStart = index
      occupied = []
    }
    const lane = occupied.findIndex(until => until <= item.from)
    item.lane = lane < 0 ? occupied.length : lane
    occupied[item.lane] = item.to
    groupEnd = Math.max(groupEnd, item.to)
  })
  finishGroup(ordered.length)
  return ordered
}

const hours = Array.from({ length: 24 }, (_, hour) => hour)
function TimeView({ calendar, week }: { calendar: CalendarProps; week: boolean }) {
  const { currentDate, now, events, dragging } = calendar
  const start = week ? weekStart(currentDate) : currentDate
  const days = Array.from({ length: week ? 7 : 1 }, (_, i) => shiftDay(start, i))
  const today = dateKey(now)
  const scroll = useRef<HTMLDivElement>(null)
  const [target, setTarget] = useState("")
  const columns = { gridTemplateColumns: `62px repeat(${days.length},minmax(0,1fr))` }

  // The parent keys this by the visible date, so a live plan update never
  // yanks the reader away from the hour they were looking at.
  useEffect(() => {
    const container = scroll.current
    if (!container) return
    const selected = container.querySelector<HTMLElement>("[data-selected-day]")
    const first = selected?.querySelector<HTMLElement>("[data-calendar-event]") ?? container.querySelector<HTMLElement>("[data-day] [data-calendar-event]")
    const ongoing = container.querySelector<HTMLElement>("[data-today] [data-current-event]")
    const marker = container.querySelector<HTMLElement>("[data-now]")
    const initialTop = first?.offsetTop ?? 8 * hourHeight
    const anchor = ongoing && marker ? Math.max(ongoing.offsetTop, marker.offsetTop - container.clientHeight / 3) : initialTop
    container.scrollTop = Math.max(0, anchor - hourHeight)
    if (selected && container.scrollWidth > container.clientWidth) {
      // Keep the entire selected date visible beside the sticky hour labels.
      container.scrollLeft = Math.max(0, selected.offsetLeft - 62)
    }
  }, [])

  return (
    <div ref={scroll} className="h-[clamp(360px,calc(100dvh-275px),1050px)] overflow-auto scroll-pt-12 scroll-pl-16">
      <div className={cn("relative", week && "min-w-[1042px] sm:min-w-[700px]")}>
        <div className="sticky top-0 z-20 grid border-b border-line bg-surface" style={columns}>
          <div className="sticky left-0 z-10 grid place-items-center bg-surface text-xs text-fg-muted">Time</div>
          {days.map(day => {
            const key = dateKey(day)
            const active = key === today
            const header = cn("flex items-center justify-center gap-2 border-l border-line py-2 text-body font-medium tabular", active && "text-accent")
            const date = (
              <>
                <span>{weekday.format(day)} </span>
                <span className={cn("grid size-7 place-items-center rounded-full", active && "bg-accent text-on-accent")}>{day.getDate()}</span>
                <span className="sr-only">, {day.toLocaleDateString("en-US", {month: "long", year: "numeric"})}</span>
              </>
            )
            if (!week && !calendar.onPlanDay) return <div key={key} className={header}>{date}</div>
            return (
              <button key={key} type="button" className={cn(header, "hover:bg-sunk")}
                onClick={() => week ? calendar.onOpenDay?.(day) : calendar.onPlanDay?.(key)}>
                <span className="sr-only">{week ? "View " : "Plan "}</span>
                {date}
                {!week && <Sparkles size={16} className="text-accent" aria-hidden />}
              </button>
            )
          })}
        </div>
        <div className="grid" style={columns}>
          <div className="sticky left-0 z-[15] bg-surface">
            {hours.map(hour => (
              <div className="pr-2 pt-1 text-right text-xs font-medium tabular text-fg-muted" key={hour} style={{height: hourHeight}}>
                {hour % 12 || 12} {hour < 12 ? "AM" : "PM"}
              </div>
            ))}
          </div>
          {days.map(day => {
            const key = dateKey(day)
            const active = key === today
            const placements = arrange(events, day)
            const at = minutes(now)
            const inBlock = placements.some(({from, to}) => from <= at && at < to)
            return (
              <div key={key} data-day={key} data-today={active || undefined} data-selected-day={key === dateKey(currentDate) || undefined}
                className={cn("relative border-l border-line", active && "bg-accent/[.035]")}>
                {hours.map(hour => {
                  const cell = key + hour
                  const open = calendar.onCreateAt && !placements.some(item => item.from < (hour + 1) * 60 && item.to > hour * 60)
                  return (
                    <div
                      key={hour}
                      className={cn("border-b border-line transition-colors", dragging && "relative z-10", dragging && cell === target && "bg-accent/15 ring-2 ring-inset ring-accent")}
                      style={{height: hourHeight}}
                      onDragOver={e => { if (dragging) { e.preventDefault(); setTarget(cell) } }}
                      onDragLeave={() => setTarget("")}
                      onDrop={() => { setTarget(""); calendar.onDrop?.(day, hour) }}
                    >
                      {/* A pointer shortcut for the toolbar's keyboard-accessible
                          New Event action, without adding 168 tab stops. */}
                      {open && !dragging && (
                        <button type="button" tabIndex={-1}
                          className="group/slot grid size-full place-items-center text-accent transition-colors hover:bg-accent/[.05] active:bg-accent/10"
                          aria-label={`New event on ${shortDate.format(day)} at ${hour % 12 || 12} ${hour < 12 ? "AM" : "PM"}`}
                          onClick={() => calendar.onCreateAt?.(key, hour)}>
                          <Plus size={18} className="opacity-0 transition-[opacity,scale] duration-150 group-hover/slot:opacity-100 motion-safe:scale-75 motion-safe:group-hover/slot:scale-100" />
                        </button>
                      )}
                    </div>
                  )
                })}
                {placements.map(({event, from, to, lane, lanes}) => (
                  <EventButton key={event.id} calendar={calendar} event={event} variant={week ? "week" : "day"}
                    style={{
                      top: from * hourHeight / 60 + 1,
                      height: (to - from) * hourHeight / 60 - 2,
                      left: `calc(${lane * 100 / lanes}% + 2px)`,
                      width: `calc(${100 / lanes}% - 4px)`,
                    }}
                  />
                ))}
                {active && (
                  <div data-now aria-hidden className="pointer-events-none absolute inset-x-0 z-10 h-0.5" style={{ top: at * hourHeight / 60 }}>
                    {/* Keep the cursor visible at the edge without striking through the event title. */}
                    <span className={cn("absolute inset-y-0 left-0 bg-critical", inBlock ? "w-1.5" : "w-full")} />
                    <span className="absolute -left-1 -top-[3px] size-2 rounded-full bg-critical ring-1 ring-surface" />
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

function ListView({calendar}: {calendar: CalendarProps}) {
  const groups = new Map<string, Event[]>()
  for (const event of calendar.events) {
    const label = fullDate.format(event.startTime)
    if (!groups.has(label)) groups.set(label, [])
    groups.get(label)?.push(event)
  }
  return (
    <div className="divide-y divide-line">
      {Array.from(groups, ([label, events]) => (
        <section key={label} className="space-y-2 p-panel sm:grid sm:grid-cols-[175px_1fr] sm:gap-x-4 sm:px-5">
          <h3 className="text-body font-semibold tabular">
            {label === fullDate.format(calendar.now) && <span className="mr-2 text-accent">Today</span>}
            {label}
          </h3>
          <div className="min-w-0 space-y-2">
            {events.map(event => <EventButton key={event.id} event={event} calendar={calendar} variant="list" />)}
          </div>
        </section>
      ))}
      {!groups.size && (
        <div className="flex flex-col items-center gap-2 py-14 text-sm text-fg-muted">
          <CalendarDays size={28} className="text-accent" /> No events found
        </div>
      )}
    </div>
  )
}

export function CalendarViews({ view, ...calendar }: CalendarProps & { view: CalendarView }) {
  function stepEvent(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || (e.key !== "j" && e.key !== "k")) return
    const blocks = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>("[data-calendar-event]"))
    const index = blocks.findIndex(block => block === e.target)
    if (index === -1) return
    e.preventDefault()
    const next = blocks[index + (e.key === "j" ? 1 : -1)]
    next?.focus({ preventScroll: true })
    next?.scrollIntoView({ block: "nearest", inline: "nearest" })
  }
  return (
    <Tooltip.Provider delayDuration={350}>
      <div onKeyDown={stepEvent}>
        {view === "month" ? <MonthView calendar={calendar} /> :
          view === "list" ? <ListView calendar={calendar} /> :
            <TimeView calendar={calendar} week={view === "week"} />}
      </div>
    </Tooltip.Provider>
  )
}
