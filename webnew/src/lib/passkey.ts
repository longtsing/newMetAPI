/**
 * 通行密钥（Passkey）辅助函数。
 *
 * 负责 Base64URL 与二进制之间的往返转换，并把服务端下发的凭证参数整理为
 * WebAuthn 接口可直接接收的结构。浏览器缺少原生 Base64 能力时退回 Node 的
 * Buffer 实现，便于在测试环境复用同一套代码。
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

type BufferShim = {
  from(input: string, encoding: string): { toString(encoding: string): string }
}

const PAD = '='

function scope(): typeof globalThis & { Buffer?: BufferShim } {
  return globalThis as typeof globalThis & { Buffer?: BufferShim }
}

function toBase64Text(text: string): string {
  const remaining = text.length % 4
  return remaining === 0 ? text : text + PAD.repeat(4 - remaining)
}

function decodeBase64(text: string): string {
  const env = scope()
  if (typeof env.atob === 'function') return env.atob(text)
  if (env.Buffer) return env.Buffer.from(text, 'base64').toString('binary')
  throw new Error('当前环境没有可用的 Base64 解码能力')
}

function encodeBase64(binary: string): string {
  const env = scope()
  if (typeof env.btoa === 'function') return env.btoa(binary)
  if (env.Buffer) return env.Buffer.from(binary, 'binary').toString('base64')
  throw new Error('当前环境没有可用的 Base64 编码能力')
}

export function base64UrlToArrayBuffer(value?: string | null): ArrayBuffer {
  if (!value) return new ArrayBuffer(0)

  const normalized = toBase64Text(value).replaceAll('-', '+').replaceAll('_', '/')
  const binary = decodeBase64(normalized)
  const bytes = new Uint8Array(binary.length)

  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes.buffer
}

export function arrayBufferToBase64Url(
  buffer?: ArrayBuffer | ArrayBufferLike | null
): string {
  if (!buffer) return ''

  const bytes = new Uint8Array(buffer)
  const chunkSize = 0x8000
  let binary = ''

  for (let start = 0; start < bytes.length; start += chunkSize) {
    const end = Math.min(start + chunkSize, bytes.length)
    binary += String.fromCharCode(...bytes.subarray(start, end))
  }

  return encodeBase64(binary)
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll(/=+$/g, '')
}

function pickPayload(payload: any, label: string): any {
  const candidate =
    payload?.publicKey ??
    payload?.PublicKey ??
    payload?.response ??
    payload?.Response

  if (!candidate) throw new Error(`服务端返回中没有 Passkey ${label}参数`)
  return candidate
}

function withDecodedIds(list: any[]): any[] {
  return list.map((item) => ({ ...item, id: base64UrlToArrayBuffer(item.id) }))
}

export function prepareCredentialCreationOptions(
  payload: any
): PublicKeyCredentialCreationOptions {
  const source = pickPayload(payload, '注册')
  const result: PublicKeyCredentialCreationOptions & Record<string, any> = {
    ...source,
    challenge: base64UrlToArrayBuffer(source.challenge),
    user: {
      ...source.user,
      id: base64UrlToArrayBuffer(source.user?.id),
    },
  }

  if (Array.isArray(source.excludeCredentials)) {
    result.excludeCredentials = withDecodedIds(source.excludeCredentials)
  }

  if (Array.isArray(source.attestationFormats) && source.attestationFormats.length === 0) {
    delete result.attestationFormats
  }

  return result
}

export function prepareCredentialRequestOptions(
  payload: any
): PublicKeyCredentialRequestOptions {
  const source = pickPayload(payload, '登录')
  const result: PublicKeyCredentialRequestOptions & Record<string, any> = {
    ...source,
    challenge: base64UrlToArrayBuffer(source.challenge),
  }

  if (Array.isArray(source.allowCredentials)) {
    result.allowCredentials = withDecodedIds(source.allowCredentials)
  }

  return result
}

function sharedFields(credential: PublicKeyCredential) {
  return {
    id: credential.id,
    rawId: arrayBufferToBase64Url(credential.rawId),
    type: credential.type,
    authenticatorAttachment: credential.authenticatorAttachment,
    clientExtensionResults: credential.getClientExtensionResults?.() ?? {},
  }
}

export function buildRegistrationResult(
  credential: PublicKeyCredential | null
): Record<string, any> | null {
  if (!credential) return null

  const attestation = credential.response as AuthenticatorAttestationResponse & {
    getTransports?: () => string[]
  }

  return {
    ...sharedFields(credential),
    response: {
      attestationObject: arrayBufferToBase64Url(attestation.attestationObject),
      clientDataJSON: arrayBufferToBase64Url(attestation.clientDataJSON),
      transports:
        typeof attestation.getTransports === 'function'
          ? attestation.getTransports()
          : undefined,
    },
  }
}

export function buildAssertionResult(
  credential: PublicKeyCredential | null
): Record<string, any> | null {
  if (!credential) return null

  const assertion = credential.response as AuthenticatorAssertionResponse

  return {
    ...sharedFields(credential),
    response: {
      authenticatorData: arrayBufferToBase64Url(assertion.authenticatorData),
      clientDataJSON: arrayBufferToBase64Url(assertion.clientDataJSON),
      signature: arrayBufferToBase64Url(assertion.signature),
      userHandle: assertion.userHandle
        ? arrayBufferToBase64Url(assertion.userHandle)
        : null,
    },
  }
}

export async function isPasskeySupported(): Promise<boolean> {
  if (typeof window === 'undefined') return false
  return Boolean(window.PublicKeyCredential)
}

export async function createCredential(
  options: PublicKeyCredentialCreationOptions,
  signal?: AbortSignal
) {
  return navigator.credentials.create({ publicKey: options, signal })
}

export async function getCredential(
  options: PublicKeyCredentialRequestOptions
) {
  return navigator.credentials.get({ publicKey: options })
}
