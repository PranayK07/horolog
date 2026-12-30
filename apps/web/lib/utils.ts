import { clsx, type ClassValue } from "clsx"
import { extendTailwindMerge } from "tailwind-merge"

// Match the custom scales in app/globals.css. Otherwise text-page can
// replace text-fg as though both were colors, and inset radii can stack.
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: ["page", "section", "body", "caption"],
      radius: ["panel", "panel-inner", "card", "card-inner", "control", "control-inner", "block"],
      spacing: ["panel", "card", "control", "related", "group"],
      ease: ["feedback", "spring"],
      shadow: ["pop"],
    },
  },
})

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
