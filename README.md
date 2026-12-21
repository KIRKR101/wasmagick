A browser-based image editor powered by WebAssembly for fast, client-side image processing.

WASMagick can be installed as a PWA for offline use on PC or mobile.

## Web app

Install dependencies, then run the web app using:

- `npm install`
- `npm run dev`
- or: `npm run build`, `npm run preview`

## Desktop app

WASMagick uses the operating system webview and bundles native ImageMagick,
sharp/libvips and a Node worker. Image processing happens locally.

- `npm run dev:webview` — run the desktop app in development.
- `npm run build:webview` — build the platform installers under `src-tauri/target/release/bundle/`.

The release workflow builds macOS, Windows and Linux installers and publishes
them to GitHub Releases. It also updates the Homebrew cask. Run the workflow with
`dry_run` enabled to build downloadable artifacts without publishing.

### Homebrew (macOS)

```bash
brew install --cask KIRKR101/tap/wasmagick
```

### Manual install

Download the installer for your platform from the
[releases page](https://github.com/KIRKR101/wasmagick/releases). Release assets
follow the pattern `WASMagick-<version>-<platform>-<architecture>.<extension>`.
Each release includes `SHA256SUMS.txt` for verifying the downloaded installers.
On macOS or Linux, download the checksum file alongside the installers and run
`shasum -a 256 -c SHA256SUMS.txt` (or `sha256sum -c SHA256SUMS.txt` on Linux).
The check reports missing files if you download only one installer; compare that
installer's output from `shasum -a 256 <filename>` with its line in the manifest.
On Windows, use `Get-FileHash <filename> -Algorithm SHA256` in PowerShell and
compare the hash with the corresponding line.
