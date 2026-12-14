/**
 * 品牌标识：线性简约的「乡野」图标（外圆 + 山峦线 + 日点），
 * 用 currentColor 描边，随所在文字颜色自适应（导航透明时呈白色，侧栏呈主题色）。
 */
export function BrandLogo({ className, size = 32 }: { className?: string; size?: number }) {
  return (
    <svg
      viewBox="0 0 32 32"
      width={size}
      height={size}
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-label="乡见·共生"
      role="img"
    >
      <circle cx="16" cy="16" r="12.5" />
      <path d="M6.5 20.5 L12.5 12.5 L17 18 L20.5 14 L25.5 20.5" />
      <circle cx="11.2" cy="10.6" r="1.4" fill="currentColor" stroke="none" />
    </svg>
  )
}
