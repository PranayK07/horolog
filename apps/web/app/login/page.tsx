"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { BrandMark } from "@/app/components/BrandMark";
import { ThemeSwitch } from "@/app/components/ThemeSwitch";
import { Button } from "@/components/ui/button";

export default function Login() {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  function enter() {
    setPending(true);
    router.push("/planner");
  }

  return (
    <main id="main" className="relative isolate flex min-h-screen items-center justify-center px-4 py-20 painting">
      <div className="pointer-events-none absolute inset-0 -z-10 bg-gradient-to-b from-[#151632]/70 via-[#151632]/20 to-[#151632]/70" />
      <div className="absolute right-5 top-5"><ThemeSwitch compact className="bg-surface" /></div>
      <div className="w-full max-w-[400px]">
        <Link href="/" className="mb-8 flex items-center justify-center gap-2.5 hover:opacity-80 transition-opacity text-white">
          <BrandMark />
          <span className="text-2xl font-bold tracking-[-0.045em]">Horolog</span>
        </Link>

        <div className="overflow-hidden rounded-panel border border-border bg-surface shadow-pop">
          <div className="px-7 pb-6 pt-7 text-center">
            <h1 className="text-[32px] font-semibold tracking-tight text-foreground">
              Welcome back
            </h1>
            <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">
              You signed in through your browser. This calendar is for one person.
            </p>
          </div>

          <div className="px-7 pb-7">
            <Button
              type="button"
              onClick={enter}
              loading={pending}
              className="group h-12 w-full text-base"
            >
              {pending ? "Opening…" : "Continue to planner"}
              {!pending && <ArrowRight aria-hidden className="transition-transform group-hover:translate-x-0.5" />}
            </Button>
            <p className="mt-6 text-center text-sm leading-relaxed text-fg-muted">
              On another device, use a private connection to your home server. Keep your owner password private.
            </p>
          </div>
        </div>

        <p className="mt-6 text-center text-sm font-medium text-white">
          <Link href="/" className="underline underline-offset-4 hover:text-white/90">
            Back to overview
          </Link>
        </p>
      </div>
    </main>
  );
}
