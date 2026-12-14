import { SiteHeader } from "@/components/admin/site-header"
import { MediaAssetsManager } from "@/components/common/media-assets-manager"

/** 管理端资源管理：管理管理员上传到 MinIO 的图片。 */
export default function AdminAssets() {
  return (
    <>
      <SiteHeader title="资源管理" />
      <div className="flex flex-1 flex-col gap-4 p-4 lg:p-6">
        <div>
          <h2 className="text-lg font-semibold">资源管理</h2>
          <p className="text-muted-foreground text-sm">管理管理员上传的图片资源，支持预览、删除与列表/网格切换。</p>
        </div>
        <MediaAssetsManager scope="admin" />
      </div>
    </>
  )
}
