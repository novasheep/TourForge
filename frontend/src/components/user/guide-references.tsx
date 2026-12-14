import { createContext, useContext, useEffect, useState, type ReactNode } from "react"
import { useQuery } from "@tanstack/react-query"
import { marked } from "marked"
import { ExternalLink, Images, Maximize2, Minimize2, Navigation, Plus, Minus } from "lucide-react"
import { toast } from "sonner"
import { api } from "@/lib/api"
import { MarkdownMessage } from "@/components/user/markdown"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet"
import { AmapView, type AmapViewHandle } from "@/components/user/amap-view"
import { useRef } from "react"

interface PlaceReference {
  key: string; kind: string; id: number; name: string; region: string; village_name: string
  description: string; images: string[]; url: string; source: string; source_url?: string
  longitude?: number; latitude?: number; address?: string; open_time?: string; resource_type?: string
  merchants?: {id: number; name: string; description: string; contact_phone: string; has_operator: boolean; identity_verified: boolean}[]
}
const ReferenceContext = createContext<((ref: PlaceReference) => void) | null>(null)

export function GuideReferenceProvider({ children }: { children: ReactNode }) {
  const [selected, setSelected] = useState<PlaceReference | null>(null)
  const [expanded, setExpanded] = useState(false)
  const [desktop, setDesktop] = useState(() => window.matchMedia("(min-width: 1280px)").matches)
  useEffect(() => {
    const media = window.matchMedia("(min-width: 1280px)")
    const update = () => setDesktop(media.matches)
    media.addEventListener("change", update)
    return () => media.removeEventListener("change", update)
  }, [])
  async function open(ref: PlaceReference) {
    setExpanded(false)
    if (ref.kind === "map") { setSelected(ref); return }
    try {
      // A post may have been withdrawn after thumbnails were loaded.
      const { data } = await api.post<{ references: PlaceReference[] }>("/agent/place-references", { text: `${ref.name}\n${ref.region}\n${ref.village_name}` })
      const current = data.references.find((r) => r.key === ref.key)
      if (!current) { toast.error("该参考资料已更新或不再公开，请刷新攻略后查看。"); return }
      setSelected({ ...current, source_url: ref.source_url || current.source_url })
    } catch { toast.error("暂时无法读取参考详情，请稍后重试。") }
  }
  return <ReferenceContext.Provider value={open}>
    <div className="min-w-0 transition-[padding]" style={{ paddingRight: selected && desktop ? (expanded ? Math.min(window.innerWidth * 0.65, 900) : 480) : 0 }}>{children}</div>
    <Sheet open={!!selected} onOpenChange={(open) => { if (!open) setSelected(null) }} modal={!desktop}>
      <SheetContent style={{ maxWidth: expanded && desktop ? "min(65vw, 900px)" : desktop ? 480 : "100%" }} className="w-full [&>button:last-child]:fixed [&>button:last-child]:top-4 [&>button:last-child]:right-4 [&>button:last-child]:z-10 [&>button:last-child]:bg-background [&>button:last-child]:p-2">
        <SheetHeader className="pr-5"><SheetTitle>{selected?.name || "参考详情"}</SheetTitle><SheetDescription>{selected?.region} · {selected?.source}</SheetDescription></SheetHeader>
        {selected && <>
          <PlaceMap key={selected.key} reference={selected} expanded={expanded} onExpand={() => setExpanded((value) => !value)} />
          {selected.address && <p className="text-sm text-muted-foreground">地址：{selected.address}</p>}
          {selected.open_time && <p className="text-sm text-muted-foreground">公开营业时段：{selected.open_time}（出行前请确认）</p>}
          {selected.merchants?.map((merchant) => <section key={merchant.id} className="rounded-xl border p-4 text-sm">
            <h3 className="font-semibold">关联商户 · {merchant.name}</h3>
            <p className="mt-2 text-muted-foreground">{merchant.has_operator ? "已关联平台经营账号，经营关系待核验" : "公开资料收录，尚未核验入驻关系"}</p>
            <p className="mt-2 whitespace-pre-line leading-6">{merchant.description}</p>
            {merchant.contact_phone && <a className="mt-2 inline-block underline" href={`tel:${merchant.contact_phone}`}>商户公开电话：{merchant.contact_phone}</a>}
          </section>)}
          {!!selected.images.length && <div className="grid grid-cols-2 gap-2">{selected.images.map((image, i) => <ReferenceImage key={image} src={image} alt={`${selected.name}参考图片${i + 1}`} large />)}</div>}
          <MarkdownMessage content={selected.description || "该条目暂未收录详细介绍，可打开原详情查看。"} />
          <Button variant="outline" asChild><a href={selected.url} target="_blank" rel="noopener noreferrer"><ExternalLink className="size-4" />{selected.kind === "map" ? "查看检索来源" : "打开完整详情"}</a></Button>
          {selected.source_url && <Button variant="outline" asChild><a href={selected.source_url} target="_blank" rel="noopener noreferrer"><ExternalLink className="size-4" />查看检索来源</a></Button>}
        </>}
      </SheetContent>
    </Sheet>
  </ReferenceContext.Provider>
}

