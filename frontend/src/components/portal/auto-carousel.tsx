import { useEffect, useState } from "react"
import { ChevronLeft, ChevronRight } from "lucide-react"
import { SmartImage } from "@/components/portal/smart-image"
import { cn } from "@/lib/utils"

interface AutoCarouselProps {
  images: string[]
  alt?: string
  className?: string
  /** 自动播放间隔（毫秒） */
  interval?: number
  /** 显示左右切换按钮（无圆点） */
  showArrows?: boolean
}

/**
 * 图片轮播：
 * - 默认自动播放、平滑淡入淡出，无圆点、无切换图标；
 * - showArrows 时显示左右切换按钮（仍无圆点），供横幅使用。
 * 只有一张图时按普通图片渲染。
 */
export function AutoCarousel({ images, alt = "", className, interval = 3000, showArrows = false }: AutoCarouselProps) {
  const list = (images || []).filter(Boolean)
  const [index, setIndex] = useState(0)
  const [paused, setPaused] = useState(false)

  useEffect(() => {
    if (list.length <= 1 || paused) return
    const timer = setInterval(() => setIndex((i) => (i + 1) % list.length), interval)
    return () => clearInterval(timer)
  }, [list.length, interval, paused])

  if (list.length === 0) {
    return <SmartImage src="" alt={alt} className={className} />
  }
  if (list.length === 1) {
    return <SmartImage src={list[0]} alt={alt} className={className} />
  }

  const go = (delta: number) => setIndex((i) => (i + delta + list.length) % list.length)

  return (
    <div
      className={cn("group/carousel relative overflow-hidden", className)}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      {list.map((src, i) => (
        <SmartImage
          key={`${src}-${i}`}
          src={src}
          alt={alt}
          className={cn(
            "absolute inset-0 h-full w-full transition-opacity duration-1000",
            i === index ? "opacity-100" : "opacity-0",
          )}
        />
      ))}
      {/* 占位撑开容器高度（首图） */}
      <SmartImage src={list[0]} alt={alt} className="invisible h-full w-full" />

      {showArrows && (
        <>
          <button
            type="button"
            aria-label="上一张"
            onClick={() => go(-1)}
            className="absolute top-1/2 left-3 z-10 -translate-y-1/2 text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.65)] opacity-0 transition-opacity duration-200 group-hover/carousel:opacity-100 hover:opacity-80"
          >
            <ChevronLeft className="size-9" />
          </button>
          <button
            type="button"
            aria-label="下一张"
            onClick={() => go(1)}
            className="absolute top-1/2 right-3 z-10 -translate-y-1/2 text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.65)] opacity-0 transition-opacity duration-200 group-hover/carousel:opacity-100 hover:opacity-80"
          >
            <ChevronRight className="size-9" />
          </button>
        </>
      )}
    </div>
  )
}
