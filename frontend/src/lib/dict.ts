// 业务字典：把数据库代码映射为中文展示（以数据库实际枚举为准）
export const RESOURCE_TYPE: Record<string, string> = {
  workshop: "手作体验",
  cafe: "咖啡茶饮",
  homestay: "乡村民宿",
  culture: "历史文化",
  nature: "自然景观",
  food: "乡村美食",
  scenic: "景区",
}

export const VERIFY_STATUS: Record<string, string> = {
  pending: "待核验",
  source_loc_pending: "来源位置待核实",
  source_confirmed: "来源已确认",
  pending_operation: "经营方待确认",
  verified: "已核验",
  rejected: "已驳回",
}

export const REVIEW_STATUS: Record<string, string> = {
  pending: "待审核",
  source_confirmed: "来源已确认",
  pending_operation: "待运营确认",
  reviewed: "已核验",
  verified: "已核验",
  approved: "已通过",
  rejected: "已驳回",
}

export const AVAILABILITY_STATUS: Record<string, string> = {
  open: "开放",
  requires_confirmation: "需确认",
  full: "已满",
  paused: "暂停",
  closed: "关闭",
  unknown: "未知",
}

export const MERCHANT_STATUS: Record<string, string> = {
  active: "营业中",
  pending_contact: "待联系",
  disabled: "已停用",
}

export const INQUIRY_STATUS: Record<string, string> = {
  submitted: "待处理",
  contacted: "已联系",
  confirmed: "已确认",
  closed: "已关闭",
}

export const VILLAGE_TYPE: Record<string, string> = {
  village: "村落",
  scenic: "景区",
}

export const USER_ROLE: Record<string, string> = {
  user: "普通用户",
  merchant: "经营者",
  admin: "系统管理员",
}

export const MENU_TYPE: Record<string, string> = {
  dir: "目录",
  page: "页面菜单",
  button: "按钮权限",
}

export const USER_STATUS: Record<string, string> = {
  active: "启用",
  disabled: "停用",
  pending: "待审核",
}

export const MERCHANT_TYPE: Record<string, string> = {
  homestay: "乡村民宿",
  restaurant: "餐饮",
  cafe: "咖啡茶饮",
  workshop: "手作体验",
  culture: "文化体验",
  local_operator: "本地经营户",
  scenic: "景区",
}

export const AUDIT_ACTION: Record<string, string> = {
  "user.create": "创建账号",
  "user.update": "更新账号",
  "user.reset_password": "重置密码",
  "user.assign_merchant": "分配商户",
  "menu.create": "新建菜单",
  "menu.update": "更新菜单",
  "menu.delete": "删除菜单",
  "role.create": "新建角色",
  "role.update": "更新角色",
  "role.grant": "分配权限",
  "village.create": "新建目的地",
  "village.update": "更新目的地",
  "village.delete": "删除目的地",
  "resource.update_merchant": "调整资源归属",
  "resource.review": "资源核验",
  "culture.create": "新建文化文档",
  "culture.update": "更新文化文档",
  "culture.delete": "删除文化文档",
}

export function label(dict: Record<string, string>, code: string, fallback = "—") {
  return dict[code] || code || fallback
}
