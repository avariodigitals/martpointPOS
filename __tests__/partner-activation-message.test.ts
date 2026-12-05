import { describe, expect, it } from "vitest"
import { partnerActivationMessage } from "@/lib/partner-activation-message"
describe("activation email portal instructions", () => {
  it("directs existing portal users to their login instead of promising an invitation", () => {
    const message = partnerActivationMessage({ sent: false, alreadyHasAccess: true })
    expect(message).toContain("already set up")
    expect(message).toContain("/partner/login")
    expect(message).toContain("Forgot password")
    expect(message).not.toContain("invitation")
  })
  it("confirms an invitation was sent only when the email sender succeeded", () => {
    expect(partnerActivationMessage({ sent: true })).toContain("invitation has been emailed")
  })
  it("reports a delivery failure without leaking internal failure details or promising another email", () => {
    const message = partnerActivationMessage({ sent: false, reason: "private infrastructure error" })
    expect(message).toContain("could not send")
    expect(message).not.toContain("private infrastructure")
    expect(message).not.toContain("will receive")
  })
})
