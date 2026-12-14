import { useState } from "react"
import { cn } from "@/lib/utils"

/**
 * 门户图片：有真实图片时展示，缺失或加载失败时回退到精致的地形占位，
 * 不用无关图片或纯色块冒充目的地照片。
 */
export function SmartImage({
  src,
  alt,
  className,
  imgClassName,
}: {
  src?: string
  alt: string
  className?: string
  imgClassName?: string
}) {
  const [broken, setBroken] = useState(false)
  if (!src || broken) {
    return <div className={cn("portal-terrain", className)} aria-hidden />
  }
  return (
    <div className={cn("overflow-hidden", className)}>
      <img
        src={src}
        alt={alt}
        loading="lazy"
        onError={() => setBroken(true)}
        className={cn("h-full w-full object-cover", imgClassName)}
      />
    </div>
  )
}
