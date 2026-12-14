import { useRef, useState } from "react"
import { Camera, Loader2 } from "lucide-react"
import { toast } from "sonner"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { api } from "@/lib/api"

/**
 * 个人中心头像：点击上传（MinIO / 本地回退），hover 时显示白色相机图标 + 背景模糊。
 * 上传后的头像会写入 user_accounts.avatar_url，与管理端同一字段。
 */
export function AvatarUploader({ value, name, onChange }: { value: string; name: string; onChange: (url: string) => void }) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  const fallback = (name || "访").slice(0, 1)

  async function onFile(file: File) {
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
      toast.success("头像已更新")
    } catch (e: any) {
      toast.error(e?.response?.data?.detail || "上传失败")
    } finally {
      setUploading(false)
    }
  }

  return (
    <div className="group relative size-24 shrink-0">
      <Avatar className="size-24">
        {value && <AvatarImage src={value} alt={name} />}
        <AvatarFallback className="text-3xl">{(fallback || "访").toUpperCase()}</AvatarFallback>
      </Avatar>
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        className="absolute inset-0 grid place-items-center rounded-full bg-black/25 opacity-0 backdrop-blur-[2px] transition-opacity group-hover:opacity-100"
        aria-label="更换头像"
      >
        {uploading ? <Loader2 className="size-6 animate-spin text-white" /> : <Camera className="size-6 text-white" />}
      </button>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) onFile(file)
          e.target.value = ""
        }}
      />
    </div>
  )
}
