import { Plus } from "lucide-react"

const FAQS = [
  {
    question: "Do I need an OpenAI API key?",
    answer: "No. You can run a local model like Llama 3 with Ollama. You can also use Anthropic or OpenAI with your own key."
  },
  {
    question: "Does the LLM have access to my calendar data?",
    answer: "When you capture a task, the model reads the text you enter. Horolog’s scheduler checks your calendar separately. If you choose a hosted model, your request goes to that provider."
  },
  {
    question: "How do I sync it with my work calendar?",
    answer: "Open Calendars to connect Google or Outlook. For Apple Calendar or another provider, use a CalDAV connection or an iCalendar feed."
  },
  {
    question: "Is this production ready for teams?",
    answer: "Horolog is designed for one person. You can manage access through a proxy such as Authelia, but everyone with access to an instance shares its calendar."
  }
]

export function FaqSection() {
  return (
    <section id="faq" className="border-t border-line bg-background py-16 md:py-24">
      <div className="mx-auto grid max-w-6xl gap-8 px-6 md:grid-cols-[2fr_3fr] md:gap-16">
        <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">
          Frequently asked questions
        </h2>
        <div className="divide-y divide-line border-y border-line">
          {FAQS.map(faq => (
            <details key={faq.question} className="group">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 py-5 text-lg font-medium hover:text-accent [&::-webkit-details-marker]:hidden">
                {faq.question}
                <Plus size={21} className="shrink-0 text-accent transition-transform group-open:rotate-45" aria-hidden />
              </summary>
              <p className="pb-6 pr-8 leading-relaxed text-fg-muted">{faq.answer}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  )
}
