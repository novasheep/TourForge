import { Globe } from "lucide-react"
import { useI18n } from "@/lib/i18n"
import { cn } from "@/lib/utils"

/** Compact horizontal segmented language switcher for user dropdown menus. */
export function LanguageMenuRow() {
  const { locale, setLocale } = useI18n()
  return (
    <div
      className="flex items-center justify-between gap-2 px-3 py-2 text-sm"
      onClick={(e) => e.stopPropagation()}
    >
      <span className="flex items-center gap-2 text-sm">
        <Globe className="size-4" />
        <span>{locale === "zh" ? "语言" : "Language"}</span>
      </span>
      <div className="bg-muted inline-flex items-center rounded-md p-0.5 text-xs">
        <button
          type="button"
          onClick={() => setLocale("zh")}
          className={cn(
            "rounded px-2 py-0.5 font-medium transition-colors",
            locale === "zh" ? "bg-background text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
          )}
        >
          中文
        </button>
        <button
          type="button"
          onClick={() => setLocale("en")}
          className={cn(
            "rounded px-2 py-0.5 font-medium transition-colors",
            locale === "en" ? "bg-background text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
          )}
        >
          EN
        </button>
      </div>
    </div>
  )
}
