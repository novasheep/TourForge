import { useMemo, useRef, useState } from "react"
import { MdEditor, type ExposeParam, type ToolbarNames } from "md-editor-rt"
import "md-editor-rt/lib/style.css"
import { Eye, ImagePlus, Loader2, X } from "lucide-react"
import { toast } from "sonner"
import { api } from "@/lib/api"

export interface MarkdownAsset {
  id: number
  url: string
  filename: string
  size_bytes?: number
}

/** 内嵌到编辑器工具栏的「从我的图片插入」按钮。 */
function InsertAssetButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      title="从我的图片插入"
      onClick={onClick}
      className="md-editor-icon"
      style={{ display: "inline-flex", alignItems: "center", justifyContent: "center" }}
    >
      <ImagePlus className="size-4" />
    </button>
  )
}

interface MarkdownEditorProps {
  value: string
  onChange: (value: string) => void
  height?: string
  placeholder?: string
  /** 是否提供「从我的图片插入」工具栏按钮（需要登录） */
  enableAssets?: boolean
}

/**
 * 通用 Markdown 编辑器：基于 md-editor-rt。
 * - 支持直接上传图片到 MinIO（编辑器自带上传入口）
 * - 工具栏内嵌「从我的图片插入」按钮：从已上传资源中选择插入链接
 */
export function MarkdownEditor({ value, onChange, height = "360px", placeholder = "支持 Markdown 语法", enableAssets = true }: MarkdownEditorProps) {
  const editorRef = useRef<ExposeParam>(null)
  const [showAssets, setShowAssets] = useState(false)
  const [assets, setAssets] = useState<MarkdownAsset[]>([])
  const [loading, setLoading] = useState(false)
  const [preview, setPreview] = useState<MarkdownAsset | null>(null)

  // 编辑器内置上传：把图片发到后端 /uploads 并回填 URL
  const onUploadImg = async (files: File[], callback: (urls: string[]) => void) => {
    const urls: string[] = []
    for (const file of files) {
      try {
        const form = new FormData()
        form.append("file", file)
        const { data } = await api.post<{ url: string }>("/uploads", form, { headers: { "Content-Type": "multipart/form-data" } })
        urls.push(data.url)
      } catch {
        toast.error("图片上传失败")
      }
    }
    callback(urls)
  }

  async function openAssets() {
    setShowAssets(true)
    setLoading(true)
    try {
      const { data } = await api.get<{ items: MarkdownAsset[] }>("/uploads/assets", { params: { page: 1, page_size: 60 } })
      setAssets(data.items || [])
    } catch {
      toast.error("加载我的图片失败")
    } finally {
      setLoading(false)
    }
  }

  function insertAsset(asset: MarkdownAsset) {
    const alt = asset.filename.replace(/\.[^.]+$/, "")
    editorRef.current?.insert(() => ({ targetValue: `![${alt}](${asset.url})` }))
    setShowAssets(false)
    toast.success("已插入图片链接")
  }

  const toolbars = useMemo<ToolbarNames[]>(
    () => ["bold", "italic", "strikeThrough", "-", "title", "quote", "unorderedList", "orderedList", "-", "link", "image", "table", "=", 0, "-", "preview", "catalog"],
    [],
  )

  return (
    <>
      <MdEditor
        ref={editorRef}
        modelValue={value}
        onChange={onChange}
        onUploadImg={onUploadImg}
        toolbars={toolbars}
        defToolbars={enableAssets ? [<InsertAssetButton key="assets" onClick={openAssets} />] : undefined}
        preview={false}
        style={{ height }}
        placeholder={placeholder}
        noPrettier
      />

      {showAssets && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setShowAssets(false)}>
          <div className="max-h-[80vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-base font-semibold">我的图片</h3>
              <button type="button" onClick={() => setShowAssets(false)} aria-label="关闭" className="text-muted-foreground hover:text-foreground">
                <X className="size-5" />
              </button>
            </div>
            {loading ? (
              <p className="text-muted-foreground py-8 text-center text-sm"><Loader2 className="mx-auto size-5 animate-spin" /></p>
            ) : assets.length === 0 ? (
              <p className="text-muted-foreground py-8 text-center text-sm">还没有上传过图片，可先用编辑器工具栏的图片按钮上传。</p>
            ) : (
              <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-5">
                {assets.map((a) => (
                  <div key={a.id} className="group relative overflow-hidden rounded-lg border">
                    <button
                      type="button"
                      onClick={() => insertAsset(a)}
                      className="block w-full"
                      title="点击插入"
                    >
                      <img src={a.url} alt={a.filename} loading="lazy" className="aspect-square w-full object-cover" />
                    </button>
                    {/* 右上角：预览（不插入） */}
                    <button
                      type="button"
                      aria-label="预览"
                      title="预览"
                      onClick={(e) => { e.stopPropagation(); setPreview(a) }}
                      className="absolute top-1.5 right-1.5 grid size-7 place-items-center rounded-full bg-black/55 text-white transition-colors hover:bg-black/80"
                    >
                      <Eye className="size-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {preview && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4" onClick={() => setPreview(null)}>
          <div className="relative max-h-[88vh] max-w-4xl" onClick={(e) => e.stopPropagation()}>
            <img src={preview.url} alt={preview.filename} className="max-h-[82vh] w-auto rounded-xl object-contain" />
            <button
              type="button"
              aria-label="关闭预览"
              onClick={() => setPreview(null)}
              className="absolute -top-3 -right-3 grid size-8 place-items-center rounded-full bg-white text-foreground shadow"
            >
              <X className="size-4" />
            </button>
            <p className="mt-2 text-center text-sm text-white/90">{preview.filename}</p>
          </div>
        </div>
      )}
    </>
  )
}
