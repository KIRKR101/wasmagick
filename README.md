A browser-based image editor powered by WebAssembly for fast, client-side image processing.

WASMagick can be installed as a PWA for offline use on PC or mobile.

## Web app

Install dependencies, then run the web app using:

- `npm install`
- `npm run dev`
- or: `npm run build`, `npm run preview`

## Desktop app (Electron)

WASMagick also ships as a native desktop app:

- `npm run dev:electron` - run the app against the dev server
- `npm run dev:electron:native` - same, but with the bundled native ImageMagick
- `npm run build:electron` - build a packaged installer into `release/`

The desktop app processes images with a fully bundled native ImageMagick
binary (no system install needed, no WASM download). The web app and PWA
keep using the WebAssembly engine.

### Experimental system-webview preview

`npm run dev:webview` and `npm run build:webview` build a separate Tauri
preview using the operating system webview. The build stages ImageMagick,
sharp/libvips and a Node worker that reuses the existing native processing
backend, alongside the browser WASM fallback. The preview uses the same
application ID as the Electron app and is not yet a verified replacement:
its desktop integrations and Windows and Linux builds still need end-to-end
verification. Platform prerequisites are listed in the Tauri development
documentation.

For release testing, run the **Build Tauri release candidates** GitHub Actions
workflow with an existing version tag. It uploads the macOS, Windows, and Linux
packages as workflow artifacts; it does not publish a release or update Homebrew.
The normal release workflow continues to publish Electron until the Tauri
packages and upgrade path have been verified.

### Homebrew (macOS)

```bash
brew install --cask KIRKR101/tap/wasmagick
```

### Manual install

Download the installer for your platform from the
[releases page](https://github.com/KIRKR101/wasmagick/releases).
