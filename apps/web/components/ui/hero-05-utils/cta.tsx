import Link from "next/link"
import { ArrowRight, ArrowUpRight } from "lucide-react"
import { Button } from "@/components/ui/button"

export interface Action {
  text: string
  link: string
}

export function Cta({ action }: { action: Action }) {
  const Icon = action.link.startsWith("https://") ? ArrowUpRight : ArrowRight
  return (
    <Button asChild size="lg" className="group px-6 text-base">
      <Link href={action.link}>
        {action.text}
        <Icon aria-hidden className="size-[18px] motion-safe:transition-transform group-hover:translate-x-0.5" />
      </Link>
    </Button>
  )
}
