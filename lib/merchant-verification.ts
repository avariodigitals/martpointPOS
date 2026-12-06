export type MerchantActivityKey = "regulated_products" | "pharmacy" | "local_manufacturing" | "importing_regulated_products"

export const MERCHANT_ACTIVITIES: Array<{ key: MerchantActivityKey; label: string }> = [
  { key: "regulated_products", label: "We sell products regulated by NAFDAC (such as packaged food, medicines, cosmetics, supplements or medical devices)." },
  { key: "pharmacy", label: "We operate a pharmacy, patent medicine or pharmaceutical premises." },
  { key: "local_manufacturing", label: "We manufacture products in Nigeria." },
  { key: "importing_regulated_products", label: "We import products that may be covered by SONCAP or another import conformity scheme." },
]

export const MERCHANT_VERIFICATION_DOCUMENTS = {
  nin_identity: { label: "Owner or authorised representative NIN evidence", hint: "Upload a NIN slip or accepted NIN evidence. Do not type the NIN into a text field.", required: true },
  cac_certificate: { label: "CAC registration evidence", hint: "Business name certificate, certificate of incorporation, or current CAC status report.", required: true },
  business_address: { label: "Proof of business address", hint: "A recent utility bill or other document showing the registered or operating address.", required: false },
  tax_id: { label: "Tax Identification Number (TIN) evidence", hint: "Optional: provide a tax ID document where one has been issued to the business.", required: false },
  nafdac_certificate: { label: "NAFDAC product registration evidence", hint: "Upload current evidence for regulated products you manufacture, import or sell, where applicable.", required: false },
  pcn_license: { label: "PCN premises licence", hint: "For pharmacy or pharmaceutical premises, upload the current PCN premises registration/licence.", required: false },
  son_mancap: { label: "SON MANCAP evidence", hint: "For locally manufactured products covered by the scheme, upload the MANCAP certificate or application evidence.", required: false },
  soncap: { label: "SONCAP or import conformity evidence", hint: "For imported products covered by SONCAP, upload the certificate or current application evidence.", required: false },
  gs1_barcode: { label: "Barcode / GS1 evidence", hint: "Optional and not a government licence. Upload a GS1 allocation or product barcode list if you have one.", required: false },
  other_compliance: { label: "Other licence or compliance document", hint: "Optional: add a relevant permit or certification not listed above.", required: false },
} as const

export type MerchantVerificationDocumentKey = keyof typeof MERCHANT_VERIFICATION_DOCUMENTS

export function requiredMerchantDocuments(activities: Partial<Record<MerchantActivityKey, boolean>>): MerchantVerificationDocumentKey[] {
  const required: MerchantVerificationDocumentKey[] = ["nin_identity", "cac_certificate"]
  if (activities.regulated_products) required.push("nafdac_certificate")
  if (activities.pharmacy) required.push("pcn_license")
  if (activities.local_manufacturing) required.push("son_mancap")
  if (activities.importing_regulated_products) required.push("soncap")
  return required
}
