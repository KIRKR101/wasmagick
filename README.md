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
[releases page](https://github.com/KIRKR101/wasmagick/releases).
