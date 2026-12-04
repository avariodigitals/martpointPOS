import { NextResponse } from "next/server"
import { z } from "zod"
import { authorizeCreator } from "@/lib/creator-auth"
import { decryptCreatorEngagementPrivate, encryptCreatorEngagementPrivate } from "@/lib/creator-engagement-private"
import { supabase } from "@/lib/supabase"

export const dynamic = "force-dynamic"

export async function GET() {
  const { creator, denied } = await authorizeCreator()
  if (denied) return denied
  try {
    const { data, error } = await supabase.from("creator_engagement_private_profiles").select("tax_country_code,tax_details_ciphertext,payment_details_ciphertext,updated_at").eq("creator_id", creator.id).maybeSingle()
    if (error) return NextResponse.json({ error: "Private profile is unavailable" }, { status: 503 })
    return NextResponse.json({
      taxCountryCode: data?.tax_country_code || "",
      tax: data?.tax_details_ciphertext ? decryptCreatorEngagementPrivate(data.tax_details_ciphertext) : {},
      payment: data?.payment_details_ciphertext ? decryptCreatorEngagementPrivate(data.payment_details_ciphertext) : {},
      updatedAt: data?.updated_at || null,
    })
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error && error.message.includes("PII_KEY") ? error.message : "Could not decrypt private creator profile" }, { status: 503 })
  }
}

export async function PUT(request: Request) {
  const { creator, denied } = await authorizeCreator()
  if (denied) return denied
  const parsed = z.object({
    taxCountryCode: z.string().trim().length(2).regex(/^[A-Za-z]{2}$/).or(z.literal("")),
    taxReference: z.string().trim().max(120),
    bankName: z.string().trim().min(2).max(120),
    accountName: z.string().trim().min(2).max(150),
    accountNumber: z.string().trim().regex(/^\d{10}$/),
  }).safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid payment or tax details" }, { status: 400 })
  try {
    const tax = encryptCreatorEngagementPrivate({ taxReference: parsed.data.taxReference })
    const payment = encryptCreatorEngagementPrivate({ bankName: parsed.data.bankName, accountName: parsed.data.accountName, accountNumber: parsed.data.accountNumber })
    const now = new Date().toISOString()
    const { error } = await supabase.from("creator_engagement_private_profiles").upsert({
      creator_id: creator.id,
      tax_country_code: parsed.data.taxCountryCode.toUpperCase() || null,
      tax_details_ciphertext: tax,
      payment_details_ciphertext: payment,
      tax_details_updated_at: now,
      payment_details_updated_at: now,
      updated_at: now,
    })
    if (error) return NextResponse.json({ error: "Could not save private creator details" }, { status: 503 })
    return NextResponse.json({ success: true, updatedAt: now })
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Private profile encryption is not configured" }, { status: 503 })
  }
}
