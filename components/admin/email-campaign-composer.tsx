"use client"
import { useCallback, useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { ArrowLeft, ArrowRight, BookmarkPlus, Check, Code2, Eye, Loader2, Monitor, Save, Send, Smartphone, Trash2, Users } from "lucide-react"
import { Button } from "@/components/ui/button"
import EmailRichEditor from "./email-rich-editor"
import { CampaignBack, EmailCampaignShell, emailRoot, inputClass } from "./email-campaign-shell"

interface Audience { id: string; name: string; contactCount: number; description?: string; kind?: "system" | "saved" }
interface Recipients { deliverable: number; total: number; suppressed: number; preview: { name: string; email: string }[] }
interface SavedTemplate { id: string; name: string; description: string; category: string; subject: string; preheader: string; show_header_brand: boolean; header_text: string; html: string }
const starters = [
  { name: "Product spotlight", category: "Products", description: "One hero photo, clear benefits and a shop link.", subject: "Meet your new favourite", html: '<p style="text-align:center;color:#64748b;font-size:12px;letter-spacing:2px">JUST ARRIVED</p><h2 style="text-align:center">A closer look at this week’s pick</h2><p style="text-align:center;color:#64748b">Hi {{firstName}}, we thought you might like this.</p><p style="text-align:center"><em>Upload a product photo here with the Upload image button, then remove this note.</em></p><h3>Made for your everyday</h3><p>Share what makes this item useful, special, or worth a closer look.</p><p><strong>Available now · Add your price or offer</strong></p><p style="text-align:center"><a href="https://martpoint.com.ng">Shop this product →</a></p>' },
  { name: "New arrivals", category: "Products", description: "A flexible stock update with room for multiple products.", subject: "Fresh on the shelf", html: '<p style="text-align:center;color:#0f766e;font-size:12px;letter-spacing:2px">FRESH ON THE SHELF</p><h2 style="text-align:center">Meet the latest arrivals</h2><p>Hi {{firstName}}, take a first look at what just landed.</p><h3>New in: add a product name</h3><p><em>Upload the first product photo here.</em></p><p>Introduce the item in one or two short lines. Add sizes, colours or what makes it useful.</p><hr><h3>Another good find</h3><p><em>Upload another product photo here.</em></p><p>Tell customers why this one belongs on their list.</p><p style="text-align:center"><a href="https://martpoint.com.ng">Browse the new collection →</a></p>' },
  { name: "Sale or special offer", category: "Offers", description: "Put the offer, deadline and action where customers can find them.", subject: "A little something for you", html: '<p style="text-align:center;color:#be123c;font-size:12px;letter-spacing:2px">A LITTLE SOMETHING FOR YOU</p><h2 style="text-align:center">Your next favourite, for less</h2><p>Hi {{firstName}}, here’s a special offer from our store.</p><p style="text-align:center"><em>Upload the featured product or collection photo here.</em></p><h3>Add your offer</h3><p>State the price or discount clearly, then explain which products are included.</p><p><strong>Available until: add your end date</strong></p><p style="text-align:center"><a href="https://martpoint.com.ng">Shop the offer →</a></p><p style="font-size:12px;color:#64748b">Add any exclusions or important terms here.</p>' },
  { name: "Welcome email", category: "Welcome", description: "Introduce your store and welcome new subscribers.", subject: "Welcome to our store", html: '<p style="text-align:center;color:#0f766e;font-size:12px;letter-spacing:2px">WELCOME</p><h2 style="text-align:center">We’re glad you’re here, {{firstName}}</h2><p>Thanks for joining us. We’re happy to help you find something you’ll love.</p><p><em>Upload a store, team or product photo here if you like.</em></p><h3>A good place to start</h3><p>Tell customers what makes your store different and what they can expect from your emails.</p><p style="text-align:center"><a href="https://martpoint.com.ng">Explore the store →</a></p>' },
  { name: "Personal letter", category: "Updates", description: "A simple note that feels like it came from a person.", subject: "A quick note from our team", html: '<p>Hi {{firstName}},</p><p>We have something new to share with you.</p><p>Write your message here.</p><p>Warm regards,<br>MartPoint team</p>' },
  { name: "Newsletter", category: "Updates", description: "Share useful ideas, store updates and what is coming next.", subject: "Your latest updates", html: '<p style="text-align:center;color:#0f766e;font-size:12px;letter-spacing:2px">THE MONTHLY EDIT</p><h2 style="text-align:center">Your latest updates</h2><p>Hi {{firstName}}, here’s what’s happening this month.</p><hr><h3>In the spotlight</h3><p>Share a story, helpful tip or customer favourite.</p><h3>What’s coming up</h3><p>Let customers know about an event, new collection or upcoming offer.</p><p style="text-align:center"><a href="https://martpoint.com.ng">Read more →</a></p>' },
  { name: "Event invitation", category: "Events", description: "Invite customers and make event details easy to scan.", subject: "You’re invited", html: '<p style="text-align:center;color:#7c3aed;font-size:12px;letter-spacing:2px">SAVE THE DATE</p><h2 style="text-align:center">You’re invited, {{firstName}}</h2><p style="text-align:center"><em>Add an event flyer or a photo of the venue.</em></p><h3>Join us for something special</h3><p>Tell customers what is happening and why they will enjoy it.</p><p><strong>Date:</strong> Add date and time<br><strong>Location:</strong> Add venue or online link</p><p style="text-align:center"><a href="https://martpoint.com.ng">Reserve your place →</a></p>' },
  { name: "Seasonal greeting", category: "Seasonal", description: "Send a warm seasonal message with a featured image.", subject: "Warm wishes from our store", html: '<p style="text-align:center;color:#b45309;font-size:12px;letter-spacing:2px">SEASONAL GREETINGS</p><h2 style="text-align:center">A little joy for your season</h2><p>Hi {{firstName}}, we hope this season brings you good things.</p><p style="text-align:center"><em>Add a seasonal flyer, collection photo or greeting artwork.</em></p><p>Share a warm note from your team, and let customers know about seasonal opening hours or special collections.</p><p style="text-align:center"><a href="https://martpoint.com.ng">Visit our store →</a></p>' },
]
export default function EmailCampaignComposer({ duplicateId, editId }: { duplicateId?: string; editId?: string }) {
  const router = useRouter()
  const [step, setStep] = useState(0)
  const [name, setName] = useState("")
  const [subject, setSubject] = useState("")
  const [preheader, setPreheader] = useState("")
  const [html, setHtml] = useState("")
  const [showHeaderBrand, setShowHeaderBrand] = useState(true)
  const [headerText, setHeaderText] = useState("")
  const [source, setSource] = useState(false)
  const [provider, setProvider] = useState("default")
  const [audience, setAudience] = useState("newsletter")
  const [audienceId, setAudienceId] = useState("")
  const [audiences, setAudiences] = useState<Audience[]>([])
  const [systemAudiences, setSystemAudiences] = useState<Audience[]>([])
  const [audienceIds, setAudienceIds] = useState<string[]>(["system:newsletter"])
  const [manualEmails, setManualEmails] = useState("")
  const [recipients, setRecipients] = useState<Recipients | null>(null)
  const [counting, setCounting] = useState(false)
  const [schedule, setSchedule] = useState("")
  const [later, setLater] = useState(false)
  const [consent, setConsent] = useState(false)
  const [testEmail, setTestEmail] = useState("")
  const [notice, setNotice] = useState("")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const [testBusy, setTestBusy] = useState(false)
  const [preview, setPreview] = useState("")
  const [previewBusy, setPreviewBusy] = useState(false)
  const [mobile, setMobile] = useState(false)
  const [sender, setSender] = useState("")
  const [replyTo, setReplyTo] = useState("")
  const [initializing, setInitializing] = useState(true)
  const [editingId, setEditingId] = useState(editId || "")
  const [savingDraft, setSavingDraft] = useState(false)
  const [autoSaving, setAutoSaving] = useState(false)
  const [draftSaveStatus, setDraftSaveStatus] = useState("")
  const draftRequestInFlight = useRef(false)
  const lastSavedDraftSnapshot = useRef("")
  const [savedTemplates, setSavedTemplates] = useState<SavedTemplate[]>([])
  const [showTemplateLibrary, setShowTemplateLibrary] = useState(!editId)
  const [templateCategory, setTemplateCategory] = useState("All")
  const [templateName, setTemplateName] = useState("")
  const [templateDescription, setTemplateDescription] = useState("")
  const [savingTemplate, setSavingTemplate] = useState(false)
  const [templateWarning, setTemplateWarning] = useState("")
  useEffect(() => {
    const controller = new AbortController()
    async function initialize() {
      try {
        const res = await fetch("/api/admin/marketing/audiences", { signal: controller.signal })
        const data = await res.json()
        if (!res.ok) throw new Error(data.error || "Unable to load audiences")
        setAudiences(data.audiences || [])
        setSystemAudiences(data.systemAudiences || [])
        const templateRes = await fetch("/api/admin/marketing/templates", { signal: controller.signal })
        const templateData = await templateRes.json()
        if (templateRes.ok) setSavedTemplates(templateData.templates || [])
        else setTemplateWarning("Saved template storage is not ready yet. Apply migrations 223 and 225 to use your team library.")
        const senderRes = await fetch("/api/admin/marketing/sender", { signal: controller.signal })
        const senderData = await senderRes.json()
        if (!senderRes.ok) throw new Error(senderData.error || "Unable to load the configured sender")
        setSender(senderData.from || "")
        setReplyTo(senderData.replyTo || "")
        const sourceId = editId || duplicateId
        if (sourceId) {
          const detail = await fetch(`/api/admin/marketing/${encodeURIComponent(sourceId)}`, { signal: controller.signal })
          const data = await detail.json()
          if (!detail.ok) throw new Error(data.error || "Unable to load campaign")
          const c = data.campaign
          if (editId && c.status !== "draft") throw new Error("Only saved campaign drafts can be edited here")
          setName(duplicateId ? `${c.name} (copy)` : c.name); setSubject(c.subject); setPreheader(c.preheader); setHtml(c.html)
          setShowHeaderBrand(c.showHeaderBrand !== false); setHeaderText(c.headerText || "")
          setSource(/<html|<body/i.test(c.html)); setAudience(c.audience); setAudienceId(c.audienceId || ""); setProvider(c.provider || "default"); setSender(c.fromAddress || senderData.from || ""); setReplyTo(c.replyTo || senderData.replyTo || "")
          if (Array.isArray(c.audienceSources) && c.audienceSources.length) setAudienceIds(c.audienceSources.map((source: { id: string }) => source.id))
          else if (c.audience === "saved" && c.audienceId) setAudienceIds([c.audienceId])
          else if (c.audience === "manual") setAudienceIds(["manual"])
          else setAudienceIds([`system:${c.audience || "newsletter"}`])
          if (editId) setEditingId(editId)
          // Explicit recipient snapshots are not silently reused; the new audience is reviewed.
          if (c.audience === "manual") setManualEmails((data.recipients?.length ? data.recipients : data.sends || []).map((s: { email: string }) => s.email).join("\n"))
        }
      } catch (e) { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Unable to load campaign") }
      finally { if (!controller.signal.aborted) setInitializing(false) }
    }
    void initialize()
    return () => controller.abort()
  }, [duplicateId, editId])
  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      setRecipients(null)
      if (!audienceIds.length) return
      setCounting(true)
      try {
        const params = new URLSearchParams({ audience, audienceId, audienceIds: audienceIds.join(","), manual: manualEmails })
        const res = await fetch(`/api/admin/marketing/recipients?${params}`, { signal: controller.signal })
        const data = await res.json()
        if (!res.ok) throw new Error(data.error || "Could not count recipients")
        setRecipients(data)
      } catch (e) { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Could not count recipients") }
      finally { if (!controller.signal.aborted) setCounting(false) }
    }, 350)
    return () => { clearTimeout(timer); controller.abort() }
  }, [audience, audienceId, audienceIds, manualEmails])
  useEffect(() => {
    if (step < 2 || !html) return
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      setPreviewBusy(true)
      try {
        const res = await fetch("/api/admin/marketing/preview", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ html, preheader, from: sender, replyTo, showHeaderBrand, headerText }), signal: controller.signal })
        const data = await res.json()
        if (!res.ok) throw new Error(data.error || "Unable to render email preview")
        setPreview(data.html)
      } catch (e) { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Unable to render email preview") }
      finally { if (!controller.signal.aborted) setPreviewBusy(false) }
    }, 400)
    return () => { clearTimeout(timer); controller.abort() }
  }, [html, preheader, sender, replyTo, step, showHeaderBrand, headerText])
  const valid = [Boolean(name.trim() && subject.trim() && sender.trim() && replyTo.trim()), Boolean(audienceIds.length && recipients?.deliverable && !counting), Boolean(html.replace(/<[^>]*>/g, "").trim() || /<img\b/i.test(html)), true]
  async function uploadImage(file: File) {
    try {
      if (!new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]).has(file.type.toLowerCase())) throw new Error("Choose a PNG, JPEG, WebP or GIF image.")
      if (file.size < 1 || file.size > 4 * 1024 * 1024) throw new Error("Choose an image smaller than 4 MB.")
      const content = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(",")[1]); reader.onerror = reject; reader.readAsDataURL(file) })
      const res = await fetch("/api/admin/marketing/images", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: file.name, mimeType: file.type, content }) })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Image upload failed")
      return data.url as string
    } catch (e) { setError(e instanceof Error ? e.message : "Image upload failed"); return null }
  }
  function applyTemplate(template: { name: string; html: string; subject?: string; preheader?: string; show_header_brand?: boolean; header_text?: string }) {
    if ((html.trim() || subject.trim()) && !confirm(`Replace the current email with “${template.name}”? You can save the current design as a template first.`)) return
    setHtml(template.html)
    setSource(false)
    setShowHeaderBrand(template.show_header_brand !== false)
    setHeaderText(template.header_text || "")
    if (template.subject) setSubject(template.subject)
    if (template.preheader) setPreheader(template.preheader)
    setShowTemplateLibrary(false)
    setError("")
    setNotice(`“${template.name}” is ready to edit.`)
  }
  async function saveAsTemplate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!templateName.trim() || !html.trim()) return
    setSavingTemplate(true); setError(""); setNotice("")
    try {
      const res = await fetch("/api/admin/marketing/templates", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: templateName, description: templateDescription, category: "custom", subject, preheader, show_header_brand: showHeaderBrand, header_text: headerText, html }) })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Could not save template")
      setSavedTemplates(current => [data.template, ...current])
      setTemplateName(""); setTemplateDescription("")
      setNotice("Template saved to your library. You can reuse it for future campaigns.")
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save template") }
    finally { setSavingTemplate(false) }
  }
  async function deleteTemplate(template: SavedTemplate) {
    if (!confirm(`Delete “${template.name}” from your template library?`)) return
    try {
      const res = await fetch(`/api/admin/marketing/templates?id=${encodeURIComponent(template.id)}`, { method: "DELETE" })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Could not delete template")
      setSavedTemplates(current => current.filter(item => item.id !== template.id))
    } catch (e) { setError(e instanceof Error ? e.message : "Could not delete template") }
  }
  async function submit(test = false) {
    if (test ? !testEmail || !subject.trim() || !valid[2] : !valid.every(Boolean) || !consent) return
    setError(""); setNotice("")
    if (!test && later && (!schedule || new Date(schedule).getTime() <= Date.now())) { setError("Choose a future date and time."); return }
    if (test) setTestBusy(true); else setBusy(true)
    try {
      const res = await fetch("/api/admin/marketing", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, subject, preheader, html, showHeaderBrand, headerText, provider, audience, audienceId, audienceIds, manualEmails, from: sender, replyTo, ...(editingId ? { campaignId: editingId } : {}), ...(test ? { testEmail } : { scheduledFor: later ? new Date(schedule).toISOString() : undefined }) }) })
      const data = await res.json()
      if (!res.ok || (test && !data.success)) throw new Error(data.error || "Email could not be sent")
      if (test) setNotice(`Test email sent to ${testEmail}. Check your inbox before launching.`)
      else if (data.campaignId) router.push(`${emailRoot}/${data.campaignId}`)
      else throw new Error(data.error || "Campaign could not be created")
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to send email") }
    finally { setBusy(false); setTestBusy(false) }
  }
  const draftSnapshot = useCallback(() => {
    return JSON.stringify({ name, subject, preheader, html, showHeaderBrand, headerText, provider, audience, audienceId, audienceIds, manualEmails, sender, replyTo })
  }, [name, subject, preheader, html, showHeaderBrand, headerText, provider, audience, audienceId, audienceIds, manualEmails, sender, replyTo])
  const persistDraft = useCallback(async (manual: boolean) => {
    if (draftRequestInFlight.current || initializing) return
    if (!(name.trim() || subject.trim() || html.trim())) return
    const snapshot = draftSnapshot()
    if (!manual && snapshot === lastSavedDraftSnapshot.current) return
    draftRequestInFlight.current = true
    setError("")
    if (manual) { setNotice(""); setSavingDraft(true) }
    else { setAutoSaving(true); setDraftSaveStatus("Saving changes…") }
    try {
      const res = await fetch("/api/admin/marketing", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ saveDraft: true, ...(editingId ? { campaignId: editingId } : {}), name, subject, preheader, html, showHeaderBrand, headerText, provider, audience, audienceId, audienceIds, manualEmails, from: sender, replyTo }) })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Unable to save draft")
      const isNewDraft = !editingId
      lastSavedDraftSnapshot.current = snapshot
      setEditingId(data.campaignId)
      if (isNewDraft) router.replace(`${emailRoot}/new?edit=${encodeURIComponent(data.campaignId)}`)
      if (manual) setNotice("Draft saved. You can leave and return to it from the campaigns list.")
      else setDraftSaveStatus(`Saved ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`)
    } catch (e) {
      const message = e instanceof Error ? e.message : "Unable to save draft"
      if (manual) setError(message)
      else { setDraftSaveStatus("Auto-save failed. Your latest changes are not saved."); setError(message) }
    } finally {
      draftRequestInFlight.current = false
      setSavingDraft(false); setAutoSaving(false)
    }
  }, [initializing, name, subject, html, showHeaderBrand, headerText, editingId, router, draftSnapshot, preheader, provider, audience, audienceId, audienceIds, manualEmails, sender, replyTo])
  async function saveDraft() {
    await persistDraft(true)
  }
  useEffect(() => {
    if (initializing || !(name.trim() || subject.trim() || html.trim())) return
    const snapshot = draftSnapshot()
    if (snapshot === lastSavedDraftSnapshot.current) return
    const timer = setTimeout(() => { void persistDraft(false) }, 1200)
    return () => clearTimeout(timer)
  }, [name, subject, preheader, html, showHeaderBrand, headerText, provider, audience, audienceId, audienceIds, manualEmails, sender, replyTo, editingId, initializing, draftSnapshot, persistDraft])
  const audienceName = audienceIds.map(id => id === "manual" ? "Pasted recipients" : [...systemAudiences, ...audiences].find(a => a.id === id)?.name || "Audience").join(", ") || "Choose an audience"
  return <EmailCampaignShell>
    <CampaignBack />
    <header className="flex flex-wrap items-end justify-between gap-4"><div><h1 className="text-3xl font-bold tracking-tight">{editingId ? "Edit campaign draft" : "Create an email campaign"}</h1><p className="mt-2 text-sm text-muted-foreground">A considered message, from the right sender, to the right people.</p>{!initializing && <p role="status" className="mt-2 text-xs text-muted-foreground">{autoSaving ? "Saving changes…" : draftSaveStatus || (editingId ? "Draft saved" : "Draft auto-save is on")}</p>}</div><Button type="button" variant="outline" onClick={() => void saveDraft()} disabled={savingDraft || autoSaving || busy || initializing}><Save className="h-4 w-4" />{savingDraft ? "Saving draft…" : "Save draft"}</Button></header>
    <ol aria-label="Campaign setup" className="grid grid-cols-2 gap-2 sm:grid-cols-4">{["Setup", "Recipients", "Design", "Review & send"].map((title, i) => <li key={title}><button disabled={busy || initializing || (i > step && !valid.slice(0, i).every(Boolean))} onClick={() => setStep(i)} aria-current={step === i ? "step" : undefined} className={`flex w-full items-center gap-3 rounded-xl border p-4 text-left text-sm ${i === step ? "border-retail bg-white shadow-sm" : "border-transparent bg-white/50 text-muted-foreground"}`}><span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs ${i === step ? "bg-retail text-white" : "bg-slate-100"}`}>{i < step ? <Check className="h-4 w-4" /> : i + 1}</span>{title}</button></li>)}</ol>
    {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</p>}{notice && <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-700">{notice}</p>}
    {initializing ? <div role="status" className="p-10 text-center">Loading campaign setup…</div> : <fieldset disabled={busy || savingDraft} className="min-w-0 space-y-5">
      {step === 0 && <section className="mx-auto max-w-3xl space-y-6 rounded-xl border bg-white p-6 sm:p-8 border-border"><div><h2 className="text-xl font-semibold">Start with the essentials</h2><p className="mt-1 text-sm text-muted-foreground">Give your campaign a name and make a good first impression in the inbox.</p></div><label className="block text-sm font-medium">Campaign name<input className={inputClass} value={name} onChange={e => setName(e.target.value)} placeholder="e.g. November product update" /><span className="mt-1 block text-xs font-normal text-muted-foreground">An internal name. Your subscribers won’t see this.</span></label><label className="block text-sm font-medium">Email subject<input className={inputClass} value={subject} onChange={e => setSubject(e.target.value)} placeholder="What’s new for your business?" /></label><label className="block text-sm font-medium">Preview text <span className="font-normal text-muted-foreground">(optional)</span><input className={inputClass} value={preheader} onChange={e => setPreheader(e.target.value)} placeholder="A little more context before they open" /><span className="mt-1 block text-xs font-normal text-muted-foreground">Appears beside the subject in supported email clients.</span></label><label className="block text-sm font-medium">From name &amp; email<input className={inputClass} value={sender} onChange={e => setSender(e.target.value)} placeholder="MartPoint Team <hello@martpoint.com.ng>" /><span className="mt-1 block text-xs font-normal text-muted-foreground">Use “Name &lt;email@example.com&gt;” or a mailbox address verified with your sending service.</span></label><label className="block text-sm font-medium">Reply-to address<input type="email" className={inputClass} value={replyTo.replace(/^.*<([^>]+)>.*$/, "$1")} onChange={e => setReplyTo(e.target.value)} placeholder="sales@martpoint.com.ng" /><span className="mt-1 block text-xs font-normal text-muted-foreground">Where replies from your subscribers should go.</span></label><label className="block text-sm font-medium">Sending service<select className={inputClass} value={provider} onChange={e => setProvider(e.target.value)}><option value="default">Use Email Settings</option><option value="resend">Resend</option><option value="brevo">Brevo</option></select></label><p className="text-xs text-muted-foreground">Your default sender comes from <Link href="/admin/settings/email" className="text-retail underline">Email Settings</Link>. Personalize with {"{{firstName}}"}, {"{{name}}"}, and {"{{email}}"}.</p></section>}
      {step === 1 && <section className="mx-auto max-w-3xl space-y-6 rounded-xl border bg-white p-6 sm:p-8 border-border"><div><h2 className="text-xl font-semibold">Who are you writing to?</h2><p className="mt-1 text-sm text-muted-foreground">Select one or more live system audiences and saved lists. Live audiences update as records are added.</p></div><div className="space-y-5"><div><h3 className="mb-2 text-sm font-semibold">Live system audiences</h3><div className="grid gap-2 sm:grid-cols-2">{systemAudiences.map(a => <label key={a.id} className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 ${audienceIds.includes(a.id) ? "border-retail bg-retail/5" : "border-border"}`}><input type="checkbox" checked={audienceIds.includes(a.id)} onChange={e => { setRecipients(null); setAudienceIds(prev => e.target.checked ? [...prev, a.id] : prev.filter(id => id !== a.id)) }} className="mt-1" /><span className="min-w-0"><span className="flex items-center justify-between gap-2 text-sm font-medium">{a.name}<span className="text-xs font-normal text-muted-foreground">{a.contactCount.toLocaleString()}</span></span><span className="mt-1 block text-xs text-muted-foreground">{a.description}</span></span></label>)}</div></div><div><h3 className="mb-2 text-sm font-semibold">Saved audiences</h3>{audiences.length ? <div className="grid gap-2 sm:grid-cols-2">{audiences.map(a => <label key={a.id} className={`flex cursor-pointer items-center gap-3 rounded-lg border p-3 ${audienceIds.includes(a.id) ? "border-retail bg-retail/5" : "border-border"}`}><input type="checkbox" checked={audienceIds.includes(a.id)} onChange={e => { setRecipients(null); setAudienceIds(prev => e.target.checked ? [...prev, a.id] : prev.filter(id => id !== a.id)) }} /><span className="flex min-w-0 flex-1 items-center justify-between gap-2 text-sm font-medium"><span className="truncate">{a.name}</span><span className="text-xs font-normal text-muted-foreground">{a.contactCount.toLocaleString()}</span></span></label>)}</div> : <p className="text-xs text-muted-foreground">No saved lists yet.</p>}</div><label className={`flex cursor-pointer items-center gap-3 rounded-lg border p-3 ${audienceIds.includes("manual") ? "border-retail bg-retail/5" : "border-border"}`}><input type="checkbox" checked={audienceIds.includes("manual")} onChange={e => { setRecipients(null); setAudienceIds(prev => e.target.checked ? [...prev, "manual"] : prev.filter(id => id !== "manual")) }} /><span className="text-sm font-medium">Pasted recipients</span></label>{audienceIds.includes("manual") && <label className="block text-sm font-medium">Email addresses<textarea rows={5} className={`${inputClass} font-mono`} value={manualEmails} onChange={e => { setRecipients(null); setManualEmails(e.target.value) }} placeholder={"Ada <ada@example.com>\nola@example.com"} /></label>}</div><Link href={`${emailRoot}/audiences`} className="inline-flex items-center gap-2 text-sm text-retail"><Users className="h-4 w-4" />Manage audiences and imports</Link><div className="rounded-xl bg-slate-50 p-5"><p className="text-2xl font-semibold">{counting ? "Counting…" : (recipients?.deliverable ?? 0).toLocaleString()} <span className="text-sm font-normal text-muted-foreground">eligible recipients</span></p><p className="mt-2 text-xs text-muted-foreground">{recipients?.suppressed || 0} unsubscribed contacts excluded. Duplicate addresses across audiences are counted once. Suppression is checked again when sending.</p>{recipients?.preview.map(r => <p key={r.email} className="mt-2 text-xs text-muted-foreground">{r.name && `${r.name} · `}{r.email}</p>)}</div><p className="text-xs text-muted-foreground">Campaign audience resolution is capped at 500 unique contacts.</p></section>}
      {step === 2 && <div className="grid items-start gap-5 xl:grid-cols-2"><section className="space-y-4 rounded-xl border bg-white p-5 border-border">
        <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-semibold">Design your email</h2><p className="mt-1 text-xs text-muted-foreground">Choose a ready-made layout, personalize it, and preview on desktop or mobile.</p></div><div className="flex gap-2"><Button size="sm" variant="outline" onClick={() => setShowTemplateLibrary(value => !value)}><BookmarkPlus className="h-4 w-4" />{showTemplateLibrary ? "Close library" : "Browse templates"}</Button><Button size="sm" variant="outline" onClick={() => { if (!source || !/<html|<body/i.test(html) || confirm("The visual editor simplifies full HTML documents. Continue?")) setSource(!source) }}><Code2 className="h-4 w-4" />{source ? "Visual editor" : "HTML source"}</Button></div></div>
        <div className="grid gap-4 rounded-xl border bg-slate-50/70 p-4 sm:grid-cols-[1fr_1.4fr] sm:items-end"><label className="flex items-center gap-3 text-sm font-medium"><input type="checkbox" checked={showHeaderBrand} onChange={event => setShowHeaderBrand(event.target.checked)} className="h-4 w-4 accent-blue-600" /><span>Show MartPoint text in header</span></label><label className="block text-sm font-medium">Right-side header text<input className={inputClass} maxLength={120} value={headerText} onChange={event => setHeaderText(event.target.value)} placeholder="e.g. New season · Shop now" /><span className="mt-1 block text-xs font-normal text-muted-foreground">Shown at the far right of the email header.</span></label><p className="text-xs leading-5 text-muted-foreground sm:col-span-2">The header uses text only, with no logo image or symbol. Complete HTML imports keep their own header; edit those in HTML source.</p></div>
        {showTemplateLibrary && <div className="space-y-4 rounded-xl border bg-slate-50/70 p-4">
          <div><h3 className="font-semibold">Choose a starting point</h3><p className="mt-1 text-xs text-muted-foreground">Every layout is editable. Add your own images and links after you apply it.</p></div>
          {templateWarning && <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">{templateWarning}</p>}
          <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Filter email templates">{["All", ...new Set(starters.map(item => item.category)), "Saved"].map(category => <button type="button" key={category} onClick={() => setTemplateCategory(category)} aria-pressed={templateCategory === category} className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-medium ${templateCategory === category ? "bg-slate-900 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100"}`}>{category}{category === "Saved" && savedTemplates.length > 0 ? ` (${savedTemplates.length})` : ""}</button>)}</div>
          <div className="grid gap-3 sm:grid-cols-2">{(templateCategory === "Saved" ? [] : starters.filter(item => templateCategory === "All" || item.category === templateCategory).map(item => ({ ...item, id: item.name, isSaved: false }))).map(item => <article key={item.id} className="overflow-hidden rounded-xl border bg-white shadow-sm"><div className="relative h-36 overflow-hidden bg-gradient-to-br from-slate-100 to-slate-200"><iframe title={`${item.name} template preview`} sandbox="" srcDoc={item.html} className="pointer-events-none absolute left-1/2 top-2 h-[560px] w-[560px] origin-top -translate-x-1/2 scale-[0.25] border-0 bg-white" /></div><div className="p-3"><div className="flex items-center justify-between gap-2"><span className="rounded-full bg-retail/10 px-2 py-1 text-[10px] font-semibold text-retail">{item.category}</span><span className="text-[10px] text-slate-400">Ready to customize</span></div><h4 className="mt-2 text-sm font-semibold">{item.name}</h4><p className="mt-1 min-h-9 text-xs leading-4 text-muted-foreground">{item.description}</p><Button type="button" size="sm" variant="outline" className="mt-3 w-full" onClick={() => applyTemplate(item)}>Use this template</Button></div></article>)}
            {(templateCategory === "All" || templateCategory === "Saved") && savedTemplates.map(item => <article key={item.id} className="overflow-hidden rounded-xl border bg-white shadow-sm"><div className="relative h-36 overflow-hidden bg-gradient-to-br from-emerald-50 to-slate-100"><iframe title={`${item.name} template preview`} sandbox="" srcDoc={item.html} className="pointer-events-none absolute left-1/2 top-2 h-[560px] w-[560px] origin-top -translate-x-1/2 scale-[0.25] border-0 bg-white" /></div><div className="p-3"><div className="flex items-center justify-between gap-2"><span className="rounded-full bg-emerald-50 px-2 py-1 text-[10px] font-semibold text-emerald-700">Saved by your team</span><button type="button" aria-label={`Delete ${item.name}`} onClick={() => void deleteTemplate(item)} className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"><Trash2 className="h-4 w-4" /></button></div><h4 className="mt-2 text-sm font-semibold">{item.name}</h4><p className="mt-1 min-h-9 text-xs leading-4 text-muted-foreground">{item.description || "Your reusable email design."}</p><Button type="button" size="sm" variant="outline" className="mt-3 w-full" onClick={() => applyTemplate(item)}>Use this template</Button></div></article>)}
            {templateCategory === "Saved" && !savedTemplates.length && <p className="col-span-full rounded-lg border border-dashed bg-white p-6 text-center text-sm text-muted-foreground">No saved designs yet. Build one, then save it to your library.</p>}
          </div>
        </div>}
        {source ? <label className="block text-sm">Email HTML<textarea rows={20} value={html} onChange={e => setHtml(e.target.value)} className={`${inputClass} font-mono text-xs`} placeholder="Paste your complete HTML email here…" /></label> : <EmailRichEditor value={html} onChange={setHtml} onUploadImage={uploadImage} minHeight={420} />}
        {html.trim() && <form onSubmit={saveAsTemplate} className="grid gap-2 rounded-lg border border-dashed p-3 sm:grid-cols-[1fr_1.3fr_auto] sm:items-end"><label className="text-xs font-medium">Save this design<input className={inputClass} required maxLength={120} value={templateName} onChange={event => setTemplateName(event.target.value)} placeholder="e.g. Monthly store update" /></label><label className="text-xs font-medium">Short note <span className="font-normal text-muted-foreground">(optional)</span><input className={inputClass} maxLength={500} value={templateDescription} onChange={event => setTemplateDescription(event.target.value)} placeholder="What this layout is for" /></label><Button size="sm" disabled={savingTemplate || !templateName.trim()}><Save className="h-4 w-4" />{savingTemplate ? "Saving…" : "Save template"}</Button></form>}
        <label className="block rounded-lg border border-dashed p-3 text-xs text-muted-foreground border-border">Import an HTML email<input className="mt-2 block w-full text-xs" type="file" accept=".html,.htm,text/html" onChange={async e => { const file = e.target.files?.[0]; e.target.value = ""; if (!file) return; if (file.size > 2_000_000) { setError("HTML must be smaller than 2 MB."); return } if (html && !confirm("Replace the current email with this file?")) return; setHtml(await file.text()); setSource(true) }} /></label></section>{renderPreview()}</div>}
      {step === 3 && <div className="grid items-start gap-5 xl:grid-cols-[1fr_1.1fr]"><section className="space-y-6 rounded-xl border bg-white p-6 border-border"><h2 className="text-xl font-semibold">Ready for the inbox?</h2><dl className="space-y-4 text-sm">{[["Campaign", name], ["Subject", subject], ["Preview text", preheader || "None"], ["Audience", `${audienceName} · ${recipients?.deliverable || 0} recipients`], ["From", sender || "Configured in Email Settings"], ["Reply to", replyTo || "Not set"]].map(([key, value]) => <div key={key} className="border-b pb-3 border-border"><dt className="mb-1 text-xs text-muted-foreground">{key}</dt><dd className="break-words font-medium">{value}</dd></div>)}</dl><div><label className="block text-sm font-medium">Send a test email<input type="email" className={inputClass} value={testEmail} onChange={e => setTestEmail(e.target.value)} placeholder="you@example.com" /></label><Button className="mt-2" size="sm" variant="outline" onClick={() => submit(true)} disabled={testBusy || !testEmail}>{testBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}Send test</Button></div><div className="space-y-3 border-t pt-4 border-border"><label className="flex items-center gap-2 text-sm"><input type="radio" name="delivery" checked={!later} onChange={() => setLater(false)} />Send now</label><label className="flex items-center gap-2 text-sm"><input type="radio" name="delivery" checked={later} onChange={() => setLater(true)} />Schedule for later</label>{later && <label className="block text-xs text-muted-foreground">Date & time ({Intl.DateTimeFormat().resolvedOptions().timeZone})<input type="datetime-local" className={inputClass} value={schedule} onChange={e => setSchedule(e.target.value)} /></label>}</div><label className="flex items-start gap-3 rounded-lg bg-slate-50 p-4 text-xs leading-5"><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} className="mt-1" />I have permission to email these contacts and have reviewed the recipients, subject, and content.</label><Button onClick={() => submit()} disabled={busy || !consent || counting || !valid.every(Boolean) || (later && !schedule)} className="w-full">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}{busy ? "Preparing your campaign…" : later ? "Schedule campaign" : `Send to ${recipients?.deliverable || 0} recipients`}</Button></section>{renderPreview()}</div>}
      <div className="flex items-center justify-between border-t pt-5 border-border"><Button variant="outline" size="sm" onClick={() => setStep(step - 1)} disabled={step === 0 || busy}><ArrowLeft className="h-4 w-4" />Back</Button><span className="text-xs text-muted-foreground">Step {step + 1} of 4</span>{step < 3 ? <Button size="sm" onClick={() => setStep(step + 1)} disabled={!valid[step]}>Continue<ArrowRight className="h-4 w-4" /></Button> : <Link href={emailRoot} className="text-sm text-muted-foreground">Close</Link>}</div>
    </fieldset>}
  </EmailCampaignShell>
  function renderPreview() {
    return <section className="overflow-hidden rounded-xl border bg-white border-border"><div className="flex items-center justify-between border-b p-4 border-border"><h2 className="flex items-center gap-2 text-sm font-semibold"><Eye className="h-4 w-4" />Inbox preview {previewBusy && <Loader2 className="h-3 w-3 animate-spin" />}</h2><div className="flex gap-1"><button aria-label="Desktop preview" aria-pressed={!mobile} onClick={() => setMobile(false)} className={`rounded p-2 ${!mobile ? "bg-slate-100" : ""}`}><Monitor className="h-4 w-4" /></button><button aria-label="Mobile preview" aria-pressed={mobile} onClick={() => setMobile(true)} className={`rounded p-2 ${mobile ? "bg-slate-100" : ""}`}><Smartphone className="h-4 w-4" /></button></div></div><div className="space-y-1 border-b p-4 text-xs border-border"><p className="font-semibold">{subject || "Your email subject"}</p><p className="text-muted-foreground">{preheader || "Your preview text will appear here"}</p></div><div className="overflow-auto bg-slate-100 p-3"><iframe title="Email preview" sandbox="" referrerPolicy="no-referrer" srcDoc={preview} className={`mx-auto h-[620px] max-w-full border-0 bg-white ${mobile ? "w-[375px]" : "w-full"}`} /></div><p className="p-3 text-[11px] text-muted-foreground">Sample personalization. Email clients may render content differently.</p></section>
  }
}
