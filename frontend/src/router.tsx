import { Navigate, createBrowserRouter } from "react-router-dom"
import { Suspense, lazy } from "react"
import AdminLayout from "@/layouts/admin-layout"
import AdminDashboard from "@/pages/admin/dashboard"
import AdminReviews from "@/pages/admin/reviews"
import AdminAnalytics from "@/pages/admin/analytics"
import AdminAlgorithmLab from "@/pages/admin/algorithm-lab"
import AdminAlgorithmLabDetail from "@/pages/admin/algorithm-lab-detail"
import AdminAlgorithmLabScreen from "@/pages/admin/algorithm-lab-screen"
import AdminVillages from "@/pages/admin/villages"
import AdminAssets from "@/pages/admin/assets"
import AdminVillageDetail from "@/pages/admin/village-detail"
import AdminResources from "@/pages/admin/resources"
import AdminResourceDetail from "@/pages/admin/resource-detail"
import AdminUsers from "@/pages/admin/users"
import AdminRoles from "@/pages/admin/roles"
import AdminMenus from "@/pages/admin/menus"
import AdminLogs from "@/pages/admin/logs"
import AdminLibrary from "@/pages/admin/library"
import AdminMerchants from "@/pages/admin/merchants"
import AdminKnowledge from "@/pages/admin/knowledge"
import AdminSettings from "@/pages/admin/settings"
import AdminWorkflows from "@/pages/admin/workflows"
import AdminProfile from "@/pages/admin/profile"
import UserLayout from "@/layouts/user-layout"
import PublicLayout from "@/layouts/public-layout"
import PortalHome from "@/pages/portal/home"
import PortalDiscover from "@/pages/portal/discover"
import PortalCulture from "@/pages/portal/culture"
import PortalCommunity from "@/pages/portal/community"
import PortalCommunityPost from "@/pages/portal/community-post"
import PortalDestination from "@/pages/portal/destination"
import PortalSpotDetail from "@/pages/portal/spot-detail"
import SharedSessionPage from "@/pages/portal/shared-session"
import AiCompanionPage from "@/pages/user/ai-companion"
import MyTripsPage from "@/pages/user/my-trips"
import MySharesPage from "@/pages/user/my-shares"
import MyCommentsPage from "@/pages/user/my-comments"
import MyAssetsPage from "@/pages/user/assets"
import TripsTrashPage from "@/pages/user/trips-trash"
import ItineraryDetailPage from "@/pages/user/itinerary-detail"
import FavoritesPage from "@/pages/user/favorites"
import UserProfilePage from "@/pages/user/profile"
import UserVillagesPage from "@/pages/user/villages"
import UserVillageDetailPage from "@/pages/user/village-detail"
import UserExperiencesPage from "@/pages/user/experiences"
import MerchantOverview from "@/pages/merchant/overview"
import MerchantResources from "@/pages/merchant/resources"
import MerchantInquiries from "@/pages/merchant/inquiries"
import ConsoleLayout from "@/layouts/console-layout"
import LoginPage from "@/pages/login"
import RegisterPage from "@/pages/register"
import { RequireAdmin, RequireMerchant, RequirePermission, RequireUser } from "@/lib/guards"

// Three.js 体积较大，VR 页面按需加载，避免进入普通门户首屏。
const VillageVrPage = lazy(() => import("@/pages/portal/village-vr"))

function VrRouteFallback() {
  return (
    <div className="grid min-h-svh place-items-center bg-[#07110d]">
      <div className="flex flex-col items-center gap-3">
        <span className="size-8 animate-spin rounded-full border-2 border-[#8fd0ad]/30 border-t-[#b9efd2]" />
        <span className="text-[11px] tracking-[0.2em] text-[#8fd0ad]/70">LOADING VR</span>
      </div>
    </div>
  )
}

