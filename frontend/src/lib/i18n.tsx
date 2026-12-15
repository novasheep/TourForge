import { createContext, useContext, useEffect, useState, type ReactNode } from "react"

export type Locale = "zh" | "en"

const STORAGE_KEY = "tourforge_locale"

export function detectSystemLocale(): Locale {
  if (typeof window === "undefined") return "en"
  const saved = window.localStorage.getItem(STORAGE_KEY)
  if (saved === "zh" || saved === "en") return saved
  const langs = navigator.languages?.length ? navigator.languages : [navigator.language || "en"]
  const primary = (langs[0] || "en").toLowerCase()
  return primary.startsWith("zh") ? "zh" : "en"
}

const MESSAGES: Record<Locale, Record<string, string>> = {
  zh: {
    "brand.name": "智游工坊",
    "brand.subtitle": "TourForge · AI 文旅与工作流平台",
    "nav.home": "首页",
    "nav.discover": "发现",
    "nav.community": "旅行社区",
    "nav.ai": "AI 伴旅",
    "nav.itineraries": "我的行程",
    "nav.admin": "管理后台",
    "nav.merchant": "经营者工作台",
    "nav.login": "登录 / 注册",
    "nav.logout": "退出登录",
    "lang.switch": "EN",
    "lang.tooltip": "切换到 English",
    "home.hero.line1": "探索世界，",
    "home.hero.line2": "发现不一样的风景。",
    "home.hero.desc": "以目的地为起点，结合 3D VR 云游与 AI 智能规划，开启你的下一段旅程。",
    "home.hero.placeholder": "想去哪里？例如：北京故宫三日游 / 安徽宏村",
    "home.hero.cta": "开始规划",
    "discover.title": "发现目的地与风景",
    "discover.desc": "浏览热门城市地标与古镇村落，体验 3D VR 云游、文化故事与 AI 行程规划。",
    "home.about.tag": "关于 TourForge",
    "home.about.title": "让每一段旅程，都被认真对待。",
    "home.about.desc": "TourForge 是轻量级开源 AI 文旅与可视化工作流平台，融合 3D VR 云游、结构化行程规划与多目的地攻略社区，开箱即用、易于二次开发。",
    "home.about.explore": "开始探索",
    "home.about.plan": "让 AI 帮我规划",
    "footer.explore": "探索",
    "footer.services": "服务",
    "footer.ai_plan": "AI 旅行规划",
    "footer.my_trips": "我的行程",
    "footer.favorites": "我的收藏",
    "footer.account": "账号",
    "footer.login": "登录 / 注册",
  },
  en: {
    "brand.name": "TourForge",
    "brand.subtitle": "TourForge · AI Travel & Workflow Studio",
    "nav.home": "Home",
    "nav.discover": "Discover",
    "nav.community": "Community",
    "nav.ai": "AI Companion",
    "nav.itineraries": "My Itineraries",
    "nav.admin": "Admin Console",
    "nav.merchant": "Merchant Studio",
    "nav.login": "Sign In",
    "nav.logout": "Sign Out",
    "lang.switch": "中文",
    "lang.tooltip": "Switch to 简体中文",
    "home.hero.line1": "Explore the World,",
    "home.hero.line2": "Forge Your Next Journey.",
    "home.hero.desc": "Discover iconic landmarks and heritage towns with 3D VR tours and AI-powered itinerary planning.",
    "home.hero.placeholder": "Where to next? e.g. Beijing Forbidden City or Hongcun",
    "home.hero.cta": "Plan Trip",
    "discover.title": "Discover Destinations & Landmarks",
    "discover.desc": "Explore iconic cities, ancient towns, 3D VR tours, and curated travel stories.",
    "home.about.tag": "About TourForge",
    "home.about.title": "Every Journey, Thoughtfully Crafted.",
    "home.about.desc": "TourForge is a lightweight open-source AI travel & visual workflow platform combining 3D VR cloud tours, structured itinerary planning, and a destination community.",
    "home.about.explore": "Start Exploring",
    "home.about.plan": "Plan with AI",
    "footer.explore": "Explore",
    "footer.services": "Services",
    "footer.ai_plan": "AI Planner",
    "footer.my_trips": "My Itineraries",
    "footer.favorites": "Favorites",
    "footer.account": "Account",
    "footer.login": "Sign In / Register",
  },
}

