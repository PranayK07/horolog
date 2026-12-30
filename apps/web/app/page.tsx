import { BrandMark } from "@/app/components/BrandMark"
import { Navbar } from "@/components/ui/navbar"
import { Hero05 } from "@/components/ui/hero-05"
import { AgentsSection } from "@/components/ui/agents-section"
import { TechnicalSection } from "@/components/ui/technical-section"
import { WorkflowSection } from "@/components/ui/workflow-section"
import { FaqSection } from "@/components/ui/faq-section"
import { CtaSection } from "@/components/ui/cta-section"
import { Footer } from "@/components/ui/footer"

const GITHUB_URL = "https://github.com/ujjwalredd/horolog"

// The public Vercel build serves the overview without the private planner API.
const landingOnly = process.env.VERCEL === "1"
const action = landingOnly
  ? { link: GITHUB_URL, text: "View on GitHub" }
  : { link: "/login", text: "Open planner" }

export default function Landing() {
  return (
    <>
      <Navbar signInHref={landingOnly ? undefined : action.link} />
      <main id="main">
        <Hero05 action={action} />
        <WorkflowSection />
        <AgentsSection />
        <TechnicalSection />
        <FaqSection />
        <CtaSection action={action} />
      </main>
      <Footer
        logo={<BrandMark />}
        brandName="Horolog"
        mainLinks={[
          { label: "GitHub", href: GITHUB_URL },
          { label: "Documentation", href: `${GITHUB_URL}#readme` },
          { label: "Changelog", href: `${GITHUB_URL}/blob/main/CHANGELOG.md` },
          { label: "Contributing", href: `${GITHUB_URL}/blob/main/CONTRIBUTING.md` },
        ]}
        legalLinks={[
          { label: "AGPL-3.0 License", href: `${GITHUB_URL}/blob/main/LICENSE` },
          { label: "Security Policy", href: `${GITHUB_URL}/blob/main/SECURITY.md` },
        ]}
        copyright={{ text: "© 2026 Horolog Contributors." }}
      />
    </>
  )
}
