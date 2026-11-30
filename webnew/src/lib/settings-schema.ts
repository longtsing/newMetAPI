import { Box, CreditCard, Layout, Route, Settings, Shield, ShieldAlert, Wrench } from 'lucide-vue-next'
import type { Component } from 'vue'

export type SettingFieldType = 'text' | 'textarea' | 'number' | 'switch' | 'select' | 'json'

export interface SettingField {
  key: string
  label: string
  desc?: string
  type?: SettingFieldType
  placeholder?: string
  rows?: number
  options?: { label: string; value: string }[]
}

export interface SettingSection {
  id: string
  title: string
  fields: SettingField[]
}

export interface SettingGroup {
  id: string
  title: string
  icon: Component
  sections: SettingSection[]
}

function f(key: string, label: string, desc?: string, type?: SettingFieldType): SettingField {
  return { key, label, desc, type }
}

function area(key: string, label: string, desc?: string, rows = 4): SettingField {
  return { key, label, desc, type: 'textarea', rows }
}

function json(key: string, label: string, desc?: string, rows = 5): SettingField {
  return { key, label, desc, type: 'json', rows }
}

function select(
  key: string,
  label: string,
  desc: string,
  options: [string, string][],
): SettingField {
  return {
    key,
    label,
    desc,
    type: 'select',
    options: options.map(([value, label]) => ({ value, label })),
  }
}

function section(id: string, title: string, fields: SettingField[]): SettingSection {
  return { id, title, fields }
}

