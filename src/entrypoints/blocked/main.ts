// Focus Guard Blocked Page Script
// Shows when a blocked site is accessed
import { DEFAULT_IMAGE_PATH, loadImage } from "@/lib/storage"
import { byId } from "@/lib/ui/dom"

const FEEDBACK_MS = 1500

/** The site to name in the heading (the full address is shown below it), or null if it can't be read */
function siteName(url: string): string | null {
  try {
    return new URL(url).hostname.replace(/^www\.(?=.+\.)/, "") || null
  } catch {
    return null
  }
}

document.addEventListener("DOMContentLoaded", () => {
  const params = new URLSearchParams(window.location.search)
  const url = params.get("url") ?? ""
  const profile = params.get("profile")

  const originalUrl = byId("originalUrl")
  originalUrl.textContent = url
  // Extremely long addresses are cut off after a few lines; hovering shows all of it
  originalUrl.title = url
  const site = siteName(url)
  if (site) {
    byId("blockedSite").textContent = site
  }
  if (profile) {
    byId("profileName").textContent = profile
  }

  // Load custom image if set
  loadImage().then((image) => {
    if (image !== DEFAULT_IMAGE_PATH) {
      const blockedImage = byId<HTMLImageElement>("blockedImage")
      blockedImage.src = image
      blockedImage.alt = "Your focus reminder"
    }
  })

  // Copy URL: feedback goes into its own status element, so repeated clicks
  // can never overwrite the URL text
  const copyStatus = byId("copyStatus")
  let clearFeedback: ReturnType<typeof setTimeout> | undefined

  function showFeedback(message: string, isError: boolean) {
    copyStatus.textContent = message
    copyStatus.classList.toggle("error", isError)
    clearTimeout(clearFeedback)
    clearFeedback = setTimeout(() => { copyStatus.textContent = "" }, FEEDBACK_MS)
  }

  byId("copyUrlBtn").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(url)
      showFeedback("Link copied!", false)
    } catch (error) {
      console.error("Failed to copy URL:", error)
      showFeedback("Copy failed", true)
    }
  })
})
