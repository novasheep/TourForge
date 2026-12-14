import { Globe } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useI18n } from "@/lib/i18n"

export function LanguageToggle({ className = "" }: { className?: string }) {
  const { toggleLocale, t } = useI18n()
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      onClick={toggleLocale}
      title={t("lang.tooltip")}
      className={`h-8 gap-1.5 px-2.5 text-xs font-medium ${className}`}
    >
      <Globe className="size-3.5" />
      <span>{t("lang.switch")}</span>
    </Button>
  )
}
