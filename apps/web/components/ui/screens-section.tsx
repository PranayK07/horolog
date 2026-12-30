"use client"

import Image from "next/image"
import { useRef, useState } from "react"
import { motion, useReducedMotion } from "framer-motion"
import { ChevronDown, ChevronLeft, ChevronRight, Expand } from "lucide-react"
import { useTheme } from "@/app/components/ThemeSwitch"
import { Skeleton } from "@/app/components/Skeleton"
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "./dialog"
import styles from "./hero.module.css"

const gallery = [
  { file: "planner", name: "Planner", description: "See fixed events and flexible work together in a day, week, month or list." },
  { file: "time", name: "Time", description: "See what’s happening now, what’s next and how much time you have in between." },
  { file: "inbox", name: "Task inbox", description: "Check when each task is scheduled and see what still needs time." },
  { file: "habits", name: "Habits & Focus Time", description: "Set a weekly goal and choose the times of day that work for you." },
  { file: "meetings", name: "Meetings", description: "Find a time when everyone is free and leave room to recharge afterward." },
  { file: "analytics", name: "Analytics", description: "Compare daily meeting time, focus hours and uninterrupted stretches of free time." },
  { file: "connect", name: "Calendars", description: "Connect calendars, import tasks and share your schedule as a feed." },
]

function Capture({ file, name, expanded = false, onReady }: {
  file: string
  name: string
  expanded?: boolean
  onReady?: () => void
}) {
  const theme = useTheme()
  const [state, setState] = useState<"loading" | "loaded" | "error">("loading")
  const dark = theme === "system" ? "(prefers-color-scheme: dark)" : undefined
  const mobile = "(width < 40rem)"
  const src = `/screenshots/${file}`
  return (
    <span className={expanded ? "relative block aspect-[8/5] min-w-[950px]" : "relative block aspect-[390/780] sm:aspect-[8/5]"}>
      {state === "loading" && <Skeleton className="absolute inset-0" />}
      {state === "error" && <span role="status" className="absolute inset-0 grid place-items-center bg-surface p-6 text-fg">Couldn’t load the {name} preview.</span>}
      <picture>
        {!expanded && <>
          {theme !== "light" && <source media={dark ? `${mobile} and ${dark}` : mobile} srcSet={`${src}-mobile-dark.webp`} />}
          <source media={mobile} srcSet={`${src}-mobile.webp`} />
        </>}
        {theme !== "light" && <source media={dark} srcSet={`${src}-dark.webp`} />}
        <Image unoptimized loading="eager" fetchPriority={file === "planner" ? "high" : "auto"}
          src={`${src}.png`} alt={`Horolog ${name} view${expanded ? ", full size" : ""}`}
          onLoad={() => { setState("loaded"); onReady?.() }} onError={() => setState("error")}
          width={1440} height={900} className={`relative block w-full h-auto ${state === "loaded" ? styles.capture : "invisible"}`} />
      </picture>
    </span>
  )
}

export function ScreensSection() {
  const [screen, setScreen] = useState(gallery[0]!)
  const reduced = useReducedMotion()
  const frame = useRef<HTMLDivElement>(null)
  function step(by: number) {
    const index = (gallery.indexOf(screen) + by + gallery.length) % gallery.length
    setScreen(gallery[index]!)
  }
  function centerPreview() {
    const el = frame.current
    if (el && screen.file === "planner") el.scrollLeft = el.scrollWidth * .61 - el.clientWidth / 2
  }
  return (
    <div className="mx-auto mt-9 max-w-[1264px] px-4 sm:mt-12 sm:px-9">
      <div className="mx-auto mb-4 flex max-w-[390px] items-center rounded-control bg-surface p-control shadow-md min-[840px]:hidden">
        <button type="button" aria-label="Previous preview" onClick={() => step(-1)}
          className="grid size-11 shrink-0 place-items-center rounded-control-inner text-ai-ink hover:bg-ai-soft motion-safe:active:scale-95">
          <ChevronLeft size={19} aria-hidden />
        </button>
        <div className="relative min-w-0 flex-1">
          <select className="h-11 w-full cursor-pointer appearance-none rounded-control-inner bg-ai-soft px-1 pr-5 text-center text-body font-medium text-ai-ink"
            aria-label="Choose a screenshot" value={screen.file} onChange={e => setScreen(gallery[e.target.selectedIndex]!)}>
            {gallery.map(item => <option key={item.file} value={item.file}>{item.name}</option>)}
          </select>
          <ChevronDown className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-ai-ink" size={16} aria-hidden />
        </div>
        <button type="button" aria-label="Next preview" onClick={() => step(1)}
          className="grid size-11 shrink-0 place-items-center rounded-control-inner text-ai-ink hover:bg-ai-soft motion-safe:active:scale-95">
          <ChevronRight size={19} aria-hidden />
        </button>
      </div>
      <div role="group" aria-label="Choose a screenshot" className="mx-auto mb-4 hidden max-w-fit gap-2 rounded-control bg-surface p-control shadow-md min-[840px]:flex">
        {gallery.map(item => (
          <button type="button" key={item.file} aria-pressed={screen === item}
            onClick={() => setScreen(item)}
            className="relative min-h-11 shrink-0 rounded-control-inner px-3 text-body font-medium text-fg-muted hover:text-fg aria-pressed:text-ai-ink focus-visible:-outline-offset-2 md:px-4">
            {screen === item && <motion.span className="absolute inset-0 rounded-control-inner bg-ai-soft"
              layoutId="gallery-selection" transition={reduced ? {duration:0} : {type:"spring", stiffness:520, damping:36}} />}
            <span className="relative">{item.name}</span>
          </button>
        ))}
      </div>
      <Dialog>
        <figure className="mx-auto max-w-[390px] sm:max-w-none">
          <div className="rounded-card bg-surface/60 p-card shadow-pop sm:rounded-panel sm:p-panel">
            <DialogTrigger asChild>
              <button type="button" aria-label={`View full size · ${screen.name} screenshot`}
                className="group relative block w-full cursor-zoom-in overflow-hidden rounded-card-inner bg-surface sm:rounded-panel-inner">
                <Capture key={screen.file} {...screen} />
                <span className="flex h-11 items-center justify-center gap-2 border-line bg-surface text-sm font-medium text-ai-ink transition-colors group-hover:bg-ai-soft max-sm:border-t sm:absolute sm:bottom-3 sm:right-3 sm:w-11 sm:rounded-control sm:border sm:shadow-sm">
                  <Expand size={17} aria-hidden /><span className="sm:hidden">View full size</span>
                </span>
              </button>
            </DialogTrigger>
          </div>
          <figcaption aria-live="polite" className="mx-auto mt-6 max-w-2xl text-balance text-center text-base text-fg-muted">
            {screen.description}
          </figcaption>
        </figure>
        <DialogContent className="max-w-[min(96vw,1360px)] gap-3 p-0">
          <div className="px-6 pt-5 pr-14">
            <DialogTitle>{screen.name}</DialogTitle>
            <DialogDescription className="mt-1">{screen.description}</DialogDescription>
          </div>
          <div ref={frame} tabIndex={0} className="overflow-auto border-t border-line">
            <Capture {...screen} expanded onReady={centerPreview} />
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
