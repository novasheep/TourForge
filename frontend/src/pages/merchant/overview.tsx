import { useQuery } from "@tanstack/react-query"
import { AlertTriangle, CalendarCheck, Landmark, MessageSquare, Store } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { SiteHeader } from "@/components/admin/site-header"
import { api } from "@/lib/api"

interface Overview {
  merchant_count: number
  merchant_names: string[]
  resource_count: number
  restricted_count: number
  pending_inquiry_count: number
  open_inquiry_count: number
}

function StatCard({ title, value, hint, icon: Icon }: { title: string; value: number | string; hint: string; icon: any }) {
  return (
    <Card>
      <CardHeader>
        <CardDescription className="flex items-center gap-2">
          <Icon className="size-4" /> {title}
        </CardDescription>
        <CardTitle className="text-2xl tabular-nums">{value}</CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-muted-foreground text-xs">{hint}</p>
      </CardContent>
    </Card>
  )
}

export default function MerchantOverview() {
  const { data, isLoading } = useQuery({
    queryKey: ["merchant", "overview"],
    queryFn: async () => (await api.get("/merchant/overview")).data as Overview,
  })

  return (
    <>
      <SiteHeader title="经营概览" />
      <div className="flex flex-1 flex-col gap-4 p-4 lg:p-6">
        <div>
          <h2 className="text-lg font-semibold">经营概览</h2>
          <p className="text-muted-foreground text-sm">
            {isLoading
              ? "加载中…"
              : data && data.merchant_count > 0
                ? `授权商户：${data.merchant_names.join("、")}`
                : "当前账号暂未关联经营商户"}
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard title="授权商户" value={data?.merchant_count ?? "—"} hint="可管理的经营主体数量" icon={Store} />
          <StatCard title="在管资源" value={data?.resource_count ?? "—"} hint="归属本商户的文旅资源" icon={Landmark} />
          <StatCard title="受限资源" value={data?.restricted_count ?? "—"} hint="暂停 / 关闭 / 满员的资源" icon={AlertTriangle} />
          <StatCard title="待处理咨询" value={data?.pending_inquiry_count ?? "—"} hint={`未关闭咨询共 ${data?.open_inquiry_count ?? 0} 条`} icon={MessageSquare} />
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">经营提示</CardTitle>
            <CardDescription>资源开放状态与咨询处理会直接影响游客端可预约性。</CardDescription>
          </CardHeader>
          <CardContent className="text-muted-foreground grid gap-2 text-sm">
            <p className="flex items-center gap-2">
              <CalendarCheck className="size-4" /> 在「资源维护」中更新开放状态、容量与剩余名额，关闭或满员的资源不会进入游客行程。
            </p>
            <p className="flex items-center gap-2">
              <MessageSquare className="size-4" /> 在「咨询记录」中查看并流转游客体验咨询。
            </p>
          </CardContent>
        </Card>
      </div>
    </>
  )
}
