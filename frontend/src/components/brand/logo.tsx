import { useSiteConfig } from "@/lib/site-config"

/**
 * TourForge 品牌标识：
 * - 若管理员在「系统设置 -> 站点信息」配置了 site_logo_url，则全站自动展示自定义 Logo；
 * - 否则展示默认的 TourForge 极简指南针/路径 SVG 图标。
 */
export function BrandLogo({ className, size = 32 }: { className?: string; size?: number }) {
  const site = useSiteConfig() as { site_name?: string; site_logo_url?: string }
  if (site?.site_logo_url) {
    return (
      <img
        src={site.site_logo_url}
        alt={site.site_name || "TourForge"}
        width={size}
        height={size}
        className={`rounded-lg object-cover ${className || ""}`}
      />
    )
  }
  return (
    <svg
      viewBox="0 0 32 32"
      width={size}
      height={size}
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-label={site?.site_name || "TourForge"}
      role="img"
    >
      <rect x="3.5" y="3.5" width="25" height="25" rx="7" />
      <polygon points="21.5,10.5 18.2,18.2 10.5,21.5 13.8,13.8" fill="currentColor" fillOpacity="0.16" />
      <circle cx="16" cy="16" r="1.4" fill="currentColor" stroke="none" />
    </svg>
  )
}
