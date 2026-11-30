# newMetAPI 控制台（Vue 3 + Vite）

newMetTech 团队 **newMetAPI** 产品的前端控制台。技术栈：Vue 3、Vite、TypeScript、Tailwind CSS 4、Pinia、Vue Router、lucide 图标，UI 组件为自研轻量实现（`src/components/ui`），无第三方组件库依赖。

设计令牌（`src/styles/index.css`）、布局与页面结构对齐历史版本（保留在仓库根目录 `web0/`，仅作视觉参考，不再参与构建）。公开站点与控制台顶部都包含主页、控制台、模型广场、排行榜、文档与关于六个导航项，并按后端 `/api/status` 的 `HeaderNavModules` 动态显隐。

控制台包含概览、用量分析、审计日志、任务日志、API 密钥、实验场（对话 / 语音识别 / 语音合成）、钱包、个人资料，以及管理员的渠道、模型、用户、兑换码、订阅管理、任务插件、系统信息与系统设置。开发者文档采用 Markdown 源文件编写（`src/docs/guide.md`），由 `marked` 在构建时打包渲染，与 web0 的文档实现不同。

## 本地开发

```bash
cd web
npm install
npm run dev          # http://localhost:5173
```

开发服务把 `/api`、`/v1`、`/mj`、`/pg` 代理到后端，当前已指向线上实例 `https://llm.immersivemath.cn`（见 `web/.env.local`）。如需改回本地后端，可修改 `web/.env.local`：

```bash
VITE_SERVER_URL=http://127.0.0.1:3000
```

后端使用 Bearer access_token + HttpOnly refresh cookie 的会话机制（access token 约 15 分钟轮换）。前端通过同源代理访问后端，401 时自动刷新并重试，刷新请求不带 Bearer token，只依赖 cookie。

## 构建

```bash
npm run build        # 产物输出到 web/dist
npm run typecheck    # vue-tsc 类型检查
```

后端 `main.go` 使用 `//go:embed web/dist` 内嵌前端产物，因此发布镜像前必须先构建 `web/dist`。

## 目录结构

```text
web/
├── public/logo.svg          # newMetAPI 品牌标识
├── src/
│   ├── components/layout/   # 公共页与控制台外壳（Header/Sidebar/Layout）
│   ├── components/ui/       # 自研基础组件（Button/Input/Dialog/Drawer/DataTable…）
│   ├── config/navigation.ts # 侧边栏导航分组
│   ├── lib/                 # api 客户端、格式化、品牌常量、toast
│   ├── stores/              # auth / system / ui（Pinia）
│   ├── router/              # 路由与登录、管理员守卫
│   ├── styles/index.css     # Tailwind 4 + 设计令牌（浅色/深色）
│   └── views/               # 公共页、控制台页、管理页
├── index.html               # 首屏主题解析，避免深色闪白
└── vite.config.ts
```

## 品牌约定

所有对外文案从 `src/lib/brand.ts` 与 `src/stores/system.ts` 取值：`newMetAPI`（产品）、`newMetTech`（团队）。站点名称、Logo 支持后端 `/api/status` 下发覆盖，避免硬编码。