/** Site-wide Chinese -> English UI phrase map for seamless full-app i18n. */
const ZH_TO_EN: Record<string, string> = {
  // Common & Portal
  "首页": "Home",
  "发现": "Discover",
  "发现乡野": "Discover",
  "旅行社区": "Community",
  "AI 伴旅": "AI Companion",
  "AI 旅伴": "AI Companion",
  "开始规划": "Plan Trip",
  "探索乡村目的地": "Explore Destinations",
  "浏览旅行攻略": "Browse Guides",
  "本期推荐": "Featured",
  "发现值得去的乡村": "Featured Destinations",
  "沿着山水，走进真实的村落": "Explore Iconic Landmarks & Heritage Towns",
  "全部目的地": "All Destinations",
  "文化与非遗体验": "Culture & Heritage",
  "亲手触摸在地的手艺与生活": "Experience Local Craft & Living Heritage",
  "更多体验": "More Experiences",
  "旅行攻略社区": "Travel Community",
  "来自路上的真实分享": "Real Stories from Travelers",
  "进入社区": "Visit Community",
  "社区即将开放": "Community Ready",
  "未来你可以发布图文游记、分享旅行路线，并把喜欢的公开路线保存为自己的行程副本。": "Publish travel guides, share routes, and clone public itineraries into your own trips.",
  "AI 旅行规划": "AI Travel Planning",
  "一句话，生成可保存的攻略与专属地图": "One Prompt to Structured Itineraries & Maps",
  "会追问、能修改的规划助手": "Interactive Planning Assistant",
  "用自然语言说出旅行想法，AI 理解需求、发现真实资源，生成可反复修改的攻略草稿。": "Describe your trip naturally; AI clarifies preferences and builds editable itinerary drafts.",
  "确认后生成高德专属地图": "One-Click Navigation Map",
  "行程确认后一键生成专属地图，站内查看或在高德地图中打开继续导航。": "Confirm your trip to generate an interactive map and open turn-by-turn navigation.",
  "自动整理成结构化行程": "Structured Itinerary Storage",
  "攻略落库为按天、按点位的结构化行程，可保存到「我的行程」随时回看。": "Trips are saved day-by-day and stop-by-stop in My Itineraries.",
  "打开 AI 伴旅": "Open AI Companion",
  "说说你的旅行想法，剩下的交给它。": "Tell us where you want to go, and let AI handle the rest.",
  "开始对话": "Start Chatting",
  "全部": "All",
  "村落": "Towns",
  "景区": "Landmarks",
  "全国地图": "Map View",
  // User Center
  "个人中心": "Profile",
  "个人主页": "Profile",
  "我的收藏": "Favorites",
  "我的行程": "My Itineraries",
  "我的分享": "My Shares",
  "我的评论": "My Comments",
  "资源管理": "Media Assets",
  "管理端": "Admin Console",
  "返回首页": "Back to Home",
  "返回用户端": "Back to Portal",
  "外观主题": "Appearance",
  "退出登录": "Sign Out",
  "回收站": "Trash",
  "继续规划": "Plan New Trip",
  "暂无行程": "No Itineraries Yet",
  "先在 AI 旅伴里生成一份攻略，系统会把结构化行程保存到这里。": "Generate a trip in AI Companion and your structured itinerary will appear here.",
  "去生成行程": "Create Itinerary",
  "开启新行程": "New Trip Chat",
  "最近": "Recent",
  "生成专属旅行地图": "Generate Travel Map",
  // Admin Console & Sidebar
  "平台运营": "Operations",
  "运营概览": "Dashboard",
  "数据分析": "Analytics",
  "文旅业务": "Destinations",
  "文旅资源管理": "Resource Manager",
  "用户与权限": "Users & RBAC",
  "用户管理": "Users",
  "角色管理": "Roles",
  "菜单管理": "Menus",
  "内容与智能服务": "Content & AI",
  "内容资源库": "Content Library",
  "文化知识库": "Knowledge Base",
  "AI 工作流编排": "AI Workflow Studio",
  "算法研究实验台": "Algorithm Lab",
  "系统管理": "System",
  "系统设置": "System Settings",
  "操作日志": "Audit Logs",
  "系统管理员": "Administrator",
  // Workflow Studio
  "工作流列表": "Workflows",
  "添加节点到画布": "Add Nodes",
  "新建工作流": "New Workflow",
  "试运行": "Test Run",
  "保存草稿": "Save Draft",
  "发布上线": "Publish",
  "节点属性配置": "Node Inspector",
  "画布说明": "Canvas Guide",
  "删除节点": "Delete Node",
  "节点 ID": "Node ID",
  "节点名称": "Node Name",
  "模型通道": "Model Provider",
  "温度 (Temperature)": "Temperature",
  "自定义模型名（留空用全局默认）": "Custom Model (optional)",
  "开始": "Start",
  "知识检索": "Knowledge RAG",
  "LLM 大模型": "LLM",
  "条件分支": "Condition",
  "模板转换": "Template",
  "结束": "End",
  // Settings & Secrets
  "API 密钥与外部服务配置": "API Keys & Provider Configuration",
  "加密存储 · 脱敏展示": "Encrypted · Masked",
  "保存配置": "Save Config",
  "重置输入": "Reset",
  "站点信息": "Site Information",
  "保存站点信息": "Save Site Info",
  "运行环境": "Runtime Environment",
  "服务运行正常": "Healthy",
  "上一页": "Previous",
  "下一页": "Next",
  "重置": "Reset",
  "取消": "Cancel",
  "保存": "Save",
  "删除": "Delete",
  "编辑": "Edit",
  "通过": "Approve",
  "新建文档": "New Document",
  "同步到文档知识库": "Sync to Knowledge Base",
  "会话管理": "Manage Chats",
  "想去哪里？例如：周末去宏村看徽派建筑": "Where to next? e.g. Beijing Forbidden City or Hongcun",
  "说说你的旅行想法，例如：周末去东勤村玩一天，预算600元": "Tell me your travel idea, e.g. 2 days in Beijing or Hongcun",
  "TourForge可能会出错，请核对重要信息。": "TourForge may make mistakes. Please verify important details.",
  "AI 智能文旅与可视化工作流平台": "AI Travel & Visual Workflow Platform",
  // Manage Chats & Memory
  "返回会话": "Back to Chat",
  "位置授权、会话记忆与长期记忆设置，以及你的专属旅行画像。": "Manage location permission, chat memory, long-term memory, and your travel profile.",
  "位置授权": "Location Access",
  "开启后，发送需求时会一并附上你的当前位置（网页定位或图片拍摄地），让攻略更贴合出发地与交通安排；默认关闭，关闭时不获取、不发送任何位置。": "Attach your current location when planning for better departure and transit suggestions. Off by default.",
  "会话记忆": "Conversation Memory",
  "开启后，AI 会结合本会话中你之前提出的需求生成/修改攻略，实现多轮对话连续；关闭后不再引用本会话的历史消息。": "Allow AI to remember earlier messages in this chat for continuous multi-turn planning.",
  "长期记忆": "Long-Term Memory",
  "开启后，AI 会从你的历史需求中提取旅游偏好、预算、出行方式、行程节奏等，形成专属画像，让每次攻略更个性化；可随时查看、编辑或清除。": "Extract travel preferences, budget, and pace across sessions into an editable travel profile.",
  "我的旅行画像": "My Travel Profile",
  "生成画像": "Generate Profile",
  "清除": "Clear",
  "暂无画像。开启「长期记忆」并多聊几次旅行需求后，可点右上「生成画像」；也可以点「编辑」手动填写。": "No profile yet. Enable Long-Term Memory or click Edit to customize manually.",
  // Profile
  "编辑资料": "Edit Profile",
  "旅行行程": "Itineraries",
  "AI 会话": "AI Chats",
  "已生成地图": "Maps Created",
  "账号安全": "Account Security",
  "定期修改密码有助于账号安全。": "Updating your password regularly helps keep your account secure.",
  "修改密码": "Change Password",
  "想继续探索？": "Ready to explore more?",
  "前往发现乡野": "Explore Destinations",
  // Favorites
  "收藏夹": "Favorites",
  "把感兴趣的村落、体验、攻略和行程统一收好，规划时可直接回看。": "Save destinations, experiences, guides, and itineraries for quick access.",
  "继续探索": "Keep Exploring",
  "全部收藏": "All Saved",
  "乡村目的地": "Destinations",
  "目的地": "Destinations",
  "体验资源": "Experiences",
  "行程": "Itineraries",
  "社区攻略": "Guides",
  "搜索收藏名称、类型或编号": "Search saved items...",
  "暂无收藏。可以从乡村详情、景点详情或行程页收藏真实资源。": "No favorites yet. Save destinations, spots, or itineraries while browsing.",
  "去发现乡野": "Explore Destinations",
  // Appearance Dialog
  "外观": "Appearance",
  "管理端主题，保存在本地，仅对你自己生效。": "Admin console theme, saved locally for your browser.",
  "视觉风格": "Visual Theme",
  "白": "Light",
  "自然": "Nature",
  "黑": "Dark",
  "强调色（按钮 / 高亮）": "Accent Color (Buttons / Highlights)",
  "我的消息气泡": "My Message Bubble",
  "预览": "Preview",
  "重置为默认": "Reset Default",
  "主要操作": "Primary Action",
  "次要标签": "Secondary Tag",
  "这是你输入的内容预览": "Preview of your message bubble",
  // Admin Settings & Dashboard & Tables
  "外观、站点信息、AI 服务与运行环境。密钥仅保存在服务端，不在此展示。": "Appearance, site info, AI features, API secrets, and runtime status.",
  "AI 生成": "AI Generation",
  "控制各「AI 生成 / AI 帮我写」入口的显隐。生成均使用讯飞星火 Spark Lite。": "Toggle AI writing assistants across the platform.",
  "允许 AI 生成景点文案": "Enable AI Spot Descriptions",
  "知识库显示「AI 帮我写」": "Enable AI Writer in Knowledge Base",
  "行程点位显示「AI 帮我写」": "Enable AI Writer in Itinerary Stops",
  "村落详情显示 AI 生成按钮": "Enable AI Buttons on Destination Pages",
  "实验跑完自动生成结论解读": "Auto-Generate Experiment Conclusions",
  "实验详情显示「生成解读」按钮": "Show Conclusion Button in Experiments",
  "一键生成所有景点文案": "Generate All Spot Descriptions",
  "保存 AI 设置": "Save AI Settings",
  "保存到数据库，用于平台对外展示。": "Saved to database and applied globally across the platform.",
  "平台名称（全站同步）": "Platform Name (Global)",
  "平台副标题": "Platform Subtitle",
  "平台 Logo 图片 URL（留空使用默认图标）": "Logo Image URL (blank for default)",
  "联系邮箱": "Contact Email",
  "联系电话": "Contact Phone",
  "服务说明": "Service Terms",
  "备案号": "ICP / License No.",
  "首页推荐村落ID": "Homepage Featured Destination",
  "自动（取第一个村落）": "Auto (First Destination)",
  "乡村资源数量": "Total Resources",
  "入驻经营者": "Merchants",
  "待处理咨询": "Pending Inquiries",
  "累计旅行行程": "Total Itineraries",
  "行程生成趋势": "Itinerary Generation Trend",
  "按日期统计的 AI 行程生成数量": "Daily AI-generated itineraries",
  "近 7 天": "7 Days",
  "近 30 天": "30 Days",
  "近 90 天": "90 Days",
  "行程标题": "Itinerary Title",
  "天数": "Days",
  "状态": "Status",
  "专属地图": "Travel Map",
  "创建时间": "Created At",
  "草稿": "Draft",
  "未生成": "Not Generated",
  "已核验": "Verified",
  "来源已确认": "Source Confirmed",
  "文档标题": "Document Title",
  "关联村落": "Destination",
  "审核状态": "Status",
  "操作": "Actions",
  "搜索行程标题…": "Search itineraries...",
  "搜索行程标题或目的地…": "Search itineraries or destinations...",
  "搜索文档…": "Search documents...",
  "搜索村名、地区或文化标签": "Search destinations, regions, or tags...",
  // Community
  "浏览旅行者公开的图文游记与路线。私人行程默认不公开，发布由你自己决定。": "Browse public travel stories and routes. Private trips stay private unless you publish them.",
  "先规划一段行程": "Plan a Trip First",
  "搜索攻略、目的地或作者": "Search guides, destinations, or authors...",
  "没有找到匹配的攻略": "No Matching Guides Found",
  "社区还在陆续收录内容，先去发现乡野或让 AI 帮你规划一段旅程。": "Community guides are growing. Explore destinations or let AI plan your trip.",
  "让 AI 帮我规划": "Plan with AI",
  // My Shares / Comments / Assets
  "去社区看看": "Browse Community",
  "还没有分享到社区的攻略": "No Shared Guides Yet",
  "打开任意一条行程，点击「分享到社区」即可发布，之后在这里统一管理。": "Open any itinerary and click Share to Community to publish and manage it here.",
  "去我的行程": "Go to My Itineraries",
  "还没有发表过评论": "No Comments Yet",
  "浏览旅行社区时，可以对感兴趣的攻略发表评论。": "Leave comments on guides while browsing the Travel Community.",
  "去旅行社区": "Visit Community",
  "管理你上传的图片资源，可在编写攻略、上传封面时选择复用。": "Manage your uploaded images and reuse them in guides and covers.",
  "管理管理员上传的图片资源，支持预览、删除与列表/网格切换。": "Manage uploaded media assets with preview, delete, and grid/list views.",
  "上传图片": "Upload Image",
  "还没有上传任何资源": "No Media Assets Yet",
  "点击「上传图片」，或在编辑内容时上传的图片都会出现在这里。": "Click Upload Image, or upload while editing content to see assets here.",
  // Dashboard & Analytics
  "已绑定的经营主体": "Bound merchant accounts",
  "核心指标": "Key Metrics",
  "收起指标": "Collapse",
  "展开指标": "Expand",
  "村落数": "Destinations",
  "资源数": "Resources",
  "已核验资源": "Verified",
  "待核验资源": "Pending Review",
  "经营主体": "Merchants",
  "平台用户": "Users",
  "累计行程": "Itineraries",
  "地图生成成功率": "Map Success Rate",
  "省份分布（中国地图）": "Regional Distribution",
  "已收录村落按省份数量分档着色，颜色越深收录越多": "Shaded by number of indexed destinations per province",
  "热门目的地": "Top Destinations",
  "暂无收藏数据": "No favorites data yet",
  // Resource Manager & Modal
  "统一管理村落、景区与其在地文旅资源": "Manage destinations, landmarks, and local resources",
  "村落与景区": "Destinations",
  "全部文旅资源": "All Resources",
  "搜索村落、景区、资源...": "Search destinations or resources...",
  "卡片": "Cards",
  "表格": "Table",
  "新建村落/景区": "New Destination",
  "名称": "Name",
  "省份": "Province",
  "城市": "City",
  "区县": "District",
  "乡镇": "Town / Area",
  "简介（支持 Markdown）": "Description (Markdown supported)",
  "村落简介，支持 Markdown": "Destination description (Markdown supported)",
  "封面图片": "Cover Image",
  "点击上传图片": "Click to upload image",
  // Algorithm Lab
  "核心算法对比实验": "Core Algorithm Comparison Lab",
  "使用同一候选资源集合运行算法，指标来自后端真实计算；没有路线规划数据时不会伪造交通曲线。": "Run algorithms on the same candidate set with real backend metrics.",
  "实验配置": "Experiment Setup",
  "候选集来自当前 MySQL 资源和容量状态。": "Candidates are loaded from live database resources and capacity.",
  "测试场景": "Test Scenario",
  "使用当前 MySQL 中已启用资源、开放状态与容量数据，不修改真实行程或资源。": "Uses active DB resources & capacity without modifying production data.",
  "人数": "Travelers",
  "预算": "Budget",
  "出行日期": "Travel Date",
  "偏好关键词": "Preference Keywords",
  "对比算法": "Algorithms to Compare",
  "调用高德 Web 服务计算真实路段耗时": "Use Amap Web API for real leg transit times",
  "运行实验": "Run Experiment",
  "运行参赛演示": "Run Benchmark Demo",
  "运行动态重规划": "Run Dynamic Re-planning",
  "高德实时 POI 查询": "Amap Live POI Lookup",
  "结果直接来自高德 Web 服务，并保留查询时间、POI ID 和坐标。该接口不提供价格、营业状态或接待容量核验。": "Live results from Amap Web API with POI ID and coordinates.",
  "关键词": "Keyword",
  "城市或行政区（可选）": "City / District (optional)",
  "实时查询": "Search Live",
  "数据质量与约束强度": "Data Quality & Constraints",
  "用于判断当前候选集是否足够支撑真实路线、容量和时间窗约束。": "Assesses whether candidates support routing, capacity, and time-window constraints.",
  "坐标预检": "Check Coords",
  "回填坐标": "Backfill Coords",
  "结构化时间": "Parse Hours",
  "坐标覆盖": "Coord Coverage",
  "核验覆盖": "Verified Rate",
  "开放状态": "Open Status",
  "容量配置": "Capacity",
  "场次配置": "Time Slots",
  "开放时间": "Opening Hours",
  "路线可用": "Routes Ready",
  "问题资源": "Issues",
  "资源": "Resource",
  "类型": "Type",
  "问题": "Issue",
  "缺少坐标": "Missing Coords",
  "手作体验": "Craft",
  "自然风光": "Nature",
  "乡村消费": "Local Dining",
  "住宿": "Lodging",
  "文化体验": "Culture",
  // System Settings & Secrets
  "为全平台景点生成或扩写介绍文案，参考各景点已有内容，不含村落简介。": "Generate or expand spot descriptions across all destinations.",
  "大模型服务（OpenAI 兼容 / DeepSeek）": "LLM Provider (OpenAI-Compatible / DeepSeek)",
  "驱动 AI 旅伴、内置工作流引擎与智能规划": "Powers AI Companion, Workflow Engine & Planning",
  "DeepSeek / OpenAI 兼容 API Key": "DeepSeek / OpenAI-Compatible API Key",
  "LLM 接口地址 (Base URL)": "LLM Base URL",
  "默认对话模型": "Default Chat Model",
  "讯飞星火 Spark Lite（可选）": "iFlytek Spark Lite (Optional)",
  "用于景点简介与短文本快速生成": "Fast short-text generation for spot descriptions",
  "高德地图与 MCP 专属地图": "Amap & MCP Travel Maps",
  "用于地理编码、路径规划、天气查询与站内地图": "Geocoding, routing, weather & in-app interactive maps",
  "对象存储（MinIO）": "Object Storage (MinIO)",
  "留空时自动回退到本地目录存储": "Automatically falls back to local disk when blank",
  "未配置": "Not Set",
  "在线加密": "Encrypted",
  // Audit Logs
  "记录数据修改、删除、核验与权限变更等关键操作（保留最近 100 条）": "Tracks key mutations, deletions, reviews, and permission changes (latest 100).",
  "按操作筛选...": "Filter by action...",
  "时间": "Time",
  "操作者": "Actor",
  "对象": "Target",
  "详情": "Details",
  "暂无操作日志": "No audit logs yet",
  // Analytics charts & legends
  "资源类型分布": "Resources by Type",
  "按资源种类统计": "Breakdown by category",
  "核验状态分布": "Verification Status",
  "资源核验进度": "Resource review progress",
  "用户角色分布": "Users by Role",
  "平台账号构成": "Account role distribution",
  "行程天数分布": "Itinerary Duration",
  "按行程天数统计（7 天及以上合并为 7+）": "Grouped by trip length (7+ merged)",
  "社区内容": "Community Activity",
  "已发布攻略与互动": "Published guides & engagement",
  "已发布攻略": "Published Guides",
  "累计点赞": "Total Likes",
  "累计收藏": "Total Favorites",
  "咨询记录": "Inquiries",
  "文化讲解": "Culture",
  "管理员": "Admin",
  "经营方待确认": "Pending Merchant",
  "来源位置待核实": "Location Unverified",
  // Users / Roles / Menus
  "管理游客、经营者与平台管理员账号": "Manage tourist, merchant, and administrator accounts",
  "搜索账号…": "Search accounts...",
  "搜索账号...": "Search accounts...",
  "搜索村落、景区、资源…": "Search destinations or resources...",
  "全部用户": "All Users",
  "新建用户": "New User",
  "昵称": "Nickname",
  "账号": "Username",
  "角色": "Role",
  "关联商户": "Merchant",
  "未关联": "Unbound",
  "启用": "Active",
  "停用": "Disabled",
  "角色与权限": "Roles & Permissions",
  "新建角色": "New Role",
  "角色名称": "Role Name",
  "编码": "Code",
  "说明": "Description",
  "用户数": "Users",
  "普通用户": "User",
  "经营者": "Merchant",
  "游客端访问、个人行程与社区互动": "Portal access, personal itineraries & community",
  "商户经营工作台与本商户资源管理": "Merchant workspace & isolated resource management",
  "系统管理后台完整管理权限": "Full platform administration access",
  "目录 / 页面菜单 / 按钮权限，可控制显示与启用": "Manage directories, page menus, and button permissions",
  "新建菜单": "New Menu",
  "目录": "Directory",
  "页面菜单": "Page",
  "按钮权限": "Permission",
  // Algorithm Lab & Knowledge Base
  "成本优先贪心基线 Cost-Greedy": "Cost-Greedy Baseline",
  "硬约束贪心基线 Constraint-Only": "Constraint-Only Baseline",
  "文化感知规划 Culture-Aware": "Culture-Aware Planning",
  "乡村共生规划 Symbiosis": "Symbiosis Planning",
  "时间窗感知规划 Time-Window Aware": "Time-Window Aware Planning",
  "运行消融实验": "Run Ablation Study",
  "最近实验": "Recent Experiments",
  "暂无历史实验。": "No past experiments yet.",
  "实验结果": "Experiment Results",
  "运行实验后展示算法对比结果": "Run an experiment to view algorithm comparisons",
  "历史实验...": "History...",
  "刷新": "Refresh",
  "内嵌大屏": "Embedded View",
  "全屏大屏": "Fullscreen View",
  "暂无实验结果": "No experiment results yet",
  "指标口径": "Metric Definitions",
  "前端只展示后端返回的真实指标定义。": "All metrics are computed and defined on the backend.",
  "硬约束满足": "Hard Constraints",
  "预算、容量、开放状态、资源启用与核验状态均无硬约束违规时为「满足」。": "Satisfied when budget, capacity, open status, and verification have zero violations.",
  "总费用": "Total Cost",
  "入选资源的单人费用按出行人数汇总。": "Per-person cost of selected resources multiplied by travelers.",
  "参考内容入库": "Ingest Reference Content",
  "人工筛选": "Manual Review",
  "收录村落资料": "Destination Profiles",
  "请选择内容": "Select content...",
  "人工确认入库": "Confirm & Ingest",
  "已通过": "Approved",
  "已审核通过": "Approved",
  // Knowledge Base Chunking & Preview
  "切分策略与向量化": "Chunking & Vectorize",
  "查看分段": "Segments",
  "文档切分策略与本地向量化": "Document Chunking & Local Vectorization",
  "智能切分": "Smart Chunking",
  "按段落与句末标点自然边界切分，适合大多数文档": "Split by natural paragraph & sentence boundaries",
  "按层级切分": "Heading-Based",
  "按 Markdown 标题层级组织切分，适合结构化长文": "Split by Markdown heading hierarchy",
  "自定义切分": "Custom Delimiter",
  "按指定分隔符灵活切分段落": "Split flexibly by custom separator",
  "最大切分长度（字符）": "Max Chunk Length (chars)",
  "分段重叠长度（字符）": "Chunk Overlap (chars)",
  "自定义分隔符": "Custom Separator",
  "应用策略并重建本地向量索引": "Apply & Rebuild Vector Index",
  // Workflow Studio defaults & guide
  "AI 旅行攻略生成": "AI Travel Guide Generator",
  "结合用户需求、本地文化知识库与已核验行程点位，流式生成结构化旅行攻略。": "Streams structured travel guides using local RAG and verified stops.",
  "会话标题自动生成": "Auto Session Title",
  "乡村文化导游问答": "Cultural Guide Q&A",
  "文化知识检索": "Knowledge Retrieval",
  "攻略生成 (LLM)": "Guide Generator (LLM)",
  "点击画布中的任意节点即可编辑其 Prompt、模型参数或变量引用。": "Click any node on the canvas to edit its prompt, model, or variables.",
  "从节点右侧圆点拖拽到另一节点左侧圆点即可建立连线。": "Drag from a right handle to a left handle to connect nodes.",
  // Algorithm Lab Metric Definitions
  "总游玩时长": "Total Duration",
  "入选资源建议游玩时长之和，不含交通耗时。": "Sum of recommended visit durations (excluding transit).",
  "文化价值均分": "Avg Culture Score",
  "入选资源文化价值评分的平均值。": "Average cultural value score of selected resources.",
  "偏好匹配度": "Preference Match",
  "资源标签、名称、描述与用户偏好关键词的匹配得分平均值。": "Average keyword match score against user preferences.",
  "本地带动均分": "Local Impact Score",
  "入选资源本地带动评分的平均值。": "Average local community impact score.",
  "长尾资源占比": "Long-Tail Ratio",
  "路线交通耗时": "Transit Time",
  "活动场次命中": "Slot Hit Rate",
  "时间窗覆盖": "Time-Window Coverage",
  "排程可行": "Schedule Feasible",
  "排程违规": "Schedule Violations",
  "是否按时间窗重排": "Time-Window Reordered",
  "标准约束基线说明": "Constraint Baseline Note",
  "资源保留率": "Resource Retention",
  "扰动点数": "Perturbed Stops",
  // Split text-node fragments
  "个资源 · 存于对象存储（MinIO）": "assets · Object Storage",
  "TourForge智能助手": "TourForge AI Assistant",
  "今天想去哪里走走？": "Where would you like to go today?",
  "说说你的旅行想法，例如：周末去东勤村玩一天，预算600元。我会为你生成可保存的攻略和专属地图。": "Describe your travel idea (e.g. 2 days in Beijing or Hongcun) and I'll generate a structured itinerary and map.",
  "（生成中断，请重试）": "(Generation interrupted, please retry)",
  "(生成中断，请重试)": "(Generation interrupted, please retry)",
  // Algorithm Lab remaining strings & metric definitions
  "东勤村 真实资源候选集": "Dongqin Village · Live Resource Candidates",
  "填写后，实验算法会把当天活动场次容量作为硬约束。": "When set, algorithms enforce that day's activity slot capacity as a hard constraint.",
  "例如：青浦古镇、非遗体验": "e.g. Ancient Town, Cultural Heritage",
  "例如：上海市青浦区": "e.g. Songjiang District, Shanghai",
  "入选资源中「本地带动评分较高（>=0.7）」或「待运营确认」类资源的占比。": "Share of selected resources with high local impact (>=0.7) or pending operator verification.",
  "入选资源中具备经纬度的比例；路线规划依赖该指标。": "Percentage of selected resources with valid coordinates required for route planning.",
  "启用高德路线规划后，相邻点真实交通耗时汇总；未启用时为 0。": "Total real transit time between adjacent stops via Amap routing; 0 when disabled.",
  "指定出行日期时，入选资源中命中可用活动场次的比例；未指定日期时为 0。": "Share of selected resources matching available activity slots on the chosen date; 0 if unset.",
  "入选资源中具备可用场次或结构化开放时间窗的比例。": "Share of selected resources with available slots or structured opening time windows.",
  "开启路线规划后，按点位顺序叠加真实交通耗时和游玩时长，是否仍满足各点位时间窗；无可用时间窗时为「未校验」（不参与硬约束判定）。": "Whether cumulative transit + visit durations satisfy all stop time windows in order; unverified if no windows exist.",
  "路线排程校验中到达过晚或游玩结束超出时间窗的违规数量；无时间窗时为 0。": "Number of late arrivals or overruns beyond stop time windows; 0 if no windows exist.",
  "算法是否主动根据时间窗对点位顺序做过重排。": "Whether the algorithm actively reordered stops to fit opening time windows.",
  "标准约束规划基线只使用硬约束、时间窗、成本与偏好，不使用文化价值或共生加权。": "Standard constraint baseline uses only hard constraints, time windows, cost, and preferences without cultural/symbiosis weights.",
  "动态重规划中，未受影响资源被保留的比例。": "Share of unaffected resources preserved during dynamic replanning.",
  "动态重规划前后变化的点位数量，越小表示对原行程扰动越低。": "Number of stops changed during dynamic replanning; lower means less disruption.",
  // Discover map & empty state & footer
  "全国Destinations": "Destinations Across China",
  "全国目的地": "Destinations Across China",
  "点击省份联动地区筛选及下方列表；数量来自当前收录数据。": "Click a province to filter the destination list below; counts reflect indexed destinations.",
  "没有找到与「当前分类」匹配的目的地": "No destinations matched the current filter",
  "换个关键词，或让 AI Companion 帮你发现附近的目的地。": "Try another keyword, or ask AI Companion to discover destinations nearby.",
  "换个关键词，或让": "Try another keyword, or ask",
  "帮你发现附近的目的地。": "to discover destinations nearby.",
  "·发现山川村落里的故事，让 AI 陪你规划下一段旅行。": " · Discover stories across landmarks and heritage towns with AI trip planning.",
  "发现山川村落里的故事，让 AI 陪你规划下一段旅行。": "Discover stories across landmarks and heritage towns with AI trip planning.",
  // Seeded destinations (names & regions)
  "东勤村": "Dongqin Village",
  "上海市 · 松江区 · 叶榭镇": "Shanghai · Songjiang · Yexie Town",
  "蜀马村": "Shuma Village",
  "安徽省 · 宣城市 · 绩溪县 · 板桥头乡": "Anhui · Xuancheng · Jixi · Banqiaotou",
  "宏村": "Hongcun Ancient Village",
  "安徽省 · 黄山市 · 黟县 · 宏村镇": "Anhui · Huangshan · Yi County · Hongcun",
  "北京": "Beijing",
  "北京市 · 东城区 · 中轴线核心区": "Beijing · Dongcheng · Central Axis",
  "罗田村": "Luotian Ancient Village",
  "江西省 · 南昌市 · 安义县 · 石鼻镇": "Jiangxi · Nanchang · Anyi · Shibi Town",
  // Itinerary Detail, My Itineraries & Itinerary Card
  "返回我的行程": "Back to My Itineraries",
  "编辑行程": "Edit Itinerary",
  "已生成专属地图": "Map Ready",
  "展开全文": "Show Full Guide",
  "收起全文": "Collapse Guide",
  "游览时长": "Duration",
  "地图点位": "Map Stops",
  "费用待核实": "Cost TBD",
  "景点": "Attraction",
  "交通耗时待查询": "Transit time pending",
  "攻略已保存": "Guide Saved",
  "地图已就绪": "Map Ready",
  "行程预览": "Itinerary Preview",
  "重新生成专属旅行地图": "Regenerate Travel Map",
  "高德地图加载失败": "Failed to load Amap",
}

