import Link from "next/link"
import { BrandMark } from "@/app/components/BrandMark"
import { ThemeSwitch } from "@/app/components/ThemeSwitch"
import { Button } from "./button"

export function Navbar({ signInHref }: { signInHref?: string }) {
  return (
    <header className="relative z-10">
      <nav aria-label="Overview" className="mx-auto flex h-[72px] max-w-7xl items-center justify-between px-5 sm:h-20 sm:px-9">
        <Link href="/" className="flex items-center gap-2.5 text-2xl font-bold tracking-[-.045em]">
          <BrandMark />Horolog
        </Link>
        <div className="hidden items-center gap-8 text-base font-medium text-fg-muted md:flex [&_a:hover]:text-accent">
          <a href="#manifesto">How it works</a>
          <a href="#agents">Features</a>
          <a href="#setup">Self-hosting</a>
          <a href="#faq">FAQ</a>
        </div>
        <div className="flex items-center gap-2 sm:gap-4">
          <ThemeSwitch compact />
          {signInHref && <Button asChild variant="outline"><Link href={signInHref}>Sign in</Link></Button>}
        </div>
      </nav>
    </header>
  )
}
