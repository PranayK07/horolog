"use client"

import React, { useState, useMemo, useEffect } from "react"
import { motion, useReducedMotion } from "framer-motion"
import { tone } from "@/app/lib/calendarEvents"
import { CalendarViews, dateKey, shiftDay, weekStart, type CalendarView } from "./calendar-views"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { ChevronLeft, ChevronRight, Plus, CalendarDays, Search, SlidersHorizontal, X } from "lucide-react"
import { cn } from "@/lib/utils"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuCheckboxItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import type { IntentKind, Priority, Repeat } from "@/app/lib/api"

export interface Event {
  id: string
  title: string
  description?: string
  startTime: Date
  endTime: Date
  color: string
  category?: string
  series?: Repeat & { masterId: string }
  editable?: boolean
  readOnly?: boolean
  attendees?: string[]
  tags?: string[]
  priority?: Priority
  kind?: IntentKind
}

export interface CalendarActions {
  selectedDay: () => string | undefined
  openExact: (date: string, opener: HTMLElement | null) => void
  showDay: (date: string) => void
}

export interface EventManagerProps {
  calendarRef?: React.Ref<CalendarActions>
  onPlanDay?: (date: string) => void
  events?: Event[]
  onEventCreate?: (event: Omit<Event, "id">) => void | Promise<void>
  onEventUpdate?: (id: string, event: Event) => void | Promise<void>
  onEventDelete?: (id: string, series?: boolean) => void | Promise<void>
  categories?: string[]
  colors?: { name: string; value: string; bg: string; text: string }[]
  defaultView?: "month" | "week" | "day" | "list"
  className?: string
  loading?: boolean
  availableTags?: string[]
}

// Keep datetime-local values as strings while typing, including an empty
// field. Only convert to real instants after validating both ends on save.
function localInput(date: Date) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}

const defaultColors = [
  { name: "Blue", value: "blue", bg: "bg-blue-500", text: "text-blue-700" },
  { name: "Green", value: "green", bg: "bg-green-500", text: "text-green-700" },
  { name: "Purple", value: "purple", bg: "bg-purple-500", text: "text-purple-700" },
  { name: "Orange", value: "orange", bg: "bg-orange-500", text: "text-orange-700" },
  { name: "Pink", value: "pink", bg: "bg-pink-500", text: "text-pink-700" },
  { name: "Red", value: "red", bg: "bg-red-500", text: "text-red-700" },
]

