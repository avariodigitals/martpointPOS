import { NextResponse } from "next/server"
import { revalidatePath } from "next/cache"
import { randomUUID } from "node:crypto"
import { isAdminAuthenticated } from "@/lib/admin-auth"
import { isSupabaseConfigured, supabase } from "@/lib/supabase"
import {
  defaultProductUpdates,
  defaultProductUpdatesSettings,
  type ProductUpdate,
  type ProductUpdateCategory,
  type ProductUpdatesSettings,
} from "@/lib/product-updates"

const categories: ProductUpdateCategory[] = ["feature", "improvement", "fix", "roadmap"]

function mapUpdate(row: Record<string, unknown>): ProductUpdate {
  return {
    id: String(row.id),
    title: String(row.title || ""),
    description: String(row.description || ""),
    category: categories.includes(row.category as ProductUpdateCategory) ? row.category as ProductUpdateCategory : "feature",
    publishedAt: String(row.published_at || ""),
    status: row.status === "published" ? "published" : "draft",
    imageUrl: String(row.image_url || ""),
    imageAlt: String(row.image_alt || ""),
    videoUrl: String(row.video_url || ""),
    sortOrder: Number(row.sort_order || 0),
  }
}

function toRow(update: ProductUpdate) {
  return {
    id: update.id,
    title: update.title,
    description: update.description,
    category: update.category,
    published_at: update.publishedAt,
    status: update.status,
    image_url: update.imageUrl,
    image_alt: update.imageAlt,
    video_url: update.videoUrl,
    sort_order: update.sortOrder,
    updated_at: new Date().toISOString(),
  }
}

function cleanUpdate(body: Record<string, unknown>, id: string): ProductUpdate {
  const category = categories.includes(body.category as ProductUpdateCategory) ? body.category as ProductUpdateCategory : "feature"
  const publishedAt = typeof body.publishedAt === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.publishedAt)
    ? body.publishedAt
    : new Date().toISOString().slice(0, 10)
  return {
    id,
    title: String(body.title || "").trim().slice(0, 180),
    description: String(body.description || "").trim().slice(0, 5000),
    category,
    publishedAt,
    status: body.status === "published" ? "published" : "draft",
    imageUrl: cleanUrl(body.imageUrl),
    imageAlt: String(body.imageAlt || "").trim().slice(0, 300),
    videoUrl: cleanUrl(body.videoUrl),
    sortOrder: Number.isFinite(Number(body.sortOrder)) ? Number(body.sortOrder) : 0,
  }
}

function cleanUrl(value: unknown): string {
  const url = String(value || "").trim().slice(0, 2000)
  if (!url) return ""
  if (url.startsWith("/")) return url.startsWith("//") ? "" : url
  try {
    const parsed = new URL(url)
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? url : ""
  } catch { return "" }
}

async function seedDefaultsIfEmpty() {
  const { count, error } = await supabase.from("product_updates").select("id", { count: "exact", head: true })
  if (error) throw error
  if (count === 0) {
    const { error: insertError } = await supabase.from("product_updates").insert(defaultProductUpdates.map(toRow))
    if (insertError) throw insertError
  }
}

function refreshPage() {
  revalidatePath("/product-updates")
  revalidatePath("/sitemap.xml")
}

export async function GET() {
  if (!await isAdminAuthenticated()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  if (!isSupabaseConfigured()) return NextResponse.json({ updates: defaultProductUpdates, settings: defaultProductUpdatesSettings, requests: [] })

  const [{ data: rows, error }, { data: settingsRow }, { data: requests, error: requestsError }] = await Promise.all([
    supabase.from("product_updates").select("*").order("published_at", { ascending: false }).order("sort_order", { ascending: true }),
    supabase.from("product_updates_settings").select("content").eq("id", 1).maybeSingle(),
    supabase.from("product_update_requests").select("id,name,email,business_name,title,description,status,created_at,reviewed_at").order("created_at", { ascending: false }),
  ])
  if (error || requestsError) {
    console.error("[Product Updates GET]", error || requestsError)
    return NextResponse.json({ error: "Could not load product updates or requests. Apply migrations 236 and 237 first." }, { status: 500 })
  }
  const updates = rows?.length ? rows.map((row) => mapUpdate(row)) : defaultProductUpdates
  const settings = { ...defaultProductUpdatesSettings, ...((settingsRow?.content || {}) as Partial<ProductUpdatesSettings>) }
  return NextResponse.json({ updates, settings, requests: requests || [] })
}

export async function PUT(request: Request) {
  if (!await isAdminAuthenticated()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  if (!isSupabaseConfigured()) return NextResponse.json({ error: "Supabase is not configured" }, { status: 500 })
  try {
    const body = await request.json()
    if (body.settings) {
      const settings = Object.fromEntries(Object.keys(defaultProductUpdatesSettings).map((key) => {
        const value = String(body.settings[key] ?? defaultProductUpdatesSettings[key as keyof ProductUpdatesSettings]).trim().slice(0, 2000)
        return [key, key === "featuredVideoUrl" || key === "ctaUrl" ? cleanUrl(value) : value]
      }))
      const { error } = await supabase.from("product_updates_settings").upsert({ id: 1, content: settings, updated_at: new Date().toISOString() })
      if (error) throw error
    } else {
      const update = cleanUpdate(body, String(body.id || ""))
      if (!update.id || !update.title) return NextResponse.json({ error: "An update ID and title are required" }, { status: 400 })
      await seedDefaultsIfEmpty()
      const { error } = await supabase.from("product_updates").update(toRow(update)).eq("id", update.id)
      if (error) throw error
    }
    refreshPage()
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error("[Product Updates PUT]", error)
    return NextResponse.json({ error: "Could not save product updates" }, { status: 500 })
  }
}

export async function POST(request: Request) {
  if (!await isAdminAuthenticated()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  if (!isSupabaseConfigured()) return NextResponse.json({ error: "Supabase is not configured" }, { status: 500 })
  try {
    await seedDefaultsIfEmpty()
    const body = await request.json()
    const update = cleanUpdate(body, randomUUID())
    if (!update.title) return NextResponse.json({ error: "A title is required" }, { status: 400 })
    const { error } = await supabase.from("product_updates").insert(toRow(update))
    if (error) throw error
    refreshPage()
    return NextResponse.json({ success: true, update })
  } catch (error) {
    console.error("[Product Updates POST]", error)
    return NextResponse.json({ error: "Could not create product update" }, { status: 500 })
  }
}

export async function DELETE(request: Request) {
  if (!await isAdminAuthenticated()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  if (!isSupabaseConfigured()) return NextResponse.json({ error: "Supabase is not configured" }, { status: 500 })
  const id = new URL(request.url).searchParams.get("id")
  if (!id) return NextResponse.json({ error: "An update ID is required" }, { status: 400 })
  try { await seedDefaultsIfEmpty() } catch (error) {
    console.error("[Product Updates DELETE seed]", error)
    return NextResponse.json({ error: "Could not prepare product updates" }, { status: 500 })
  }
  const { error } = await supabase.from("product_updates").delete().eq("id", id)
  if (error) {
    console.error("[Product Updates DELETE]", error)
    return NextResponse.json({ error: "Could not delete product update" }, { status: 500 })
  }
  refreshPage()
  return NextResponse.json({ success: true })
}
