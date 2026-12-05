export type ActivationInvitationResult = { sent: boolean; alreadyHasAccess?: boolean; reason?: string } | null

/** Partner-facing copy follows the actual portal invitation outcome. */
export function partnerActivationMessage(invitation: ActivationInvitationResult): string {
  if (invitation?.alreadyHasAccess) {
    return "Your partnership is now active. Your Partner Portal account is already set up. Sign in at https://www.martpoint.com.ng/partner/login using your existing email and password. If you have forgotten your password, select Forgot password on the login page."
  }
  if (invitation?.sent) {
    return "Your partnership is now active. Your Partner Portal setup invitation has been emailed to you. Open that email and follow its secure link to set your password, then sign in at https://www.martpoint.com.ng/partner/login. If you cannot find the invitation, check your spam folder or contact partners@martpoint.com.ng."
  }
  return "Your partnership is now active, but we could not send your Partner Portal setup invitation. Please contact partners@martpoint.com.ng so we can complete your access setup."
}
