import { useRef, useState } from "react"
import { ImagePlus, Loader2, Trash2, Upload } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { cn } from "@/lib/utils"

interface ImageUploaderProps {
  value?: string
  onChange: (url: string) => void
  /** 预览容器样式，默认 16:9 封面 */
  className?: string
  /** 圆形容器（头像） */
  rounded?: boolean
  placeholder?: string
}

/**
 * 图片上传：上传到后端 `/api/uploads`（MinIO 优先，本地目录回退），返回可访问 URL。
 * 遵循 shadcn 风格，可用于封面、头像、相册等场景。
 */
export function ImageUploader({ value, onChange, className, rounded, placeholder = "点击上传图片" }: ImageUploaderProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  const [dragOver, setDragOver] = useState(false)

  async function upload(file: File) {
    if (!file.type.startsWith("image/")) {
      toast.error("请选择图片文件")
      return
    }
    if (file.size > 8 * 1024 * 1024) {
      toast.error("图片不能超过 8MB")
      return
    }
    setUploading(true)
    try {
      const form = new FormData()
      form.append("file", file)
      const { data } = await api.post("/uploads", form, { headers: { "Content-Type": "multipart/form-data" } })
      onChange(data.url)
      toast.success("图片已上传")
    } catch (e: any) {
      toast.error(e?.response?.data?.detail || "上传失败")
    } finally {
      setUploading(false)
    }
  }

  return (
    <div className="grid gap-2">
      <div
        role="button"
        tabIndex={0}
        onClick={() => !uploading && inputRef.current?.click()}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault()
          setDragOver(true)
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragOver(false)
          const file = e.dataTransfer.files?.[0]
          if (file) upload(file)
        }}
        className={cn(
          "bg-muted/40 hover:border-primary/50 relative flex cursor-pointer items-center justify-center overflow-hidden border border-dashed transition-colors",
          rounded ? "size-24 rounded-full" : "aspect-[16/9] w-full rounded-lg",
          dragOver && "border-primary bg-primary/5",
          className,
        )}
      >
        {value ? (
          <img src={value} alt="预览" className="h-full w-full object-cover" />
        ) : (
          <div className="text-muted-foreground flex flex-col items-center gap-1 p-4 text-center text-xs">
            {uploading ? <Loader2 className="size-5 animate-spin" /> : <ImagePlus className="size-5" />}
            <span>{uploading ? "上传中…" : placeholder}</span>
          </div>
        )}
        {uploading && value && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/40">
            <Loader2 className="text-white size-5 animate-spin" />
          </div>
        )}
      </div>

      <div className="flex items-center gap-2">
        <Button type="button" variant="outline" size="sm" disabled={uploading} onClick={() => inputRef.current?.click()}>
          <Upload /> {value ? "更换图片" : "上传图片"}
        </Button>
        {value && (
          <Button type="button" variant="ghost" size="sm" className="text-destructive" onClick={() => onChange("")}>
            <Trash2 /> 移除
          </Button>
        )}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) upload(file)
          e.target.value = ""
        }}
      />
    </div>
  )
}
