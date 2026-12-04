import crypto from "crypto"

function encryptionKey(): Buffer {
  const raw = process.env.CREATOR_ENGAGEMENT_PII_KEY || ""
  if (!/^[a-f0-9]{64}$/i.test(raw)) throw new Error("CREATOR_ENGAGEMENT_PII_KEY must be a 32-byte hexadecimal key")
  return Buffer.from(raw, "hex")
}

export function encryptCreatorEngagementPrivate(value: Record<string, unknown>): string {
  const key = encryptionKey()
  const nonce = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv("aes-256-gcm", key, nonce)
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()])
  return Buffer.concat([Buffer.from([1]), nonce, cipher.getAuthTag(), ciphertext]).toString("base64")
}

export function decryptCreatorEngagementPrivate(value: string): Record<string, unknown> {
  const payload = Buffer.from(value, "base64")
  if (payload.length < 30 || payload[0] !== 1) throw new Error("Invalid encrypted creator profile")
  const nonce = payload.subarray(1, 13)
  const tag = payload.subarray(13, 29)
  const ciphertext = payload.subarray(29)
  const decipher = crypto.createDecipheriv("aes-256-gcm", encryptionKey(), nonce)
  decipher.setAuthTag(tag)
  return JSON.parse(Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8")) as Record<string, unknown>
}
