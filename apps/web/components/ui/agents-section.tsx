import { Target, Repeat2, Users, ListChecks, CalendarSync, ChartColumn, Timer, Link2 } from "lucide-react"

const features = [
  {
    icon: Target, color: "text-task-ink", name: "Task scheduling",
    description: "Split long tasks across several sittings. When two tasks need the same slot, their deadlines and priorities decide which goes first.",
  },
  {
    icon: Repeat2, color: "text-habit-ink", name: "Habits and focus time",
    description: "Reserve four hours for deep work or aim for three gym sessions a week. Set a time window and a daily limit for each routine.",
  },
  {
    icon: CalendarSync, color: "text-fixed-ink", name: "Calendar sync",
    description: "Bring in busy times from Google Calendar, Outlook, Apple Calendar, iCalendar feeds and CalDAV. Publish your plan to a dedicated Google or Outlook calendar.",
  },
  {
    icon: Users, color: "text-meeting-ink", name: "Shared meetings",
    description: "Find a time when everyone can meet and add a Zoom link. A teammate’s appointments won’t block your solo work.",
  },
  {
    icon: ChartColumn, color: "text-focus-ink", name: "Time analytics",
    description: "See how much time goes to meetings and deep work. Check your longest free stretch, after-hours work and tasks that didn’t fit.",
  },
  {
    icon: Timer, color: "text-buffer-ink", name: "Meeting breaks",
    description: "Keep time free after long meetings. When meetings run back to back, Horolog adds one break at the end.",
  },
  {
    icon: Link2, color: "text-fixed-ink", name: "Booking links",
    description: "Share your availability with a personal booking page. A new booking can move a flexible task while fixed commitments stay put.",
  },
  {
    icon: ListChecks, color: "text-task-ink", name: "Task imports",
    description: "Schedule tasks from Linear, Todoist, GitHub Issues, Notion, ClickUp and Jira alongside the work you add by hand.",
  },
]

export function AgentsSection() {
  return (
    <section id="agents" className="border-y border-line bg-surface">
      <div className="mx-auto max-w-6xl px-6 py-16 md:py-24">
        <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">What fits into your week</h2>
        <div className="mt-10 grid gap-x-14 gap-y-9 md:grid-cols-2 lg:gap-x-20 lg:gap-y-12">
          {features.map(({ name, description, icon: Icon, color }) => (
            <div key={name} className="flex gap-4">
              <Icon aria-hidden size={23} className={`mt-0.5 shrink-0 ${color}`} />
              <div>
                <h3 className="text-section">{name}</h3>
                <p className="mt-2 leading-relaxed text-fg-muted">{description}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
