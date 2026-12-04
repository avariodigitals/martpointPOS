import crypto from "crypto"
import { supabase } from "@/lib/supabase"

const TIKTOK_TOKEN_URL = "https://open.tiktokapis.com/v2/oauth/token/"

type TikTokTokenResponse = {
  access_token?: string
  refresh_token?: string
  expires_in?: number
  refresh_expires_in?: number
  open_id?: string
  scope?: string
  error?: string
  error_description?: string
}

function encryptionKey(): Buffer {
  const encoded = process.env.CREATOR_SOCIAL_TOKEN_ENCRYPTION_KEY || ""
  const key = Buffer.from(encoded, "base64")
  if (key.length !== 32) throw new Error("CREATOR_SOCIAL_TOKEN_ENCRYPTION_KEY must be a base64-encoded 32-byte key")
  return key
}

export function encryptSocialToken(value: string): string {
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv("aes-256-gcm", encryptionKey(), iv)
  const ciphertext = Buffer.concat([cipher.update(value, "utf8"), cipher.final()])
  return [iv, cipher.getAuthTag(), ciphertext].map((part) => part.toString("base64url")).join(".")
}

export function decryptSocialToken(value: string): string {
  const [ivText, tagText, cipherText] = value.split(".")
  if (!ivText || !tagText || !cipherText) throw new Error("Stored social token is malformed")
  const decipher = crypto.createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(ivText, "base64url"))
  decipher.setAuthTag(Buffer.from(tagText, "base64url"))
  return Buffer.concat([decipher.update(Buffer.from(cipherText, "base64url")), decipher.final()]).toString("utf8")
}

export function tiktokConfigured(): boolean {
  return Boolean(process.env.TIKTOK_CLIENT_KEY && process.env.TIKTOK_CLIENT_SECRET && process.env.CREATOR_SOCIAL_TOKEN_ENCRYPTION_KEY)
}

export function tiktokRedirectUri(): string {
  const base = (process.env.NEXT_PUBLIC_SITE_URL || "https://martpoint.com.ng").replace(/\/$/, "")
  return `${base}/api/creator/social-accounts/tiktok/callback`
}

export function parseTikTokVideoId(contentUrl: string): string | null {
  try {
    const url = new URL(contentUrl)
    if (!/(^|\.)tiktok\.com$/i.test(url.hostname)) return null
    return url.pathname.match(/\/video\/(\d+)/)?.[1] ?? null
  } catch {
    return null
  }
}

export type SocialVideoVerification = {
  status: "VERIFIED" | "LIVE_UNVERIFIED" | "NOT_FOUND" | "MISMATCH" | "ERROR"
  verifiedHandle: string | null
  ownershipMatch: boolean
  notes: string
  provider: string
  publishedAt: string | null
  metrics: { views?: number; likes?: number; comments?: number; shares?: number } | null
}

const GRAPH_VERSION = process.env.META_GRAPH_VERSION || "v27.0"

function metaOEmbedUrl(endpoint: "instagram_oembed" | "oembed_video" | "oembed_post", url: string): string {
  const params = new URLSearchParams({ url })
  if (process.env.META_ACCESS_TOKEN) params.set("access_token", process.env.META_ACCESS_TOKEN)
  return `https://graph.facebook.com/${GRAPH_VERSION}/${endpoint}?${params}`
}

function parseYouTubeVideoId(value: string): string | null {
  try {
    const u = new URL(value)
    if (u.hostname === "youtu.be" || u.hostname.endsWith(".youtu.be")) return u.pathname.split("/").filter(Boolean)[0] || null
    if (!/(^|\.)youtube\.com$/i.test(u.hostname)) return null
    if (u.pathname === "/watch") return u.searchParams.get("v")
    return u.pathname.match(/^\/(?:shorts|embed|live)\/([^/?]+)/)?.[1] ?? null
  } catch { return null }
}

function platformHost(value: string, platform: string): boolean {
  try {
    const host = new URL(value).hostname.toLowerCase().replace(/^www\./, "")
    if (platform === "YOUTUBE") return host === "youtube.com" || host === "youtu.be" || host.endsWith(".youtube.com")
    if (platform === "INSTAGRAM") return host === "instagram.com" || host.endsWith(".instagram.com")
    if (platform === "FACEBOOK") return host === "facebook.com" || host.endsWith(".facebook.com") || host === "fb.watch"
    if (platform === "TIKTOK") return host === "tiktok.com" || host.endsWith(".tiktok.com")
    return false
  } catch { return false }
}