const REGEX_ZH_TO_EN: [RegExp, (...args: string[]) => string][] = [
  [/^第\s*(\d+)\s*\/\s*(\d+)\s*页\s*·\s*共\s*(\d+)\s*条$/, (_, a, b, c) => `Page ${a} / ${b} · ${c} items`],
  [/^共\s*(\d+)\s*条行程$/, (_, n) => `${n} itineraries`],
  [/^共\s*(\d+)\s*条评论\s*·\s*可跳转原帖或删除$/, (_, n) => `${n} comments · Jump to post or delete`],
  [/^共\s*(\d+)\s*条\s*·\s*已发布\s*(\d+)\s*条\s*·\s*获赞\s*(\d+)\s*·\s*收藏\s*(\d+)$/, (_, a, b, c, d) => `${a} total · ${b} published · ${c} likes · ${d} saved`],
  [/^共\s*(\d+)\s*个资源.*$/, (_, n) => `${n} assets · Object Storage`],
  [/^其中已核验\s*(\d+)\s*项$/, (_, n) => `${n} verified`],
  [/^累计\s*(\d+)\s*条咨询$/, (_, n) => `${n} total inquiries`],
  [/^覆盖\s*(\d+)\s*个\s*AI\s*会话$/, (_, n) => `${n} AI sessions`],
  [/^(\d+)\s*天$/, (_, n) => `${n} day${n === "1" ? "" : "s"}`],
  [/^字数:\s*(\d+)$/, (_, n) => `Chars: ${n}`],
  [/^图库图片（轮播）\((\d+\/\d+)\)$/, (_, n) => `Gallery Images (${n})`],
  [/^按收藏数排序的村落\s*Top\s*(\d+)$/, (_, n) => `Top ${n} by favorites`],
  [/^按日期统计的\s*AI\s*行程生成数量\s*·\s*近\s*(\d+)\s*天共\s*(\d+)\s*条$/, (_, d, n) => `Daily AI itineraries · ${n} in last ${d} days`],
  [/^已发布\s*v(\d+)$/, (_, v) => `Published v${v}`],
  [/^分段\s*(\d+)$/, (_, n) => `Segment ${n}`],
  [/^(\d+)\s*字符$/, (_, n) => `${n} chars`],
]

