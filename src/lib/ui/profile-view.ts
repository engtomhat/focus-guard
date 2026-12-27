// Profile selector + blocked-domain list + "add domain" box, shared by the popup and options page

import { DEFAULT_PROFILE_ID, resolveActiveProfileId } from "../core/profiles"
import type { Profiles } from "../core/types"
import {
  UserError,
  addDomain,
  ensureProfiles,
  getActiveProfileId,
  onProfilesChanged,
  removeDomain,
  setActiveProfileId,
} from "../storage"
import { showInputError, userMessage } from "./dom"

export interface ProfileViewElements {
  selector: HTMLSelectElement
  /** The active profile's name, on the badge the selector lies on */
  profileName: HTMLElement
  siteCount: HTMLElement
  /** Hidden when there is only one profile (if hideSelectorWhenSingle) */
  selectorContainer?: HTMLElement
  domainList: HTMLElement
  domainInput: HTMLInputElement
  addButton: HTMLElement
}

export interface ProfileViewState {
  profiles: Profiles
  activeProfileId: string
}

const SVG = "http://www.w3.org/2000/svg"

function crossIcon(): SVGElement {
  const icon = document.createElementNS(SVG, "svg")
  icon.setAttribute("viewBox", "0 0 24 24")
  icon.setAttribute("aria-hidden", "true")
  const path = document.createElementNS(SVG, "path")
  path.setAttribute("d", "M6 6l12 12M18 6L6 18")
  icon.append(path)
  return icon
}

export function createProfileView(
  elements: ProfileViewElements,
  options: { hideSelectorWhenSingle?: boolean; onRender?: (state: ProfileViewState) => void } = {},
) {
  const { selector, selectorContainer, profileName, siteCount, domainList, domainInput, addButton } = elements
  const state: ProfileViewState = { profiles: {}, activeProfileId: DEFAULT_PROFILE_ID }

  function renderSelector() {
    const entries = Object.entries(state.profiles)
    profileName.textContent = state.profiles[state.activeProfileId]?.name ?? ""
    if (selectorContainer) {
      selectorContainer.hidden = Boolean(options.hideSelectorWhenSingle) && entries.length <= 1
    }
    selector.replaceChildren(...entries.map(([id, profile]) => {
      const option = document.createElement("option")
      option.value = id
      option.textContent = profile.name
      option.selected = id === state.activeProfileId
      return option
    }))
  }

  function renderDomains() {
    const domains = state.profiles[state.activeProfileId]?.domains ?? []
    siteCount.textContent = domains.length === 0 ? "" : `${domains.length} ${domains.length === 1 ? "site" : "sites"}`
    const removeButtons = () => [...domainList.querySelectorAll<HTMLElement>(".remove-btn")]
    // Rebuilding the list drops keyboard focus; put it back on the button in the same place
    const focused = removeButtons().findIndex(button => button === document.activeElement)
    if (domains.length === 0) {
      const empty = document.createElement("li")
      empty.className = "empty-state"
      empty.textContent = "No sites blocked yet"
      domainList.replaceChildren(empty)
      if (focused >= 0) {
        domainInput.focus()
      }
      return
    }
    domainList.replaceChildren(...domains.map(domain => {
      const item = document.createElement("li")
      const name = document.createElement("span")
      name.textContent = domain

      const remove = document.createElement("button")
      remove.type = "button"
      remove.className = "remove-btn"
      remove.append(crossIcon())
      remove.dataset.domain = domain
      remove.setAttribute("aria-label", `Remove ${domain}`)

      item.append(name, remove)
      return item
    }))
    if (focused >= 0) {
      removeButtons()[Math.min(focused, domains.length - 1)]?.focus()
    }
  }

  async function refresh() {
    state.profiles = await ensureProfiles()
    state.activeProfileId = resolveActiveProfileId(await getActiveProfileId(), state.profiles) ?? DEFAULT_PROFILE_ID
    renderSelector()
    renderDomains()
    options.onRender?.(state)
  }

  async function add() {
    if (!domainInput.value.trim()) {
      return
    }
    try {
      await addDomain(state.activeProfileId, domainInput.value)
      domainInput.value = ""
      await refresh()
    } catch (error) {
      // Validation messages (invalid domain, already blocked, profile full) are expected, not errors
      if (!(error instanceof UserError)) {
        console.error("Error adding domain:", error)
      }
      showInputError(domainInput, userMessage(error))
    }
  }

  addButton.addEventListener("click", add)
  domainInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      add()
    }
  })

  domainList.addEventListener("click", async (event) => {
    const button = event.target instanceof Element ? event.target.closest<HTMLElement>(".remove-btn") : null
    if (button?.dataset.domain) {
      try {
        await removeDomain(state.activeProfileId, button.dataset.domain)
        await refresh()
      } catch (error) {
        console.error("Error removing domain:", error)
      }
    }
  })

  // Focus moves on to the next remove button, so holding Enter would empty the whole list
  domainList.addEventListener("keydown", (event) => {
    if (event.repeat && event.key === "Enter") {
      event.preventDefault()
    }
  })

  selector.addEventListener("change", async () => {
    await setActiveProfileId(selector.value)
    await refresh()
  })

  // Changes from the other page or another device
  onProfilesChanged(() => { refresh() })

  return { refresh, state }
}
