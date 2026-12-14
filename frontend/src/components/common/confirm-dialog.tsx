import { useEffect, useState } from "react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"

export interface ConfirmOptions {
  title: string
  description?: string
  confirmText?: string
  cancelText?: string
  /** 危险操作（删除/驳回等）用红色确认按钮 */
  destructive?: boolean
}

type Resolver = (value: boolean) => void

// 模块级命令式 API：任意组件可直接 await confirmDialog(...)，无需层层传 hook
let openConfirm: ((opts: ConfirmOptions) => Promise<boolean>) | null = null

/** 弹出统一样式的确认框，返回用户是否确认。 */
export function confirmDialog(options: ConfirmOptions): Promise<boolean> {
  if (!openConfirm) {
    // 极端兜底：Provider 未挂载时退回原生 confirm
    return Promise.resolve(window.confirm(options.title))
  }
  return openConfirm(options)
}

export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false)
  const [options, setOptions] = useState<ConfirmOptions>({ title: "" })
  const [resolver, setResolver] = useState<Resolver | null>(null)

  useEffect(() => {
    openConfirm = (opts) => {
      setOptions(opts)
      setOpen(true)
      return new Promise<boolean>((resolve) => setResolver(() => resolve))
    }
    return () => {
      openConfirm = null
    }
  }, [])

  function settle(value: boolean) {
    setOpen(false)
    resolver?.(value)
    setResolver(null)
  }

  return (
    <>
      {children}
      <Dialog open={open} onOpenChange={(v) => { if (!v) settle(false) }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{options.title}</DialogTitle>
            {options.description && <DialogDescription>{options.description}</DialogDescription>}
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => settle(false)}>
              {options.cancelText || "取消"}
            </Button>
            <Button
              className={options.destructive ? "bg-destructive hover:bg-destructive/90 text-white" : ""}
              onClick={() => settle(true)}
            >
              {options.confirmText || "确定"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
