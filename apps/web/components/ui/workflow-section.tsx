import { MessageSquareText, SlidersHorizontal, CalendarCheck } from "lucide-react"

const steps = [
  {
    icon: MessageSquareText,
    tone: "text-fixed-ink",
    title: "Describe a task",
    description: "“I need two hours to review my lecture notes before Friday.” Include a deadline, duration or preferred time of day.",
  },
  {
    icon: SlidersHorizontal,
    tone: "text-ai-ink",
    title: "Check the details",
    description: "Your chosen AI model reads the request and picks out the time you need, the deadline and any limits you set.",
  },
  {
    icon: CalendarCheck,
    tone: "text-habit-ink",
    title: "Review the plan",
    description: "Horolog fits the work around your calendar. Preview the proposed times and choose what to add.",
  },
]

export function WorkflowSection() {
  return (
    <section id="manifesto" className="mx-auto max-w-6xl px-6 py-16 md:py-24">
      <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">From a task to time on your calendar</h2>
      <ol className="mt-10 grid gap-8 md:grid-cols-3 md:gap-12">
        {steps.map(({ icon: Icon, tone, title, description }) => (
          <li key={title}>
            <Icon size={28} aria-hidden className={tone} />
            <h3 className="mt-4 text-xl font-semibold">{title}</h3>
            <p className="mt-2 text-base leading-relaxed text-fg-muted">{description}</p>
          </li>
        ))}
      </ol>
    </section>
  )
}