const origTextMap = new WeakMap<Text, string>()
const origAttrMap = new WeakMap<Element, Record<string, string>>()

function applyDomLocale(locale: Locale) {
  if (typeof document === "undefined" || !document.body) return
  const walk = (root: Node) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    let node: Node | null
    while ((node = walker.nextNode())) {
      const textNode = node as Text
      const parentTag = textNode.parentElement?.tagName
      if (parentTag === "SCRIPT" || parentTag === "STYLE" || parentTag === "CODE" || parentTag === "PRE" || parentTag === "TEXTAREA") {
        continue
      }
      if (locale === "en") {
        const raw = textNode.nodeValue || ""
        const trimmed = raw.trim()
        let translated = trimmed ? ZH_TO_EN[trimmed] : undefined
        if (!translated && trimmed) {
          for (const [re, fn] of REGEX_ZH_TO_EN) {
            const m = trimmed.match(re)
            if (m) {
              translated = fn(...m)
              break
            }
          }
        }
        if (translated) {
          if (!origTextMap.has(textNode)) origTextMap.set(textNode, raw)
          textNode.nodeValue = raw.replace(trimmed, translated)
        }
      } else {
        const orig = origTextMap.get(textNode)
        if (orig !== undefined) {
          textNode.nodeValue = orig
          origTextMap.delete(textNode)
        }
      }
    }
    if (root instanceof Element || root === document.body) {
      const els = (root as Element).querySelectorAll?.("input[placeholder], textarea[placeholder]")
      els?.forEach((el) => {
        const ph = el.getAttribute("placeholder") || ""
        if (locale === "en") {
          const saved = origAttrMap.get(el) || {}
          if (ph && ZH_TO_EN[ph]) {
            if (!saved.placeholder) saved.placeholder = ph
            origAttrMap.set(el, saved)
            el.setAttribute("placeholder", ZH_TO_EN[ph])
          }
        } else {
          const saved = origAttrMap.get(el)
          if (saved?.placeholder) {
            el.setAttribute("placeholder", saved.placeholder)
            origAttrMap.delete(el)
          }
        }
      })
    }
  }
  walk(document.body)
}

