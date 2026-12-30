"use client";

import { MotionConfig } from "framer-motion";
import { Monitor, Moon, Sun } from "lucide-react";
import { createContext, useContext, useEffect, useId, useState } from "react";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup,
  DropdownMenuRadioItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

const choices = [
  { value: "light", label: "Light", Icon: Sun },
  { value: "dark", label: "Dark", Icon: Moon },
  { value: "system", label: "System", Icon: Monitor },
] as const;
type Theme = (typeof choices)[number]["value"];
const ThemeContext = createContext<{ theme: Theme; choose: (theme: Theme) => void } | null>(null);

function preference(value?: string | null): Theme {
  return value === "dark" || value === "light" ? value : "system";
}

function apply(theme: Theme) {
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.classList.toggle("dark", theme === "dark" ||
    (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches));
}

export function AppearanceProvider({ children }: { children: React.ReactNode }) {
  // Use the same server and client markup, then pick up the pre-paint script's choice.
  const [theme, setTheme] = useState<Theme>("system");
  useEffect(() => {
    const scheme = window.matchMedia("(prefers-color-scheme: dark)");
    const root = document.documentElement;
    setTheme(preference(root.dataset.theme));
    function onSystemChange() {
      if (preference(root.dataset.theme) === "system") apply("system");
    }
    function onStorage(event: StorageEvent) {
      if (event.key !== "horolog.theme" && event.key !== null) return;
      const next = preference(event.newValue);
      setTheme(next);
      apply(next);
    }
    scheme.addEventListener("change", onSystemChange);
    window.addEventListener("storage", onStorage);
    return () => {
      scheme.removeEventListener("change", onSystemChange);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  function choose(next: Theme) {
    apply(next);
    setTheme(next);
    try {
      localStorage.setItem("horolog.theme", next);
    } catch {
      // Storage can be disabled. Keep the selection for this session.
    }
  }

  return (
    <MotionConfig reducedMotion="user">
      <ThemeContext.Provider value={{ theme, choose }}>{children}</ThemeContext.Provider>
    </MotionConfig>
  );
}

export function useTheme(): Theme {
  return useContext(ThemeContext)?.theme ?? "system";
}

export function ThemeSwitch({ compact, className }: { compact?: boolean; className?: string }) {
  const name = useId();
  const { theme, choose } = useContext(ThemeContext)!;
  const selected = choices.findIndex((choice) => choice.value === theme);
  if (compact) {
    const { Icon, label } = choices[selected]!;
    return (
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={`Theme: ${label}`}
          className={cn("grid size-11 place-items-center rounded-control text-fg-muted hover:bg-sunk hover:text-fg", className)}
        >
          <Icon aria-hidden size={20} />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-36">
          <DropdownMenuRadioGroup aria-label="Theme" value={theme} onValueChange={(value) => choose(preference(value))}>
            {choices.map(({ value, label, Icon }) => (
              <DropdownMenuRadioItem key={value} value={value} className="min-h-11 gap-2">
                <Icon aria-hidden size={16} /> {label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  return (
    <div
      role="radiogroup"
      aria-label="Theme"
      className={cn("w-full rounded-control border border-line bg-sunk p-control", className)}
    >
      <div className="relative grid grid-cols-3">
        <span
          aria-hidden
          className="absolute inset-y-0 left-0 w-1/3 rounded-control-inner bg-surface shadow-sm transition-transform duration-200 ease-spring dark:bg-ai-soft dark:ring-1 dark:ring-accent/40 contrast-more:outline forced-colors:outline"
          style={{ transform: `translateX(${selected * 100}%)` }}
        />
        {choices.map(({ value, label, Icon }) => (
          <label key={value} title={`${label} theme`} className="relative cursor-pointer">
            <input
              type="radio" name={name} value={value} aria-label={label}
              className="peer absolute inset-0 size-full cursor-pointer opacity-0" checked={theme === value} onChange={() => choose(value)}
            />
            <span className="grid h-8 place-items-center rounded-control-inner text-fg-muted transition-colors hover:text-fg peer-checked:text-accent peer-focus-visible:outline-2 peer-focus-visible:outline-ring pointer-coarse:h-11">
              <Icon aria-hidden size={16} />
            </span>
          </label>
        ))}
      </div>
    </div>
  );
}
