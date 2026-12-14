import { useEffect, useState, type FormEvent } from "react"
import { Link, useNavigate } from "react-router-dom"
import { ArrowLeft, ArrowRight, Eye, EyeOff, Loader2 } from "lucide-react"
import { isAxiosError } from "axios"
import { BrandLogo } from "@/components/brand/logo"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { useAuth } from "@/lib/auth"

function errorMessage(error: unknown, registering: boolean): string {
  if (!isAxiosError(error)) return "暂时无法完成操作，请稍后重试。"
  if (!error.response) return "连接失败，请检查网络后重试。"
  if (error.response.status === 409) return "这个账号已被使用，请换一个账号，或直接登录。"
  if (error.response.status === 401) return "账号或密码不正确，请重新输入。"
  if (error.response.status === 422) return registering ? "请检查填写内容，账号至少 3 个字符，密码至少 6 个字符。" : "请填写账号和密码。"
  if (error.response.status >= 500) return "服务暂时不可用，请稍后重试。"
  const detail = error.response.data?.detail
  return typeof detail === "string" && /[\u4e00-\u9fff]/.test(detail) ? detail : "操作未成功，请检查填写内容后重试。"
}

export function AuthForm({ mode }: { mode: "login" | "register" }) {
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
      setError(registering ? "请填写昵称和至少 3 个字符的账号。" : "请输入账号。")
      return
    }
    if (registering && password !== confirmation) {
      setError("两次输入的密码不一致，请重新确认。")
      return
    }
    setLoading(true)
    try {
      if (registering) await register(username.trim(), password, name.trim())
      else await login(username.trim(), password)
      navigate("/", { replace: true })
    } catch (error: unknown) {
      setError(errorMessage(error, registering))
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="bg-muted/30 flex min-h-svh flex-col px-4 py-6 sm:px-8">
      <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4">
        <Link to="/" className="flex items-center gap-2.5 font-semibold"><BrandLogo className="text-primary" size={34} /><span>TourForge</span></Link>
        <Button variant="ghost" size="sm" asChild><Link to="/"><ArrowLeft />返回首页</Link></Button>
      </div>
      <div className="flex flex-1 items-center justify-center py-10 sm:py-14">
        <div className="w-full max-w-md space-y-6">
          <div className="text-center"><p className="text-muted-foreground text-sm">乡村旅行与文化体验</p><p className="mt-2 text-lg font-medium">让每一次出发，都有新的相见</p></div>
          <Card className="w-full rounded-2xl shadow-sm">
            <CardHeader className="gap-2 pb-2">
              <CardTitle><h1 className="text-2xl font-semibold">{registering ? "创建你的账号" : "欢迎回来"}</h1></CardTitle>
              <CardDescription>{registering ? "加入TourForge，收藏乡野，记录和分享旅程。" : "登录后继续规划行程，探索属于你的乡野。"}</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={submit} className="space-y-5" aria-describedby={error ? "auth-error" : undefined}>
                <fieldset disabled={loading} className="space-y-4">
                  {registering && <div className="grid gap-2">
                    <label className="text-sm font-medium" htmlFor="nickname">昵称</label>
                    <Input id="nickname" name="nickname" value={name} onChange={(e) => setName(e.target.value)} autoComplete="nickname" placeholder="旅行时，大家怎么称呼你" maxLength={80} required className="h-11" />
                  </div>}
                  <div className="grid gap-2">
                    <label className="text-sm font-medium" htmlFor="username">账号</label>
                    <Input id="username" name="username" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" autoCapitalize="none" spellCheck={false} placeholder={registering ? "至少 3 个字符，用于登录" : "请输入你的账号"} minLength={registering ? 3 : undefined} maxLength={80} required className="h-11" />
                  </div>
                  <div className="grid gap-2">
                    <label className="text-sm font-medium" htmlFor="password">密码</label>
                    <div className="relative">
                      <Input id="password" name="password" type={visible ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={registering ? "new-password" : "current-password"} placeholder={registering ? "至少 6 个字符" : "请输入密码"} minLength={registering ? 6 : undefined} required className="h-11 pr-12 [&::-ms-reveal]:hidden" />
                      <Button type="button" variant="ghost" size="icon" onClick={() => setVisible(!visible)} aria-label={visible ? "隐藏密码" : "显示密码"} aria-pressed={visible} aria-controls="password" className="absolute inset-y-0 right-0 h-full max-h-full w-11">{visible ? <EyeOff /> : <Eye />}</Button>
                    </div>
                  </div>
                  {registering && <div className="grid gap-2">
                    <label className="text-sm font-medium" htmlFor="confirmation">确认密码</label>
                    <div className="relative">
                      <Input id="confirmation" name="confirmation" type={confirmationVisible ? "text" : "password"} value={confirmation} onChange={(e) => setConfirmation(e.target.value)} autoComplete="new-password" placeholder="请再次输入密码" minLength={6} required className="h-11 pr-12 [&::-ms-reveal]:hidden" />
                      <Button type="button" variant="ghost" size="icon" onClick={() => setConfirmationVisible(!confirmationVisible)} aria-label={confirmationVisible ? "隐藏确认密码" : "显示确认密码"} aria-pressed={confirmationVisible} aria-controls="confirmation" className="absolute inset-y-0 right-0 h-full max-h-full w-11">{confirmationVisible ? <EyeOff /> : <Eye />}</Button>
                    </div>
                  </div>}
                  {error && <p id="auth-error" role="alert" className="text-destructive text-sm leading-relaxed">{error}</p>}
                  <Button type="submit" className="h-11 w-full">{loading && <Loader2 className="animate-spin" />}{loading ? (registering ? "正在创建账号…" : "正在登录…") : (registering ? "注册并开始探索" : "登录并继续")}{!loading && <ArrowRight />}</Button>
                </fieldset>
                <p className="text-muted-foreground text-center text-sm">{registering ? "已有账号？" : "还没有账号？"}{loading ? <span className="ml-1">{registering ? "返回登录" : "立即注册"}</span> : <Link className="text-foreground ml-1 font-medium underline underline-offset-4" to={switchUrl}>{registering ? "返回登录" : "立即注册"}</Link>}</p>
              </form>
            </CardContent>
          </Card>
          <p className="text-muted-foreground text-center text-xs leading-relaxed">{registering ? "注册成功后自动登录，可随时在个人中心完善资料。" : "同一个账号，连接你的行程、收藏与旅行分享。"}</p>
        </div>
      </div>
    </main>
  )
}