interface I18nContextValue {
  locale: Locale
  setLocale: (l: Locale) => void
  toggleLocale: () => void
  t: (key: string, fallback?: string) => string
}

const I18nContext = createContext<I18nContextValue>({
  locale: "en",
  setLocale: () => {},
  toggleLocale: () => {},
  t: (k, fb) => fb ?? k,
})

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(detectSystemLocale)

  const setLocale = (next: Locale) => {
    setLocaleState(next)
    window.localStorage.setItem(STORAGE_KEY, next)
  }

  const toggleLocale = () => setLocale(locale === "zh" ? "en" : "zh")

  useEffect(() => {
    document.documentElement.lang = locale === "zh" ? "zh-CN" : "en"
    document.title = locale === "zh" ? "TourForge · 智游工坊" : "TourForge · AI Travel & Workflow Platform"
    applyDomLocale(locale)
    if (locale !== "en") return
    const observer = new MutationObserver(() => applyDomLocale("en"))
    observer.observe(document.body, { childList: true, subtree: true })
    return () => observer.disconnect()
  }, [locale])

  const t = (key: string, fallback?: string) => MESSAGES[locale][key] ?? fallback ?? key

  return <I18nContext.Provider value={{ locale, setLocale, toggleLocale, t }}>{children}</I18nContext.Provider>
}

export function useI18n() {
  return useContext(I18nContext)
}
