import { Link } from "react-router-dom"
import { ArrowLeft, Compass, MonitorX, RefreshCw } from "lucide-react"
import { BrandLogo } from "@/components/brand/logo"

interface VRSceneLoaderProps {
  state: "loading" | "error" | "unsupported"
  villageName: string
  backTo: string
  message?: string
  progress?: number
  onRetry?: () => void
}

/** VR 页面首屏加载、WebGL 降级与错误状态。 */
export function VRSceneLoader({ state, villageName, backTo, message, progress = 0, onRetry }: VRSceneLoaderProps) {
  return (
    <div className="relative flex min-h-svh w-full items-center justify-center overflow-hidden bg-[#07110d] px-5 py-16 text-white">
      <div className="pointer-events-none absolute inset-0 opacity-70">
        <div className="absolute -top-32 left-1/2 size-[520px] -translate-x-1/2 rounded-full bg-[#2e6b52]/25 blur-3xl" />
        <div className="absolute right-[-120px] bottom-[-160px] size-[420px] rounded-full bg-[#8fd0ad]/10 blur-3xl" />
        <div className="absolute inset-0 [background-image:radial-gradient(rgba(255,255,255,0.07)_1px,transparent_1px)] [background-size:32px_32px]" />
      </div>

      <div className="relative w-full max-w-lg text-center">
        <div className="mx-auto grid size-16 place-items-center rounded-2xl border border-white/12 bg-white/[0.04] text-[#b9efd2] shadow-2xl backdrop-blur">
          {state === "unsupported" ? (
            <MonitorX className="size-7" />
          ) : state === "error" ? (
            <Compass className="size-7" />
          ) : (
            <BrandLogo size={34} />
          )}
        </div>

        <p className="mt-6 text-[11px] font-medium tracking-[0.28em] text-[#8fd0ad]">TourForge · 3D VR</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight sm:text-[30px]">
          {state === "loading" ? `正在构建${villageName}三维场景` : state === "unsupported" ? "当前浏览器无法启动 WebGL" : "VR 场景暂时没有加载成功"}
        </h1>
        <p className="mx-auto mt-3 max-w-md text-[13px] leading-6 text-white/55">
          {state === "loading"
            ? "正在加载村落配置、场景与热点。首次进入需要初始化 Three.js 场景，请稍候。"
            : state === "unsupported"
              ? "请使用较新的 Chrome、Edge 或 Safari，并在浏览器设置中开启“硬件加速 / WebGL”。你仍然可以返回村庄详情浏览图文资料。"
              : message || "可能是网络或图形资源加载失败。可以重试，或返回村庄详情页继续浏览。"}
        </p>

        {state === "loading" && (
          <div className="mx-auto mt-7 w-full max-w-xs">
            <div className="h-1 overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#8fd0ad] to-[#b9efd2] transition-[width] duration-500"
                style={{ width: `${Math.max(12, Math.min(100, progress * 100))}%` }}
              />
            </div>
            <p className="mt-2 text-[10px] tracking-wide text-white/35">THREE.JS SCENE · 概念演示</p>
          </div>
        )}

        {state !== "loading" && (
          <div className="mt-7 flex flex-wrap items-center justify-center gap-2.5">
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="inline-flex items-center gap-2 rounded-full bg-[#b9efd2] px-4 py-2.5 text-[13px] font-semibold text-[#10251b] transition-colors hover:bg-[#d9f7e7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
              >
                <RefreshCw className="size-4" /> 重新加载
              </button>
            )}
            <Link
              to={backTo}
              className="inline-flex items-center gap-2 rounded-full border border-white/18 px-4 py-2.5 text-[13px] text-white/80 transition-colors hover:bg-white/8 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/30"
            >
              <ArrowLeft className="size-4" /> 返回村庄详情
            </Link>
          </div>
        )}

        {state === "loading" && (
          <Link
            to={backTo}
            className="mt-7 inline-flex items-center gap-1.5 text-[12px] text-white/40 transition-colors hover:text-white/75"
          >
            <ArrowLeft className="size-3.5" /> 取消并返回村庄详情
          </Link>
        )}
      </div>
    </div>
  )
}
