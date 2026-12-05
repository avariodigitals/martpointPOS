"use client"

import { useState } from "react"
import { ArrowRight, Check, Loader2, X } from "lucide-react"
import type { ProductUpdatesSettings } from "@/lib/product-updates"

const inputClass = "w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm outline-none transition focus:border-retail focus:ring-2 focus:ring-retail-soft"

export function ProductUpdateRequestForm({ settings }: { settings: ProductUpdatesSettings }) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [submitted, setSubmitted] = useState(false)

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError("")
    const form = event.currentTarget
    const data = new FormData(form)
    try {
      const response = await fetch("/api/product-update-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(data.entries())),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || "Could not send your request.")
      setSubmitted(true)
      form.reset()
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Could not send your request.")
    } finally {
      setBusy(false)
    }
  }

  return <div className="w-full shrink-0 md:max-w-md">
    {!open ? <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-2 rounded-xl bg-retail px-5 py-3 font-semibold text-white transition hover:bg-retail/90">{settings.ctaLabel}<ArrowRight className="h-4 w-4" /></button> : <div id="product-update-request-form" className="rounded-2xl border border-slate-200 bg-slate-50 p-5">
      <div className="mb-4 flex items-start justify-between gap-3"><div><h3 className="font-semibold text-slate-900">Share your idea</h3><p className="mt-1 text-xs leading-5 text-slate-500">Our team reviews every request. Approved ideas appear publicly without your contact details.</p></div><button type="button" onClick={() => { setOpen(false); setSubmitted(false); setError("") }} aria-label="Close request form" className="rounded-lg p-1.5 text-slate-500 hover:bg-white"><X className="h-4 w-4" /></button></div>
      {submitted ? <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4"><p className="flex items-center gap-2 font-semibold text-emerald-900"><Check className="h-4 w-4" />Request sent for review</p><p className="mt-1 text-sm leading-6 text-emerald-800">Thanks for helping shape MartPoint. We’ll review your idea before deciding whether to share it on this page.</p><button type="button" onClick={() => setSubmitted(false)} className="mt-3 text-sm font-semibold text-emerald-800 underline">Send another idea</button></div> : <form onSubmit={submit} className="space-y-3">
        <label className="block"><span className="mb-1 block text-xs font-semibold text-slate-700">Your name</span><input name="name" required minLength={2} maxLength={120} autoComplete="name" className={inputClass} /></label>
        <label className="block"><span className="mb-1 block text-xs font-semibold text-slate-700">Email address</span><input name="email" required type="email" maxLength={320} autoComplete="email" className={inputClass} /></label>
        <label className="block"><span className="mb-1 block text-xs font-semibold text-slate-700">Business or store <span className="font-normal text-slate-400">(optional)</span></span><input name="businessName" maxLength={160} autoComplete="organization" className={inputClass} /></label>
        <label className="block"><span className="mb-1 block text-xs font-semibold text-slate-700">What should we build?</span><input name="title" required minLength={4} maxLength={160} placeholder="A short title for your idea" className={inputClass} /></label>
        <label className="block"><span className="mb-1 block text-xs font-semibold text-slate-700">How would it help your business?</span><textarea name="description" required minLength={10} maxLength={2000} rows={4} className={inputClass} placeholder="Tell us what you need and how you would use it." /></label>
        <div aria-hidden="true" className="absolute -left-[10000px] top-auto h-px w-px overflow-hidden"><label>Leave this field empty<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
        {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <button type="submit" disabled={busy} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-retail px-4 py-3 text-sm font-semibold text-white hover:bg-retail/90 disabled:opacity-60">{busy ? <><Loader2 className="h-4 w-4 animate-spin" />Sending…</> : "Send idea for review"}</button>
      </form>}
    </div>}
  </div>
}
