import Link from "next/link"
import { Mail, Phone } from "lucide-react"
import { readSettings, getPublicSiteSettings } from "@/lib/settings"
import { footerColumns, partnerLoginNav, socialLinks } from "@/lib/navigation"
import { buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { isSupabaseConfigured, supabase } from "@/lib/supabase"

type FooterProgramme = { name: string; slug: string; opens_at: string | null; closes_at: string | null }

async function getAvailableProgrammes(): Promise<FooterProgramme[]> {
  if (!isSupabaseConfigured()) return []
  try {
    const { data } = await supabase.from("business_growth_programmes")
      .select("name,slug,opens_at,closes_at")
      .eq("status", "OPEN")
      .order("opens_at", { ascending: true })
      .limit(5)
    const now = Date.now()
    return (data || []).filter((programme) =>
      (!programme.opens_at || new Date(programme.opens_at).getTime() <= now) &&
      (!programme.closes_at || new Date(programme.closes_at).getTime() > now),
    ) as FooterProgramme[]
  } catch {
    return []
  }
}

export async function Footer() {
  const [settings, site, programmes] = await Promise.all([readSettings(), getPublicSiteSettings(), getAvailableProgrammes()])
  const social = (settings?.social as Record<string, string>) || {}
  const footer = (settings?.footer as Record<string, string>) || {}
  const phone = "+2342017001229"
  const phoneDigits = phone.replace(/[^\d+]/g, "")

  const activeSocial = socialLinks
    .map((s) => ({ ...s, url: social[s.key] }))
    .filter((s) => s.url && s.url.trim() !== "")

  return (
    <footer className="w-full border-t border-white/15 bg-[#0047CC] text-white relative overflow-hidden">
      <div className="container-martpoint py-12 md:py-16 relative">
        <div className="grid grid-cols-1 md:grid-cols-3 xl:grid-cols-[minmax(0,1.4fr)_repeat(5,minmax(0,1fr))] gap-10 md:gap-10 xl:gap-8">
          {/* Column 1: Brand */}
          <div className="space-y-3">
            <Link href="/" className="inline-block">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={footer.logo || "/logo.webp"}
                alt="MartPoint"
                className="h-14 w-auto object-contain block"
              />
            </Link>
            <p className="text-sm leading-relaxed text-white/90 max-w-xs">
              The operating system for African retail and growing businesses.
            </p>
            <ul className="space-y-2">
              {site.contactEmail && (
                <li>
                  <a
                    href={`mailto:${site.contactEmail}`}
                    className="inline-flex max-w-full min-w-0 items-center gap-2.5 text-sm text-white/90 hover:text-white transition-colors"
                  >
                    <Mail className="h-4 w-4 shrink-0" />
                    <span className="break-all">{site.contactEmail}</span>
                  </a>
                </li>
              )}
              {phone && phoneDigits && (
                <li>
                  <a
                    href={`tel:${phoneDigits}`}
                    className="inline-flex items-center gap-2.5 text-sm text-white/90 hover:text-white transition-colors"
                  >
                    <Phone className="h-4 w-4 shrink-0" />
                    {phone}
                  </a>
                </li>
              )}
            </ul>
          </div>

          {/* Column 2: Solutions */}
          <div>
            <h4 className="text-sm font-semibold uppercase tracking-wider text-white mb-4">{footerColumns.solutions.title}</h4>
            <ul className="space-y-3">
              {footerColumns.solutions.links.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="text-sm text-white/90 hover:text-white transition-colors"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Column 3: Industries */}
          <div>
            <h4 className="text-sm font-semibold uppercase tracking-wider text-white mb-4">{footerColumns.industries.title}</h4>
            <ul className="space-y-3">
              {footerColumns.industries.links.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="text-sm text-white/90 hover:text-white transition-colors"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Column 4: Resources */}
          <div>
            <h4 className="text-sm font-semibold uppercase tracking-wider text-white mb-4">{footerColumns.resources.title}</h4>
            <ul className="space-y-3">
              {footerColumns.resources.links.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="text-sm text-white/90 hover:text-white transition-colors"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Column 5: Company */}
          <div>
            <h4 className="text-sm font-semibold uppercase tracking-wider text-white mb-4">{footerColumns.company.title}</h4>
            <ul className="space-y-3">
              {footerColumns.company.links.filter((link) => link.href !== partnerLoginNav.href).map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="text-sm text-white/90 hover:text-white transition-colors"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
            <Link
              href={partnerLoginNav.href}
              className={cn(buttonVariants({ variant: "outline", size: "sm" }), "mt-5 border-white/70 bg-transparent text-white hover:bg-white hover:text-[#0047CC]")}
            >
              {partnerLoginNav.label}
            </Link>
          </div>

          {/* Column 6: Currently available programmes */}
          <div>
            <h4 className="text-sm font-semibold uppercase tracking-wider text-white mb-4">Programmes</h4>
            <ul className="space-y-3">
              {programmes.map((programme) => (
                <li key={programme.slug}>
                  <Link href={`/programmes/${programme.slug}`} className="text-sm text-white/90 hover:text-white transition-colors">
                    {programme.name}
                  </Link>
                </li>
              ))}
              {programmes.length === 0 && <li className="text-sm text-white/75">No programmes currently open</li>}
              <li>
                <Link href="/programmes" className="text-sm text-white/90 underline underline-offset-4 hover:text-white transition-colors">
                  View all programmes
                </Link>
              </li>
            </ul>
          </div>
        </div>

        {/* Legal & Bottom row */}
        <div className="mt-14 pt-8 border-t border-white/15">
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
              <p className="text-sm text-white/90">
                &copy; {new Date().getFullYear()} MartPoint. All rights reserved.
              </p>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                {footerColumns.legal.links.map((link) => (
                  <Link
                    key={link.href}
                    href={link.href}
                    className="text-xs text-white/80 hover:text-white transition-colors"
                  >
                    {link.label}
                  </Link>
                ))}
              </div>
            </div>

            {activeSocial.length > 0 && (
              <div className="flex items-center gap-4">
                {activeSocial.map((s) => (
                  <a
                    key={s.key}
                    href={s.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={s.label}
                    className="text-white/90 hover:text-white transition-colors"
                  >
                    <SocialIcon name={s.key} />
                  </a>
                ))}
              </div>
            )}
          </div>

          <div className="mt-6 pt-8 border-t border-white/15 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
            <p className="text-xs text-white/80">
              Built in Africa for African businesses.
            </p>
            <p className="text-xs text-white/80">
              MartPoint is developed and maintained by{" "}
              <a
                href="https://martpoint.com.ng"
                target="_blank"
                rel="noopener noreferrer"
                className="underline hover:text-white transition-colors"
              >
                MartPoint Solutions and Systems LTD
              </a>
              .
            </p>
          </div>
        </div>
      </div>
    </footer>
  )
}

function SocialIcon({ name }: { name: string }) {
  switch (name) {
    case "facebook":
      return (
        <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
        </svg>
      )
    case "instagram":
      return (
        <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 100 12.324 6.162 6.162 0 000-12.324zM12 16a4 4 0 110-8 4 4 0 010 8zm6.406-11.845a1.44 1.44 0 100 2.881 1.44 1.44 0 000-2.881z" />
        </svg>
      )
    case "twitter":
      return (
        <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
        </svg>
      )
    case "linkedin":
      return (
        <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 01-2.063-2.065 2.064 2.064 0 112.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
        </svg>
      )
    case "youtube":
      return (
        <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
        </svg>
      )
    case "tiktok":
      return (
        <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64 2.93 2.93 0 0 1 .88.13V9.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 5 20.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1-.1z" />
        </svg>
      )
    default:
      return null
  }
}
