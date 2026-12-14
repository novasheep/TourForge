import { createContext, useContext, useEffect } from "react"
import { useQuery } from "@tanstack/react-query"
import { api } from "@/lib/api"

export interface SiteConfig {
  site_name: string
  site_subtitle: string
  site_logo_url?: string
  home_featured_village_id?: string
  ai_generate_enabled?: boolean
  ai_knowledge_write_enabled?: boolean
  ai_itinerary_stop_write_enabled?: boolean
  ai_village_detail_buttons_enabled?: boolean
  ai_experiment_conclusion_button?: boolean
}

const DEFAULTS: SiteConfig = {
  site_name: "TourForge",
  site_subtitle: "AI Travel & Workflow Platform",
  site_logo_url: "",
  home_featured_village_id: "",
  ai_generate_enabled: true,
  ai_knowledge_write_enabled: true,
  ai_itinerary_stop_write_enabled: true,
  ai_village_detail_buttons_enabled: true,
  ai_experiment_conclusion_button: true,
}

const SiteConfigContext = createContext<SiteConfig>(DEFAULTS)

/** 读取后台「站点信息」配置，管理端改动后全站名称/副标题/浏览器标题同步更新。 */
export function SiteConfigProvider({ children }: { children: React.ReactNode }) {
  const { data } = useQuery({
    queryKey: ["site-config"],
    queryFn: async () => (await api.get<SiteConfig>("/site-config")).data,
    staleTime: 60_000,
    refetchOnWindowFocus: true,
  })
  const value = { ...DEFAULTS, ...(data || {}) }
  // 浏览器标签页标题跟随站点名称
  useEffect(() => {
    document.title = value.site_name
  }, [value.site_name])
  return <SiteConfigContext.Provider value={value}>{children}</SiteConfigContext.Provider>
}

export function useSiteConfig() {
  return useContext(SiteConfigContext)
}
