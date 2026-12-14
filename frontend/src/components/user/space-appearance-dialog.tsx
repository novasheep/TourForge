import { useEffect, useRef, useState } from "react"
import { Check, ChevronDown, Palette } from "lucide-react"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { useSpaceTheme, type SpaceTheme, DEFAULT_ACCENT, DEFAULT_BUBBLE } from "@/lib/space-theme"
import { cn } from "@/lib/utils"

const THEMES: { key: SpaceTheme; label: string; swatch: string }[] = [
  { key: "light", label: "白", swatch: "#ffffff" },
  { key: "nature", label: "自然", swatch: "linear-gradient(135deg,#faf9f5 46%,#2e6b52 47%)" },
  { key: "dark", label: "黑", swatch: "#1b1b1b" },
]
const ACCENT_PRESETS = ["#2e6b52", "#2563eb", "#b45309", "#7c3aed", "#db2777", "#1f2320"]
const BUBBLE_PRESETS = ["#e8f3fe", "#eef4ec", "#f3f4f6", "#fdf1e7", "#eef2ff", "#ffffff"]

/** 图2 式：唤起式颜色选择器（预设色 + 任意色 + 原生取色器）。 */
function ColorPicker({
  value,
  presets,
  onChange,
}: {
  value: string
  presets: string[]
  onChange: (c: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState(value)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => setDraft(value), [value])
  useEffect(() => {
    if (!open) return
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener("mousedown", onDoc)
    return () => document.removeEventListener("mousedown", onDoc)
  }, [open])

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-sm transition-colors hover:bg-muted"
      >
        <span className="size-5 rounded-full border border-black/10 shadow-inner" style={{ background: value }} />
        <span className="font-mono text-xs uppercase">{value}</span>
        <ChevronDown className="text-muted-foreground size-4" />
      </button>
      {open && (
        <div className="bg-card absolute right-0 z-50 mt-2 w-52 rounded-xl border p-3 shadow-xl">
          <div className="grid grid-cols-6 gap-2">
            {presets.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => {
                  onChange(c)
                  setOpen(false)
                }}
                className="grid size-6 place-items-center rounded-full border border-black/10"
                style={{ background: c }}
                aria-label={c}
              >
                {value.toLowerCase() === c.toLowerCase() && <Check className="size-3.5 text-white mix-blend-difference" />}
              </button>
            ))}
          </div>
          <div className="mt-3 flex items-center gap-2">
            <input
              type="color"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              className="size-8 cursor-pointer rounded border-0 bg-transparent p-0"
              aria-label="自定义颜色"
            />
            <Input
              className="h-8 flex-1 font-mono text-xs uppercase"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && onChange(draft)}
              placeholder="#000000"
            />
          </div>
          <button
            type="button"
            onClick={() => {
              onChange(draft)
              setOpen(false)
            }}
            className="mt-2 w-full rounded-md bg-muted py-1.5 text-xs font-medium hover:bg-muted/70"
          >
            应用此颜色
          </button>
        </div>
      )}
    </div>
  )
}

/**
 * 个人空间外观配置弹窗（DIY）：页面主题 + 强调色（任意色）+ 用户气泡色。
 * 从用户下拉菜单的「外观主题」打开。
 */
export function SpaceAppearanceDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const { theme, accent, bubble, setTheme, setAccent, setBubble } = useSpaceTheme()

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Palette className="size-4" /> 外观主题
          </DialogTitle>
        </DialogHeader>

        <div
          className="grid gap-6"
          style={{ ["--space-accent" as any]: accent, ["--space-bubble" as any]: bubble } as React.CSSProperties}
        >
          {/* 视觉风格 / 页面主题 */}
          <section>
            <p className="text-muted-foreground mb-3 text-xs font-medium">视觉风格</p>
            <div className="grid grid-cols-3 gap-3">
              {THEMES.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setTheme(t.key)}
                  aria-pressed={theme === t.key}
                  className={cn(
                    "flex flex-col items-center gap-2 rounded-xl border p-4 transition-colors",
                    theme === t.key ? "space-chip-active" : "hover:bg-muted",
                  )}
                >
                  <span className="relative grid size-9 place-items-center rounded-full border border-black/10 shadow-sm" style={{ background: t.swatch }}>
                    {theme === t.key && <Check className="size-4 text-white mix-blend-difference" />}
                  </span>
                  <span className="text-sm font-medium">{t.label}</span>
                </button>
              ))}
            </div>
          </section>

          {/* 配色 */}
          <section className="rounded-xl border">
            <div className="flex items-center justify-between border-b px-4 py-3">
              <span className="text-sm">强调色（按钮 / 高亮）</span>
              <ColorPicker value={accent} presets={ACCENT_PRESETS} onChange={setAccent} />
            </div>
            <div className="flex items-center justify-between px-4 py-3">
              <span className="text-sm">我的消息气泡</span>
              <ColorPicker value={bubble} presets={BUBBLE_PRESETS} onChange={setBubble} />
            </div>
          </section>

          {/* 预览 */}
          <section className="rounded-xl border p-4">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-muted-foreground text-xs font-medium">预览</span>
              <button
                type="button"
                onClick={() => {
                  setAccent(DEFAULT_ACCENT)
                  setBubble(DEFAULT_BUBBLE)
                }}
                className="text-muted-foreground hover:text-foreground text-xs"
              >
                重置为默认
              </button>
            </div>
            <div className="grid gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="space-btn rounded-full px-4 py-1.5 text-sm">主要操作</span>
                <span className="space-soft space-text rounded-full px-3 py-1.5 text-sm">次要标签</span>
              </div>
              <div className="flex justify-end">
                <span className="space-bubble max-w-[70%] rounded-2xl rounded-tr-sm px-4 py-2 text-sm">这是你输入的内容预览</span>
              </div>
            </div>
          </section>
        </div>
      </DialogContent>
    </Dialog>
  )
}