export const router = createBrowserRouter([
  {
    path: "/",
    element: <PublicLayout />,
    children: [
      { index: true, element: <PortalHome /> },
      { path: "discover", element: <PortalDiscover /> },
      { path: "destinations/:id", element: <PortalDestination /> },
      { path: "destinations/:id/spots/:spotId", element: <PortalSpotDetail /> },
      { path: "culture", element: <PortalCulture /> },
      { path: "community", element: <PortalCommunity /> },
      { path: "community/:postId", element: <PortalCommunityPost /> },
      { path: "share/session/:token", element: <SharedSessionPage /> },
    ],
  },
  { path: "/login", element: <LoginPage /> },
  { path: "/register", element: <RegisterPage /> },
  {
    path: "/villages/:villageId/vr",
    element: (
      <Suspense fallback={<VrRouteFallback />}>
        <VillageVrPage />
      </Suspense>
    ),
  },
  {
    path: "/admin/algorithm-lab/screen/:id",
    element: (
      <RequireAdmin>
        <RequirePermission permission="algorithm:experiment:manage">
          <AdminAlgorithmLabScreen />
        </RequirePermission>
      </RequireAdmin>
    ),
  },
  {
    path: "/app/ai",
    element: (
      <RequireUser>
        <AiCompanionPage />
      </RequireUser>
    ),
  },
  {
    path: "/app",
    element: (
      <RequireUser>
        <UserLayout />
      </RequireUser>
    ),
    children: [
      { index: true, element: <Navigate to="/" replace /> },
      { path: "villages", element: <UserVillagesPage /> },
      { path: "villages/:id", element: <UserVillageDetailPage /> },
      { path: "experiences", element: <UserExperiencesPage /> },
      { path: "trips", element: <MyTripsPage /> },
      { path: "shares", element: <MySharesPage /> },
      { path: "comments", element: <MyCommentsPage /> },
      { path: "assets", element: <MyAssetsPage /> },
      { path: "trips/trash", element: <TripsTrashPage /> },
      { path: "itineraries/:id", element: <ItineraryDetailPage /> },
      { path: "favorites", element: <FavoritesPage /> },
      { path: "profile", element: <UserProfilePage /> },
    ],
  },
  {
    path: "/merchant",
    element: (
      <RequireMerchant>
        <ConsoleLayout />
      </RequireMerchant>
    ),
    children: [
      { index: true, element: <MerchantOverview /> },
      { path: "resources", element: <RequirePermission permission="merchant:resource:manage"><MerchantResources /></RequirePermission> },
      { path: "inquiries", element: <RequirePermission permission="merchant:inquiry:manage"><MerchantInquiries /></RequirePermission> },
    ],
  },
  {
    path: "/admin",
    element: (
      <RequireAdmin>
        <AdminLayout />
      </RequireAdmin>
    ),
    children: [
      { index: true, element: <AdminDashboard /> },
      { path: "analytics", element: <AdminAnalytics /> },
      { path: "algorithm-lab", element: <RequirePermission permission="algorithm:experiment:manage"><AdminAlgorithmLab /></RequirePermission> },
      { path: "algorithm-lab/experiments/:id", element: <RequirePermission permission="algorithm:experiment:manage"><AdminAlgorithmLabDetail /></RequirePermission> },
      { path: "villages", element: <RequirePermission permission="village:manage"><AdminVillages /></RequirePermission> },
      { path: "villages/:id", element: <RequirePermission permission="village:manage"><AdminVillageDetail /></RequirePermission> },
      { path: "resources", element: <RequirePermission permission="resource:manage"><AdminResources /></RequirePermission> },
      { path: "assets", element: <AdminAssets /> },
      { path: "resources/:id", element: <RequirePermission permission="resource:manage"><AdminResourceDetail /></RequirePermission> },
      { path: "reviews", element: <RequirePermission permission="resource:manage"><AdminReviews /></RequirePermission> },
      { path: "users", element: <RequirePermission permission="system:user:manage"><AdminUsers /></RequirePermission> },
      { path: "roles", element: <RequirePermission permission="system:role:manage"><AdminRoles /></RequirePermission> },
      { path: "menus", element: <RequirePermission permission="system:permission:manage"><AdminMenus /></RequirePermission> },
      { path: "library", element: <AdminLibrary /> },
      { path: "merchants", element: <AdminMerchants /> },
      { path: "knowledge", element: <AdminKnowledge /> },
      { path: "settings", element: <AdminSettings /> },
      { path: "workflows", element: <AdminWorkflows /> },
      { path: "logs", element: <RequirePermission permission="system:audit:view"><AdminLogs /></RequirePermission> },
      { path: "profile", element: <AdminProfile /> },
    ],
  },
])
