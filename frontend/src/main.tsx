import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { RouterProvider } from "react-router-dom"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { Toaster } from "sonner"
import "./index.css"
import { router } from "./router"
import { AuthProvider } from "./lib/auth"
import { SiteConfigProvider } from "./lib/site-config"
import { ConfirmProvider } from "./components/common/confirm-dialog"
import { ThemeProvider } from "./lib/theme"
import { AdminThemeProvider } from "./lib/admin-theme"
import { SpaceThemeProvider } from "./lib/space-theme"
import { I18nProvider } from "./lib/i18n"

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, staleTime: 30_000 } },
})

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <I18nProvider>
      <ThemeProvider>
      <SpaceThemeProvider>
        <AdminThemeProvider>
          <QueryClientProvider client={queryClient}>
            <AuthProvider>
              <SiteConfigProvider>
                <ConfirmProvider>
                  <RouterProvider router={router} />
                  <Toaster richColors position="top-center" />
                </ConfirmProvider>
              </SiteConfigProvider>
            </AuthProvider>
          </QueryClientProvider>
        </AdminThemeProvider>
      </SpaceThemeProvider>
      </ThemeProvider>
    </I18nProvider>
  </StrictMode>,
)
