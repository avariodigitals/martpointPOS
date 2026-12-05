export const revalidate = 300

import type { Metadata } from "next"
import { Header } from "@/components/layout/header"
import { Footer } from "@/components/layout/footer"
import { Check, Wrench, Bug, Clock3, Sparkles, Play } from "lucide-react"
import { ProductUpdatesFeed } from "@/components/product-updates/product-updates-feed"
import { ProductUpdateRequestForm } from "@/components/product-updates/product-update-request-form"
import { defaultProductUpdates, defaultProductUpdatesSettings, type ProductUpdate, type ProductUpdateRequest, type ProductUpdatesSettings } from "@/lib/product-updates"
import { isSupabaseConfigured, supabase } from "@/lib/supabase"

const categoryInfo = [
  { id: "feature", label: "New features", detail: "Brand new things to do", icon: Sparkles },
  { id: "improvement", label: "Improvements", detail: "Better in the details", icon: Wrench },
  { id: "fix", label: "Fixes", detail: "Smoother, more reliable days", icon: Bug },
  { id: "roadmap", label: "In progress", detail: "A look at what’s ahead", icon: Clock3 },
] as const

async function getContent() {
  if (!isSupabaseConfigured()) return { updates: defaultProductUpdates, settings: defaultProductUpdatesSettings, approvedRequests: [] as ProductUpdateRequest[] }
  const [{ data: rows, error }, { data: settingRow }, { data: requestRows, error: requestsError }] = await Promise.all([
    supabase.from("product_updates").select("*").eq("status", "published").order("published_at", { ascending: false }).order("sort_order", { ascending: true }),
    supabase.from("product_updates_settings").select("content").eq("id", 1).maybeSingle(),
    supabase.from("product_update_requests").select("id,title,description,created_at,reviewed_at,status").eq("status", "approved").order("reviewed_at", { ascending: false }),
  ])
  if (error || requestsError) {
    console.error("[Product Updates page]", error || requestsError)
    return { updates: defaultProductUpdates, settings: defaultProductUpdatesSettings, approvedRequests: [] as ProductUpdateRequest[] }
  }
  const updates: ProductUpdate[] = rows?.length ? rows.map((row) => ({
    id: String(row.id),
    title: String(row.title || ""),
    description: String(row.description || ""),
    category: row.category,
    publishedAt: String(row.published_at || ""),
    status: "published",
    imageUrl: String(row.image_url || ""),
    imageAlt: String(row.image_alt || ""),
    videoUrl: String(row.video_url || ""),
    sortOrder: Number(row.sort_order || 0),
  })) : defaultProductUpdates
  const settings = { ...defaultProductUpdatesSettings, ...((settingRow?.content || {}) as Partial<ProductUpdatesSettings>) }
  const approvedRequests: ProductUpdateRequest[] = (requestRows || []).map((row) => ({
    id: String(row.id), name: "", email: "", businessName: "", title: String(row.title || ""), description: String(row.description || ""),
    status: "approved", createdAt: String(row.created_at || ""), reviewedAt: row.reviewed_at ? String(row.reviewed_at) : null,
  }))
  return { updates, settings, approvedRequests }
}

export async function generateMetadata(): Promise<Metadata> {
  const { settings } = await getContent()
  return {
    title: settings.metaTitle,
    description: settings.metaDescription,
    alternates: { canonical: "/product-updates" },
    openGraph: {
      title: settings.metaTitle,
      description: settings.metaDescription,
      url: "https://martpoint.com.ng/product-updates",
      type: "website",
    },
    twitter: { card: "summary_large_image", title: settings.metaTitle, description: settings.metaDescription },
  }
}

function videoEmbedUrl(url: string) {
  try {
    const parsed = new URL(url)
    if (parsed.hostname === "youtube.com" || parsed.hostname === "www.youtube.com") {
      const id = parsed.searchParams.get("v")
      if (id) return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}`
    }
    if (parsed.hostname === "youtu.be") return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(parsed.pathname.slice(1))}`
    if (parsed.hostname === "vimeo.com" || parsed.hostname === "www.vimeo.com") {
      const id = parsed.pathname.split("/").filter(Boolean).pop()
      if (id && /^\d+$/.test(id)) return `https://player.vimeo.com/video/${id}`
    }
  } catch { return "" }
  return ""
}

function Media({ update }: { update: ProductUpdate }) {
  if (update.videoUrl) {
    const embed = videoEmbedUrl(update.videoUrl)
    return embed
      ? <div className="aspect-video overflow-hidden rounded-2xl bg-slate-950"><iframe src={embed} title={update.title} className="h-full w-full" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowFullScreen /></div>
      : <video src={update.videoUrl} controls playsInline preload="metadata" className="max-h-[520px] w-full rounded-2xl bg-slate-950" />
  }
  if (update.imageUrl) return <img src={update.imageUrl} alt={update.imageAlt || update.title} className="max-h-[520px] w-full rounded-2xl bg-slate-100 object-cover" />
  return null
}

