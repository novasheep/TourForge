import { useSiteConfig } from "@/lib/site-config"

/**
 * TourForge 品牌标识：
 * - 若管理员在「系统设置 -> 站点信息」配置了 site_logo_url，则全站自动展示自定义 Logo；
 * - 否则展示 TourForge 翡翠绿渐变指南针徽标。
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
      viewBox="0 0 96 96"
      width={size}
      height={size}
      className={className}
      fill="none"
      aria-label={site?.site_name || "TourForge"}
      role="img"
    >
      <defs>
        <linearGradient id="tf-brand-grad" x1="12" y1="8" x2="84" y2="88" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#10b981" />
          <stop offset="100%" stopColor="#047857" />
        </linearGradient>
      </defs>
      <rect x="6" y="6" width="84" height="84" rx="22" fill="url(#tf-brand-grad)" />
      <circle cx="48" cy="48" r="28" stroke="#ffffff" strokeWidth="3.5" strokeOpacity="0.9" />
      <path d="M62 34L52.5 52.5L34 62L43.5 43.5L62 34Z" fill="#ffffff" />
      <circle cx="48" cy="48" r="3.5" fill="#047857" />
      <path d="M48 16V21M48 75V80M16 48H21M75 48H80" stroke="#ffffff" strokeWidth="3.2" strokeLinecap="round" strokeOpacity="0.85" />
    </svg>
  )
}