function profileHandle(profileUrl: string): string | null {
  try {
    const u = new URL(profileUrl)
    const host = u.hostname.toLowerCase().replace(/^www\./, "")
    if (host.includes("youtube.com")) return u.pathname.match(/^\/@([^/]+)/)?.[1] ?? u.pathname.match(/^\/(?:channel|c|user)\/([^/]+)/)?.[1] ?? null
    if (host.includes("instagram.com") || host.includes("tiktok.com")) return u.pathname.match(/^\/@?([^/]+)/)?.[1] ?? null
    if (host.includes("facebook.com")) return u.searchParams.get("id") ?? u.pathname.split("/").filter(Boolean).find((x) => !["profile.php", "watch", "reel", "videos", "posts", "permalink.php"].includes(x)) ?? null
  } catch { /* invalid profile URL */ }
  return null
}

function sameHandle(left: string | null | undefined, right: string | null | undefined): boolean {
  const normalize = (v: string | null | undefined) => (v || "").replace(/^@/, "").replace(/[^a-z0-9]/gi, "").toLowerCase()
  return Boolean(normalize(left) && normalize(left) === normalize(right))
}

async function getJson(url: string, init?: RequestInit): Promise<Record<string, unknown>> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 8000)
  try {
    const response = await fetch(url, { ...init, signal: controller.signal, cache: "no-store" })
    const body = await response.json().catch(() => ({})) as Record<string, unknown>
    if (!response.ok) throw new Error(String((body.error as { message?: string } | undefined)?.message || `HTTP ${response.status}`))
    return body
  } finally { clearTimeout(timer) }
}

async function verifyYouTube(url: string, profileUrl: string): Promise<SocialVideoVerification> {
  const videoId = parseYouTubeVideoId(url)
  const handle = profileHandle(profileUrl)
  if (!videoId) return { status: "ERROR", verifiedHandle: null, ownershipMatch: false, notes: "Could not identify a YouTube video ID.", provider: "YouTube", publishedAt: null, metrics: null }
  const apiKey = process.env.YOUTUBE_API_KEY
  if (apiKey) {
    const params = new URLSearchParams({ part: "snippet,statistics", id: videoId, key: apiKey })
    const body = await getJson(`https://youtube.googleapis.com/youtube/v3/videos?${params}`)
    const items = body.items as Array<Record<string, unknown>> | undefined
    const item = items?.[0]
    if (!item) return { status: "NOT_FOUND", verifiedHandle: null, ownershipMatch: false, notes: "YouTube did not return a public video for this URL.", provider: "YouTube Data API", publishedAt: null, metrics: null }
    const snippet = item.snippet as Record<string, unknown>
    const stats = item.statistics as Record<string, unknown> | undefined
    const channelId = String(snippet.channelId || "")
    let profileChannelId = handle?.startsWith("UC") ? handle : ""
    if (!profileChannelId && handle) {
      const lookup = new URLSearchParams({ part: "id", forHandle: handle, key: apiKey })
      const channels = await getJson(`https://youtube.googleapis.com/youtube/v3/channels?${lookup}`)
      profileChannelId = String(((channels.items as Array<Record<string, unknown>> | undefined)?.[0]?.id) || "")
    }
    const ownershipMatch = Boolean(profileChannelId && channelId === profileChannelId)
    const publishedAt = String(snippet.publishedAt || "") || null
    return {
      status: ownershipMatch ? "VERIFIED" : "MISMATCH",
      verifiedHandle: String(snippet.channelTitle || channelId) || null,
      ownershipMatch,
      notes: ownershipMatch ? "Public video and submitted channel ID match." : "Video is live, but its channel does not match the submitted YouTube profile or that profile could not be resolved.",
      provider: "YouTube Data API",
      publishedAt,
      metrics: { views: Number(stats?.viewCount || 0), likes: Number(stats?.likeCount || 0), comments: Number(stats?.commentCount || 0) },
    }
  }
  const oembed = await getJson(`https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`)
  const authorUrl = String(oembed.author_url || "")
  const author = profileHandle(authorUrl) || String(oembed.author_name || "")
  const ownershipMatch = Boolean(handle && sameHandle(handle, author))
  return { status: ownershipMatch ? "VERIFIED" : "LIVE_UNVERIFIED", verifiedHandle: author || null, ownershipMatch, notes: ownershipMatch ? "YouTube public oEmbed author matches the submitted profile." : "Video is live. Channel ownership could not be confirmed without a matching channel handle/API result.", provider: "YouTube oEmbed", publishedAt: null, metrics: null }
}

