import { Check, Palette } from "lucide-react"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { useTheme, type ThemeName } from "@/lib/theme"
import { cn } from "@/lib/utils"

const OPTIONS: { key: ThemeName; label: string; swatch: string }[] = [
  { key: "nature", label: "自然", swatch: "linear-gradient(135deg,#faf9f5 46%,#2e6b52 47%)" },
  { key: "light", label: "白", swatch: "#ffffff" },
  { key: "dark", label: "黑", swatch: "#1b1b1b" },
]

/** 门户顶栏的主题入口：低调的图标按钮，点开才显示三档选项。 */
export function ThemeSwitcher({ className, light = false }: { className?: string; light?: boolean }) {
  const { theme, setTheme } = useTheme()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="外观主题"
          className={cn(
            "portal-ring grid size-9 place-items-center rounded-full transition-colors",
            light ? "text-white hover:bg-white/15" : "text-portal-warmgray hover:bg-portal-forest/8 hover:text-portal-ink",
            className,
          )}
        >
          <Palette className="size-4.5" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-36">
        {OPTIONS.map((opt) => (
          <DropdownMenuItem key={opt.key} onClick={() => setTheme(opt.key)} className="gap-2.5">
            <span className="size-3.5 rounded-full border border-black/10" style={{ background: opt.swatch }} />
            <span className="flex-1">{opt.label}</span>
            {theme === opt.key && <Check className="size-3.5 text-portal-forest" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
