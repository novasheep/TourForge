import { useSiteConfig } from "@/lib/site-config"

/**
 * TourForge 品牌标识：
 * - 若管理员在「系统设置 -> 站点信息」配置了 site_logo_url，则全站自动展示自定义 Logo；
 * - 否则展示 TourForge 绿色圆形 T 路径与星芒矢量图标。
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
        className={`rounded-full object-cover ${className || ""}`}
      />
    )
  }
  return (
    <svg
      viewBox="0 0 100 100"
      width={size}
      height={size}
      className={className}
      fill="none"
      aria-label={site?.site_name || "TourForge"}
      role="img"
    >
      <circle cx="50" cy="50" r="46" fill="#008955" />
      <rect x="18" y="31" width="46" height="12.5" rx="6.25" fill="#ffffff" />
      <rect x="35" y="40" width="12.5" height="30" rx="4" fill="#ffffff" />
      <path
        d="M16 78 C28 60, 56 60, 74 51 C82 47, 83 39, 77 35 C87 40, 88 53, 75 61 C58 70, 35 71, 22 86 Z"
        fill="#ffffff"
      />
      <path d="M72 19 L74.4 24.6 L80 27 L74.4 29.4 L72 35 L69.6 29.4 L64 27 L69.6 24.6 Z" fill="#ffffff" />
    </svg>
  )
}
