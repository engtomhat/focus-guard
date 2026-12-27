import { browser } from "wxt/browser"
import { migrate } from "@/lib/migration"
import { byId } from "@/lib/ui/dom"
import { createProfileView } from "@/lib/ui/profile-view"

const view = createProfileView(
  {
    selector: byId<HTMLSelectElement>("profileSelector"),
    selectorContainer: byId("profileSelectorContainer"),
    profileName: byId("profileName"),
    siteCount: byId("siteCount"),
    domainList: byId("domainList"),
    domainInput: byId<HTMLInputElement>("domainInput"),
    addButton: byId("addDomain"),
  },
  { hideSelectorWhenSingle: true },
)

// The popup fills the screen on Android; the styles for that hang on this class
browser.runtime.getPlatformInfo()
  .then(({ os }) => document.body.classList.toggle("android", os === "android"))
  .catch(error => console.error("Could not read the platform:", error))

byId("openManager").addEventListener("click", async () => {
  try {
    await browser.runtime.openOptionsPage()
    // Desktop browsers close the popup by themselves; on Android it would stay in front of the settings
    window.close()
  } catch (error) {
    console.error("Could not open the settings:", error)
  }
})

// Migrate first, in case the background hasn't yet
migrate()
  .catch(error => console.error("Migration failed:", error))
  .finally(() => view.refresh())
