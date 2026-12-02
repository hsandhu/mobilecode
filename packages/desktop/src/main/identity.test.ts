import { expect, test } from "bun:test"
import { isCollidingDevShortcut, resolveIdentity } from "./identity"

test.each([
  {
    channel: "dev",
    packaged: true,
    appName: "MobileCode Dev",
    appID: "dev.mobilecode.desktop.dev",
    appUserModelID: "dev.mobilecode.desktop.dev",
  },
  {
    channel: "beta",
    packaged: true,
    appName: "MobileCode Beta",
    appID: "dev.mobilecode.desktop.beta",
    appUserModelID: "dev.mobilecode.desktop.beta",
  },
  {
    channel: "prod",
    packaged: true,
    appName: "MobileCode",
    appID: "dev.mobilecode.desktop",
    appUserModelID: "dev.mobilecode.desktop",
  },
  {
    channel: "local",
    packaged: false,
    appName: "MobileCode Dev",
    appID: "dev.mobilecode.desktop.dev",
    appUserModelID: "dev.mobilecode.desktop.local",
  },
  {
    channel: "dev",
    packaged: false,
    appName: "MobileCode Dev",
    appID: "dev.mobilecode.desktop.dev",
    appUserModelID: "dev.mobilecode.desktop.local",
  },
] as const)(
  "identity for $channel (packaged=$packaged) isolates unpackaged AUMID from installed channels",
  ({ channel, packaged, appName, appID, appUserModelID }) => {
    expect(resolveIdentity(channel, packaged)).toEqual({ appName, appID, appUserModelID })
  },
)

const installedExe = "C:\\Users\\user\\AppData\\Local\\Programs\\dev.mobilecode.desktop.dev\\MobileCode Dev.exe"

const devElectron = "D:\\repo\\node_modules\\electron\\dist\\electron.exe"

test.each([
  {
    name: "unpackaged Electron.lnk claiming the installed dev AUMID",
    shortcut: { appUserModelId: "dev.mobilecode.desktop.dev", target: devElectron },
    expected: true,
  },
  {
    name: "case-insensitive AUMID match",
    shortcut: { appUserModelId: "DEV.MobileCode.Desktop.Dev", target: devElectron },
    expected: true,
  },
  {
    name: "unpackaged Electron.lnk with the isolated local AUMID",
    shortcut: { appUserModelId: "dev.mobilecode.desktop.local", target: devElectron },
    expected: false,
  },
  {
    name: "unrelated app shortcut",
    shortcut: { appUserModelId: "com.example.other", target: devElectron },
    expected: false,
  },
  {
    name: "shortcut without an AUMID",
    shortcut: { target: devElectron },
    expected: false,
  },
  {
    name: "shortcut targeting the installed executable itself",
    shortcut: { appUserModelId: "dev.mobilecode.desktop.dev", target: installedExe.toLowerCase() },
    expected: false,
  },
])("isCollidingDevShortcut returns $expected for $name", ({ shortcut, expected }) => {
  expect(isCollidingDevShortcut(shortcut, "dev.mobilecode.desktop.dev", installedExe)).toBe(expected)
})
