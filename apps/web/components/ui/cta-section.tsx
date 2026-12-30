import { Cta, type Action } from "./hero-05-utils/cta"

export function CtaSection({ action }: { action: Action }) {
  return (
    <section className="bg-sidebar">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-7 px-6 py-14 md:py-20">
        <div>
          <h2 className="font-sans text-3xl font-semibold tracking-tight md:text-4xl">Plan your week with Horolog</h2>
          <p className="mt-3 text-lg text-fg-muted">Run it on your own hardware. Your calendar stays on your server.</p>
        </div>
        <Cta action={action} />
      </div>
    </section>
  )
}