export const SETTING_GROUPS: SettingGroup[] = [
  {
    id: 'site',
    title: '站点与品牌',
    icon: Settings,
    sections: [
      section('system-info', '系统信息', [
        f('SystemName', '系统名称', '应用中显示的名称'),
        f('ServerAddress', '服务器地址', '对外公开的访问地址，用于 OAuth 回调、Webhook 等外部集成'),
        f('TaskPublicAddress', '异步任务公开地址', '异步任务媒体的公开基础地址，留空时使用服务器地址'),
        f('Logo', 'Logo 地址', '自定义 Logo 图片 URL，留空则使用内置标识'),
        f('general_setting.docs_link', '文档链接', '文档站点地址'),
        area('Footer', '页脚内容', '显示在页面底部的文字，支持 HTML'),
        area('About', '关于内容', '支持 HTML、Markdown 或完整 URL（以 iframe 嵌入）'),
        area('HomePageContent', '主页内容', '显示在主页的内容，支持 Markdown，留空使用默认页面', 6),
        area('legal.user_agreement', '用户协议', '支持 Markdown、HTML 或外部 URL；留空则禁用', 6),
        area('legal.privacy_policy', '隐私政策', '支持 Markdown、HTML 或外部 URL；留空则禁用', 6),
      ]),
      section('notice', '系统公告', [
        area('Notice', '公告内容', '展示在控制台首页的公告，支持 HTML / Markdown / URL'),
      ]),
      section('header-navigation', '顶部导航', [
        json('HeaderNavModules', '顶部导航模块', 'JSON 数组，控制公开站点的导航项及顺序'),
      ]),
      section('sidebar-modules', '侧边栏模块', [
        json('SidebarModulesAdmin', '管理员侧边栏模块', 'JSON 配置，控制控制台侧边栏可见模块'),
      ]),
    ],
  },
  {
    id: 'auth',
    title: '认证方式',
    icon: Shield,
    sections: [
      section('basic-auth', '基础认证', [
        f('PasswordLoginEnabled', '允许密码登录', '关闭后用户只能通过第三方登录', 'switch'),
        f('PasswordRegisterEnabled', '允许密码注册', '是否开放用户名密码注册', 'switch'),
        f('RegisterEnabled', '允许新用户注册', '关闭后仅管理员可创建账号', 'switch'),
        f('EmailVerificationEnabled', '邮箱验证', '注册时是否需要验证邮箱', 'switch'),
        f('EmailDomainRestrictionEnabled', '邮箱域名白名单', '仅允许指定域名注册', 'switch'),
        f('EmailAliasRestrictionEnabled', '限制邮箱别名', '禁止使用 + 别名注册', 'switch'),
        f('EmailDomainWhitelist', '允许的邮箱域名', '多个域名以英文逗号分隔'),
      ]),
      section('oauth', 'OAuth 集成', [
        f('GitHubOAuthEnabled', '启用 GitHub OAuth', '', 'switch'),
        f('GitHubClientId', 'GitHub Client ID'),
        f('GitHubClientSecret', 'GitHub Client Secret'),
        f('oidc.enabled', '启用 OIDC', '', 'switch'),
        f('oidc.display_name', 'OIDC 显示名称'),
        f('oidc.client_id', 'OIDC Client ID'),
        f('oidc.client_secret', 'OIDC Client Secret'),
        f('oidc.well_known', 'OIDC Well-known 地址'),
        f('oidc.authorization_endpoint', '授权端点'),
        f('oidc.token_endpoint', '令牌端点'),
        f('oidc.user_info_endpoint', '用户信息端点'),
        f('discord.enabled', '启用 Discord', '', 'switch'),
        f('discord.client_id', 'Discord Client ID'),
        f('discord.client_secret', 'Discord Client Secret'),
        f('TelegramOAuthEnabled', '启用 Telegram', '', 'switch'),
        f('telegram.client_id', 'Telegram Bot ID'),
        f('telegram.client_secret', 'Telegram Bot Token'),
        f('LinuxDOOAuthEnabled', '启用 LinuxDO', '', 'switch'),
        f('LinuxDOClientId', 'LinuxDO Client ID'),
        f('LinuxDOClientSecret', 'LinuxDO Client Secret'),
        f('LinuxDOMinimumTrustLevel', 'LinuxDO 最低信任等级', '', 'number'),
        f('WeChatAuthEnabled', '启用微信登录', '', 'switch'),
        f('WeChatServerAddress', '微信服务器地址'),
        f('WeChatServerToken', '微信服务器 Token'),
        f('WeChatAccountQRCodeImageURL', '微信公众号二维码地址'),
      ]),
      section('passkey', 'Passkey 认证', [
        f('passkey.enabled', '启用 Passkey', '', 'switch'),
        f('passkey.rp_display_name', '依赖方显示名称'),
        f('passkey.rp_id', '依赖方 ID', '通常为站点域名'),
        f('passkey.legacy_rp_ids', '历史依赖方 ID', '多个以英文逗号分隔'),
        f('passkey.origins', '允许的来源', '多个来源以英文逗号分隔'),
        f('passkey.allow_insecure_origin', '允许不安全来源', '仅开发环境使用', 'switch'),
        select('passkey.user_verification', '用户验证要求', 'Passkey 用户验证策略', [
          ['required', '必须'],
          ['preferred', '优先'],
          ['discouraged', '不要求'],
        ]),
        f('passkey.attachment_preference', '凭据类型偏好', '如 platform / cross-platform'),
      ]),
      section('bot-protection', '人机验证', [
        f('TurnstileCheckEnabled', '启用 Turnstile', '登录与注册时启用 Cloudflare Turnstile', 'switch'),
        f('TurnstileSiteKey', 'Site Key'),
        f('TurnstileSecretKey', 'Secret Key'),
      ]),
      section('custom-oauth', '自定义 OAuth', [
        json('CustomOAuthProviders', '自定义 OAuth 提供方', '通过 /api/custom-oauth-provider/ 接口管理，此处仅显示对应配置快照'),
      ]),
    ],
  },
  {
    id: 'billing',
    title: '计费与支付',
    icon: CreditCard,
    sections: [
      section('quota', '额度设置', [
        f('QuotaForNewUser', '新用户初始额度'),
        f('QuotaForInviter', '邀请人奖励额度'),
        f('QuotaForInvitee', '被邀请人奖励额度'),
        f('TopUpLink', '充值链接'),
        f('quota_setting.trust_quota_usd', '信任额度（美元）'),
        f('quota_setting.pre_consume_multiplier', '预扣费倍率'),
        f('quota_setting.enable_free_model_pre_consume', '免费模型也预扣费', '', 'switch'),
      ]),
      section('currency', '货币与显示', [
        f('QuotaPerUnit', '每美元额度单位'),
        f('USDExchangeRate', '美元汇率'),
        f('DisplayInCurrencyEnabled', '以货币形式显示额度', '', 'switch'),
        f('DisplayTokenStatEnabled', '显示 Token 统计', '', 'switch'),
        select('general_setting.quota_display_type', '额度显示方式', '选择额度展示的货币类型', [
          ['USD', '美元'],
          ['CNY', '人民币'],
          ['CUSTOM', '自定义'],
          ['TOKENS', '仅 Tokens'],
        ]),
        f('general_setting.custom_currency_symbol', '自定义货币符号'),
        f('general_setting.custom_currency_exchange_rate', '自定义货币汇率'),
      ]),
      section('model-pricing', '模型计费', [
        json('ModelPrice', '模型按次价格', 'JSON 对象，按次计费的模型价格'),
        json('ModelRatio', '模型倍率', 'JSON 对象，模型输入倍率'),
        json('CacheRatio', '缓存倍率'),
        json('CreateCacheRatio', '缓存创建倍率'),
        json('CompletionRatio', '补全倍率'),
        json('ImageRatio', '图片倍率'),
        json('AudioRatio', '音频输入倍率'),
        json('AudioCompletionRatio', '音频输出倍率'),
        f('ExposeRatioEnabled', '公开倍率信息', '', 'switch'),
        json('billing_setting.billing_mode', '计费模式'),
        json('billing_setting.billing_expr', '计费表达式'),
        json('billing_setting.plugin_billing_expr', '插件计费表达式'),
        json('tool_price_setting.prices', '工具价格'),
      ]),
      section('group-pricing', '分组计费', [
        json('TopupGroupRatio', '充值分组倍率'),
        json('GroupRatio', '分组倍率'),
        json('UserUsableGroups', '用户可用分组'),
        json('GroupGroupRatio', '分组专属倍率'),
        json('AutoGroups', '自动分组'),
        f('MaxTokenAutoGroups', '自动分组最大 Token 数', '', 'number'),
        f('DefaultUseAutoGroup', '默认使用自动分组', '', 'switch'),
        json('group_ratio_setting.group_special_usable_group', '分组专属可用模型'),
      ]),
      section('payment', '支付网关', [
        f('PayAddress', '易支付地址'),
        f('EpayId', '易支付商户 ID'),
        f('EpayKey', '易支付商户密钥'),
        json('PayMethods', '支付方式', 'JSON 数组'),
        f('Price', '单价'),
        f('MinTopUp', '最低充值金额'),
        f('CustomCallbackAddress', '自定义回调地址'),
        f('StripeApiSecret', 'Stripe API Secret'),
        f('StripeWebhookSecret', 'Stripe Webhook Secret'),
        f('StripePriceId', 'Stripe Price ID'),
        f('StripeUnitPrice', 'Stripe 单价'),
        f('StripeMinTopUp', 'Stripe 最低充值'),
        f('StripePromotionCodesEnabled', '启用 Stripe 优惠码', '', 'switch'),
        f('CreemApiKey', 'Creem API Key'),
        f('CreemWebhookSecret', 'Creem Webhook Secret'),
        f('CreemTestMode', 'Creem 测试模式', '', 'switch'),
        json('CreemProducts', 'Creem 产品'),
        f('WaffoEnabled', '启用 Waffo', '', 'switch'),
        f('WaffoApiKey', 'Waffo API Key'),
        f('WaffoMerchantId', 'Waffo 商户 ID'),
        f('WaffoSandbox', 'Waffo 沙箱模式', '', 'switch'),
      ]),
      section('checkin', '签到奖励', [
        f('checkin_setting.enabled', '启用签到', '', 'switch'),
        f('checkin_setting.min_quota', '最小奖励额度', '', 'number'),
        f('checkin_setting.max_quota', '最大奖励额度', '', 'number'),
      ]),
    ],
  },
  {
    id: 'models',
    title: '模型配置',
    icon: Box,
    sections: [
      section('global', '全局模型配置', [
        f('global.pass_through_request_enabled', '允许请求透传', '', 'switch'),
        json('global.thinking_model_blacklist', '思考模型黑名单'),
        json('global.chat_completions_to_responses_policy', 'Chat 转 Responses 策略'),
        json('global.effort_tail_model_ids', '推理强度尾缀模型'),
        f('general_setting.ping_interval_enabled', '启用连接保活', '', 'switch'),
        f('general_setting.ping_interval_seconds', '保活间隔（秒）', '', 'number'),
      ]),
      section('gemini', 'Gemini', [
        f('gemini.thinking_adapter_enabled', '思考适配器', '', 'switch'),
        f('gemini.thinking_adapter_budget_tokens_percentage', '思考预算比例'),
        f('gemini.function_call_thought_signature_enabled', '函数调用思考签名', '', 'switch'),
        f('gemini.remove_function_response_id_enabled', '移除函数响应 ID', '', 'switch'),
        json('gemini.safety_settings', '安全设置'),
        json('gemini.version_settings', '版本设置'),
        json('gemini.supported_imagine_models', '支持的图片模型'),
      ]),
      section('claude', 'Claude', [
        f('claude.thinking_adapter_enabled', '思考适配器', '', 'switch'),
        f('claude.thinking_adapter_budget_tokens_percentage', '思考预算比例'),
        json('claude.default_max_tokens', '默认最大输出'),
        json('claude.model_headers_settings', '模型请求头设置'),
      ]),
      section('grok', 'Grok', [
        f('grok.violation_deduction_enabled', '违规扣费', '', 'switch'),
        f('grok.violation_deduction_amount', '违规扣费金额'),
      ]),
      section('model-deployment', '模型部署', [
        f('model_deployment.ionet.enabled', '启用 io.net 部署', '', 'switch'),
        f('model_deployment.ionet.api_key', 'io.net API Key'),
      ]),
    ],
  },
  {
    id: 'request-policies',
    title: '请求策略',
    icon: Route,
    sections: [
      section('routing', '会话与重试', [
        f('RetryTimes', '重试次数', '', 'number'),
        f('AutomaticRetryStatusCodes', '自动重试状态码', '多个区间以英文逗号分隔'),
        f('channel_affinity_setting.enabled', '启用渠道亲和', '', 'switch'),
        f('channel_affinity_setting.session_mode', '会话模式'),
        f('channel_affinity_setting.switch_on_success', '成功时切换渠道', '', 'switch'),
        f('channel_affinity_setting.keep_on_channel_disabled', '渠道禁用时保留会话', '', 'switch'),
        f('channel_affinity_setting.max_entries', '最大会话记录数', '', 'number'),
        f('channel_affinity_setting.default_ttl_seconds', '默认 TTL（秒）', '', 'number'),
        json('channel_affinity_setting.rules', '渠道亲和规则'),
      ]),
      section('health', '渠道健康', [
        f('ChannelDisableThreshold', '渠道禁用阈值'),
        f('AutomaticDisableChannelEnabled', '自动禁用异常渠道', '', 'switch'),
        f('AutomaticEnableChannelEnabled', '自动恢复渠道', '', 'switch'),
        f('AutomaticDisableStatusCodes', '自动禁用状态码'),
        area('AutomaticDisableKeywords', '自动禁用关键词', '每行一个关键词'),
        f('monitor_setting.auto_test_channel_enabled', '定时检测渠道', '', 'switch'),
        f('monitor_setting.auto_test_channel_minutes', '检测间隔（分钟）', '', 'number'),
        f('monitor_setting.channel_test_concurrency', '检测并发数', '', 'number'),
        select('monitor_setting.channel_test_mode', '检测模式', '渠道定时检测模式', [
          ['scheduled_all', '检测全部渠道'],
          ['auto_ban_only', '仅自动禁用'],
          ['passive_recovery', '被动恢复'],
        ]),
      ]),
    ],
  },
  {
    id: 'security',
    title: '安全与限制',
    icon: ShieldAlert,
    sections: [
      section('rate-limit', '频率限制', [
        f('ModelRequestRateLimitEnabled', '启用模型请求限流', '', 'switch'),
        f('ModelRequestRateLimitCount', '限流请求数', '', 'number'),
        f('ModelRequestRateLimitDurationMinutes', '限流时间窗口（分钟）', '', 'number'),
        f('ModelRequestRateLimitSuccessCount', '成功次数计数', '', 'number'),
        json('ModelRequestRateLimitGroup', '分组限流配置'),
      ]),
      section('ssrf', 'SSRF 防护', [
        f('fetch_setting.enable_ssrf_protection', '启用 SSRF 防护', '', 'switch'),
        f('fetch_setting.allow_private_ip', '允许私有 IP', '', 'switch'),
        f('fetch_setting.ip_filter_mode', 'IP 过滤模式', '', 'switch'),
        f('fetch_setting.domain_filter_mode', '域名过滤模式', '', 'switch'),
        f('fetch_setting.apply_ip_filter_for_domain', '域名应用 IP 过滤', '', 'switch'),
        json('fetch_setting.allowed_ports', '允许的端口'),
        json('fetch_setting.ip_list', 'IP 列表'),
        json('fetch_setting.domain_list', '域名列表'),
      ]),
      section('token-limits', '令牌与文件限制', [
        f('token_setting.max_user_tokens', '每用户最大令牌数', '', 'number'),
        select('FileUploadPermission', '文件上传权限', '0=所有人，1=登录用户，2=管理员', [
          ['0', '所有人'],
          ['1', '登录用户'],
          ['2', '管理员'],
        ]),
        select('FileDownloadPermission', '文件下载权限', '0=所有人，1=登录用户，2=管理员', [
          ['0', '所有人'],
          ['1', '登录用户'],
          ['2', '管理员'],
        ]),
        select('ImageUploadPermission', '图片上传权限', '0=所有人，1=登录用户，2=管理员', [
          ['0', '所有人'],
          ['1', '登录用户'],
          ['2', '管理员'],
        ]),
        select('ImageDownloadPermission', '图片下载权限', '0=所有人，1=登录用户，2=管理员', [
          ['0', '所有人'],
          ['1', '登录用户'],
          ['2', '管理员'],
        ]),
        f('WorkerAllowHttpImageRequestEnabled', '允许 Worker HTTP 图片请求', '', 'switch'),
      ]),
    ],
  },
  {
    id: 'content',
    title: '控制台内容',
    icon: Layout,
    sections: [
      section('dashboard', '数据看板', [
        f('DataExportEnabled', '允许导出数据', '', 'switch'),
        f('DataExportInterval', '导出间隔', '', 'number'),
        f('DataExportDefaultTime', '默认导出时间范围'),
        f('DrawingEnabled', '启用绘画功能', '', 'switch'),
        json('Chats', '客户端一键配置', 'JSON 数组'),
      ]),
      section('announcements', '公告', [
        f('console_setting.announcements_enabled', '启用公告', '', 'switch'),
        area('console_setting.announcements', '公告内容', '支持 Markdown / HTML'),
      ]),
      section('api-info', 'API 地址', [
        f('console_setting.api_info_enabled', '启用 API 地址展示', '', 'switch'),
        area('console_setting.api_info', 'API 地址内容', '支持 Markdown / HTML'),
      ]),
      section('faq', '常见问题', [
        f('console_setting.faq_enabled', '启用 FAQ', '', 'switch'),
        area('console_setting.faq', 'FAQ 内容', '支持 Markdown / HTML'),
      ]),
      section('uptime-kuma', 'Uptime Kuma', [
        f('console_setting.uptime_kuma_enabled', '启用状态页', '', 'switch'),
        f('console_setting.uptime_kuma_groups', '状态页分组'),
      ]),
      section('drawing', '绘画设置', [
        f('MjNotifyEnabled', 'Midjourney 通知', '', 'switch'),
        f('MjForwardUrlEnabled', 'Midjourney 转发链接', '', 'switch'),
        f('MjAccountFilterEnabled', 'Midjourney 账号过滤', '', 'switch'),
        f('MjModeClearEnabled', 'Midjourney 模式清理', '', 'switch'),
        f('MjActionCheckSuccessEnabled', 'Midjourney 动作成功检查', '', 'switch'),
      ]),
    ],
  },
  {
    id: 'operations',
    title: '运维管理',
    icon: Wrench,
    sections: [
      section('behavior', '系统行为', [
        f('SelfUseModeEnabled', '自用模式', '', 'switch'),
        f('DemoSiteEnabled', '演示站点', '', 'switch'),
        f('DefaultCollapseSidebar', '默认收起侧边栏', '', 'switch'),
        f('LogConsumeEnabled', '记录消费日志', '', 'switch'),
        f('QuotaRemindEnabled', '额度提醒', '', 'switch'),
        f('QuotaRemindThreshold', '额度提醒阈值', '', 'number'),
      ]),
      section('alerts', '模型性能监控', [
        f('perf_metrics_setting.enabled', '启用性能监控', '', 'switch'),
        select('perf_metrics_setting.bucket_time', '统计粒度', '指标聚合时间粒度', [
          ['hour', '小时'],
          ['day', '天'],
        ]),
        f('perf_metrics_setting.flush_interval', '刷新间隔（秒）', '', 'number'),
        f('perf_metrics_setting.retention_days', '保留天数', '0 表示不清理', 'number'),
      ]),
      section('email', '邮件与通知', [
        select('EmailProvider', '邮件服务商', '邮件发送方式', [
          ['smtp', 'SMTP'],
          ['resend', 'Resend'],
        ]),
        f('SMTPServer', 'SMTP 服务器'),
        f('SMTPPort', 'SMTP 端口', '', 'number'),
        f('SMTPAccount', 'SMTP 账号'),
        f('SMTPToken', 'SMTP 密码 / Token'),
        f('SMTPFrom', '发件人地址'),
        f('SMTPSSLEnabled', '启用 SSL', '', 'switch'),
        f('SMTPStartTLSEnabled', '启用 STARTTLS', '', 'switch'),
        f('SMTPForceAuthLogin', '强制认证登录', '', 'switch'),
        f('SMTPInsecureSkipVerify', '跳过证书校验', '', 'switch'),
        f('ResendFrom', 'Resend 发件人'),
        f('ResendApiKey', 'Resend API Key'),
      ]),
      section('worker', 'Worker 代理', [
        f('WorkerUrl', 'Worker 地址'),
        f('WorkerValidKey', 'Worker 校验密钥'),
        f('WorkerAllowHttpImageRequestEnabled', '允许 HTTP 图片请求', '', 'switch'),
      ]),
      section('logs', '日志维护', [
        f('log_setting.max_range_days', '日志最大查询天数', '', 'number'),
        f('log_setting.user_export_enabled', '允许用户导出日志', '', 'switch'),
        f('system_task_setting.retention_days', '异步任务保留天数', '', 'number'),
      ]),
      section('performance', '性能', [
        f('performance_setting.monitor_enabled', '启用资源监控', '', 'switch'),
        f('performance_setting.disk_cache_enabled', '启用磁盘缓存', '', 'switch'),
        f('performance_setting.disk_cache_path', '缓存路径'),
        f('performance_setting.disk_cache_threshold_mb', '缓存触发阈值（MB）', '', 'number'),
        f('performance_setting.disk_cache_max_size_mb', '缓存最大容量（MB）', '', 'number'),
        f('performance_setting.monitor_cpu_threshold', 'CPU 告警阈值', '', 'number'),
        f('performance_setting.monitor_memory_threshold', '内存告警阈值', '', 'number'),
        f('performance_setting.monitor_disk_threshold', '磁盘告警阈值', '', 'number'),
      ]),
      section('tasks', '异步任务', [
        f('TaskEnabled', '启用异步任务', '', 'switch'),
        f('TaskPluginEnabled', '启用任务插件', '', 'switch'),
        json('TaskPluginDisabledFactoryKeys', '禁用的插件工厂'),
        json('TaskPluginMarketplaceSources', '插件市场来源'),
      ]),
    ],
  },
]

export function findSettingSection(group: string, section?: string) {
  const foundGroup = SETTING_GROUPS.find((item) => item.id === group) ?? SETTING_GROUPS[0]!
  const foundSection =
    foundGroup.sections.find((item) => item.id === section) ?? foundGroup.sections[0]!
  return { group: foundGroup, section: foundSection }
}
