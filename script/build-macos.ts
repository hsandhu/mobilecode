#!/usr/bin/env bun

import { $ } from "bun"
import { existsSync, readdirSync } from "node:fs"
import os from "node:os"
import path from "node:path"

const usage = `Usage: bun run build:macos [options]

Builds the MobileCode desktop app for macOS and writes a .app, .dmg and .zip
to packages/desktop/dist.

Options:
  --channel <dev|beta|prod>  Release channel (default: prod)
  --arch <arm64|x64>         Target architecture (default: this machine)
  --sign                     Sign and notarize with your Developer ID.
                             Requires a certificate in your keychain and
                             APPLE_API_KEY, APPLE_API_KEY_ID and
                             APPLE_API_ISSUER in the environment.
  --skip-install             Skip "bun install"
  -h, --help                 Show this message`

const args = process.argv.slice(2)
if (args.includes("--help") || args.includes("-h")) {
  console.log(usage)
  process.exit(0)
}

const value = (name: string) => {
  const inline = args.find((arg) => arg.startsWith(`--${name}=`))
  if (inline) return inline.slice(name.length + 3)
  const index = args.indexOf(`--${name}`)
  return index === -1 ? undefined : args[index + 1]
}

const known = ["--channel", "--arch", "--sign", "--skip-install", "--help", "-h"]
const unknown = args.find(
  (arg) => arg.startsWith("-") && !known.some((flag) => arg === flag || arg.startsWith(`${flag}=`)),
)
if (unknown) {
  console.error(`Unknown option: ${unknown}\n\n${usage}`)
  process.exit(1)
}

const channel = value("channel") ?? "prod"
if (!["dev", "beta", "prod"].includes(channel)) {
  console.error(`--channel must be dev, beta or prod\n\n${usage}`)
  process.exit(1)
}

const arch = value("arch") ?? (os.arch() === "arm64" ? "arm64" : "x64")
if (!["arm64", "x64"].includes(arch)) {
  console.error(`--arch must be arm64 or x64\n\n${usage}`)
  process.exit(1)
}

if (process.platform !== "darwin") {
  console.error("This script builds the macOS app and only runs on macOS.")
  process.exit(1)
}

const root = path.resolve(import.meta.dir, "..")
const desktop = path.join(root, "packages", "desktop")

// electron-builder loads ESM dependencies through require(), which Node supports from 22.12.
// Prefer whatever is on PATH and fall back to the newest compatible nvm install.
function ensureNode() {
  const version = (binary: string) => {
    const result = Bun.spawnSync([binary, "--version"], { stdout: "pipe", stderr: "ignore" })
    if (!result.success) return undefined
    const parsed = /^v(\d+)\.(\d+)/.exec(result.stdout.toString().trim())
    if (!parsed) return undefined
    return { major: Number(parsed[1]), minor: Number(parsed[2]), label: result.stdout.toString().trim() }
  }

  const current = version("node")
  if (current && (current.major > 22 || (current.major === 22 && current.minor >= 12))) return current.label

  const versions = path.join(os.homedir(), ".nvm", "versions", "node")
  const candidates = existsSync(versions)
    ? readdirSync(versions)
        .map((name) => ({ name, version: version(path.join(versions, name, "bin", "node")) }))
        .filter((entry) =>
          Boolean(
            entry.version && (entry.version.major > 22 || (entry.version.major === 22 && entry.version.minor >= 12)),
          ),
        )
        .sort((a, b) => b.name.localeCompare(a.name, undefined, { numeric: true }))
    : []

  for (const candidate of candidates) {
    const bin = path.join(versions, candidate.name, "bin")
    process.env["PATH"] = `${bin}:${process.env["PATH"] ?? ""}`
    console.log(`  using Node ${candidate.name} from nvm`)
    return candidate.name
  }

  console.error(
    current === undefined
      ? "Node.js was not found on PATH. Install Node 22.12 or newer and try again."
      : `Node ${current.label} is too old. This build needs Node 22.12 or newer; install one and try again.`,
  )
  process.exit(1)
}

