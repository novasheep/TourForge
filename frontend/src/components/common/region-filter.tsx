import { MapPin } from "lucide-react"
import { CHINA_REGIONS } from "@/lib/china-regions"
import { cn } from "@/lib/utils"

export interface RegionSelection { province: string; city: string; district: string }
export const ALL_REGIONS: RegionSelection = { province: "", city: "", district: "" }
export function matchesRegion(row: { province?: string; city?: string; district?: string }, selection: RegionSelection) {
  return (!selection.province || row.province === selection.province)
    && (!selection.city || row.city === selection.city)
    && (!selection.district || row.district === selection.district)
}

export function RegionFilter({ value, onChange, rows }: {
  value: RegionSelection
  onChange: (next: RegionSelection) => void
  rows: { province?: string }[]
}) {
  const province = CHINA_REGIONS.find((p) => p.name === value.province)
  const cities = province?.cities || []
  const districts = province?.directDistricts.length ? province.directDistricts : cities.find((c) => c.name === value.city)?.districts || []
  const counts = new Map<string, number>()
  rows.forEach((row) => { if (row.province) counts.set(row.province, (counts.get(row.province) || 0) + 1) })
  const provinces = [...CHINA_REGIONS].sort((a, b) => a.name.localeCompare(b.name, "zh-CN"))
  return (
    <section aria-label="按地区筛选" className="rounded-2xl border bg-card/60 p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-muted-foreground text-sm">按地区（全国省 / 市 / 区县）</p>
        {value.province && <button type="button" onClick={() => onChange(ALL_REGIONS)} className="text-sm underline underline-offset-4">返回全国</button>}
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" aria-pressed={!value.province} onClick={() => onChange(ALL_REGIONS)} className={cn("rounded-full px-3 py-1.5 text-sm", !value.province ? "bg-[#2f6b4f] text-white" : "bg-muted text-muted-foreground")}>全国 <span className="opacity-70">{rows.length}</span></button>
        {provinces.map((p) => <button key={p.name} type="button" aria-pressed={value.province === p.name} onClick={() => onChange({ province: p.name, city: "", district: "" })} className={cn("inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2", value.province === p.name ? "bg-[#2f6b4f] text-white" : "bg-muted text-muted-foreground hover:bg-accent")}><MapPin className="size-3.5" />{p.name}{!!counts.get(p.name) && <span className="opacity-70">{counts.get(p.name)}</span>}</button>)}
      </div>
      {value.province && <div className="mt-4 flex flex-wrap items-center gap-3 border-t pt-4">
        <span className="text-sm font-medium">{value.province}</span>
        {cities.length > 0 && <select aria-label="城市筛选" className="bg-background max-w-full rounded-md border px-3 py-2 text-sm" value={value.city} onChange={(e) => onChange({ ...value, city: e.target.value, district: "" })}><option value="">全部城市</option>{cities.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}</select>}
        {districts.length > 0 && <select aria-label="区县筛选" className="bg-background max-w-full rounded-md border px-3 py-2 text-sm" value={value.district} onChange={(e) => onChange({ ...value, district: e.target.value })}><option value="">全部区县</option>{districts.map((d) => <option key={d} value={d}>{d}</option>)}</select>}
        <span className="text-muted-foreground text-xs">数字为当前收录的村落 / 景区数量，未收录地区可查看空结果。</span>
      </div>}
    </section>
  )
}
