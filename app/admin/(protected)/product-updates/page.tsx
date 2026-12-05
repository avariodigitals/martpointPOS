"use client"

import { useCallback, useEffect, useState } from "react"
import { ImageUpload } from "@/components/admin/image-upload"
import { defaultProductUpdatesSettings, type ProductUpdate, type ProductUpdateCategory, type ProductUpdateRequest, type ProductUpdatesSettings } from "@/lib/product-updates"
import { ArrowUpRight, Check, Loader2, Plus, Save, Trash2, Video, X } from "lucide-react"

const blankUpdate = (): Omit<ProductUpdate, "id"> => ({ title: "", description: "", category: "feature", publishedAt: new Date().toISOString().slice(0, 10), status: "draft", imageUrl: "", imageAlt: "", videoUrl: "", sortOrder: 0 })
const inputClass = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-retail focus:ring-2 focus:ring-retail-soft"
const labelClass = "mb-1.5 block text-sm font-semibold text-slate-700"

export default function AdminProductUpdatesPage() {
  const [updates, setUpdates] = useState<ProductUpdate[]>([])
  const [requests, setRequests] = useState<ProductUpdateRequest[]>([])
  const [settings, setSettings] = useState<ProductUpdatesSettings>(defaultProductUpdatesSettings)
  const [form, setForm] = useState<Omit<ProductUpdate, "id"> & { id?: string }>(blankUpdate())
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState("")

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const response = await fetch("/api/admin/product-updates", { cache: "no-store" })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || "Could not load updates")
      setUpdates(data.updates || [])
      setRequests(data.requests || [])
      setSettings({ ...defaultProductUpdatesSettings, ...(data.settings || {}) })
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not load updates")
    } finally { setLoading(false) }
  }, [])

  useEffect(() => { void load() }, [load])

  async function saveSettings(event: React.FormEvent) {
    event.preventDefault()
    setSaving(true); setMessage("")
    try {
      const response = await fetch("/api/admin/product-updates", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ settings }) })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || "Could not save page content")
      setMessage("Page content saved. It is live on the public page.")
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not save page content") }
    finally { setSaving(false) }
  }

  async function saveUpdate(event: React.FormEvent) {
    event.preventDefault()
    setSaving(true); setMessage("")
    try {
      const response = await fetch("/api/admin/product-updates", { method: form.id ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || "Could not save update")
      setMessage(form.status === "published" ? "Update published." : "Draft saved.")
      setForm(blankUpdate())
      await load()
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not save update") }
    finally { setSaving(false) }
  }

  async function removeUpdate(id: string) {
    if (!window.confirm("Delete this product update? This cannot be undone.")) return
    const response = await fetch(`/api/admin/product-updates?id=${encodeURIComponent(id)}`, { method: "DELETE" })
    const data = await response.json()
    if (!response.ok) { setMessage(data.error || "Could not delete update"); return }
    setUpdates((items) => items.filter((item) => item.id !== id))
    if (form.id === id) setForm(blankUpdate())
    setMessage("Update deleted.")
  }

  async function reviewRequest(id: string, status: "approved" | "rejected") {
    setSaving(true); setMessage("")
    try {
      const response = await fetch(`/api/admin/product-update-requests/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status }) })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || "Could not review this request")
      setRequests((items) => items.map((item) => item.id === id ? { ...item, status, reviewedAt: new Date().toISOString() } : item))
      setMessage(status === "approved" ? "Idea approved and added to the public page." : "Idea rejected and kept out of the public page.")
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not review this request") }
    finally { setSaving(false) }
  }

  const edit = (update: ProductUpdate) => setForm({ ...update })
  const setSettingsField = (key: keyof ProductUpdatesSettings, value: string) => setSettings((current) => ({ ...current, [key]: value }))
  const setFormField = <K extends keyof Omit<ProductUpdate, "id">>(key: K, value: Omit<ProductUpdate, "id">[K]) => setForm((current) => ({ ...current, [key]: value }))

  return <div className="mx-auto max-w-7xl space-y-7">
    <header className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-[.16em] text-retail">Content & Website</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">Product Updates</h1><p className="mt-2 text-slate-600">Manage the public release feed, page copy, and its images or videos.</p></div><a href="/product-updates" target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700">View public page <ArrowUpRight className="h-4 w-4" /></a></header>
    {message && <div role="status" className="rounded-lg border border-retail-muted bg-retail-soft px-4 py-3 text-sm text-slate-900">{message}</div>}

    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:p-7">
      <div className="mb-5"><h2 className="text-lg font-bold">Community idea requests</h2><p className="mt-1 text-sm text-slate-500">Review feedback submitted through “Talk to our team”. Approving publishes only the idea title and description; contact details stay private.</p></div>
      {loading ? <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin text-slate-400" /></div> : requests.length ? <div className="space-y-3">{requests.map((request) => <article key={request.id} className="rounded-xl border border-slate-200 p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${request.status === "pending" ? "bg-amber-50 text-amber-800" : request.status === "approved" ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-600"}`}>{request.status}</span><time className="text-xs text-slate-400">{new Date(request.createdAt).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Lagos" })}</time></div><h3 className="mt-3 font-semibold text-slate-900">{request.title}</h3><p className="mt-2 whitespace-pre-line text-sm leading-6 text-slate-600">{request.description}</p><p className="mt-3 text-xs text-slate-500">{request.name}{request.businessName ? ` · ${request.businessName}` : ""} · <a className="text-retail underline" href={`mailto:${request.email}`}>{request.email}</a></p></div>{request.status === "pending" && <div className="flex shrink-0 gap-2"><button type="button" disabled={saving} onClick={() => void reviewRequest(request.id, "approved")} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"><Check className="h-3.5 w-3.5" />Approve</button><button type="button" disabled={saving} onClick={() => void reviewRequest(request.id, "rejected")} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 disabled:opacity-50"><X className="h-3.5 w-3.5" />Reject</button></div>}</div></article>)}</div> : <p className="rounded-xl border border-dashed border-slate-200 px-5 py-10 text-center text-sm text-slate-500">No idea requests yet. New submissions will appear here for review.</p>}
    </section>

    <form onSubmit={saveSettings} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:p-7">
      <div className="mb-6"><h2 className="text-lg font-bold">Page content</h2><p className="mt-1 text-sm text-slate-500">Control the page introduction, featured video and feedback call to action.</p></div>
      <div className="grid gap-4 md:grid-cols-2">
        <label><span className={labelClass}>Search title</span><input className={inputClass} value={settings.metaTitle} onChange={(e) => setSettingsField("metaTitle", e.target.value)} /></label>
        <label className="md:row-span-2"><span className={labelClass}>Search description</span><textarea className={inputClass} rows={3} value={settings.metaDescription} onChange={(e) => setSettingsField("metaDescription", e.target.value)} /></label>
        <label><span className={labelClass}>Eyebrow</span><input className={inputClass} value={settings.eyebrow} onChange={(e) => setSettingsField("eyebrow", e.target.value)} /></label>
        <label><span className={labelClass}>Main heading</span><input className={inputClass} value={settings.title} onChange={(e) => setSettingsField("title", e.target.value)} /></label>
        <label className="md:col-span-2"><span className={labelClass}>Introduction</span><textarea className={inputClass} rows={3} value={settings.description} onChange={(e) => setSettingsField("description", e.target.value)} /></label>
        <label><span className={labelClass}>Featured video heading</span><input className={inputClass} value={settings.featuredVideoTitle} onChange={(e) => setSettingsField("featuredVideoTitle", e.target.value)} /></label>
        <label><span className={labelClass}>Featured video URL</span><span className="relative block"><Video className="absolute left-3 top-3 h-4 w-4 text-slate-400" /><input className={`${inputClass} pl-9`} placeholder="YouTube, Vimeo or direct MP4 URL" value={settings.featuredVideoUrl} onChange={(e) => setSettingsField("featuredVideoUrl", e.target.value)} /></span></label>
        <label className="md:col-span-2"><span className={labelClass}>Featured video description</span><textarea className={inputClass} rows={2} value={settings.featuredVideoDescription} onChange={(e) => setSettingsField("featuredVideoDescription", e.target.value)} /></label>
        <label><span className={labelClass}>Release feed eyebrow</span><input className={inputClass} value={settings.feedEyebrow} onChange={(e) => setSettingsField("feedEyebrow", e.target.value)} /></label>
        <label><span className={labelClass}>Release feed heading</span><input className={inputClass} value={settings.feedTitle} onChange={(e) => setSettingsField("feedTitle", e.target.value)} /></label>
        <label><span className={labelClass}>Feedback section eyebrow</span><input className={inputClass} value={settings.ctaEyebrow} onChange={(e) => setSettingsField("ctaEyebrow", e.target.value)} /></label>
        <label><span className={labelClass}>Feedback section heading</span><input className={inputClass} value={settings.ctaTitle} onChange={(e) => setSettingsField("ctaTitle", e.target.value)} /></label>
        <label><span className={labelClass}>Button label</span><input className={inputClass} value={settings.ctaLabel} onChange={(e) => setSettingsField("ctaLabel", e.target.value)} /></label>
        <label className="md:col-span-2"><span className={labelClass}>Feedback section text</span><textarea className={inputClass} rows={2} value={settings.ctaDescription} onChange={(e) => setSettingsField("ctaDescription", e.target.value)} /></label>
      </div>
      <div className="mt-5 flex justify-end"><button disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-retail px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"><Save className="h-4 w-4" />Save page content</button></div>
    </form>

    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(360px,.85fr)]">
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:p-7">
        <div className="mb-5 flex items-center justify-between gap-3"><div><h2 className="text-lg font-bold">Release entries</h2><p className="mt-1 text-sm text-slate-500">{updates.length} updates. Drafts stay off the public page.</p></div><button type="button" onClick={() => setForm(blankUpdate())} className="inline-flex items-center gap-2 rounded-lg bg-slate-950 px-3 py-2 text-sm font-semibold text-white"><Plus className="h-4 w-4" />New update</button></div>
        {loading ? <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-slate-400" /></div> : <div className="divide-y divide-slate-100">{updates.map((update) => <article key={update.id} className="flex items-start gap-3 py-4"><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${update.status === "published" ? "bg-retail-soft text-retail" : "bg-amber-50 text-amber-800"}`}>{update.status}</span><span className="text-xs capitalize text-slate-500">{update.category}</span><span className="text-xs text-slate-400">{update.publishedAt}</span></div><h3 className="mt-2 font-semibold text-slate-900">{update.title}</h3><p className="mt-1 line-clamp-2 text-sm text-slate-500">{update.description}</p>{(update.imageUrl || update.videoUrl) && <p className="mt-1 text-xs text-retail">Media attached</p>}</div><div className="flex shrink-0 gap-1"><button type="button" onClick={() => edit(update)} className="rounded-md px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100">Edit</button><button type="button" aria-label={`Delete ${update.title}`} onClick={() => void removeUpdate(update.id)} className="rounded-md p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"><Trash2 className="h-4 w-4" /></button></div></article>)}</div>}
      </section>

      <form onSubmit={saveUpdate} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:p-7">
        <div className="mb-5"><h2 className="text-lg font-bold">{form.id ? "Edit update" : "New update"}</h2><p className="mt-1 text-sm text-slate-500">Write the release details and attach visual media.</p></div>
        <div className="space-y-4">
          <label className="block"><span className={labelClass}>Title</span><input required maxLength={180} className={inputClass} value={form.title} onChange={(e) => setFormField("title", e.target.value)} /></label>
          <label className="block"><span className={labelClass}>Description</span><textarea required maxLength={5000} rows={6} className={inputClass} value={form.description} onChange={(e) => setFormField("description", e.target.value)} placeholder="What changed and how does it help customers?" /></label>
          <div className="grid grid-cols-2 gap-3"><label><span className={labelClass}>Category</span><select className={inputClass} value={form.category} onChange={(e) => setFormField("category", e.target.value as ProductUpdateCategory)}><option value="feature">New feature</option><option value="improvement">Improvement</option><option value="fix">Fix</option><option value="roadmap">In progress</option></select></label><label><span className={labelClass}>Publish state</span><select className={inputClass} value={form.status} onChange={(e) => setFormField("status", e.target.value as ProductUpdate["status"])}><option value="draft">Draft</option><option value="published">Published</option></select></label></div>
          <div className="grid grid-cols-2 gap-3"><label><span className={labelClass}>Release date</span><input type="date" className={inputClass} value={form.publishedAt} onChange={(e) => setFormField("publishedAt", e.target.value)} /><span className="mt-1 block text-xs text-slate-500">Choose a past date to backdate this release into its original month.</span></label><label><span className={labelClass}>Sort order</span><input type="number" className={inputClass} value={form.sortOrder} onChange={(e) => setFormField("sortOrder", Number(e.target.value))} /></label></div>
          <ImageUpload label="Update image" folder="product-updates" value={form.imageUrl} onChange={(value) => setFormField("imageUrl", value)} altValue={form.imageAlt} onAltChange={(value) => setFormField("imageAlt", value)} />
          <label className="block"><span className={labelClass}>Video URL (optional)</span><input className={inputClass} placeholder="YouTube, Vimeo or direct MP4 URL" value={form.videoUrl} onChange={(e) => setFormField("videoUrl", e.target.value)} /><span className="mt-1 block text-xs text-slate-500">Add an embed link or direct MP4. A video takes priority over the image.</span></label>
        </div>
        <div className="mt-6 flex flex-wrap justify-end gap-2"><button type="button" onClick={() => setForm(blankUpdate())} className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700">Clear</button><button disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-retail px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"><Save className="h-4 w-4" />{form.status === "published" ? "Publish update" : "Save draft"}</button></div>
      </form>
    </div>
  </div>
}
