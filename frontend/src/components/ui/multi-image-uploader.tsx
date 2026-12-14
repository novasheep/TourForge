import { useRef, useState } from "react"
import { ImagePlus, Loader2, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { api } from "@/lib/api"

interface MultiImageUploaderProps {
  value: string[]
  onChange: (urls: string[]) => void
  /** 最多张数 */
  max?: number
  label?: string
}

/** 多图上传：上传到后端 /uploads（MinIO），用于村落图库轮播。支持增删与预览。 */
export function MultiImageUploader({ value, onChange, max = 10, label = "图库图片（轮播）" }: MultiImageUploaderProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  const list = value || []

  async function handleFiles(files: FileList | null) {
    if (!files?.length) return
    setUploading(true)
    const next = [...list]
    try {
      for (const file of Array.from(files)) {
        if (!file.type.startsWith("image/")) {
          toast.error(`${file.name} 不是图片`)
          continue
        }
        const form = new FormData()
        form.append("file", file)
        const { data } = await api.post<{ url: string }>("/uploads", form, { headers: { "Content-Type": "multipart/form-data" } })
        next.push(data.url)
      }
      onChange(next.slice(0, max))
    } catch (e: any) {
      toast.error(e?.response?.data?.detail || "上传失败")
    } finally {
      setUploading(false)
    }
  }

  return (
    <div className="grid gap-2">
      <span className="text-sm font-medium">{label}（{list.length}/{max}）</span>
      <div className="flex flex-wrap gap-2">
        {list.map((url, i) => (
          <div key={`${url}-${i}`} className="group relative size-20 overflow-hidden rounded-lg border">
            <img src={url} alt="" className="size-full object-cover" />
            <button
              type="button"
              aria-label="删除"
              onClick={() => onChange(list.filter((_, idx) => idx !== i))}
              className="absolute top-1 right-1 grid size-6 place-items-center rounded-full bg-black/55 text-white opacity-0 transition-opacity group-hover:opacity-100"
            >
              <Trash2 className="size-3.5" />
            </button>
          </div>
        ))}
        {list.length < max && (
          <button
            type="button"
            disabled={uploading}
            onClick={() => inputRef.current?.click()}
            className="text-muted-foreground hover:border-primary grid size-20 place-items-center rounded-lg border border-dashed disabled:opacity-60"
          >
            {uploading ? <Loader2 className="size-5 animate-spin" /> : <ImagePlus className="size-5" />}
          </button>
        )}
      </div>
      <input ref={inputRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => { handleFiles(e.target.files); e.target.value = "" }} />
    </div>
  )
}
