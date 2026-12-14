import { useMemo } from "react"
import { marked } from "marked"
import DOMPurify from "dompurify"
import { cn } from "@/lib/utils"

marked.setOptions({ breaks: true, gfm: true })

/** 正文图片：小图 + 连续图片横向并排成图廊（单张不会被拉大）；点击交给外层弹窗预览。 */
const articleImageClass =
  "[&_img]:my-2 [&_img]:inline-block [&_img]:w-auto [&_img]:cursor-zoom-in [&_img]:rounded-xl [&_img]:border [&_img]:border-border [&_img]:bg-muted"

/** 单张图片段落：放大到接近阅读栏宽度，成为视觉主体。 */
const singleImageClass = "text-center [&_img]:max-h-[26rem] [&_img]:max-w-[min(100%,44rem)]"

/** 并排图廊：保持小尺寸，一行最多三张。 */
const galleryRowClass = "my-2 flex flex-wrap items-center justify-center gap-3 [&_img]:max-h-64 [&_img]:max-w-[min(100%,18rem)]"

/** 攻略正文排版：比对话更舒展的字号与间距，标题分级更明显，表格内容居中。 */
const articleTypographyClass = [
  "text-[17px] leading-[1.9]",
  "[&_h1]:mt-8 [&_h1]:mb-3 [&_h1]:text-2xl [&_h1]:leading-snug [&_h1]:font-semibold",
  "[&_h2]:mt-7 [&_h2]:mb-3 [&_h2]:text-xl [&_h2]:font-semibold",
  "[&_h3]:mt-5 [&_h3]:mb-2 [&_h3]:text-lg [&_h3]:font-semibold",
  "[&_p]:my-3 [&_li]:my-1.5",
  "[&_blockquote]:my-4 [&_blockquote]:rounded-r-lg [&_blockquote]:py-2.5 [&_blockquote]:pl-4 [&_blockquote]:text-[15px]",
  "[&_table]:my-4 [&_table]:text-[15px]",
  "[&_th]:px-3 [&_th]:py-2 [&_th]:text-center [&_th]:font-medium",
  "[&_td]:px-3 [&_td]:py-2 [&_td]:text-center",
  "[&_hr]:my-6",
].join(" ")

/** 把只含图片的连续段落合并成一行居中图廊（每行最多 3 张），让人像/双图攻略并排显示。 */
function mergeImageParagraphs(html: string) {
  const doc = new DOMParser().parseFromString(html, "text/html")
  let run: HTMLElement[] = []
  const flush = () => {
    while (run.length >= 2) {
      const batch = run.splice(0, 3)
      const row = doc.createElement("div")
      row.className = galleryRowClass
      batch.forEach((p) => {
        while (p.firstChild) row.appendChild(p.firstChild)
      })
      batch[0].replaceWith(row)
      batch.slice(1).forEach((p) => p.remove())
    }
    // 落单的图片段落：居中并放大
    run.forEach((p) => p.className = singleImageClass)
    run = []
  }
  Array.from(doc.body.children).forEach((el) => {
    const isImageOnly =
      el.tagName === "P" &&
      el.children.length > 0 &&
      Array.from(el.childNodes).every((n) => (n.nodeType === 1 && ["IMG", "BR"].includes((n as Element).tagName)) || (n.nodeType === 3 && !n.textContent?.trim()))
    if (isImageOnly) {
      run.push(el as HTMLElement)
    } else {
      flush()
      run = []
    }
  })
  flush()
  return doc.body.innerHTML
}

/** 渲染 AI 回复的 Markdown（marked + DOMPurify），保留 Vue 版一致的排版。 */
export function MarkdownMessage({ content, className, decorateHtml, article = false, onImageClick }: { content: string; className?: string; decorateHtml?: (html: string) => string; article?: boolean; onImageClick?: (src: string, alt: string) => void }) {
  const html = useMemo(() => {
    if (!content) return ""
    try {
      const raw = marked.parse(content) as string
      const safe = DOMPurify.sanitize(raw, { ADD_ATTR: ["target", "rel"] })
      const decorated = decorateHtml ? DOMPurify.sanitize(decorateHtml(safe), { ADD_ATTR: ["target", "rel"] }) : safe
      return article ? mergeImageParagraphs(decorated) : decorated
    } catch {
      return DOMPurify.sanitize(content)
    }
  }, [content, decorateHtml, article])

  return (
    <div
      className={cn(
        "text-[15px] leading-[1.75]",
        "[&_h1]:mt-3 [&_h1]:mb-2 [&_h1]:text-lg [&_h1]:font-semibold",
        "[&_h2]:mt-3 [&_h2]:mb-2 [&_h2]:text-base [&_h2]:font-semibold",
        "[&_h3]:mt-2 [&_h3]:mb-1 [&_h3]:text-[15px] [&_h3]:font-semibold",
        "[&_p]:my-2 [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-5",
        "[&_li]:my-1 [&_a]:space-text [&_a]:underline [&_a]:underline-offset-2",
        "[&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_code]:py-0.5 [&_code]:text-[13px]",
        "[&_pre]:my-2 [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:bg-muted [&_pre]:p-3",
        "[&_pre_code]:bg-transparent [&_pre_code]:p-0",
        "[&_blockquote]:my-2 [&_blockquote]:border-l-[3px] [&_blockquote]:border-[var(--space-accent)] [&_blockquote]:bg-muted [&_blockquote]:py-1 [&_blockquote]:pl-3 [&_blockquote]:text-muted-foreground",
        "[&_table]:my-2 [&_table]:w-full [&_table]:border-collapse [&_table]:text-sm",
        "[&_th]:border [&_th]:border-border [&_th]:bg-muted [&_th]:px-2 [&_th]:py-1 [&_th]:text-left",
        "[&_td]:border [&_td]:border-border [&_td]:px-2 [&_td]:py-1",
        "[&_hr]:my-3 [&_hr]:border-border",
        article && articleTypographyClass,
        article && articleImageClass,
        className,
      )}
      onClick={
        onImageClick
          ? (e) => {
              const img = (e.target as HTMLElement).closest("img")
              if (img) onImageClick(img.getAttribute("src") || "", img.getAttribute("alt") || "")
            }
          : undefined
      }
      dangerouslySetInnerHTML={{ __html: html }}
    />
  )
}
