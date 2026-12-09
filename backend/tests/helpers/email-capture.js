// Shared email capture for integration tests
let capturedEmails = []

export function getCapturedEmails() {
  return capturedEmails
}

export function clearCapturedEmails() {
  capturedEmails = []
}

export function addCapturedEmail(emailData) {
  capturedEmails.push(emailData)
}