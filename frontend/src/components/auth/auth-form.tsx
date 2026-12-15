import { useEffect, useState, type FormEvent } from "react"
import { Link, useNavigate } from "react-router-dom"
import { ArrowLeft, ArrowRight, Eye, EyeOff, Loader2 } from "lucide-react"
import { isAxiosError } from "axios"
import { BrandLogo } from "@/components/brand/logo"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { useAuth } from "@/lib/auth"
import { useI18n } from "@/lib/i18n"

function errorMessage(error: unknown, registering: boolean, isEn: boolean): string {
  if (!isAxiosError(error)) return isEn ? "Unable to complete the request. Please try again." : "暂时无法完成操作，请稍后重试。"
  if (!error.response) return isEn ? "Connection failed. Please check your network." : "连接失败，请检查网络后重试。"
  if (error.response.status === 409) return isEn ? "This username is already taken. Try another or sign in." : "这个账号已被使用，请换一个账号，或直接登录。"
  if (error.response.status === 401) return isEn ? "Incorrect username or password." : "账号或密码不正确，请重新输入。"
  if (error.response.status === 422) {
    return registering
      ? (isEn ? "Username must be at least 3 characters and password at least 6 characters." : "请检查填写内容，账号至少 3 个字符，密码至少 6 个字符。")
      : (isEn ? "Please enter your username and password." : "请填写账号和密码。")
  }
  if (error.response.status >= 500) return isEn ? "Service temporarily unavailable. Please try again later." : "服务暂时不可用，请稍后重试。"
  const detail = error.response.data?.detail
  if (!isEn && typeof detail === "string" && /[\u4e00-\u9fff]/.test(detail)) return detail
  return isEn ? "Request failed. Please check your input and try again." : "操作未成功，请检查填写内容后重试。"
}

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const { locale } = useI18n()
  const isEn = locale === "en"
  const registering = mode === "register"
  const { auth, login, register } = useAuth()
  const navigate = useNavigate()
  const switchUrl = registering ? "/login" : "/register"
  const [username, setUsername] = useState("")
  const [name, setName] = useState("")
  const [password, setPassword] = useState("")
  const [confirmation, setConfirmation] = useState("")
  const [visible, setVisible] = useState(false)
  const [confirmationVisible, setConfirmationVisible] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")

  useEffect(() => {
    if (auth?.token) navigate("/", { replace: true })
  }, [auth, navigate])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (loading) return
    setError("")
    if (!username.trim() || (registering && (!name.trim() || username.trim().length < 3))) {
      setError(
        registering
          ? (isEn ? "Please enter a nickname and a username (at least 3 characters)." : "请填写昵称和至少 3 个字符的账号。")
          : (isEn ? "Please enter your username." : "请输入账号。"),
      )
      return
    }
    if (registering && password !== confirmation) {
      setError(isEn ? "Passwords do not match." : "两次输入的密码不一致，请重新确认。")
      return
    }
    setLoading(true)
    try {
      if (registering) await register(username.trim(), password, name.trim())
      else await login(username.trim(), password)
      navigate("/", { replace: true })
    } catch (error: unknown) {
      setError(errorMessage(error, registering, isEn))
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="bg-muted/30 flex min-h-svh flex-col px-4 py-6 sm:px-8">
      <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4">
        <Link to="/" className="flex items-center gap-2.5 font-semibold"><BrandLogo className="text-primary" size={34} /><span>TourForge</span></Link>
        <Button variant="ghost" size="sm" asChild><Link to="/"><ArrowLeft />{isEn ? "Back to Home" : "返回首页"}</Link></Button>
      </div>
      <div className="flex flex-1 items-center justify-center py-10 sm:py-14">
        <div className="w-full max-w-md space-y-6">
          <div className="text-center"><p className="text-muted-foreground text-sm">{isEn ? "AI Travel & Cultural Discovery" : "智能旅行与文化体验"}</p><p className="mt-2 text-lg font-medium">{isEn ? "Forge every journey with clarity" : "让每一次出发，都有新的相见"}</p></div>
          <Card className="w-full rounded-2xl shadow-sm">
            <CardHeader className="gap-2 pb-2">
              <CardTitle><h1 className="text-2xl font-semibold">{registering ? (isEn ? "Create your account" : "创建你的账号") : (isEn ? "Welcome back" : "欢迎回来")}</h1></CardTitle>
              <CardDescription>{registering ? (isEn ? "Join TourForge to save itineraries, bookmark places, and share trips." : "加入 TourForge，收藏目的地，记录和分享旅程。") : (isEn ? "Sign in to continue planning trips and exploring destinations." : "登录后继续规划行程，探索更多目的地。")}</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={submit} className="space-y-5" aria-describedby={error ? "auth-error" : undefined}>
                <fieldset disabled={loading} className="space-y-4">
                  {registering && <div className="grid gap-2">
                    <label className="text-sm font-medium" htmlFor="nickname">{isEn ? "Nickname" : "昵称"}</label>
                    <Input id="nickname" name="nickname" value={name} onChange={(e) => setName(e.target.value)} autoComplete="nickname" placeholder={isEn ? "How should we call you?" : "旅行时，大家怎么称呼你"} maxLength={80} required className="h-11" />
                  </div>}
                  <div className="grid gap-2">
                    <label className="text-sm font-medium" htmlFor="username">{isEn ? "Username" : "账号"}</label>
                    <Input id="username" name="username" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" autoCapitalize="none" spellCheck={false} placeholder={registering ? (isEn ? "At least 3 characters" : "至少 3 个字符，用于登录") : (isEn ? "Enter your username" : "请输入你的账号")} minLength={registering ? 3 : undefined} maxLength={80} required className="h-11" />
                  </div>
                  <div className="grid gap-2">
                    <label className="text-sm font-medium" htmlFor="password">{isEn ? "Password" : "密码"}</label>
                    <div className="relative">
                      <Input id="password" name="password" type={visible ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={registering ? "new-password" : "current-password"} placeholder={registering ? (isEn ? "At least 6 characters" : "至少 6 个字符") : (isEn ? "Enter your password" : "请输入密码")} minLength={registering ? 6 : undefined} required className="h-11 pr-12 [&::-ms-reveal]:hidden" />
                      <Button type="button" variant="ghost" size="icon" onClick={() => setVisible(!visible)} aria-label={visible ? (isEn ? "Hide password" : "隐藏密码") : (isEn ? "Show password" : "显示密码")} aria-pressed={visible} aria-controls="password" className="absolute inset-y-0 right-0 h-full max-h-full w-11">{visible ? <EyeOff /> : <Eye />}</Button>
                    </div>
                  </div>
                  {registering && <div className="grid gap-2">
                    <label className="text-sm font-medium" htmlFor="confirmation">{isEn ? "Confirm Password" : "确认密码"}</label>
                    <div className="relative">
                      <Input id="confirmation" name="confirmation" type={confirmationVisible ? "text" : "password"} value={confirmation} onChange={(e) => setConfirmation(e.target.value)} autoComplete="new-password" placeholder={isEn ? "Re-enter your password" : "请再次输入密码"} minLength={6} required className="h-11 pr-12 [&::-ms-reveal]:hidden" />
                      <Button type="button" variant="ghost" size="icon" onClick={() => setConfirmationVisible(!confirmationVisible)} aria-label={confirmationVisible ? (isEn ? "Hide confirm password" : "隐藏确认密码") : (isEn ? "Show confirm password" : "显示确认密码")} aria-pressed={confirmationVisible} aria-controls="confirmation" className="absolute inset-y-0 right-0 h-full max-h-full w-11">{confirmationVisible ? <EyeOff /> : <Eye />}</Button>
                    </div>
                  </div>}
                  {error && <p id="auth-error" role="alert" className="text-destructive text-sm leading-relaxed">{error}</p>}
                  <Button type="submit" className="h-11 w-full">{loading && <Loader2 className="animate-spin" />}{loading ? (registering ? (isEn ? "Creating account…" : "正在创建账号…") : (isEn ? "Signing in…" : "正在登录…")) : (registering ? (isEn ? "Sign Up & Explore" : "注册并开始探索") : (isEn ? "Sign In & Continue" : "登录并继续"))}{!loading && <ArrowRight />}</Button>
                </fieldset>
                <p className="text-muted-foreground text-center text-sm">{registering ? (isEn ? "Already have an account?" : "已有账号？") : (isEn ? "Don't have an account?" : "还没有账号？")}{loading ? <span className="ml-1">{registering ? (isEn ? "Sign in" : "返回登录") : (isEn ? "Sign up" : "立即注册")}</span> : <Link className="text-foreground ml-1 font-medium underline underline-offset-4" to={switchUrl}>{registering ? (isEn ? "Sign in" : "返回登录") : (isEn ? "Sign up" : "立即注册")}</Link>}</p>
              </form>
            </CardContent>
          </Card>
          <p className="text-muted-foreground text-center text-xs leading-relaxed">{registering ? (isEn ? "You will be signed in automatically after registration." : "注册成功后自动登录，可随时在个人中心完善资料。") : (isEn ? "One account for your itineraries, favorites, and travel stories." : "同一个账号，连接你的行程、收藏与旅行分享。")}</p>
        </div>
      </div>
    </main>
  )
}