export default async function ProductUpdatesPage() {
  const { updates, settings, approvedRequests } = await getContent()
  const counts = Object.fromEntries(categoryInfo.map(({ id }) => [id, updates.filter((update) => update.category === id).length]))
  const latestDate = updates.map((update) => update.publishedAt).filter(Boolean).sort().slice(-1)[0]

  return <>
    <Header />
    <main className="flex-1 bg-[#f8fafb] text-slate-950">
      <section className="relative overflow-hidden border-b border-slate-200 bg-white">
        <div className="pointer-events-none absolute -right-40 -top-48 h-[520px] w-[520px] rounded-full bg-retail-soft blur-3xl" />
        <div className="container-martpoint relative py-16 md:py-24 lg:py-28">
          <div className="mx-auto max-w-4xl text-center">
            <span className="inline-flex items-center gap-2 rounded-full border border-retail-muted bg-retail-soft px-3 py-1.5 text-xs font-bold uppercase tracking-[.16em] text-retail"><span className="h-1.5 w-1.5 rounded-full bg-retail" />{settings.eyebrow}</span>
            <h1 className="mx-auto mt-6 max-w-3xl text-4xl font-bold tracking-[-.045em] text-slate-950 md:text-6xl md:leading-[1.04]">{settings.title}</h1>
            <p className="mx-auto mt-6 max-w-2xl text-lg leading-8 text-slate-600">{settings.description}</p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3 text-sm text-slate-500"><span className="inline-flex items-center gap-2 rounded-full bg-slate-100 px-4 py-2"><Check className="h-4 w-4 text-retail" />Product releases</span>{latestDate && <span className="rounded-full bg-slate-100 px-4 py-2">Updated {new Date(`${latestDate}T12:00:00`).toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric" })}</span>}</div>
          </div>
        </div>
      </section>

      <section className="container-martpoint py-10 md:py-14">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
          {categoryInfo.map(({ id, label, detail, icon: Icon }) => <div key={id} className="rounded-2xl border border-slate-200 bg-white p-4 md:p-5"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-retail-soft text-retail"><Icon className="h-4 w-4" /></span><p className="mt-4 text-2xl font-bold tracking-tight">{counts[id] || 0}</p><h2 className="mt-1 text-sm font-semibold">{label}</h2><p className="mt-1 hidden text-xs text-slate-500 sm:block">{detail}</p></div>)}
        </div>
      </section>

      {settings.featuredVideoUrl && <section className="container-martpoint pb-12"><div className="grid items-center gap-8 rounded-3xl bg-[#023047] p-5 text-white md:grid-cols-[.85fr_1.15fr] md:p-10"><div><span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[.18em] text-retail-muted"><Play className="h-4 w-4" />A quick look</span><h2 className="mt-4 text-2xl font-bold md:text-3xl">{settings.featuredVideoTitle}</h2><p className="mt-3 max-w-md leading-7 text-white/70">{settings.featuredVideoDescription}</p></div><Media update={{ id: "featured-video", title: settings.featuredVideoTitle, videoUrl: settings.featuredVideoUrl, imageUrl: "", imageAlt: "", description: "", category: "feature", publishedAt: "", status: "published", sortOrder: 0 }} /></div></section>}

      <section className="container-martpoint pb-20 md:pb-28">
        <ProductUpdatesFeed updates={updates} categories={categoryInfo.map(({ id, label }) => ({ id, label }))} eyebrow={settings.feedEyebrow} title={settings.feedTitle} />
      </section>

      {approvedRequests.length > 0 && <section className="border-t border-slate-200 bg-white py-14 md:py-20"><div className="container-martpoint"><div className="mx-auto max-w-5xl"><p className="text-xs font-bold uppercase tracking-[.16em] text-retail">From the community</p><h2 className="mt-2 text-3xl font-bold tracking-tight">Ideas we’re exploring</h2><p className="mt-2 max-w-2xl text-slate-600">These suggestions were shared by MartPoint users and approved by our team to appear here.</p><div className="mt-7 grid gap-4 md:grid-cols-2">{approvedRequests.map((request) => <article key={request.id} className="rounded-2xl border border-slate-200 bg-[#f8fafb] p-5 md:p-6"><span className="inline-flex rounded-full bg-violet-50 px-2.5 py-1 text-xs font-semibold text-violet-800">Community idea</span><h3 className="mt-4 text-lg font-bold text-slate-950">{request.title}</h3><p className="mt-2 whitespace-pre-line text-sm leading-6 text-slate-600">{request.description}</p></article>)}</div></div></div></section>}

      <section className="border-t border-retail-muted bg-retail-soft py-14 md:py-20"><div className="container-martpoint"><div className="flex flex-col items-start justify-between gap-7 rounded-3xl bg-white p-7 shadow-sm md:flex-row md:items-center md:p-10"><div className="max-w-2xl"><p className="text-xs font-bold uppercase tracking-[.16em] text-retail">{settings.ctaEyebrow}</p><h2 className="mt-3 text-2xl font-bold tracking-tight md:text-3xl">{settings.ctaTitle}</h2><p className="mt-3 leading-7 text-slate-600">{settings.ctaDescription}</p></div><ProductUpdateRequestForm settings={settings} /></div></div></section>
    </main>
    <Footer />
  </>
}