async function verifyYouTubeSubmissionBatch(
  rows: Array<{ id: string; videoId: string; profileUrl: string; startDate?: string | null }>,
  apiKey: string,
): Promise<Map<string, SocialVideoVerification>> {
  const results = new Map<string, SocialVideoVerification>()
  const channelIdsByHandle = new Map<string, string>()
  for (let offset = 0; offset < rows.length; offset += 50) {
    const batch = rows.slice(offset, offset + 50)
    const params = new URLSearchParams({ part: "snippet,statistics", id: batch.map((row) => row.videoId).join(","), key: apiKey })
    const body = await getJson(`https://youtube.googleapis.com/youtube/v3/videos?${params}`)
    const videos = body.items as Array<Record<string, unknown>> | undefined
    const byId = new Map((videos ?? []).map((video) => [String(video.id), video]))
    for (const row of batch) {
      const video = byId.get(row.videoId)
      if (!video) {
        results.set(row.id, { status: "NOT_FOUND", verifiedHandle: null, ownershipMatch: false, notes: "YouTube did not return a public video for this URL.", provider: "YouTube Data API", publishedAt: null, metrics: null })
        continue
      }
      const snippet = video.snippet as Record<string, unknown>
      const stats = video.statistics as Record<string, unknown> | undefined
      const channelId = String(snippet.channelId || "")
      const handle = profileHandle(row.profileUrl)
      let expectedChannelId = handle?.startsWith("UC") ? handle : ""
      if (!expectedChannelId && handle) {
        const normalizedHandle = handle.toLowerCase()
        expectedChannelId = channelIdsByHandle.get(normalizedHandle) || ""
        if (!expectedChannelId) {
          const lookup = new URLSearchParams({ part: "id", forHandle: handle, key: apiKey })
          const channels = await getJson(`https://youtube.googleapis.com/youtube/v3/channels?${lookup}`)
          expectedChannelId = String(((channels.items as Array<Record<string, unknown>> | undefined)?.[0]?.id) || "")
          if (expectedChannelId) channelIdsByHandle.set(normalizedHandle, expectedChannelId)
        }
      }
      const ownershipMatch = Boolean(expectedChannelId && channelId === expectedChannelId)
      const publishedAt = String(snippet.publishedAt || "") || null
      const predatesChallenge = Boolean(publishedAt && row.startDate && new Date(publishedAt).getTime() < new Date(row.startDate).getTime())
      results.set(row.id, {
        status: predatesChallenge ? "MISMATCH" : ownershipMatch ? "VERIFIED" : "MISMATCH",
        verifiedHandle: String(snippet.channelTitle || channelId) || null,
        ownershipMatch,
        notes: predatesChallenge
          ? "The video channel was checked, but the post was published before this challenge's start date."
          : ownershipMatch
            ? "Public video and submitted channel ID match."
            : "The video is public, but its channel does not match the submitted YouTube profile or that profile could not be resolved.",
        provider: "YouTube Data API",
        publishedAt,
        metrics: { views: Number(stats?.viewCount || 0), likes: Number(stats?.likeCount || 0), comments: Number(stats?.commentCount || 0) },
      })
    }
  }
  return results
}

