# Decsurf

**English** · [简体中文](./README-zh.md)

## Install Decsurf
**1. Any platform**  
Download the installer for your system from [Releases](https://github.com/Sha0huaZhang/Decsurf/releases/latest) of this repository.
**2. macOS**  
You can also install it with Homebrew Cask:

```bash
brew tap sha0huazhang/decsurf
brew trust sha0huazhang/decsurf
brew install --cask decsurf
```

The commands above add the tap, trust the tap and install the cask. Paste them into a terminal and you are done.

**On macOS the first launch may be blocked by Gatekeeper; run:

```bash
xattr -dr com.apple.quarantine "/Applications/Decsurf.app"
```

Or right-click the app and choose "仍要打开 / Open Anyway" (older macOS), or open System Settings → Privacy & Security, scroll to the bottom and choose "Open Anyway" (newer macOS).
