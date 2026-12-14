import { Minus, Plus } from "lucide-react"
import { Button } from "@/components/ui/button"

export function MapZoomControls({ onZoomIn, onZoomOut }: { onZoomIn: () => void; onZoomOut: () => void }) {
  return <div className="absolute top-3 right-3 z-10 flex flex-col overflow-hidden rounded-lg border bg-background shadow-sm" aria-label="地图缩放">
    <Button type="button" variant="ghost" size="icon" className="rounded-none" aria-label="放大地图" onClick={onZoomIn}><Plus /></Button>
    <Button type="button" variant="ghost" size="icon" className="rounded-none border-t" aria-label="缩小地图" onClick={onZoomOut}><Minus /></Button>
  </div>
}
