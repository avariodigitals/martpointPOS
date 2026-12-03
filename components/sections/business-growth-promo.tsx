"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import { ArrowRight, X } from "lucide-react"

const DISMISSAL_KEY = "martpoint-growth-programme-promo-dismissed"

export function BusinessGrowthPromo() {
  const [isOpen, setIsOpen] = useState(false)

  useEffect(() => {
    try {
      if (window.sessionStorage.getItem(DISMISSAL_KEY)) return
    } catch {
      // Keep the homepage usable when browser storage is unavailable.
    }

    const timer = window.setTimeout(() => setIsOpen(true), 4500)
    return () => window.clearTimeout(timer)
  }, [])

  useEffect(() => {
    if (!isOpen) return

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") dismiss()
    }

    window.addEventListener("keydown", closeOnEscape)
    return () => window.removeEventListener("keydown", closeOnEscape)
  }, [isOpen])

  function dismiss() {
    setIsOpen(false)
    try {
      window.sessionStorage.setItem(DISMISSAL_KEY, "1")
    } catch {
      // Dismissal still works for this visit when browser storage is unavailable.
    }
  }

  return (
    <>
      <section aria-labelledby="growth-promo-title" className="border-y border-retail/10 bg-retail-soft/60">
        <div className="container-martpoint flex flex-col gap-5 py-7 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-retail">MartPoint opportunity</p>
            <h2 id="growth-promo-title" className="mt-1 text-xl font-bold text-foreground sm:text-2xl">Explore the Business Growth Programme</h2>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-muted-foreground">Discover programme details and see whether applications are currently open.</p>
          </div>
          <Link href="/programmes" className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-lg bg-retail px-5 text-sm font-semibold text-white transition hover:opacity-90">
            Explore the programme <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>

      {isOpen && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/55 px-4 py-8"
          onMouseDown={(event) => { if (event.target === event.currentTarget) dismiss() }}
        >
          <section role="dialog" aria-modal="true" aria-labelledby="growth-modal-title" className="relative w-full max-w-lg rounded-3xl bg-white p-7 shadow-2xl sm:p-9">
            <button type="button" onClick={dismiss} aria-label="Close programme popup" className="absolute right-4 top-4 inline-flex h-10 w-10 items-center justify-center rounded-full text-slate-500 transition hover:bg-slate-100 hover:text-slate-900">
              <X className="h-5 w-5" />
            </button>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-retail">MartPoint opportunities</p>
            <h2 id="growth-modal-title" className="mt-3 pr-8 text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">Looking to grow your business?</h2>
            <p className="mt-4 leading-7 text-slate-600">Explore the MartPoint Business Growth Programme for programme details and current application information.</p>
            <div className="mt-7 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <button type="button" onClick={dismiss} className="min-h-11 rounded-lg px-5 text-sm font-semibold text-slate-600 transition hover:bg-slate-100">Maybe later</button>
              <Link href="/programmes" onClick={dismiss} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-retail px-5 text-sm font-semibold text-white transition hover:opacity-90">
                View programme <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </section>
        </div>
      )}
    </>
  )
}
