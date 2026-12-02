import path from "node:path"
import { DESKTOP_APP_IDS, DESKTOP_APP_NAMES } from "../../product"

export type Channel = "local" | "dev" | "beta" | "prod"

const appNames: Record<Channel, string> = {
  local: DESKTOP_APP_NAMES.dev,
  dev: DESKTOP_APP_NAMES.dev,
  beta: DESKTOP_APP_NAMES.beta,
  prod: DESKTOP_APP_NAMES.prod,
}

const appIDs: Record<Channel, string> = {
  local: DESKTOP_APP_IDS.dev,
  dev: DESKTOP_APP_IDS.dev,
  beta: DESKTOP_APP_IDS.beta,
  prod: DESKTOP_APP_IDS.prod,
}

// Unpackaged dev runs keep the dev profile directory (`appID`), but use a separate Windows
// AppUserModelID: Electron writes a Start Menu `Electron.lnk` with the active AUMID on the first
// toast, which would otherwise shadow the installed MobileCode Dev shortcut and route its toast
// clicks to bare `electron.exe`.
const LOCAL_APP_USER_MODEL_ID = "dev.mobilecode.desktop.local"

export function resolveIdentity(channel: Channel, packaged: boolean) {
  return {
    appName: packaged ? appNames[channel] : DESKTOP_APP_NAMES.dev,
    appID: packaged ? appIDs[channel] : DESKTOP_APP_IDS.dev,
    appUserModelID: packaged ? appIDs[channel] : LOCAL_APP_USER_MODEL_ID,
  }
}

export function isCollidingDevShortcut(
  shortcut: { readonly appUserModelId?: string; readonly target: string },
  appUserModelID: string,
  execPath: string,
) {
  if (!shortcut.appUserModelId) return false

  if (shortcut.appUserModelId.toLowerCase() !== appUserModelID.toLowerCase()) return false

  return path.win32.normalize(shortcut.target).toLowerCase() !== path.win32.normalize(execPath).toLowerCase()
}