const step = (message: string) => console.log(`\n\x1b[1m${message}\x1b[0m`)

step("Checking tools")
const node = ensureNode()
console.log(`  node ${node}, bun ${Bun.version}, channel ${channel}, arch ${arch}`)

// The CLI build calls its release channel "latest"; the desktop build maps that to the stable identity.
const version = process.env["OPENCODE_VERSION"] ?? (await Bun.file(path.join(root, "package.json")).json()).version
const targetTriple = arch === "arm64" ? "aarch64-apple-darwin" : "x86_64-apple-darwin"
const buildChannel = channel === "prod" ? "stable" : channel
const appName = channel === "prod" ? "MobileCode" : "MobileCode Dev"
const bundleId = channel === "prod" ? "dev.mobilecode.desktop" : `dev.mobilecode.desktop.${channel}`
process.env["OPENCODE_CHANNEL"] = channel === "prod" ? "latest" : channel
process.env["OPENCODE_TARGET"] = `darwin-${arch}`
process.env["OPENCODE_VERSION"] = version

if (!args.includes("--skip-install")) {
  step("Installing dependencies")
  await $`bun install`.cwd(root)
}

step("Building the bundled CLI")
await $`bun run build --skip-web-ui`.cwd(path.join(root, "packages", "cli"))

step("Building the Rune app bundle")
const dist = path.join(desktop, "dist")
await $`mkdir -p ${dist}`
await $`apps/desktop/scripts/set-crate-version.sh ${desktop} ${version}`.cwd(desktop)
await $`apps/desktop/scripts/build-app.sh ${dist}`.cwd(desktop).env({
  ...process.env,
  OPENCODE_RUNE_VERSION: version,
  OPENCODE_RUNE_BUILD_CHANNEL: buildChannel,
  OPENCODE_RUNE_TARGET: targetTriple,
  OPENCODE_RUNE_PROFILE: "release-thin",
  OPENCODE_RUNE_BUNDLE_CLI: "0",
  OPENCODE_RUNE_APP_NAME: appName,
  OPENCODE_RUNE_EXECUTABLE: appName,
  OPENCODE_RUNE_BUNDLE_ID: bundleId,
  OPENCODE_RUNE_URL_SCHEME: "mobilecode",
  OPENCODE_RUNE_SQUIRREL_BRIDGE: "0",
})

const bundle = path.join(dist, `${appName}.app`)
const cliBin = path.join(root, "packages", "cli", "dist", `cli-darwin-${arch}`, "bin", "opencode")
const bundledCli = path.join(bundle, "Contents", "Resources", "opencode-cli")
await $`cp ${cliBin} ${bundledCli} && chmod +x ${bundledCli}`
await Bun.write(path.join(bundle, "Contents", "Resources", "opencode-cli.version"), `${version}\n`)
await $`codesign --force --deep --sign - ${bundle}`
await $`codesign --verify --deep --strict ${bundle}`

step("Packaging DMG for macOS")
const stage = path.join(dist, "dmg-stage")
const dmg = path.join(dist, `mobilecode-desktop-mac-${arch}.dmg`)
await $`rm -rf ${stage} ${dmg} && mkdir -p ${stage}`
await $`cp -R ${bundle} ${path.join(stage, `${appName}.app`)}`
await $`ln -s /Applications ${path.join(stage, "Applications")}`
await $`hdiutil create -volname ${appName} -srcfolder ${stage} -ov -format UDZO ${dmg}`
await $`rm -rf ${stage}`

step("Done")
console.log(`  ${dmg}`)
console.log(`  ${bundle}`)
if (!args.includes("--sign")) {
  console.log("\n  This build is unsigned. On first launch, right-click the app and choose Open.")
}
