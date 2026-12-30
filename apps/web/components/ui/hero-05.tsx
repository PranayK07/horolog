import { Cta, type Action } from "./hero-05-utils/cta"
import { ScreensSection } from "./screens-section"
import styles from "./hero.module.css"

export function Hero05({ action }: { action: Action }) {
  return (
    <section aria-labelledby="overview" className={styles.hero}>
      <div className="mx-auto max-w-7xl px-5 pt-8 text-center sm:px-8 sm:pt-14">
        <h1 id="overview" className="font-sans text-[clamp(2.5rem,5.2vw,4.75rem)] font-semibold leading-[1.06] tracking-[-.05em]">
          A calendar that <span className="text-accent">schedules your tasks</span>
        </h1>
        <p className="mx-auto mt-5 max-w-[36em] text-balance text-lg leading-[1.45] text-fg-muted sm:text-xl">
          Tell Horolog what’s due and how long it takes. It finds time for tasks, habits and deep work around classes and meetings.
        </p>
        <div className="mt-7 flex justify-center">
          <Cta action={action} />
        </div>
      </div>
      <ScreensSection />
    </section>
  )
}
