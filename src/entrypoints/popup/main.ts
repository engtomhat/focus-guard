import { browser } from "wxt/browser"
import { migrate } from "@/lib/migration"
import { byId } from "@/lib/ui/dom"
import { createProfileView } from "@/lib/ui/profile-view"

const profileName = byId("profileName")
const siteCount = byId("siteCount")

const view = createProfileView(
  {
    selector: byId<HTMLSelectElement>("profileSelector"),
    selectorContainer: byId("profileSelectorContainer"),
    domainList: byId("domainList"),
    domainInput: byId<HTMLInputElement>("domainInput"),
    addButton: byId("addDomain"),
  },
  {
    hideSelectorWhenSingle: true,
    onRender: ({ profiles, activeProfileId }) => {
      profileName.textContent = profiles[activeProfileId]?.name ?? ""
      const count = profiles[activeProfileId]?.domains.length ?? 0
      siteCount.textContent = count === 0 ? "" : `${count} ${count === 1 ? "site" : "sites"}`
    },
  },
)

// The popup fills the screen on Android; the styles for that hang on this class
browser.runtime.getPlatformInfo()
  .then(({ os }) => document.body.classList.toggle("android", os === "android"))
  .catch(error => console.error("Could not read the platform:", error))

byId("openManager").addEventListener("click", () => {
  browser.runtime.openOptionsPage()
})

// Migrate first, in case the background hasn't yet
migrate()
  .catch(error => console.error("Migration failed:", error))
  .finally(() => view.refresh())
