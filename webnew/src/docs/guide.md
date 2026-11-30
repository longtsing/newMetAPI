# 大语言模型集群接口聚合平台 开发者文档

大语言模型集群接口聚合平台提供 **OpenAI 兼容** 的模型接口。你只需替换 Base URL 与 API Key，即可用熟悉的 SDK 调用网关内的全部模型。

> 当前站点地址：`{{BASE_URL}}`

## 1. 获取 API Key

1. 登录控制台，进入「API 密钥」。
2. 点击「创建密钥」，按需设置名称、额度、可用模型与过期时间。
3. 创建后立即复制密钥（形如 `sk-...`）。密钥明文只在创建时展示一次。

请像保护密码一样保护密钥。不要把密钥提交到代码仓库或暴露在前端页面中。

## 2. 快速开始

将下面示例中的 `sk-your-key` 替换为你自己的密钥，`{{MODEL}}` 可替换为模型广场中的任意模型。

### cURL

```bash
curl {{BASE_URL}}/v1/chat/completions \
  -H "Authorization: Bearer sk-your-key" \
  -H "Content-Type: application/json" \
  -d '{
    "model": "{{MODEL}}",
    "messages": [{"role": "user", "content": "你好，模型集群"}],
    "stream": false
  }'
```

### JavaScript

```javascript
const response = await fetch('{{BASE_URL}}/v1/chat/completions', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    Authorization: 'Bearer sk-your-key',
  },
  body: JSON.stringify({
    model: '{{MODEL}}',
    messages: [{ role: 'user', content: '你好，模型集群' }],
    stream: false,
  }),
})

const data = await response.json()
console.log(data.choices[0].message.content)
```

### Python

```python
import requests

response = requests.post(
    "{{BASE_URL}}/v1/chat/completions",
    headers={"Authorization": "Bearer sk-your-key"},
    json={
        "model": "{{MODEL}}",
        "messages": [{"role": "user", "content": "你好，模型集群"}],
        "stream": False,
    },
)
print(response.json()["choices"][0]["message"]["content"])
```

## 3. 鉴权方式

所有 `/v1` 接口均使用 Bearer Token 鉴权：

```text
Authorization: Bearer <API Key>
```

控制台页面本身使用登录会话（access token + HttpOnly refresh cookie），与 API Key 是两套独立的凭证。实验场、日志等控制台功能使用登录态；直接调用 `/v1` 接口时必须使用 API Key。

## 4. 对话补全

**端点**：`POST /v1/chat/completions`

常用参数：

| 参数 | 类型 | 说明 |
| --- | --- | --- |
| `model` | string | 模型名称，见「模型广场」 |
| `messages` | array | 消息数组，支持 `system` / `user` / `assistant` |
| `stream` | boolean | 是否以 SSE 流式返回 |
| `temperature` | number | 采样温度，越低越确定 |
| `max_tokens` | number | 最大输出 token 数 |

### 流式输出

把 `stream` 设为 `true` 后，响应为 SSE 事件流，每个事件形如 `data: {...}`，最后以 `data: [DONE]` 结束。上面 JavaScript 示例可按如下方式逐块读取：

```javascript
const reader = response.body.getReader()
const decoder = new TextDecoder()

while (true) {
  const { done, value } = await reader.read()
  if (done) break
  const chunk = decoder.decode(value, { stream: true })
  for (const line of chunk.split('\n')) {
    if (!line.startsWith('data:')) continue
    const payload = line.slice(5).trim()
    if (payload === '[DONE]') continue
    const event = JSON.parse(payload)
    process.stdout?.write?.(event.choices?.[0]?.delta?.content ?? '')
  }
}
```

### 图片输入（多模态）

支持视觉的模型可在 `content` 中传入多段内容，图片既可以是公网 URL，也可以是 Base64 Data URI：

```json
{
  "model": "{{MODEL}}",
  "messages": [
    {
      "role": "user",
      "content": [
        { "type": "text", "text": "这张图片里是什么颜色？" },
        {
          "type": "image_url",
          "image_url": { "url": "data:image/png;base64,..." }
        }
      ]
    }
  ]
}
```

### 联网搜索

对支持搜索的渠道，可携带 `web_search_options`：

```json
{
  "model": "{{MODEL}}",
  "messages": [{ "role": "user", "content": "今天有什么重要新闻？" }],
  "web_search_options": { "search_context_size": "low" }
}
```

是否真正返回搜索引用取决于上游模型与渠道配置；该参数对不支持的渠道通常会被忽略。

## 5. 语音接口

### 语音识别（ASR）

**端点**：`POST /v1/audio/transcriptions`（部分渠道也支持 `/v1/audio/translations`），`multipart/form-data` 表单：

| 字段 | 说明 |
| --- | --- |
| `model` | 语音识别模型，例如 `asr-1.0` |
| `file` | 音频文件 |
| `response_format` | `json` / `text` |
| `language` | 可选，例如 `zh` |

### 语音合成（TTS）

**端点**：`POST /v1/audio/speech`

```json
{
  "model": "speech-2.8-turbo",
  "input": "你好，这是语音合成测试。",
  "voice": "male-qn-qingse",
  "response_format": "mp3",
  "speed": 1.0
}
```

返回值为音频二进制流。TTS 能否正常出音频取决于该模型所在渠道是否完成协议适配；若渠道为透传模式，可能需要在服务端补充字段转换。

## 6. 常用端点

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| `GET` | `/v1/models` | 可用模型列表 |
| `POST` | `/v1/chat/completions` | 对话补全（支持流式） |
| `POST` | `/v1/audio/transcriptions` | 语音识别 |
| `POST` | `/v1/audio/speech` | 语音合成 |
| `GET` | `/api/status` | 站点状态与导航配置 |
| `GET` | `/api/pricing` | 模型价格 |
| `GET` | `/api/rankings` | 排行榜数据 |

## 7. 控制台功能对照

| 页面 | 用途 |
| --- | --- |
| 概览 | 账户额度、请求统计、快捷入口 |
| 实验场 | 对话 / 语音识别 / 语音合成三种模式的在线调试 |
| API 密钥 | 创建、查看与删除网关密钥 |
| 使用日志 | 逐条请求明细，含 token 与费用 |
| 用量分析 | 按模型与日期聚合的统计视图 |
| 审计日志 | 管理操作审计记录 |
| 任务日志 | 异步任务执行记录 |
| 钱包 | 额度、兑换码与邀请码 |
| 管理 | 渠道、模型、用户、订阅、任务插件与系统设置 |

## 8. 常见问题

**如何查看每次调用的费用？**
在「使用日志」查看逐条请求，包含模型、token 数、计费与耗时；「用量分析」提供聚合视图。

**可以用哪些 SDK？**
任何兼容 OpenAI 协议的 SDK 都可以，只需将 Base URL 设置为本站地址并填入网关密钥。

**密钥泄露了怎么办？**
立即在「API 密钥」页面删除该密钥并创建新密钥；旧密钥会立刻失效。

**流式请求为什么没有内容？**
确认请求头包含 `Content-Type: application/json`，且客户端按 SSE 协议解析 `data:` 行；部分模型不支持流式输出，可先关闭 `stream` 验证。

## 9. 获取帮助

- 模型能力、价格与可用分组请查看「模型广场」。
- 后端配置项说明见「系统设置」中对应小节的字段描述。
- 站点公告与常见问题可能由管理员在后台自定义。
