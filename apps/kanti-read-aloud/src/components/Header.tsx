import { Moon, Sun } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { Theme } from "@/hooks/useTheme"

export function Header({ theme, onToggleTheme }: { theme: Theme; onToggleTheme: () => void }) {
  return (
    <header className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h1 className="flex items-center gap-2 text-xl font-semibold tracking-tight sm:text-2xl">
          <span aria-hidden className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary text-sm text-primary-foreground">
            ▶
          </span>
          Fleet Read-Aloud
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Offline neural voice, 254 KB, runs in your browser
        </p>
      </div>
      <Button
        variant="outline"
        size="icon"
        aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
        onClick={onToggleTheme}
      >
        {theme === "dark" ? <Sun /> : <Moon />}
      </Button>
    </header>
  )
}
