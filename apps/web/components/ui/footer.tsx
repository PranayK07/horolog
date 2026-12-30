import Link from "next/link"

type Resource = { href: string; label: string }

interface FooterProps {
  logo: React.ReactNode
  brandName: string
  mainLinks: Resource[]
  legalLinks: Resource[]
  copyright: { text: string }
}

export function Footer({ logo, brandName, mainLinks, legalLinks, copyright }: FooterProps) {
  return (
    <footer className="border-t border-line">
      <div className="mx-auto flex max-w-6xl flex-wrap justify-between gap-7 px-6 py-10">
        <div>
          <Link href="/" className="inline-flex items-center gap-2.5 text-2xl font-bold tracking-[-.045em]">
            {logo}{brandName}
          </Link>
          <p className="mt-3 text-sm text-fg-muted">{copyright.text}</p>
        </div>
        <nav aria-label="Project links" className="grid gap-3">
          {[mainLinks, legalLinks].map((links, index) => (
            <ul key={index} className="flex flex-wrap items-center gap-x-5 gap-y-2 text-body text-fg-muted md:justify-end">
              {links.map(({ href, label }) => (
                <li key={href}><a className="font-medium underline-offset-4 hover:text-accent hover:underline" href={href}>{label}</a></li>
              ))}
            </ul>
          ))}
        </nav>
      </div>
    </footer>
  )
}
