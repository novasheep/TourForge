import { MediaAssetsManager } from "@/components/common/media-assets-manager"

/** 用户端资源管理：管理自己上传到 MinIO 的图片。 */
export default function MyAssetsPage() {
  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 p-4 md:p-8">
      <div>
        <h1 className="text-2xl font-semibold">资源管理</h1>
        <p className="text-muted-foreground mt-1 text-sm">管理你上传的图片资源。可在编写攻略、上传封面时选择复用。</p>
      </div>
      <MediaAssetsManager scope="user" />
    </div>
  )
}