export function EventManager({
  events = [],
  calendarRef,
  onPlanDay,
  onEventCreate,
  onEventUpdate,
  onEventDelete,
  categories = ["Meeting", "Task", "Reminder", "Personal"],
  colors = defaultColors,
  defaultView = "month",
  loading = false,
  className,
  availableTags = ["Important", "Urgent", "Work", "Personal", "Team", "Client"],
}: EventManagerProps) {
  const [currentDate, setCurrentDate] = useState(() => new Date())
  const [now, setNow] = useState<Date | null>(null)
  const [view, setView] = useState<CalendarView>(defaultView)
  const [searchOpen, setSearchOpen] = useState(false)
  const reduceMotion = useReducedMotion()
  const searchTrigger = React.useRef<HTMLButtonElement>(null)
  const filterTrigger = React.useRef<HTMLButtonElement>(null)
  const calendarHeading = React.useRef<HTMLHeadingElement>(null)
  const focusHeading = React.useRef(false)
  const dialogHeading = React.useRef<HTMLHeadingElement>(null)
  const newEventButton = React.useRef<HTMLButtonElement>(null)
  const editorOpener = React.useRef<HTMLElement | null>(null)
  const viewGroup = React.useId()
  useEffect(() => {
    // Select the initial view once, using the browser's local clock and
    // viewport. Resizing while working should never discard the chosen view.
    const localNow = new Date()
    setNow(localNow)
    setCurrentDate(localNow)
    if (window.matchMedia("(max-width: 639px)").matches) setView("list")
    const timer = setInterval(() => setNow(new Date()), 60_000)
    return () => clearInterval(timer)
  }, [])
  const [selectedEvent, setSelectedEvent] = useState<Event | null>(null)
  const [confirmSeries, setConfirmSeries] = useState(false)
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [draggedEvent, setDraggedEvent] = useState<Event | null>(null)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState("")
  const isCreating = selectedEvent === null
  const canEdit = isCreating ? !!onEventCreate : !!selectedEvent.editable && !!onEventUpdate
  const emptyDraft = {
    title: "",
    description: "",
    start: "",
    end: "",
    color: colors.find((color) => color.value === "p3")?.value ?? colors[0]?.value ?? "blue",
    category: categories.includes("Focus") ? "Focus" : categories[0] ?? "Meeting",
    tags: [] as string[],
  }
  const [draft, setDraft] = useState(emptyDraft)

  function openEditor(event?: Event, day?: string, hour = 9, opener?: HTMLElement | null) {
    const active = opener ?? document.activeElement
    editorOpener.current = active instanceof HTMLElement && active !== document.body ? active : newEventButton.current
    setFormError("")
    setConfirmSeries(false)
    setSelectedEvent(event ?? null)
    setDraft(event ? {
      title: event.title,
      description: event.description ?? "",
      start: localInput(event.startTime),
      end: localInput(event.endTime),
      color: event.color,
      category: event.category ?? emptyDraft.category,
      tags: event.tags ?? [],
    } : day ? {
      ...emptyDraft,
      start: day + "T" + String(hour).padStart(2, "0") + ":00",
      end: hour === 23
        ? dateKey(shiftDay(new Date(day + "T12:00"), 1)) + "T00:00"
        : day + "T" + String(hour + 1).padStart(2, "0") + ":00",
    } : emptyDraft)
    setIsDialogOpen(true)
  }

  // Only transfer focus when the invoking control vanishes with its view.
  // Segmented controls and the post-save dialog flow manage their own focus.
  React.useLayoutEffect(() => {
    if (focusHeading.current) {
      focusHeading.current = false
      calendarHeading.current?.focus()
    }
  }, [view])

  function showDay(date: Date) {
    setCurrentDate(date)
    setView("day")
  }

  React.useImperativeHandle(calendarRef, () => ({
    selectedDay: () => view === "day" ? dateKey(currentDate) : undefined,
    openExact: (day, opener) => openEditor(undefined, day, 9, opener),
    showDay: (day: string) => showDay(new Date(day + "T12:00")),
  }))

  const [searchQuery, setSearchQuery] = useState("")
  const [selectedColors, setSelectedColors] = useState<string[]>([])
  const [selectedTags, setSelectedTags] = useState<string[]>([])
  const [selectedCategories, setSelectedCategories] = useState<string[]>([])

  const filteredEvents = useMemo(() => {
    return events.filter((event) => {
      // Search filter
      if (searchQuery) {
        const query = searchQuery.toLowerCase()
        const matchesSearch =
          event.title.toLowerCase().includes(query) ||
          event.description?.toLowerCase().includes(query) ||
          event.category?.toLowerCase().includes(query) ||
          event.tags?.some((tag) => tag.toLowerCase().includes(query))

        if (!matchesSearch) return false
      }

      // Color filter
      if (selectedColors.length > 0 && !selectedColors.includes(event.color)) {
        return false
      }

      // Tag filter
      if (selectedTags.length > 0) {
        const hasMatchingTag = event.tags?.some((tag) => selectedTags.includes(tag))
        if (!hasMatchingTag) return false
      }

      // Category filter
      if (selectedCategories.length > 0 && event.category && !selectedCategories.includes(event.category)) {
        return false
      }

      return true
    }).sort((a, b) => a.startTime.getTime() - b.startTime.getTime())
  }, [events, searchQuery, selectedColors, selectedTags, selectedCategories])

  const hasActiveFilters = selectedColors.length > 0 || selectedTags.length > 0 || selectedCategories.length > 0

  const clearFilters = () => {
    filterTrigger.current?.focus()
    setSelectedColors([])
    setSelectedTags([])
    setSelectedCategories([])
    setSearchQuery("")
  }

  async function submit(remove = false) {
    if (saving) return
    setFormError("")
    setSaving(true)
    try {
      if (remove) {
        if (!selectedEvent || selectedEvent.readOnly || !onEventDelete) return
        if (selectedEvent.series && !confirmSeries) {
          setConfirmSeries(true)
          return
        }
        await onEventDelete(selectedEvent.series?.masterId ?? selectedEvent.id, !!selectedEvent.series)
      } else {
        if (!canEdit) return
        const title = draft.title.trim()
        if (!title) throw new Error("Enter an event title.")
        if (!draft.start || !draft.end) throw new Error("Choose a start and end time.")
        // An untouched Google event can have sub-minute precision or a
        // second 1 AM during a fall-back. Preserve its original instant.
        const startTime = selectedEvent && localInput(selectedEvent.startTime) === draft.start
          ? selectedEvent.startTime : new Date(draft.start)
        const endTime = selectedEvent && localInput(selectedEvent.endTime) === draft.end
          ? selectedEvent.endTime : new Date(draft.end)
        if (!Number.isFinite(startTime.getTime()) || !Number.isFinite(endTime.getTime()) ||
          localInput(startTime) !== draft.start || localInput(endTime) !== draft.end) {
          throw new Error("Choose valid times in your local time zone.")
        }
        if (endTime <= startTime) throw new Error("End time must be after start time.")
        const event = {
          title, startTime, endTime, description: draft.description,
          color: draft.color, category: draft.category, tags: draft.tags,
        }
        if (selectedEvent) await onEventUpdate?.(selectedEvent.id, { ...selectedEvent, ...event })
        else await onEventCreate?.(event)
        setCurrentDate(startTime)
      }
      setIsDialogOpen(false)
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "Could not save this change. Try again.")
    } finally {
      setSaving(false)
    }
  }

  function handleDragStart(event: Event) {
    if (event.editable && onEventUpdate) setDraggedEvent(event)
  }

  function handleDragEnd() {
    setDraggedEvent(null)
  }

  function handleDrop(date: Date, hour?: number) {
    if (!draggedEvent?.editable || !onEventUpdate) return
    const duration = draggedEvent.endTime.getTime() - draggedEvent.startTime.getTime()
    const startTime = new Date(date)
    startTime.setHours(hour ?? draggedEvent.startTime.getHours(), draggedEvent.startTime.getMinutes(), 0, 0)
    setDraggedEvent(null)
    if (startTime.getTime() === draggedEvent.startTime.getTime()) return
    openEditor({ ...draggedEvent, startTime, endTime: new Date(startTime.getTime() + duration) })
  }

  function navigateDate(direction: -1 | 1) {
    if (view === "month") {
      // Clamp Jan 31 to Feb 28/29 instead of silently skipping a month.
      const month = currentDate.getMonth() + direction
      const year = currentDate.getFullYear()
      const last = new Date(year, month + 1, 0).getDate()
      setCurrentDate(new Date(year, month, Math.min(currentDate.getDate(), last)))
    } else {
      setCurrentDate(shiftDay(currentDate, direction * (view === "week" ? 7 : 1)))
    }
  }

  function closeSearch() {
    setSearchOpen(false)
    setSearchQuery("")
    searchTrigger.current?.focus()
  }

  const groups = [
    { title: "Colors", options: colors, selected: selectedColors, update: setSelectedColors },
    { title: "Categories", options: categories.map(name => ({ name, value: name, bg: "" })), selected: selectedCategories, update: setSelectedCategories },
    { title: "Tags", options: availableTags.map(name => ({ name, value: name, bg: "" })), selected: selectedTags, update: setSelectedTags },
  ]
  const count = selectedCategories.length + selectedTags.length + selectedColors.length
  const title = view === "month" ? currentDate.toLocaleDateString("en-US", { month: "long", year: "numeric" })
    : view === "day" ? currentDate.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" })
    : view === "week" ? "Week of " + weekStart(currentDate).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
    : "All Events"

  if (!now || loading) {
    return (
      <div aria-busy="true" aria-label="Loading calendar" className="overflow-hidden rounded-panel border border-line bg-surface">
        <div className="m-4 flex justify-between motion-safe:animate-pulse"><div className="h-9 w-32 rounded-xl bg-sunk" /><div className="h-9 w-1/3 rounded-xl bg-sunk" /></div>
        <div className="hidden grid-cols-7 border-t border-line sm:grid">
          {Array.from({length: 42}, (_, i) => <div key={i} className="h-[72px] border-r border-b border-line" />)}
        </div>
        <div className="space-y-3 p-panel motion-safe:animate-pulse sm:hidden">
          {Array.from({length: 4}, (_, i) => <div key={i} className="h-24 rounded-panel-inner bg-sunk" />)}
        </div>
      </div>
    )
  }

  return (
    <div className={cn("@container/calendar min-w-0 overflow-hidden rounded-panel border border-line bg-surface shadow-lg", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2.5 p-panel">
        <div className="flex flex-1 basis-full items-center justify-between gap-2 @[685px]/calendar:basis-auto @[685px]/calendar:justify-start @[850px]/calendar:gap-3">
          <h2 ref={calendarHeading} tabIndex={-1} aria-live="polite" className="text-lg font-semibold leading-tight tracking-tight tabular @[850px]/calendar:text-section">
            {title}
          </h2>
          {view !== "list" && (
            <div className="flex shrink-0 items-center">
              <Button variant="ghost" size="icon" aria-label={`Previous ${view}`} onClick={() => navigateDate(-1)} className="size-9">
                <ChevronLeft />
              </Button>
              <Button variant="outline" onClick={() => setCurrentDate(new Date())} className="h-8 rounded-lg px-2.5 text-caption">
                Today
              </Button>
              <Button variant="ghost" size="icon" aria-label={`Next ${view}`} onClick={() => navigateDate(1)} className="size-9">
                <ChevronRight />
              </Button>
            </div>
          )}
        </div>

        <div role="group" aria-label="Calendar view" className="flex w-full items-center rounded-control border border-line bg-sunk p-control sm:w-auto">
          {(["month", "week", "day", "list"] as const).map(option => (
            <button key={option} type="button" aria-pressed={view === option} onClick={() => setView(option)}
              className={cn("relative flex h-10 flex-1 items-center justify-center rounded-control-inner px-2 @[850px]/calendar:px-3 text-caption font-medium transition-colors sm:h-8",
                option === view ? "text-accent" : "text-fg-muted hover:text-fg")}>
              {option === view && (
                <motion.span layoutId={viewGroup} aria-hidden
                  className="absolute inset-0 rounded-control-inner bg-surface shadow-sm ring-1 ring-line"
                  transition={reduceMotion ? {duration: 0} : {type:"spring", stiffness:530, damping:35}} />
              )}
              <span className="relative">{option.charAt(0).toUpperCase() + option.slice(1)}</span>
            </button>
          ))}
        </div>

        <div className="flex flex-1 items-center gap-1 sm:flex-none">
          <Button ref={searchTrigger} variant="ghost" size="icon" aria-label="Search events" title="Search events"
            aria-expanded={searchOpen} onClick={() => searchOpen ? closeSearch() : setSearchOpen(true)}
            className={cn("size-10", searchOpen && "bg-ai-soft text-ai-ink")}>
            <Search />
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button ref={filterTrigger} variant="ghost" title="Filter events" aria-label={count ? `Filters ${count} active` : "Filters"} className={cn("h-10 px-3", hasActiveFilters && "bg-ai-soft text-ai-ink")}>
                <SlidersHorizontal />
                <span className="sm:hidden">Filters</span>
                {hasActiveFilters && <span>{count}</span>}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="max-h-[min(60dvh,var(--radix-dropdown-menu-content-available-height))] w-56 overflow-y-auto overscroll-contain rounded-xl border-line bg-surface p-1.5 shadow-lg">
              {groups.map((group, i) => (
                <React.Fragment key={group.title}>
                  {i > 0 && <DropdownMenuSeparator />}
                  <DropdownMenuLabel className="text-xs font-semibold text-fg-muted">{group.title}</DropdownMenuLabel>
                  {group.options.map(option => (
                    <DropdownMenuCheckboxItem key={option.value}
                      className="min-h-9 cursor-pointer rounded-lg gap-2 focus:bg-ai-soft focus:text-ai-ink"
                      checked={group.selected.includes(option.value)} onSelect={e => e.preventDefault()}
                      onCheckedChange={checked => group.update(prev => checked ? [...prev, option.value] : prev.filter(value => value !== option.value))}>
                      {option.bg && <span className={cn("size-2.5 rounded-full", option.bg)} />}
                      {option.name}
                    </DropdownMenuCheckboxItem>
                  ))}
                </React.Fragment>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <Button ref={newEventButton} onClick={() => openEditor(undefined, dateKey(view === "list" ? new Date() : currentDate))}
            aria-label="New Event" title="New Event" disabled={!onEventCreate}
            className="ml-auto h-10 px-3 text-caption sm:ml-1" variant="outline">
            <Plus /> <span className="@[685px]/calendar:hidden @[850px]/calendar:inline">New Event</span>
          </Button>
        </div>
      </div>

      {searchOpen && (
        <div className="flex items-center gap-2 px-3 pb-3 sm:px-4">
          <Input placeholder="Search events..." aria-label="Search events" autoFocus leftIcon={<Search />}
            value={searchQuery} onChange={e => setSearchQuery(e.target.value)}
            onKeyDown={e => { if (e.key === "Escape") closeSearch() }} />
          <Button size="icon" variant="ghost" aria-label="Close search" className="size-9 shrink-0" onClick={closeSearch}><X /></Button>
        </div>
      )}
      {hasActiveFilters && (
        <div aria-label="Active filters" role="group" className="flex flex-wrap items-center gap-related px-4 pb-3 text-caption text-fg-muted">
          {groups.map(group => group.options.filter(option => group.selected.includes(option.value)).map(option => (
            <button key={group.title + option.value} type="button" aria-label={`Remove ${option.name} filter`}
              className="flex items-center gap-1.5 rounded-lg bg-ai-soft px-2.5 py-1.5 font-medium text-ai-ink"
              onClick={e => {
                // Keep adjacent removals reachable. The final sibling is Clear,
                // which also disappears when the last filter is removed.
                const button = e.currentTarget
                const neighbor = button.previousElementSibling ?? button.nextElementSibling
                if (count > 1 && neighbor instanceof HTMLButtonElement) neighbor.focus()
                else filterTrigger.current?.focus()
                group.update(prev => prev.filter(value => value !== option.value))
              }}>
              {option.bg && <span className={cn("size-2 rounded-full", option.bg)} />}
              {option.name}<X size={12} />
            </button>
          )))}
          <button type="button" className="px-2 underline" onClick={clearFilters}>Clear</button>
        </div>
      )}
      {(hasActiveFilters || searchQuery) && (
        <div role="status" className="flex flex-wrap items-center gap-related px-4 pb-3 text-caption font-medium text-fg-muted">
          {filteredEvents.length} matching {filteredEvents.length === 1 ? "event" : "events"}
          {view !== "list" && <button type="button" className="text-accent underline" onClick={() => {
            focusHeading.current = true
            setView("list")
          }}>View results</button>}
        </div>
      )}

      <motion.div
        key={view + dateKey(currentDate)}
        className="border-t border-line"
        initial={reduceMotion ? false : {opacity: 0.55, y: 3}}
        animate={{opacity: 1, y: 0}}
        transition={{duration: 0.16, ease: "easeOut"}}
      >
        <CalendarViews view={view} events={filteredEvents} currentDate={currentDate} now={now}
          onEventClick={openEditor} onPlanDay={onPlanDay}
          onOpenDay={day => {
            focusHeading.current = true
            showDay(day)
          }}
          onCreateAt={onEventCreate ? (day, hour) => openEditor(undefined, day, hour) : undefined}
          onDragStart={handleDragStart} onDragEnd={handleDragEnd} onDrop={handleDrop} dragging={draggedEvent} />
      </motion.div>

      {/* Event Dialog */}
      <Dialog open={isDialogOpen} onOpenChange={(open) => { if (!saving) setIsDialogOpen(open) }}>
        <DialogContent closeDisabled={saving}
          className="max-h-[92dvh] rounded-panel p-4 sm:p-6"
          onCloseAutoFocus={e => {
            // Saving or deleting may have removed the original calendar cell.
            const opener = editorOpener.current
            editorOpener.current = null
            const destination = opener?.isConnected ? opener : newEventButton.current
            if (destination) {
              e.preventDefault()
              destination.focus({ preventScroll: true })
            }
          }}
          onOpenAutoFocus={e => {
            // Never land on the destructive action when there are no inputs.
            if (!canEdit && dialogHeading.current) {
              e.preventDefault()
              dialogHeading.current.focus()
            }
          }}
        >
          <DialogHeader className="pr-6 text-left">
            <DialogTitle ref={dialogHeading} tabIndex={-1} className="flex items-center gap-2.5 text-section">
              <span className="grid size-9 place-items-center rounded-xl bg-fixed-soft text-fixed-ink">
                <CalendarDays size={19} aria-hidden />
              </span>
              {isCreating ? "Create Event" : canEdit ? "Edit Event" : "Event Details"}
            </DialogTitle>
            <DialogDescription>
              {selectedEvent?.series
                ? `Weekly series · ${selectedEvent.series.count} occurrences · ${selectedEvent.series.timezone}`
                : canEdit
                ? `Fixed time · ${Intl.DateTimeFormat().resolvedOptions().timeZone}`
                : selectedEvent?.readOnly
                  ? "This time is reserved by a calendar, booking or buffer."
                  : "Horolog schedules this block. Deleting the task removes all its blocks."}
            </DialogDescription>
          </DialogHeader>

          {!canEdit && selectedEvent ? (
            <EventSummary event={selectedEvent} priority={colors.find(color => color.value === draft.color)?.name} />
          ) : (
            <fieldset disabled={saving} className="min-w-0 space-y-4 tabular">
              <div className="space-y-2">
                <Label htmlFor="title">Title</Label>
                <Input id="title" value={draft.title} maxLength={200} placeholder="Event title"
                  onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="description">Description</Label>
                <Textarea id="description" maxLength={8192} rows={3} value={draft.description} placeholder="Event description"
                  onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="startTime">Start Time</Label>
                <Input id="startTime" type="datetime-local" value={draft.start}
                  onChange={(e) => setDraft({ ...draft, start: e.target.value })} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="endTime">End Time</Label>
                <Input id="endTime" type="datetime-local" value={draft.end}
                  onChange={(e) => setDraft({ ...draft, end: e.target.value })} />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="category">Category</Label>
                  <Select disabled={saving} value={draft.category}
                    onValueChange={(value) => setDraft({ ...draft, category: value })}>
                    <SelectTrigger id="category" className="bg-surface"><SelectValue /></SelectTrigger>
                    <SelectContent className="bg-surface z-[999]">
                      {categories.filter((cat) => cat !== "External").map((cat) => (
                        <SelectItem key={cat} value={cat}>{cat}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="color">Priority color</Label>
                  <Select disabled={saving} value={draft.color}
                    onValueChange={(value) => setDraft({ ...draft, color: value })}>
                    <SelectTrigger id="color" className="bg-surface"><SelectValue /></SelectTrigger>
                    <SelectContent className="bg-surface z-[999]">
                      {colors.filter((color) => color.value !== "slate").map((color) => (
                        <SelectItem key={color.value} value={color.value}>
                          <div className="flex items-center gap-2">
                            <div className={cn("size-2.5 rounded-full", color.bg)} />
                            {color.name}
                          </div>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">Tags</legend>
                <div className="flex flex-wrap gap-related">
                  {availableTags.map((tag) => {
                    const active = draft.tags.includes(tag)
                    return (
                      <button key={tag} type="button" aria-pressed={active}
                        className="min-h-8 rounded-control-inner border border-line-strong px-2.5 py-1 text-caption font-medium text-fg-muted transition-colors hover:bg-sunk aria-pressed:border-accent aria-pressed:bg-ai-soft aria-pressed:text-ai-ink pointer-coarse:min-h-11"
                        onClick={() => setDraft({
                        ...draft,
                        tags: active ? draft.tags.filter((other) => other !== tag) : [...draft.tags, tag],
                      })}>
                        {tag}
                      </button>
                    )
                  })}
                </div>
              </fieldset>
            </fieldset>
          )}
          {confirmSeries && selectedEvent?.series && (
            <p role="alert" className="rounded-lg bg-danger-soft p-3 text-sm text-danger">
              Delete the entire “{selectedEvent.title}” series? This removes every occurrence, including those on the connected Horolog calendar.
            </p>
          )}
          {formError && <p role="alert" className="text-sm text-danger [overflow-wrap:anywhere]">{formError}</p>}
          <DialogFooter className="gap-2">
            {selectedEvent && !selectedEvent.readOnly && onEventDelete && (
              <Button disabled={saving} variant={confirmSeries ? "destructive" : "ghost"}
                className={confirmSeries ? "" : "text-danger hover:bg-danger-soft hover:text-danger sm:mr-auto"}
                onClick={() => submit(true)}>
                {selectedEvent.series ? (confirmSeries ? "Confirm deletion" : "Delete series…") : canEdit ? "Delete" : "Delete task"}
              </Button>
            )}
            <Button disabled={saving} variant="outline" onClick={() => setIsDialogOpen(false)}>
              {canEdit || confirmSeries ? "Cancel" : "Close"}
            </Button>
            {canEdit && (
              <Button disabled={saving} onClick={() => submit()}>
                {saving ? "Saving…" : isCreating ? "Create" : "Save"}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function EventSummary({event, priority}: {event: Event; priority?: string}) {
  const color = tone(event)
  const tags = event.tags?.filter(tag => tag !== priority && tag !== event.category)
  const format = (date: Date) => date.toLocaleString("en-US", {dateStyle: "medium", timeStyle: "short"})
  return (
    <div className="min-w-0 space-y-4 text-sm [overflow-wrap:anywhere]">
      <div className="rounded-xl border-l-4 p-3.5" style={{
        color: `var(--color-${color}-ink)`,
        background: `var(--color-${color}-soft)`,
        borderColor: `var(--color-${color})`,
      }}>
        <h3 className="text-lg font-semibold">{event.title}</h3>
        {event.description && <p className="mt-1 whitespace-pre-wrap">{event.description}</p>}
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-2 tabular-nums [&>dt]:text-fg-muted">
        <dt>Start Time</dt><dd>{format(event.startTime)}</dd>
        <dt>End Time</dt><dd>{format(event.endTime)}</dd>
        {event.category && !event.kind && <><dt>Category</dt><dd>{event.category}</dd></>}
        {priority && event.priority && <><dt>Priority</dt><dd>{priority}</dd></>}
        {!!tags?.length && <><dt>Tags</dt><dd>{tags.join(" · ")}</dd></>}
      </dl>
    </div>
  )
}
