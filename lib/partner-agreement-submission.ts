/** Support the enhanced form and native browser submission of the same form. */
export function isNativeAgreementSubmission(request: Request): boolean {
  return /^(application\/x-www-form-urlencoded|multipart\/form-data)\b/i.test(request.headers.get("content-type") || "")
}

export async function readAgreementSubmission(request: Request): Promise<Record<string, unknown>> {
  if (!isNativeAgreementSubmission(request)) return request.json()
  const form = await request.formData()
  return {
    token: form.get("token"),
    signerName: form.get("signerName"),
    signerTitle: form.get("signerTitle"),
    confirmAuthority: form.get("confirmAuthority") === "true",
  }
}

export function agreementSubmissionReturnUrl(request: Request, token: unknown, error?: string): URL {
  const url = new URL("/partners/sign-agreement", request.url)
  if (typeof token === "string" && /^[a-f0-9]{64}$/i.test(token)) url.searchParams.set("token", token)
  if (error) url.searchParams.set("submissionError", error.slice(0, 300))
  return url
}
