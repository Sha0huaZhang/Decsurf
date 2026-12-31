# Decsurf

**English** · [简体中文](./README-zh.md)

## Install Decsurf
### 1. In General

From the Release of this repo [Click Here To Go](https://github.com/Sha0huaZhang/Decsurf/releases/latest), just download the installer that fits your system

### 2. macOS

You can also install with Homebrew Cask:

```bash
brew tap sha0huazhang/decsurf
brew trust sha0huazhang/decsurf
brew install --cask decsurf
```

The commands above will add the Tap, trust the Tap and install the Cask. Paste them into a terminal and run.

**macOS the first install may be blocked by GateKeeper, run the command below:**

```bash
xattr -dr com.apple.quarantine "/Applications/Decsurf.app"
```

You can also right-click and choose "Open Anyway" (older macOS), or in "Settings —— Privacy & Security" scroll to the bottom and choose "Open Anyway" (newer macOS)

## Introduction

⚠️ All the demo images below are **fictional**, please look closely ⚠️

**Built directly on the official web page's code, nearly 100% faithful**

![Example Image 1](./share/share1.png)

![Example Image 2](./share/share2.png)

**Change the data as you please — how to draw it is up to you**

![Example Image 3](./share/share3.png)

**Edit and preview modes, see it right after you change it**

(Forgive me, I have not taken this screenshot yet)

**Auto save, never lose a single record**

(Forgive me, I have not taken this screenshot yet)

**Draw the track with your own hands, feel the fun of being a weather forecaster**

![Example Image 4](./share/share4.png)

**Storm strength not to your liking? You decide**

![Example Image 5](./share/share5.png)

**A typhoon you regret? We rewrite history!**

(Forgive me, I have not taken this screenshot yet)

**Official only has the Western North Pacific? We bring every ocean!**

![Example Image 6](./share/share6.png)

**Imported typhoon tracks cut off? We complete them!**

(Forgive me, I have not taken this screenshot yet)

**Different agencies disagree? We compare them**

![Example Image 7](./share/share7.png)

![Example Image 8](./share/share8.png)

**The track you want is already edited by someone else? Import the file, preview in one click!**

**More features, just go explore!**

## Developer
### Tech Stack
Uses **SQL** to manage data, **TypeScript** and **Electron** to render the graphical interface.
