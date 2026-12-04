import { NextResponse } from "next/server"
import { z } from "zod"
import { authorizeCreator } from "@/lib/creator-auth"
import { uploadCreatorFile, deleteCreatorFile } from "@/lib/creator-storage"
import { pushCreatorNotification } from "@/lib/creator-notifications"
import { supabase } from "@/lib/supabase"

export const dynamic = "force-dynamic"

function safeHttpsUrls(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length > 100 || value.some((x) => typeof x !== "string")) return null
  const urls = value.map((x) => x.trim())
  if (urls.some((value) => { try { const url = new URL(value); return url.protocol !== "https:" || !!url.username || !!url.password } catch { return true } })) return null
  return urls
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { creator, denied } = await authorizeCreator()
  if (denied) return denied
  const { id } = await params
  const form = await request.formData()
  const parsed = z.object({ creatorNotes: z.string().max(4000).optional().default("") }).safeParse({ creatorNotes: form.get("creatorNotes") || "" })
  let assetValue: unknown
  let publicationValue: unknown
  try { assetValue = JSON.parse(String(form.get("originalAssetUrls") || "[]")); publicationValue = JSON.parse(String(form.get("publicationUrls") || "[]")) }
  catch { return NextResponse.json({ error: "Submission links could not be parsed." }, { status: 400 }) }
  const assetUrls = safeHttpsUrls(assetValue)
  const publicationUrls = safeHttpsUrls(publicationValue)
  if (!parsed.success || !assetUrls || !publicationUrls) return NextResponse.json({ error: "Submission details or links are invalid. Use HTTPS links." }, { status: 400 })

  const { data: deliverable } = await supabase.from("creator_engagement_deliverables")
    .select("id,engagement_id,status,original_asset_quantity,publication_quantity,revision_limit,submission_due_at,creator_engagements!inner(creator_id,status)")
    .eq("id", id).eq("creator_engagements.creator_id", creator.id).maybeSingle()
  if (!deliverable) return NextResponse.json({ error: "Deliverable not found" }, { status: 404 })
  const engagement = Array.isArray(deliverable.creator_engagements) ? deliverable.creator_engagements[0] : deliverable.creator_engagements
  if (!engagement || !["ACTIVE", "SCHEDULED"].includes(engagement.status)) return NextResponse.json({ error: "This engagement does not accept submissions." }, { status: 409 })
  if (!["ASSIGNED", "REVISION_REQUIRED"].includes(deliverable.status)) return NextResponse.json({ error: "This deliverable is not accepting a submission." }, { status: 409 })
  if (deliverable.submission_due_at && new Date(deliverable.submission_due_at) < new Date()) return NextResponse.json({ error: "The submission deadline has passed. Contact your reviewer." }, { status: 409 })
  if (assetUrls.length !== Number(deliverable.original_asset_quantity)) return NextResponse.json({ error: `Submit ${deliverable.original_asset_quantity} original asset link(s).` }, { status: 400 })
  if (publicationUrls.length !== Number(deliverable.publication_quantity)) return NextResponse.json({ error: `Submit exactly ${deliverable.publication_quantity} publication link(s).` }, { status: 400 })
  const { data: prior } = await supabase.from("creator_engagement_submissions").select("revision").eq("deliverable_id", id).order("revision", { ascending: false }).limit(1).maybeSingle()
  const revision = Number(prior?.revision || 0) + 1
  if (revision > Number(deliverable.revision_limit) + 1) return NextResponse.json({ error: "The included revision limit has been reached." }, { status: 409 })

  const assetPaths: string[] = []
  for (const file of form.getAll("evidence")) {
    if (!(file instanceof File)) continue
    const uploaded = await uploadCreatorFile(`engagement-${id}`, file.name, file.type, Buffer.from(await file.arrayBuffer()))
    if (!uploaded.ok || !uploaded.storagePath) {
      await Promise.all(assetPaths.map(deleteCreatorFile))
      return NextResponse.json({ error: uploaded.error || "Evidence upload failed" }, { status: 400 })
    }
    assetPaths.push(uploaded.storagePath)
  }
  const { error } = await supabase.from("creator_engagement_submissions").insert({
    deliverable_id: id, creator_id: creator.id, revision, asset_paths: assetPaths,
    original_asset_urls: assetUrls, publication_urls: publicationUrls, creator_notes: parsed.data.creatorNotes,
  })
  if (error) {
    await Promise.all(assetPaths.map(deleteCreatorFile))
    return NextResponse.json({ error: "Could not save submission" }, { status: 500 })
  }
  await supabase.from("creator_engagement_deliverables").update({ status: "SUBMITTED", status_reason: null, updated_at: new Date().toISOString() }).eq("id", id).in("status", ["ASSIGNED", "REVISION_REQUIRED"])
  await supabase.from("creator_engagement_state_history").insert({ entity_type: "DELIVERABLE", entity_id: id, from_status: deliverable.status, to_status: "SUBMITTED", reason: `Creator submitted revision ${revision}.`, actor_type: "CREATOR", actor_id: creator.id, metadata: { revision, originalAssets: assetUrls.length, publications: publicationUrls.length } })
  await pushCreatorNotification({ creatorId: creator.id, type: "ENGAGEMENT_SUBMISSION_RECEIVED", title: "Deliverable submitted", body: "Your submission is awaiting MartPoint review.", link: "/creator/engagements" })
  return NextResponse.json({ success: true, revision }, { status: 201 })
}
