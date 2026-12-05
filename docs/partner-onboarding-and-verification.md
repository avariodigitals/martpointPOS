# Partner onboarding and verification

## Deployment

Apply `234_partner_payout_identity_verification.sql` and `235_verifyme_admin_settings.sql`, then deploy the code.
Bank resolution uses the live Paystack secret already configured under Admin Paystack settings.
Configure VerifyMe under Admin → Settings → VerifyMe — Partner tax verification.
Save its test key, select Test mode and use Test saved connection. Then save its live key, select Live and enable verification for real submissions. Provider keys are encrypted in a private table; blank fields preserve saved keys. No VerifyMe Vercel environment variable is used. Encryption uses the server's existing session secret.
VerifyMe's documented endpoint requires a TIN and returns taxpayer name and CAC number. Partners supply their TIN alongside bank details; an RC number alone cannot retrieve the TIN through this endpoint. Both the name and CAC number must match the application. The returned TIN must also match the submitted TIN. Missing, unsupported or unavailable results remain pending. Test mode never verifies production partners.

## Application to portal access

1. Open Partner Network → Applications and review the application, assessment and required compliance records.
2. Request bank details from Compliance Docs. The partner opens the private submission link, selects the Nigerian bank, enters the account number and clicks Fetch account name. If lookup is unavailable, they can submit details for Finance review.
3. On submission the server rechecks the account through Paystack and verifies the supplied TIN and compares the returned CAC number with the one held on the application. Only both matching identities produce automatic payout-profile verification. An unmatched business name or tax reference stays pending for Finance review. Account resolution is not proof of account control or approval to change an existing verified payout destination.
4. If submission preceded creation of a partner record, the saved bank details are imported and checked when the instruments workflow creates that record. They also appear in the Admin payout form for review.
5. Complete agreement review, approve and issue it, then have the partner sign the secure link. Agreement completion advances Agreement Pending to Training once migration 233 is applied.
6. Under Activation & Agreements, complete the applicable readiness checklist. Referral partners require the signed agreement, approved commission schedule, verified payout/tax details, completed orientation and conduct acknowledgement.
7. Record orientation after the session. Obtain the partner's written conduct acceptance, record the reference in Actions & Notes, then click Record conduct acknowledgement. These are currently Admin controls, not a partner self-service acknowledgement page.
8. Click Activate Partner. Activation attempts to email the applicant an invitation as Partner Owner. The result message reports whether the invitation was sent, failed, or the partner already has a login. Reactivation resends an existing pending invitation instead of creating a duplicate account.
9. The partner follows the invitation to set a password, then logs in at https://www.martpoint.com.ng/partner/login. Invitation links expire after seven days.
10. Have the partner acknowledge the applicable grading policy in Resources and complete onboarding requirements. Management separately approves onboarding, assignments, data access, grades and public directory publication.

## Send or resend the portal invitation

1. Open Partner Network → Partners and select the activated organisation (not its application).
2. Open Users.
3. If the applicant appears under pending Invitations, click Resend. This sends a new invitation email; the previous invitation link is replaced.
4. If no user or invitation exists, use Invite Partner User, enter the applicant's full name and email, choose Partner Owner and click Send Invitation.
5. If the user is already Active, use the existing login. They can use Forgot password from the portal login page.
6. If the UI reports email failure, check Admin Email Logs and retry Resend after resolving delivery. Do not create duplicate users.

## Verification outcomes

- Bank VERIFIED: Paystack resolved the account and its name matched the saved legal business name (punctuation and Limited/Ltd normalised).
- Tax VERIFIED: VerifyMe returned a matching TIN, registration number and business name in live mode.
- MISMATCH: Finance must inspect the difference; never auto-approved.
- UNAVAILABLE / NOT_CONFIGURED / PENDING: no successful verification has been asserted. Retry or use the existing documented Finance verification.
- Changes to a Finance-approved payout profile continue through the existing bank-change review and two-approval workflow.

No payment transfer is performed by account resolution or identity verification.

## Validation and references

93 targeted automated tests passed for provider matching/failures, protected payout profiles, invitation delivery/resend and referral readiness. Migrations 234 and 235 were checked on disposable PostgreSQL, including repeat runs and VerifyMe credential-table access controls. Live provider verification and real invitation sending were not performed. Full repository type checking still reports existing errors in unrelated test files; no changed application files were reported. The partner detail page retains two existing hook dependency lint warnings.

- Paystack bank resolution: https://paystack.com/docs/api/verification/
- Paystack bank list and pagination: https://paystack.com/docs/api/miscellaneous/
- VerifyMe TIN request and response: https://docs.verifyme.ng/identity-verifications/tax-identification-number