async function verifyTikTok(url: string, profileUrl: string, creatorId: string): Promise<SocialVideoVerification> {
  const videoId = parseTikTokVideoId(url)
  const handle = profileHandle(profileUrl)
  if (!videoId) return { status: "ERROR", verifiedHandle: null, ownershipMatch: false, notes: "Could not identify a TikTok video ID.", provider: "TikTok", publishedAt: null, metrics: null }
  const { data: connection } = await supabase.from("creator_social_connections")
    .select("id, creator_id, platform_user_id, username, access_token_ciphertext, refresh_token_ciphertext, access_token_expires_at, refresh_token_expires_at")
    .eq("creator_id", creatorId).eq("platform", "TIKTOK").eq("status", "CONNECTED").maybeSingle()
  if (connection) {
    const refreshed = await refreshTikTokConnection(connection as Record<string, unknown>)
    const response = await fetch(`https://open.tiktokapis.com/v2/video/query/?fields=id,title,create_time,like_count,comment_count,share_count,view_count`, {
      method: "POST", headers: { Authorization: `Bearer ${refreshed.accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ filters: { video_ids: [videoId] } }), cache: "no-store",
    })
    const body = await response.json() as { data?: { videos?: Array<Record<string, unknown>> }; error?: { message?: string; code?: string } }
    if (!response.ok || (body.error?.code && body.error.code !== "ok")) throw new Error(body.error?.message || "TikTok video query failed")
    const video = body.data?.videos?.[0]
    const verifiedHandle = String(connection.username || "") || null
    const ownershipMatch = Boolean(video && sameHandle(handle, verifiedHandle))
    return {
      status: !video ? "MISMATCH" : ownershipMatch ? "VERIFIED" : "MISMATCH",
      verifiedHandle,
      ownershipMatch,
      notes: !video ? "TikTok's authorized video query did not find this video on the connected account." : ownershipMatch ? "TikTok authorized-account query confirms the video belongs to this connected creator." : "The connected TikTok account handle differs from the submitted profile.",
      provider: "TikTok Display API (authorized account)",
      publishedAt: video?.create_time ? new Date(Number(video.create_time) * 1000).toISOString() : null,
      metrics: video ? { views: Number(video.view_count || 0), likes: Number(video.like_count || 0), comments: Number(video.comment_count || 0), shares: Number(video.share_count || 0) } : null,
    }
  }
  const body = await getJson(`https://www.tiktok.com/oembed?url=${encodeURIComponent(url)}`)
  const author = String(body.author_unique_id || profileHandle(String(body.author_url || "")) || "")
  const ownershipMatch = Boolean(handle && sameHandle(handle, author))
  return { status: ownershipMatch ? "VERIFIED" : "LIVE_UNVERIFIED", verifiedHandle: author || null, ownershipMatch, notes: ownershipMatch ? "TikTok oEmbed author matches the submitted profile." : "TikTok video is live, but author ownership could not be confirmed without account authorization.", provider: "TikTok oEmbed", publishedAt: null, metrics: null }
}

async function verifyInstagram(url: string, profileUrl: string): Promise<SocialVideoVerification> {
  const handle = profileHandle(profileUrl)
  const accessToken = process.env.META_ACCESS_TOKEN
  const igBusinessId = process.env.IG_BUSINESS_ID
  if (accessToken && igBusinessId && handle) {
    try {
      const fields = `business_discovery.username(${handle}){username,media.limit(100){permalink,like_count,comments_count,timestamp,media_type}}`
      const params = new URLSearchParams({ fields, access_token: accessToken })
      const body = await getJson(`https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(igBusinessId)}?${params}`)
      const discovery = body.business_discovery as Record<string, unknown> | undefined
      const media = (discovery?.media as { data?: Array<Record<string, unknown>> } | undefined)?.data ?? []
      const canonical = (v: string) => { try { const u = new URL(v); return `${u.hostname.replace(/^www\./, "")}${u.pathname.replace(/\/$/, "")}`.toLowerCase() } catch { return "" } }
      const match = media.find((m) => canonical(String(m.permalink || "")) === canonical(url))
      if (discovery) return {
        status: match ? "VERIFIED" : "LIVE_UNVERIFIED",
        verifiedHandle: String(discovery.username || handle), ownershipMatch: Boolean(match),
        notes: match ? "Public professional-account media URL matches the submitted Instagram profile." : "Profile was found, but the submitted video URL was not in the available media window; manual review is needed.",
        provider: "Meta Instagram Graph API Business Discovery",
        publishedAt: match?.timestamp ? String(match.timestamp) : null,
        metrics: match ? { likes: Number(match.like_count || 0), comments: Number(match.comments_count || 0) } : null,
      }
    } catch (error) {
      const message = error instanceof Error ? error.message.slice(0, 240) : "Graph API unavailable"
      await getJson(metaOEmbedUrl("instagram_oembed", url))
      return { status: "LIVE_UNVERIFIED", verifiedHandle: null, ownershipMatch: false, notes: `Public Instagram content is live; Business Discovery was unavailable (${message}). Manual ownership and metric review is needed.`, provider: "Meta Instagram oEmbed", publishedAt: null, metrics: null }
    }
  }
  await getJson(metaOEmbedUrl("instagram_oembed", url))
  return { status: "LIVE_UNVERIFIED", verifiedHandle: null, ownershipMatch: false, notes: "Instagram oEmbed confirms public content availability; author and engagement metrics require Instagram Graph API Business Discovery access. Personal/private accounts need manual evidence.", provider: "Meta Instagram oEmbed", publishedAt: null, metrics: null }
}

function facebookObjectId(url: string): string | null {
  try {
    const u = new URL(url)
    const path = u.pathname
    return u.searchParams.get("v") || u.searchParams.get("story_fbid") || path.match(/\/(?:videos?|posts|reel)\/(\d+)/)?.[1] || null
  } catch { return null }
}

async function verifyFacebook(url: string, profileUrl: string): Promise<SocialVideoVerification> {
  const isVideo = /\/(?:videos?|reel|watch)(?:\/|\?|$)/i.test(new URL(url).pathname + new URL(url).search)
  const embedEndpoint = isVideo ? "oembed_video" : "oembed_post"
  await getJson(metaOEmbedUrl(embedEndpoint, url))
  const accessToken = process.env.META_ACCESS_TOKEN
  const postId = facebookObjectId(url)
  if (accessToken && postId) {
    try {
      const params = new URLSearchParams({ fields: "id,from,created_time,views,likes.summary(true),comments.summary(true)", access_token: accessToken })
      const body = await getJson(`https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(postId)}?${params}`)
      const from = body.from as Record<string, unknown> | undefined
      const handle = profileHandle(profileUrl)
      const verifiedHandle = String(from?.name || from?.id || "") || null
      const ownershipMatch = Boolean(from && (sameHandle(handle, String(from.id || "")) || sameHandle(handle, String(from.name || ""))))
      return {
        status: ownershipMatch ? "VERIFIED" : "MISMATCH", verifiedHandle, ownershipMatch,
        notes: ownershipMatch ? "Meta returned a Page author matching the submitted Facebook profile." : "Video is live, but the Page author did not match the submitted profile or could not be resolved.",
        provider: "Meta Graph API",
        publishedAt: String(body.created_time || "") || null,
        metrics: { views: Number(body.views || 0), likes: Number((body.likes as { summary?: { total_count?: number } } | undefined)?.summary?.total_count || 0), comments: Number((body.comments as { summary?: { total_count?: number } } | undefined)?.summary?.total_count || 0) },
      }
    } catch (error) {
      const message = error instanceof Error ? error.message.slice(0, 240) : "Graph API unavailable"
      return { status: "LIVE_UNVERIFIED", verifiedHandle: null, ownershipMatch: false, notes: `Public Facebook content is live; Page author and metrics could not be read (${message}). Manual review is needed.`, provider: "Meta oEmbed", publishedAt: null, metrics: null }
    }
  }
  return { status: "LIVE_UNVERIFIED", verifiedHandle: null, ownershipMatch: false, notes: `Meta ${embedEndpoint} confirms this Facebook post is public. The current token/API access cannot verify its Page author or private reach metrics; manual evidence is needed.`, provider: "Meta oEmbed", publishedAt: null, metrics: null }
}

export async function verifyCreatorVideo(
  videoUrl: string,
  profileUrl: string,
  platform: string,
  creatorId: string,
  requiredPublishedAfter?: string | null,
): Promise<SocialVideoVerification> {
  if (!platformHost(videoUrl, platform) || !platformHost(profileUrl, platform)) {
    return { status: "ERROR", verifiedHandle: null, ownershipMatch: false, notes: "The profile and sample video must use the same supported platform.", provider: "URL validation", publishedAt: null, metrics: null }
  }
  try {
    let result: SocialVideoVerification
    if (platform === "YOUTUBE") result = await verifyYouTube(videoUrl, profileUrl)
    else if (platform === "INSTAGRAM") result = await verifyInstagram(videoUrl, profileUrl)
    else if (platform === "FACEBOOK") result = await verifyFacebook(videoUrl, profileUrl)
    else if (platform === "TIKTOK") result = await verifyTikTok(videoUrl, profileUrl, creatorId)
    else return { status: "ERROR", verifiedHandle: null, ownershipMatch: false, notes: "Automated checks are available for TikTok, Instagram, YouTube and Facebook.", provider: "URL validation", publishedAt: null, metrics: null }
    if (requiredPublishedAfter) {
      if (result.publishedAt && new Date(result.publishedAt).getTime() < new Date(requiredPublishedAfter).getTime()) {
        return { ...result, status: "MISMATCH", notes: `${result.notes} The post was published before this challenge's start date.` }
      }
      if (!result.publishedAt && result.status !== "NOT_FOUND" && result.status !== "ERROR") {
        return { ...result, status: "LIVE_UNVERIFIED", notes: `${result.notes} The platform did not expose the publish date, so challenge timing needs manual review.` }
      }
    }
    return result
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 400) : "Platform check failed"
    return { status: "ERROR", verifiedHandle: null, ownershipMatch: false, notes: message, provider: platform, publishedAt: null, metrics: null }
  }
}

export async function persistCreatorSubmissionVerification(submissionId: string, result: SocialVideoVerification) {
  const now = new Date().toISOString()
  const { error } = await supabase.from("creator_submissions").update({
    verification_status: result.status,
    verified_handle: result.verifiedHandle,
    ownership_match: result.ownershipMatch,
    verification_notes: result.notes.slice(0, 2000),
    verification_provider: result.provider,
    verified_at: now,
    verified_published_at: result.publishedAt,
  }).eq("id", submissionId)
  if (error) throw new Error(error.message)

  if (result.metrics && Object.values(result.metrics).some((v) => v != null)) {
    const values = {
      views: result.metrics.views ?? null,
      likes: result.metrics.likes ?? null,
      comments: result.metrics.comments ?? null,
      shares: result.metrics.shares ?? null,
    }
    const label = `${result.provider}-auto-sync`
    const { data: previous } = await supabase.from("creator_submission_metrics")
      .select("views, likes, comments, shares")
      .eq("submission_id", submissionId).eq("source", "API").eq("snapshot_label", label)
      .order("captured_at", { ascending: false }).limit(1).maybeSingle()
    if (!previous || Number(previous.views ?? -1) !== Number(values.views ?? -1) ||
      Number(previous.likes ?? -1) !== Number(values.likes ?? -1) ||
      Number(previous.comments ?? -1) !== Number(values.comments ?? -1) ||
      Number(previous.shares ?? -1) !== Number(values.shares ?? -1)) {
      const { error: metricError } = await supabase.from("creator_submission_metrics").insert({
        submission_id: submissionId, source: "API", verified: result.ownershipMatch,
        snapshot_label: label, ...values,
      })
      if (metricError) throw new Error(metricError.message)
    }
  }
}

export async function verifyAndStoreCreatorSubmission(input: {
  submissionId: string; creatorId: string; platform: string; contentUrl: string;
  profileUrl: string; challengeStartDate?: string | null;
}): Promise<SocialVideoVerification> {
  const result = await verifyCreatorVideo(
    input.contentUrl, input.profileUrl, input.platform, input.creatorId, input.challengeStartDate,
  )
  await persistCreatorSubmissionVerification(input.submissionId, result)
  return result
}

export async function refreshTikTokConnection(connection: Record<string, unknown>): Promise<{ accessToken: string; connection: Record<string, unknown> }> {
  const expiresAt = connection.access_token_expires_at ? new Date(String(connection.access_token_expires_at)).getTime() : 0
  if (expiresAt > Date.now() + 5 * 60_000) {
    return { accessToken: decryptSocialToken(String(connection.access_token_ciphertext)), connection }
  }
  if (!connection.refresh_token_ciphertext || !process.env.TIKTOK_CLIENT_KEY || !process.env.TIKTOK_CLIENT_SECRET) {
    throw new Error("TikTok authorization needs to be renewed")
  }
  const form = new URLSearchParams({
    client_key: process.env.TIKTOK_CLIENT_KEY,
    client_secret: process.env.TIKTOK_CLIENT_SECRET,
    grant_type: "refresh_token",
    refresh_token: decryptSocialToken(String(connection.refresh_token_ciphertext)),
  })
  const response = await fetch(TIKTOK_TOKEN_URL, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: form, cache: "no-store" })
  const token = await response.json() as TikTokTokenResponse
  if (!response.ok || !token.access_token || !token.refresh_token) throw new Error(token.error_description || "TikTok token refresh failed")
  const updated = {
    access_token_ciphertext: encryptSocialToken(token.access_token),
    refresh_token_ciphertext: encryptSocialToken(token.refresh_token),
    access_token_expires_at: new Date(Date.now() + Number(token.expires_in || 0) * 1000).toISOString(),
    refresh_token_expires_at: new Date(Date.now() + Number(token.refresh_expires_in || 0) * 1000).toISOString(),
    scopes: (token.scope || "").split(",").filter(Boolean),
    status: "CONNECTED",
    updated_at: new Date().toISOString(),
    last_sync_error: null,
  }
  const { error } = await supabase.from("creator_social_connections").update(updated).eq("id", String(connection.id))
  if (error) throw new Error("Could not save refreshed TikTok authorization")
  return { accessToken: token.access_token, connection: { ...connection, ...updated } }
}

export async function syncTikTokMetrics(): Promise<{ connections: number; checked: number; snapshots: number; errors: number }> {
  const stats = { connections: 0, checked: 0, snapshots: 0, errors: 0 }
  const { data: connections, error } = await supabase.from("creator_social_connections")
    .select("id, creator_id, platform_user_id, username, access_token_ciphertext, refresh_token_ciphertext, access_token_expires_at, refresh_token_expires_at, status")
    .eq("platform", "TIKTOK").eq("status", "CONNECTED").limit(200)
  if (error) throw new Error(error.message)
  for (const initial of connections ?? []) {
    stats.connections++
    try {
      const refreshed = await refreshTikTokConnection(initial as Record<string, unknown>)
      const { data: submissions, error: submissionsError } = await supabase.from("creator_submissions")
        .select("id, content_url, challenge_id").eq("creator_id", initial.creator_id).eq("platform", "TIKTOK")
        .in("status", ["SUBMITTED", "UNDER_REVIEW", "APPROVED"]).order("submitted_at", { ascending: false }).limit(100)
      if (submissionsError) throw new Error(submissionsError.message)
      const { data: profile } = await supabase.from("creator_social_profiles").select("profile_url")
        .eq("creator_id", initial.creator_id).eq("platform", "TIKTOK").limit(1).maybeSingle()
      const challengeIds = [...new Set((submissions ?? []).map((submission) => String(submission.challenge_id)))]
      const { data: challengeRows } = challengeIds.length
        ? await supabase.from("creator_challenges").select("id, start_date").in("id", challengeIds)
        : { data: [] }
      const challengeStarts = new Map((challengeRows ?? []).map((challenge) => [String(challenge.id), challenge.start_date as string | null]))
      const mapped = (submissions ?? []).map((submission) => ({ submission, videoId: parseTikTokVideoId(String(submission.content_url || "")) })).filter((x): x is { submission: typeof x.submission; videoId: string } => Boolean(x.videoId))
      for (let offset = 0; offset < mapped.length; offset += 20) {
        const batch = mapped.slice(offset, offset + 20)
        const fields = "id,create_time,like_count,comment_count,share_count,view_count"
        const response = await fetch(`https://open.tiktokapis.com/v2/video/query/?fields=${fields}`, {
          method: "POST", headers: { Authorization: `Bearer ${refreshed.accessToken}`, "Content-Type": "application/json" },
          body: JSON.stringify({ filters: { video_ids: batch.map((item) => item.videoId) } }), cache: "no-store",
        })
        const result = await response.json() as { data?: { videos?: Array<{ id: string; create_time?: number; view_count?: number; like_count?: number; comment_count?: number; share_count?: number }> }; error?: { code?: string; message?: string } }
        if (!response.ok || (result.error?.code && result.error.code !== "ok")) throw new Error(result.error?.message || "TikTok metrics request failed")
        const byId = new Map((result.data?.videos || []).map((video) => [video.id, video]))
        for (const item of batch) {
          stats.checked++
          const video = byId.get(item.videoId)
          const handle = String(initial.username || "") || null
          const ownershipMatch = Boolean(video && profile && sameHandle(profileHandle(String(profile.profile_url)), handle))
          const publishedAt = video?.create_time ? new Date(Number(video.create_time) * 1000).toISOString() : null
          const startDate = challengeStarts.get(String(item.submission.challenge_id))
          const predatesChallenge = Boolean(publishedAt && startDate && new Date(publishedAt).getTime() < new Date(startDate).getTime())
          const verification: SocialVideoVerification = {
            status: !video ? "NOT_FOUND" : ownershipMatch && !predatesChallenge ? "VERIFIED" : "MISMATCH",
            verifiedHandle: handle,
            ownershipMatch,
            notes: !video ? "TikTok's authorized-account query did not find this video on the connected creator account." : predatesChallenge ? "The post belongs to the connected account, but it was published before the challenge start date." : ownershipMatch ? "TikTok authorized-account query confirms the post belongs to the connected creator." : "Connected TikTok handle differs from the creator's registered profile.",
            provider: "TikTok Display API (authorized account)",
            publishedAt,
            metrics: video ? { views: Number(video.view_count || 0), likes: Number(video.like_count || 0), comments: Number(video.comment_count || 0), shares: Number(video.share_count || 0) } : null,
          }
          await persistCreatorSubmissionVerification(String(item.submission.id), verification)
          if (video) stats.snapshots++
        }
      }
      await supabase.from("creator_social_connections").update({ last_synced_at: new Date().toISOString(), last_sync_error: null, updated_at: new Date().toISOString() }).eq("id", initial.id)
    } catch (syncError) {
      stats.errors++
      const message = syncError instanceof Error ? syncError.message.slice(0, 500) : "Social metrics sync failed"
      await supabase.from("creator_social_connections").update({ last_sync_error: message, updated_at: new Date().toISOString() }).eq("id", initial.id)
      if (/authorization|refresh token|invalid_grant/i.test(message)) await supabase.from("creator_social_connections").update({ status: "REAUTH_REQUIRED" }).eq("id", initial.id)
    }
  }
  return stats
}

/** Syncs public YouTube, Instagram and Facebook post metrics; unsupported or
 * private content remains in manual-evidence review with an honest status. */
export async function syncPublicCreatorSubmissionMetrics(): Promise<{ checked: number; snapshots: number; errors: number }> {
  const stats = { checked: 0, snapshots: 0, errors: 0 }
  const platforms = ["YOUTUBE", "INSTAGRAM", "FACEBOOK"]
  const { data: submissions, error } = await supabase.from("creator_submissions")
    .select("id, creator_id, challenge_id, platform, content_url")
    .in("platform", platforms).in("status", ["SUBMITTED", "UNDER_REVIEW", "APPROVED"])
    .order("submitted_at", { ascending: false }).limit(200)
  if (error) throw new Error(error.message)
  const creatorIds = [...new Set((submissions ?? []).map((s) => s.creator_id as string))]
  const challengeIds = [...new Set((submissions ?? []).map((s) => s.challenge_id as string))]
  const [{ data: profiles }, { data: challenges }] = await Promise.all([
    creatorIds.length ? supabase.from("creator_social_profiles").select("creator_id, platform, profile_url").in("creator_id", creatorIds) : Promise.resolve({ data: [] }),
    challengeIds.length ? supabase.from("creator_challenges").select("id, start_date").in("id", challengeIds) : Promise.resolve({ data: [] }),
  ])
  const profileByCreatorPlatform = new Map((profiles ?? []).map((p) => [`${p.creator_id}:${p.platform}`, String(p.profile_url)]))
  const startByChallenge = new Map((challenges ?? []).map((c) => [String(c.id), c.start_date as string | null]))
  const allSubmissions = submissions ?? []
  const apiKey = process.env.YOUTUBE_API_KEY
  if (apiKey) {
    const allYoutube = allSubmissions.filter((submission) => submission.platform === "YOUTUBE")
    const youtubeRows = allYoutube.flatMap((submission) => {
      const profileUrl = profileByCreatorPlatform.get(`${submission.creator_id}:YOUTUBE`)
      const videoId = parseYouTubeVideoId(String(submission.content_url))
      return profileUrl && videoId ? [{ id: String(submission.id), videoId, profileUrl, startDate: startByChallenge.get(String(submission.challenge_id)) }] : []
    })
    const validIds = new Set(youtubeRows.map((row) => row.id))
    for (const submission of allYoutube) {
      if (validIds.has(String(submission.id))) continue
      stats.checked++
      stats.errors++
      await supabase.from("creator_submissions").update({
        verification_status: "ERROR", ownership_match: false,
        verification_notes: "A registered YouTube profile or valid public video ID is required for automatic verification.",
        verification_provider: "YouTube Data API", verified_at: new Date().toISOString(),
      }).eq("id", submission.id)
    }
    try {
      const verified = await verifyYouTubeSubmissionBatch(youtubeRows, apiKey)
      for (const row of youtubeRows) {
        stats.checked++
        const result = verified.get(row.id)
        if (!result) continue
        await persistCreatorSubmissionVerification(row.id, result)
        if (result.metrics) stats.snapshots++
      }
    } catch (error) {
      stats.errors += youtubeRows.length
      const notes = error instanceof Error ? error.message.slice(0, 1000) : "YouTube verification failed"
      for (const row of youtubeRows) await supabase.from("creator_submissions").update({
        verification_status: "ERROR", ownership_match: false, verification_notes: notes,
        verification_provider: "YouTube Data API", verified_at: new Date().toISOString(),
      }).eq("id", row.id)
    }
  }
  for (const submission of allSubmissions) {
    if (submission.platform === "YOUTUBE" && apiKey) continue
    stats.checked++
    const profileUrl = profileByCreatorPlatform.get(`${submission.creator_id}:${submission.platform}`)
    if (!profileUrl) continue
    try {
      const result = await verifyCreatorVideo(
        String(submission.content_url), profileUrl, String(submission.platform), String(submission.creator_id),
        startByChallenge.get(String(submission.challenge_id)),
      )
      await persistCreatorSubmissionVerification(String(submission.id), result)
      if (result.metrics) stats.snapshots++
    } catch (error) {
      stats.errors++
      const notes = error instanceof Error ? error.message.slice(0, 1000) : "Platform verification failed"
      await supabase.from("creator_submissions").update({
        verification_status: "ERROR", ownership_match: false, verification_notes: notes,
        verification_provider: String(submission.platform), verified_at: new Date().toISOString(),
      }).eq("id", submission.id)
    }
  }
  return stats
}

export async function syncCreatorSubmissionMetrics() {
  const [tiktok, other] = await Promise.all([syncTikTokMetrics(), syncPublicCreatorSubmissionMetrics()])
  return {
    connections: tiktok.connections,
    checked: tiktok.checked + other.checked,
    snapshots: tiktok.snapshots + other.snapshots,
    errors: tiktok.errors + other.errors,
  }
}
