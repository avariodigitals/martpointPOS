"use client"

import { useMemo, useState } from "react"
import { ArrowUpRight, Bug, Check, ChevronDown, Clock3, Sparkles, Wrench } from "lucide-react"
import type { ProductUpdate, ProductUpdateCategory } from "@/lib/product-updates"

const pageSize = 8
const categoryMeta: Record<ProductUpdateCategory, { icon: typeof Sparkles; label: string; tone: string }> = {
  feature: { icon: Sparkles, label: "New feature", tone: "bg-retail-soft text-retail" },
  improvement: { icon: Wrench, label: "Improvement", tone: "bg-slate-100 text-slate-700" },
  fix: { icon: Bug, label: "Fix", tone: "bg-amber-50 text-amber-800" },
  roadmap: { icon: Clock3, label: "In progress", tone: "bg-violet-50 text-violet-800" },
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

function UpdateMedia({ update }: { update: ProductUpdate }) {
  if (update.videoUrl) {
    const embed = videoEmbedUrl(update.videoUrl)
    return embed ? <div className="mt-5 aspect-video overflow-hidden rounded-2xl bg-slate-950"><iframe src={embed} title={update.title} className="h-full w-full" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowFullScreen /></div> : <video src={update.videoUrl} controls playsInline preload="metadata" className="mt-5 max-h-[520px] w-full rounded-2xl bg-slate-950" />
  }
  return update.imageUrl ? <img src={update.imageUrl} alt={update.imageAlt || update.title} className="mt-5 max-h-[520px] w-full rounded-2xl bg-slate-100 object-cover" /> : null
}

export function ProductUpdatesFeed({ updates, categories, eyebrow, title }: { updates: ProductUpdate[]; categories: Array<{ id: ProductUpdateCategory; label: string }>; eyebrow: string; title: string }) {
  const [selected, setSelected] = useState<ProductUpdateCategory | "all">("all")
  const [selectedMonth, setSelectedMonth] = useState<string | "all">("all")
  const [visibleCount, setVisibleCount] = useState(pageSize)
  const months = useMemo(() => {
    const totals = new Map<string, number>()
    for (const update of updates) {
      const month = update.publishedAt.slice(0, 7)
      if (month) totals.set(month, (totals.get(month) || 0) + 1)
    }
    return Array.from(totals.entries()).sort(([a], [b]) => b.localeCompare(a))
  }, [updates])
  const filtered = useMemo(() => updates.filter((update) =>
    (selected === "all" || update.category === selected) &&
    (selectedMonth === "all" || update.publishedAt.startsWith(selectedMonth)),
  ), [selected, selectedMonth, updates])
  const visible = filtered.slice(0, visibleCount)

  function chooseFilter(category: ProductUpdateCategory | "all") {
    setSelected(category)
    setVisibleCount(pageSize)
  }

  function chooseMonth(month: string) {
    setSelectedMonth(month)
    setVisibleCount(pageSize)
  }

  function monthLabel(month: string) {
    return new Date(`${month}-01T12:00:00`).toLocaleDateString("en-NG", { month: "short", year: "numeric" })
  }

  return <div className="mx-auto max-w-5xl">
    <div className="mb-8 border-b border-slate-200 pb-6">
      <p className="text-xs font-bold uppercase tracking-[.16em] text-retail">{eyebrow}</p>
      <h2 className="mt-2 text-3xl font-bold tracking-tight">{title}</h2>
    </div>

    <div className="grid items-start gap-7 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-10">
      <aside className="lg:sticky lg:top-24 lg:self-start">
        <nav aria-label="Product updates by month" className="rounded-2xl border border-slate-200 bg-white p-4 md:p-5">
          <div className="mb-4"><h3 className="text-sm font-bold text-slate-900">Timeline</h3><p className="mt-1 text-xs text-slate-500">Browse releases by month</p></div>
          <div className="relative max-h-[55vh] space-y-1 overflow-y-auto pr-1">
            <div aria-hidden="true" className="absolute bottom-4 left-[11px] top-4 w-px bg-slate-200" />
            <button type="button" aria-pressed={selectedMonth === "all"} onClick={() => chooseMonth("all")} className={`relative flex w-full items-center gap-3 rounded-xl px-2.5 py-2.5 text-left text-sm transition ${selectedMonth === "all" ? "bg-retail-soft font-semibold text-retail" : "text-slate-600 hover:bg-slate-50"}`}><span className={`z-10 h-2.5 w-2.5 shrink-0 rounded-full ring-4 ring-white ${selectedMonth === "all" ? "bg-retail" : "bg-slate-300"}`} /><span className="flex-1">All months</span><span className="text-xs tabular-nums opacity-70">{updates.length}</span></button>
            {months.map(([month, count]) => <button type="button" aria-pressed={selectedMonth === month} key={month} onClick={() => chooseMonth(month)} className={`relative flex w-full items-center gap-3 rounded-xl px-2.5 py-2.5 text-left text-sm transition ${selectedMonth === month ? "bg-retail-soft font-semibold text-retail" : "text-slate-600 hover:bg-slate-50"}`}><span className={`z-10 h-2.5 w-2.5 shrink-0 rounded-full ring-4 ring-white ${selectedMonth === month ? "bg-retail" : "bg-slate-300"}`} /><span className="flex-1">{monthLabel(month)}</span><span className="text-xs tabular-nums opacity-70">{count}</span></button>)}
          </div>
        </nav>
      </aside>

      <div className="min-w-0">
        <div className="mb-6 flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Filter product updates by type">
          <button type="button" role="tab" aria-selected={selected === "all"} onClick={() => chooseFilter("all")} className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold transition ${selected === "all" ? "bg-slate-950 text-white" : "border border-slate-200 bg-white text-slate-600 hover:border-slate-400"}`}>All updates <span className="ml-1 opacity-70">{updates.length}</span></button>
          {categories.map(({ id, label }) => <button type="button" role="tab" aria-selected={selected === id} key={id} onClick={() => chooseFilter(id)} className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold transition ${selected === id ? "bg-slate-950 text-white" : "border border-slate-200 bg-white text-slate-600 hover:border-slate-400"}`}>{label} <span className="ml-1 opacity-70">{updates.filter((update) => update.category === id).length}</span></button>)}
        </div>

        {visible.length ? <div className="space-y-4">{visible.map((update) => {
      const meta = categoryMeta[update.category]
      const Icon = meta.icon
      return <article key={update.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_2px_12px_rgba(15,23,42,.025)] transition hover:border-slate-300 hover:shadow-sm md:p-7">
        <div className="flex flex-wrap items-center gap-3"><time dateTime={update.publishedAt} className="text-sm font-medium text-slate-500">{new Date(`${update.publishedAt}T12:00:00`).toLocaleDateString("en-NG", { day: "numeric", month: "long", year: "numeric" })}</time><span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${meta.tone}`}><Icon className="h-3.5 w-3.5" />{meta.label}</span>{update.status === "published" && update.category !== "roadmap" && <span className="inline-flex items-center gap-1 text-xs font-medium text-retail"><Check className="h-3.5 w-3.5" />Shipped</span>}</div>
        <div className="mt-4 flex items-start justify-between gap-4"><div className="max-w-3xl"><h3 className="text-xl font-bold tracking-tight text-slate-950 md:text-2xl">{update.title}</h3><p className="mt-3 whitespace-pre-line text-[15px] leading-7 text-slate-600">{update.description}</p></div><ArrowUpRight className="mt-1 hidden h-5 w-5 shrink-0 text-slate-300 sm:block" /></div>
        <UpdateMedia update={update} />
      </article>
        })}</div> : <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center"><p className="text-lg font-semibold">Nothing here yet</p><p className="mt-2 text-sm text-slate-500">Try another category or month. We’re always working on what’s next.</p></div>}

        {visibleCount < filtered.length && <div className="mt-8 text-center"><button type="button" onClick={() => setVisibleCount((count) => count + pageSize)} className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-800 transition hover:border-slate-500">Load more updates <ChevronDown className="h-4 w-4" /></button></div>}
      </div>
    </div>
  </div>
}