function PlaceMap({ reference, expanded, onExpand }: { reference: PlaceReference; expanded: boolean; onExpand: () => void }) {
  const map = useRef<AmapViewHandle>(null)
  const { data: point, isPending } = useQuery({
    queryKey: ["guide-place-map", reference.key, reference.region],
    queryFn: async () => {
      if (reference.longitude && reference.latitude) return { longitude: reference.longitude, latitude: reference.latitude }
      if (reference.kind === "village") {
        const { data } = await api.get(`/villages/${reference.id}`)
        if (Number(data.center_lng) && Number(data.center_lat)) return { longitude: Number(data.center_lng), latitude: Number(data.center_lat) }
      }
      const { data } = await api.get("/map/place-search", { params: { keyword: reference.name, city: reference.region.split(" · ")[1] || "", limit: 10 } })
      const poiId = reference.url.match(/amap\.com\/place\/([^/?#]+)/)?.[1]
      const matches = (data as {name: string; poi_id?: string; longitude: number; latitude: number}[]).filter((p) => poiId ? p.poi_id === poiId : p.name === reference.name)
      if (matches.length === 1 && Number(matches[0].longitude) && Number(matches[0].latitude)) return matches[0]
      return null
    }, retry: false,
  })
  const stops = point ? [{ id: 1, place_name: reference.name, longitude: point.longitude, latitude: point.latitude }] : []
  return <div className={`relative shrink-0 overflow-hidden rounded-xl border bg-muted ${expanded ? "h-[72svh]" : "h-[380px] sm:h-[440px]"}`}>
    {point ? <AmapView ref={map} stops={stops} showLabels connectStops={false} className="h-full w-full" /> : <div className="flex h-full items-center justify-center px-6 text-center text-sm text-muted-foreground">{isPending ? "正在核对地点位置…" : "暂未核实该地点坐标，可打开原检索来源查看。"}</div>}
    {point && <>
      <AmapViewControls map={map} />
      <button type="button" aria-label={expanded ? "缩小地图" : "放大地图"} title={expanded ? "缩小地图" : "放大地图"} onClick={onExpand} className="absolute right-3 top-3 rounded-xl border bg-background p-3 shadow-sm">{expanded ? <Minimize2 className="size-5" /> : <Maximize2 className="size-5" />}</button>
      <a href={`https://uri.amap.com/marker?position=${point.longitude},${point.latitude}&name=${encodeURIComponent(reference.name)}&coordinate=gaode&callnative=0`} target="_blank" rel="noopener noreferrer" aria-label="在高德中打开" title="在高德中打开" className="absolute bottom-4 right-3 rounded-xl border bg-background p-3 shadow-sm"><Navigation className="size-5" /></a>
    </>}
  </div>
}

function AmapViewControls({ map }: { map: React.RefObject<AmapViewHandle | null> }) {
  return <div className="absolute right-3 top-20 flex flex-col overflow-hidden rounded-xl border bg-background shadow-sm">
    <button type="button" aria-label="放大一级" className="border-b p-3" onClick={() => map.current?.zoomIn()}><Plus className="size-4" /></button>
    <button type="button" aria-label="缩小一级" className="p-3" onClick={() => map.current?.zoomOut()}><Minus className="size-4" /></button>
  </div>
}

function ReferenceImage({ src, alt, large = false }: { src: string; alt: string; large?: boolean }) {
  const [failed, setFailed] = useState(false)
  if (failed) return null
  return <img src={src} alt={alt} loading="lazy" onError={() => setFailed(true)} className={large ? "aspect-[4/3] w-full rounded-xl object-cover" : "size-24 rounded-xl object-cover sm:size-28"} />
}

function safeSource(value: string) {
  try { const url = new URL(value); return ["http:", "https:"].includes(url.protocol) ? url.href : "" } catch { return "" }
}

function splitGuide(content: string) {
    const match = /(?:^|\n)#{1,6}\s*参考来源[^\n]*\n/.exec(content)
    if (!match) return { body: content, sourceFooter: "", cloud: "" }
    const rest = content.slice(match.index)
    const cloudAt = rest.search(/\n#{1,6}\s*目的地云游/)
    return { body: content.slice(0, match.index), sourceFooter: cloudAt < 0 ? rest : rest.slice(0, cloudAt), cloud: cloudAt < 0 ? "" : rest.slice(cloudAt) }
}

export function ReferencedGuide({ content, pending = false }: { content: string; pending?: boolean }) {
  const open = useContext(ReferenceContext)
  const { body, sourceFooter, cloud } = splitGuide(content)
  const { data } = useQuery({
    queryKey: ["guide-place-references", body],
    queryFn: async () => (await api.post<{ references: PlaceReference[] }>("/agent/place-references", { text: body.slice(0, 60000) })).data,
    enabled: !pending && body.length > 20,
    retry: false,
  })
  const references = data?.references || []
  const sourceLinks = (() => {
    const links = new Map<string, string>()
    for (const match of sourceFooter.matchAll(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g)) {
      const name = match[1].split(/\s*[·｜|]\s*/)[0].trim()
      const url = safeSource(match[2])
      if (url && name.length >= 2 && !links.has(name)) links.set(name, url)
    }
    return links
  })()
  const decorateHtml = (safe: string) => {
    const doc = new DOMParser().parseFromString(safe, "text/html")
    const names = [...new Set([...sourceLinks.keys(), ...references.map((r) => r.name)])].sort((a, b) => b.length - a.length)
    for (const element of doc.querySelectorAll("h1,h2,h3,h4,strong,p")) {
      if (element.tagName === "P" && !/^\s*\d{1,2}[:：]\d{2}|早餐|午餐|晚餐|住宿|入住/.test(element.textContent || "")) continue
      const walker = doc.createTreeWalker(element, NodeFilter.SHOW_TEXT)
      const nodes: Text[] = []
      while (walker.nextNode()) { if (!walker.currentNode.parentElement?.closest("a,code")) nodes.push(walker.currentNode as Text) }
      for (const node of nodes) {
        const text = node.textContent || ""
        const matches = names.flatMap((name) => { const at = text.indexOf(name); return at < 0 ? [] : [{ name, at }] }).sort((a, b) => a.at - b.at || b.name.length - a.name.length)
        if (!matches.length) continue
        const fragment = doc.createDocumentFragment()
        let end = 0
        for (const match of matches) {
          if (match.at < end) continue
          const ref = references.find((r) => r.name === match.name)
          const url = sourceLinks.get(match.name) || ref?.url
          if (!url) continue
          fragment.append(doc.createTextNode(text.slice(end, match.at)))
          const anchor = doc.createElement("a")
          anchor.textContent = match.name
          anchor.href = url
          anchor.style.textDecoration = "underline"
          anchor.dataset.guidePlace = match.name
          anchor.title = "查看地点地图"
          fragment.append(anchor)
          end = match.at + match.name.length
        }
        if (end) { fragment.append(doc.createTextNode(text.slice(end))); node.replaceWith(fragment) }
      }
    }
    return doc.body.innerHTML
  }
  if (pending) return <MarkdownMessage content={content} />
  const tokens = marked.lexer(body)
  return <div onClick={(event) => {
    const anchor = (event.target as HTMLElement).closest("a[data-guide-place]") as HTMLAnchorElement | null
    if (!anchor) return
    const name = anchor.dataset.guidePlace || ""
    const ref = references.find((r) => r.name === name)
    event.preventDefault()
    open?.(ref ? { ...ref, source_url: sourceLinks.get(name) } : { key: `map:${name}`, kind: "map", id: 0, name, region: "", village_name: "", description: "", images: [], url: sourceLinks.get(name) || anchor.href, source: "地点检索" })
  }}>
    {tokens.map((token, index) => {
      const firstLine = token.raw.trim().split("\n")[0]
      const dayHeading = /^(?:#{1,6}\s*)?(?:\*\*)?\s*(?:Day\s*\d|第\s*[一二三四五六七八九十\d]+\s*天)/i.test(firstLine)
      const title = !dayHeading && (token.type === "heading" || /^(?:\*\*)?(?:\d{1,2}[:：]\d{2}|早餐|午餐|晚餐|住宿|入住)/.test(firstLine))
      const named = title ? references.filter((r) => firstLine.includes(r.name)) : []
      const namedSources = [...sourceLinks.keys()].filter((name) => firstLine.includes(name))
      const matched = named.filter((r) => (r.images.length || r.merchants?.length) && !named.some((other) => other.name !== r.name && other.name.includes(r.name)) && !namedSources.some((other) => other !== r.name && other.includes(r.name)))
      const images = matched.flatMap((ref) => ref.images.slice(0, 3).map((src) => ({ ref, src }))).filter((row, i, rows) => rows.findIndex((r) => r.src === row.src) === i).slice(0, 6)
      return <div key={index}>
        <MarkdownMessage content={token.raw} decorateHtml={decorateHtml} />
        {!!matched.length && <div className="my-3 rounded-xl border bg-muted/20 p-3">
          <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground"><Images className="size-3.5" /><span>参考来源</span>{matched.slice(0, 3).map((ref) => <button key={ref.key} type="button" className="underline underline-offset-2" onClick={() => open?.(ref)}>{ref.source} · {ref.name}</button>)}</div>
          <div className="flex gap-2 overflow-x-auto pb-1">{images.map(({ ref, src }) => <button key={src} type="button" className="shrink-0 rounded-xl focus-visible:outline-2" aria-label={`查看${ref.name}参考详情`} onClick={() => open?.(ref)}><ReferenceImage src={src} alt={ref.name} /></button>)}</div>
          {matched.filter((ref) => ref.merchants?.length).map((ref) => <button key={`merchant:${ref.key}`} type="button" onClick={() => open?.(ref)} className="mt-2 block text-left text-sm underline underline-offset-4">{["food", "cafe"].includes(ref.resource_type || "") ? "餐饮" : "住宿"} · {ref.name} · 查看商户资料</button>)}
        </div>}
      </div>
    })}
    {sourceFooter && <details className="my-3 rounded-lg border px-3 py-2"><summary className="cursor-pointer text-sm text-muted-foreground">查看全部检索来源</summary><MarkdownMessage content={sourceFooter} /></details>}
    {cloud && <MarkdownMessage content={cloud} />}
  </div>
}
