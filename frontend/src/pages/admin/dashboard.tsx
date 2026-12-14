import { useQuery } from "@tanstack/react-query"
import { SiteHeader } from "@/components/admin/site-header"
import { SectionCards } from "@/components/admin/section-cards"
import { ChartAreaInteractive } from "@/components/admin/chart-area-interactive"
import { AdminTripsTable } from "@/components/admin/admin-trips-table"
import { api } from "@/lib/api"

export default function AdminDashboard() {
  const { data: series } = useQuery({
    queryKey: ["admin", "trips-daily"],
    queryFn: async () => {
      const { data } = await api.get("/admin/stats/trips-daily")
      return data as { date: string; count: number }[]
    },
  })

  // 只有存在真实行程数据时才显示趋势曲线
  const hasData = (series || []).some((p) => p.count > 0)

  return (
    <>
      <SiteHeader title="运营概览" />
      <div className="@container/main flex flex-1 flex-col gap-2">
        <div className="flex flex-col gap-4 py-4 md:gap-6 md:py-6">
          <SectionCards />
          <div className="px-4 lg:px-6">
            <ChartAreaInteractive series={hasData ? series || [] : []} />
          </div>
          <AdminTripsTable />
        </div>
      </div>
    </>
  )
}
