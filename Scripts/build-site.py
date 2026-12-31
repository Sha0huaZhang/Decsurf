#!/usr/bin/env python3
"""把 README.md / README-zh.md 渲染成 GitHub Pages 的 index.html（decsurf.macwave.org）。

用法：
    python3 Scripts/build-site.py <输出目录> [--domain decsurf.macwave.org]

内容全部来自两份 README，页面本身只加一个语言切换；改了 README 重跑一次即可。

需要 python-markdown：  python3 -m pip install markdown
"""
import argparse
import datetime
import json
import os
import re
import shutil
import subprocess

import markdown

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW_BASE = "https://cdn.jsdelivr.net/gh/Sha0huaZhang/Decsurf@main/"
GITHUB_BLOB = "https://github.com/Sha0huaZhang/Decsurf/blob/main/"

PAGE = r"""<!DOCTYPE html>
<html lang="zh-Hans" class="lang-zh">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="theme-color" content="#050b18">
<title>Decsurf</title>
<link rel="icon" href="images/Decsurf-icon-1024.png">
<style>
:root {
  color-scheme: dark;
  --bg: #050b18;
  --bg-2: #071226;
  --panel: rgba(13, 27, 54, 0.72);
  --ink: #eaf2ff;
  --muted: #93a9cd;
  --accent: #4a90e2;
  --accent-2: #38bdf8;
  --teal: #2dd4bf;
  --line: rgba(96, 150, 230, 0.20);
  --line-strong: rgba(96, 150, 230, 0.42);
  --code-bg: #091732;
  --radius: 18px;
  --column: 1120px;
  --mono: "ui-monospace", "SF Mono", "Monaco", "Menlo", "Consolas", monospace;
  --glass-fill:
    radial-gradient(120% 100% at 0% 0%, rgba(255, 255, 255, 0.10), transparent 48%),
    linear-gradient(112deg, rgba(255, 255, 255, 0.07) 0%, rgba(255, 255, 255, 0.02) 20%, transparent 38%),
    linear-gradient(160deg, rgba(190, 224, 255, 0.06), rgba(120, 170, 255, 0.015) 44%, rgba(45, 212, 191, 0.03) 100%);
  --glass-border: rgba(255, 255, 255, 0.20);
  --glass-edge:
    inset 0 1px 0 rgba(255, 255, 255, 0.30),
    inset 0 -1px 0 rgba(255, 255, 255, 0.05),
    inset 1px 0 0 rgba(186, 228, 255, 0.10),
    inset -1px 0 0 rgba(125, 211, 252, 0.07);
  --glass-shadow: 0 10px 26px rgba(2, 8, 22, 0.38), 0 1px 3px rgba(0, 0, 0, 0.25);
  --glass-blur: blur(26px) saturate(180%);
}
* { box-sizing: border-box; }
html { scroll-behavior: smooth; }
body {
  margin: 0;
  min-height: 100vh;
  color: var(--ink);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, "PingFang SC", "Microsoft YaHei", sans-serif;
  line-height: 1.65;
  background-color: var(--bg);
  background-image:
    radial-gradient(circle at 1px 1px, rgba(120, 170, 255, 0.09) 1px, transparent 0),
    radial-gradient(1000px 600px at 85% -10%, rgba(56, 189, 248, 0.09), transparent 60%),
    radial-gradient(900px 560px at 5% 0%, rgba(74, 144, 226, 0.12), transparent 55%),
    linear-gradient(180deg, var(--bg-2) 0%, var(--bg) 60%, #040915 100%);
  background-size: 22px 22px, auto, auto, auto;
  background-attachment: fixed;
  overflow-x: hidden;
  -webkit-font-smoothing: antialiased;
}
img { max-width: 100%; }
:focus-visible { outline: 2px solid var(--accent-2); outline-offset: 2px; }
::selection { background: rgba(56, 189, 248, 0.35); }

.topbar {
  position: sticky;
  top: 0;
  z-index: 900;
  height: 64px;
  display: flex;
  align-items: center;
  background: rgba(6, 14, 30, 0.55);
  -webkit-backdrop-filter: blur(24px) saturate(180%);
  backdrop-filter: blur(24px) saturate(180%);
  border-bottom: 1px solid rgba(255, 255, 255, 0.10);
  box-shadow: inset 0 -1px 0 rgba(255, 255, 255, 0.04);
}
.topbar__in {
  width: 100%;
  max-width: var(--column);
  margin: 0 auto;
  padding: 0 22px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}
.brand {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  color: var(--ink);
  text-decoration: none;
  font-weight: 650;
  letter-spacing: -0.01em;
}
.brand img { width: 30px; height: 30px; border-radius: 8px; display: block; }
.brand:hover { color: #fff; }
.topbar__tools { display: flex; align-items: center; gap: 10px; }

.lang {
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 3px;
  border: 1px solid rgba(74, 144, 226, 0.5);
  border-radius: 999px;
  background: rgba(12, 26, 52, 0.8);
  -webkit-backdrop-filter: blur(10px);
  backdrop-filter: blur(10px);
}
.lang__btn {
  border: 0;
  background: transparent;
  color: #c3d4ef;
  font: inherit;
  font-size: 0.86rem;
  padding: 6px 14px;
  border-radius: 999px;
  cursor: pointer;
  transition: background-color 0.18s ease, color 0.18s ease;
  -webkit-tap-highlight-color: transparent;
}
.lang__btn:hover { color: #fff; background: rgba(74, 144, 226, 0.22); }
.lang__btn.active {
  background: linear-gradient(135deg, #3a76c4, var(--accent));
  color: #fff;
  box-shadow: 0 4px 14px rgba(74, 144, 226, 0.42);
}
.icon-btn {
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  border: 1px solid rgba(74, 144, 226, 0.5);
  border-radius: 50%;
  background: rgba(12, 26, 52, 0.8);
  color: #fff;
  text-decoration: none;
  -webkit-backdrop-filter: blur(10px);
  backdrop-filter: blur(10px);
  transition: background-color 0.18s ease, transform 0.18s ease;
}
.icon-btn:hover { background: rgba(74, 144, 226, 0.28); }
.icon-btn:active { transform: scale(0.94); }

.hero {
  position: relative;
  overflow: hidden;
  padding: clamp(36px, 5.4vw, 76px) 0 clamp(96px, 11vw, 150px);
}
.hero__glow {
  position: absolute;
  left: 50%;
  top: -26%;
  width: min(1200px, 140vw);
  height: 78%;
  transform: translateX(-50%);
  background: radial-gradient(closest-side, rgba(74, 144, 226, 0.16), transparent 72%);
  pointer-events: none;
  z-index: 0;
}
.hero__inner {
  position: relative;
  z-index: 2;
  width: 100%;
  max-width: var(--column);
  margin: 0 auto;
  padding: 0 22px;
  display: grid;
  grid-template-columns: 1.05fr 0.95fr;
  grid-template-areas:
    "head term"
    "meta term";
  gap: 26px 42px;
  align-items: start;
}
.hero__head { grid-area: head; text-align: left; }
.hero__meta { grid-area: meta; display: flex; flex-direction: column; gap: 18px; text-align: left; }
.hero__brand {
  display: flex;
  align-items: center;
  gap: clamp(12px, 1.8vw, 20px);
  margin-bottom: 18px;
}
.hero__logo {
  width: clamp(60px, 7vw, 92px);
  height: auto;
  display: block;
  filter: drop-shadow(0 10px 22px rgba(14, 36, 78, 0.55));
  animation: float 7s ease-in-out infinite alternate;
}
@keyframes float {
  from { transform: translateY(-3px); }
  to { transform: translateY(3px); }
}
.hero__title {
  margin: 0;
  font-size: clamp(2.5rem, 5.4vw, 4.2rem);
  font-weight: 650;
  line-height: 1;
  letter-spacing: -0.035em;
  color: #f1f5fc;
  text-shadow: 0 2px 26px rgba(6, 18, 44, 0.55);
}
.tagline {
  margin: 0;
  max-width: 30em;
  font-size: clamp(1.05rem, 1.5vw, 1.25rem);
  color: #c7d8f5;
}
.hero__cta { display: flex; flex-wrap: wrap; gap: 12px 16px; align-items: center; }
.btn-primary {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  padding: 13px 28px;
  border-radius: 999px;
  background: linear-gradient(135deg, #3a76c4, var(--accent));
  color: #fff;
  font-weight: 700;
  font-size: 1rem;
  text-decoration: none;
  box-shadow: 0 8px 22px rgba(16, 40, 88, 0.45);
  transition: transform 0.2s ease, box-shadow 0.2s ease;
}
.btn-primary:hover { transform: translateY(-2px); box-shadow: 0 12px 28px rgba(16, 40, 88, 0.55); }
.btn-ghost {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  padding: 12px 22px;
  border-radius: 999px;
  border: 1px solid var(--line-strong);
  background: rgba(10, 25, 56, 0.5);
  color: #dbe8fb;
  font-weight: 600;
  font-size: 1rem;
  text-decoration: none;
  transition: border-color 0.18s ease, color 0.18s ease, background 0.18s ease;
}
.btn-ghost:hover { border-color: var(--accent-2); color: #fff; background: rgba(56, 189, 248, 0.12); }
.version-block {
  display: inline-flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 6px 14px;
  align-self: flex-start;
  padding: 7px 16px;
  border: 1px solid var(--glass-border);
  border-radius: 999px;
  background: var(--glass-fill);
  box-shadow: var(--glass-edge), var(--glass-shadow);
  -webkit-backdrop-filter: var(--glass-blur);
  backdrop-filter: var(--glass-blur);
  font-size: 0.86rem;
  color: #bcd2f4;
}
.version-block > div { display: flex; flex-wrap: wrap; gap: 6px 14px; }
.version-block .v-line:first-child { color: #fff; font-weight: 600; }

.term {
  grid-area: term;
  align-self: center;
  position: relative;
  background: linear-gradient(180deg, #0d1e3c, #081428);
  border: 1px solid var(--line-strong);
  border-radius: var(--radius);
  padding: 14px 16px 16px;
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.5);
}
.term__bar { display: flex; gap: 8px; padding: 2px 4px 14px; }
.term__bar span { width: 11px; height: 11px; border-radius: 50%; background: #263a5e; }
.term__bar span:nth-child(1) { background: #ff5f57; }
.term__bar span:nth-child(2) { background: #febc2e; }
.term__bar span:nth-child(3) { background: #28c840; }
.term .code-container { margin: 0; }
.term pre {
  background: transparent;
  border: 0;
  box-shadow: none;
  padding: 4px;
  font-size: 1rem;
}
.term .code-container.has-copy-btn pre { padding-right: 48px; }
.hero__waves {
  position: absolute;
  left: 0;
  right: 0;
  bottom: -1px;
  height: clamp(90px, 13vw, 170px);
  z-index: 1;
  pointer-events: none;
}
.hero__waves svg { width: 100%; height: 100%; display: block; }
.hero__waves .w1 { fill: rgba(74, 144, 226, 0.08); animation: wave 12s ease-in-out infinite alternate; }
.hero__waves .w2 { fill: rgba(45, 212, 191, 0.05); animation: wave 9s ease-in-out infinite alternate-reverse; }
@keyframes wave {
  from { transform: translateX(-2%); }
  to { transform: translateX(2%); }
}

.page {
  width: 100%;
  max-width: var(--column);
  margin: 0 auto;
  padding: 0 22px 90px;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 28px;
}
@media (min-width: 1080px) {
  .page { grid-template-columns: minmax(0, 840px) 210px; justify-content: center; }
}
.doc-zh .block + .block,
.doc-en .block + .block { margin-top: 26px; }
.block {
  padding: 26px 30px;
  background: var(--glass-fill);
  border: 1px solid var(--glass-border);
  box-shadow: var(--glass-edge), var(--glass-shadow);
  -webkit-backdrop-filter: var(--glass-blur);
  backdrop-filter: var(--glass-blur);
  border-radius: var(--radius);
  color: #cddcf5;
}
@media (max-width: 640px) {
  .block { padding: 20px 16px; border-radius: 14px; }
}
.block h2 {
  position: relative;
  margin: 0 0 18px;
  padding-bottom: 12px;
  font-size: clamp(1.35rem, 2.2vw, 1.7rem);
  font-weight: 650;
  letter-spacing: -0.01em;
  color: #fff;
  scroll-margin-top: 84px;
}
.block h2::after {
  content: "";
  position: absolute;
  left: 0;
  bottom: 0;
  width: 56px;
  height: 3px;
  border-radius: 3px;
  background: linear-gradient(90deg, var(--accent-2), var(--teal));
}
.block h3 {
  margin: 1.6em 0 0.5em;
  font-size: 1.1rem;
  font-weight: 650;
  color: #dbe9fb;
  scroll-margin-top: 84px;
}
.block h3:first-child { margin-top: 0; }
.block p, .block li { margin: 14px 0; font-size: 1.02rem; line-height: 1.72; color: #cddcf5; }
.block strong { color: #fff; font-weight: 650; }
.block a { color: var(--accent-2); text-decoration: none; }
.block a:hover { text-decoration: underline; }
.block ul, .block ol { padding-left: 1.35em; }
.block li::marker { color: var(--accent-2); }
.block img {
  display: block;
  max-width: 100%;
  height: auto;
  margin: 0 auto;
  border-radius: var(--radius);
  border: 1px solid var(--line);
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.5);
  transition: transform 0.25s ease, box-shadow 0.25s ease;
}
.block img:hover { transform: translateY(-3px); box-shadow: 0 30px 70px rgba(0, 0, 0, 0.6); }
.code-container { position: relative; margin: 18px 0; max-width: 100%; }
pre {
  margin: 0;
  padding: 20px 22px;
  background: linear-gradient(180deg, #0d1d3b, var(--code-bg));
  border: 1px solid var(--line-strong);
  border-radius: var(--radius);
  color: #d4e2f7;
  font-family: var(--mono);
  font-size: 0.94rem;
  line-height: 1.55;
  white-space: pre-wrap;
  word-break: normal;
  overflow-wrap: anywhere;
  text-align: left;
  overflow-x: auto;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.04), 0 10px 30px rgba(0, 0, 0, 0.28);
}
.code-container.has-copy-btn pre { padding-right: 62px; }
pre code { font-family: inherit; background: none; border: 0; padding: 0; color: inherit; }
.block code {
  font-family: var(--mono);
  background-color: rgba(56, 189, 248, 0.14);
  border: 0;
  padding: 2px 6px;
  border-radius: 5px;
  color: #bfe3ff;
  font-size: 0.92em;
}
.code-dollar { color: var(--accent-2); font-weight: 700; }
.copy-btn {
  position: absolute;
  top: 12px;
  right: 12px;
  background: transparent;
  border: none;
  cursor: pointer;
  padding: 6px;
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: background 0.2s ease;
}
.copy-btn:hover { background-color: rgba(255, 255, 255, 0.08); }
.copy-icon { position: relative; width: 18px; height: 18px; display: block; }
.square-back, .square-front {
  position: absolute;
  width: 14px;
  height: 14px;
  border: 1.5px solid #a0b0d0;
  border-radius: 2px;
  transition: all 0.2s ease;
}
.square-back { top: 0; left: 0; opacity: 0.7; }
.square-front { bottom: 0; right: 0; background-color: rgba(30, 42, 74, 0.4); transform: translate(-4.5px, -4.5px); }
.copy-btn:hover .square-back, .copy-btn:hover .square-front { border-color: #fff; }
.copy-btn.done .square-front { border-color: var(--teal); background-color: rgba(45, 212, 191, 0.25); }
.table-wrap {
  overflow-x: auto;
  margin: 18px 0;
  border: 1px solid var(--glass-border);
  border-radius: var(--radius);
  background: var(--glass-fill);
  box-shadow: var(--glass-edge), var(--glass-shadow);
}
.block table { width: 100%; border-collapse: collapse; font-size: 0.95rem; margin: 0; }
.block th, .block td { padding: 12px 14px; text-align: left; vertical-align: top; }
.block th { background: rgba(74, 144, 226, 0.16); color: #fff; font-weight: 650; }
.block td { border-top: 1px solid var(--line); }
.block tr:hover td { background: rgba(255, 255, 255, 0.03); }
.block blockquote {
  margin: 16px 0;
  padding: 10px 18px;
  border-left: 3px solid var(--accent-2);
  border-radius: 0 12px 12px 0;
  background: rgba(56, 189, 248, 0.08);
}
.toc-wrap { display: none; }
@media (min-width: 1080px) { .toc-wrap { display: block; } }
.toc {
  position: sticky;
  top: 88px;
  display: flex;
  flex-direction: column;
  border-left: 1px solid var(--line);
  max-height: calc(100vh - 130px);
  overflow: auto;
}
.toc a {
  color: var(--muted);
  text-decoration: none;
  font-size: 0.88rem;
  padding: 5px 0 5px 13px;
  border-left: 2px solid transparent;
  margin-left: -1px;
  transition: color 0.2s ease, background 0.2s ease;
}
.toc a:hover { color: #fff; }
.toc a.toc-sub { padding-left: 26px; font-size: 0.82rem; color: #7f97b4; }
.toc a.active {
  color: #fff;
  border-left-color: var(--accent-2);
  background: linear-gradient(90deg, rgba(56, 189, 248, 0.16), transparent);
}
.to-top {
  position: fixed;
  right: 22px;
  bottom: 26px;
  width: 42px;
  height: 42px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  background: rgba(12, 26, 52, 0.85);
  border: 1px solid rgba(74, 144, 226, 0.5);
  color: #fff;
  opacity: 0;
  pointer-events: none;
  transform: translateY(10px);
  transition: 0.25s ease;
  -webkit-backdrop-filter: blur(12px);
  backdrop-filter: blur(12px);
}
.to-top.show { opacity: 1; pointer-events: auto; transform: none; }
.to-top:hover { background: rgba(74, 144, 226, 0.3); }
html.lang-zh [data-lang="en"],
html.lang-en [data-lang="zh"] { display: none; }
html.lang-zh .doc-en,
html.lang-en .doc-zh { display: none; }
@media (max-width: 900px) {
  .hero__inner {
    grid-template-columns: 1fr;
    grid-template-areas: "head" "meta" "term";
    gap: 24px;
  }
  .hero__head, .hero__meta { text-align: center; }
  .hero__meta { align-items: center; }
  .hero__brand { justify-content: center; }
  .tagline { margin-left: auto; margin-right: auto; }
  .hero__cta { justify-content: center; }
}
@media (max-width: 690.98px) {
  .hero { padding-top: 34px; }
  .page, .topbar__in, .hero__inner { padding-left: 18px; padding-right: 18px; }
  .term { padding: 10px 12px 12px; border-radius: 14px; }
  .term__bar { padding: 0 2px 10px; }
  .term pre { font-size: 0.78rem; line-height: 1.6; }
}
</style>
</head>
<body id="top">
<header class="topbar">
  <div class="topbar__in">
    <a class="brand" href="#top">
      <img src="images/Decsurf-icon-1024.png" alt="" width="30" height="30">
      <span>Decsurf</span>
    </a>
    <div class="topbar__tools">
      <div class="lang">
        <button class="lang__btn" type="button" data-lang-set="en" onclick="setLanguage('en')">English</button>
        <button class="lang__btn" type="button" data-lang-set="zh" onclick="setLanguage('zh')">简体中文</button>
      </div>
      <a class="icon-btn" href="https://github.com/Sha0huaZhang/Decsurf" aria-label="GitHub" title="GitHub">
        <svg width="18" height="18" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.42 7.42 0 0 1 2-.27c.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z"/></svg>
      </a>
    </div>
  </div>
</header>

<main>
  <section class="hero">
    <div class="hero__glow" aria-hidden="true"></div>
    <div class="hero__inner">
      <div class="hero__head">
        <div class="hero__brand">
          <img class="hero__logo" src="images/Decsurf-icon-1024.png" alt="Decsurf">
          <h1 class="hero__title">Decsurf</h1>
        </div>
        <p class="tagline" data-lang="en">Typhoon track simulator</p>
        <p class="tagline" data-lang="zh">台风路径模拟器</p>
      </div>

      <div class="term">
        <div class="term__bar" aria-hidden="true"><span></span><span></span><span></span></div>
        <div class="code-container has-copy-btn">
          <button class="copy-btn" type="button" aria-label="Copy">
            <span class="copy-icon"><span class="square-back"></span><span class="square-front"></span></span>
          </button>
          <pre><span class="code-dollar">$</span> brew tap sha0huazhang/decsurf
<span class="code-dollar">$</span> brew trust sha0huazhang/decsurf
<span class="code-dollar">$</span> brew install --cask decsurf</pre>
        </div>
      </div>

      <div class="hero__meta">
        <div class="hero__cta">
          <a class="btn-ghost" href="https://github.com/Sha0huaZhang/Decsurf">
            <svg width="17" height="17" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.42 7.42 0 0 1 2-.27c.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z"/></svg>
            <span data-lang="en">View On GitHub</span>
            <span data-lang="zh">在 GitHub 上查看</span>
          </a>
          <a class="btn-primary" href="https://github.com/Sha0huaZhang/Decsurf/releases/latest">
            <svg width="17" height="17" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8.75 1.75a.75.75 0 0 0-1.5 0v6.44L5.03 5.97a.75.75 0 1 0-1.06 1.06l3.5 3.5a.75.75 0 0 0 1.06 0l3.5-3.5a.75.75 0 1 0-1.06-1.06L8.75 8.19V1.75Z"/><path d="M2.5 11.5a.75.75 0 0 0-1.5 0v1.25A2.25 2.25 0 0 0 3.25 15h9.5A2.25 2.25 0 0 0 15 12.75V11.5a.75.75 0 0 0-1.5 0v1.25a.75.75 0 0 1-.75.75h-9.5a.75.75 0 0 1-.75-.75V11.5Z"/></svg>
            <span data-lang="en">Download</span>
            <span data-lang="zh">下载</span>
          </a>
        </div>
        <div class="version-block">
          <div data-lang="en">
            <span class="v-line">Latest Version : @@VERSION@@</span>
            <span class="v-line">Released on @@DATE@@</span>
          </div>
          <div data-lang="zh">
            <span class="v-line">最新版本：@@VERSION@@</span>
            <span class="v-line">发布于 @@DATE@@</span>
          </div>
        </div>
      </div>
    </div>

    <div class="hero__waves" aria-hidden="true">
      <svg viewBox="0 0 1440 320" preserveAspectRatio="none">
        <path class="w1" d="M0,160 C240,220 480,80 720,140 C960,200 1200,120 1440,170 L1440,320 L0,320 Z"/>
        <path class="w2" d="M0,200 C260,150 520,260 760,210 C1000,160 1240,230 1440,190 L1440,320 L0,320 Z"/>
      </svg>
    </div>
  </section>

  <div class="page">
    <div class="page__main">
      <div class="doc-zh">@@ZH@@</div>
      <div class="doc-en">@@EN@@</div>
    </div>
    <aside class="toc-wrap"><nav id="toc" class="toc"></nav></aside>
  </div>
</main>

<a id="to-top" class="to-top" href="#top" aria-label="Top">
  <svg width="18" height="18" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 3.75a.75.75 0 0 1 .53.22l4 4a.75.75 0 1 1-1.06 1.06L8.75 6.31v5.94a.75.75 0 0 1-1.5 0V6.31L4.53 9.03a.75.75 0 0 1-1.06-1.06l4-4a.75.75 0 0 1 .53-.22Z"/></svg>
</a>

<script>
function currentLang() {
  return document.documentElement.classList.contains('lang-zh') ? 'zh' : 'en';
}

function currentDoc() {
  return document.querySelector(currentLang() === 'zh' ? '.doc-zh' : '.doc-en');
}

function buildToc() {
  var toc = document.getElementById('toc');
  var doc = currentDoc();
  toc.innerHTML = '';
  if (!doc) return;
  doc.querySelectorAll('h2, h3').forEach(function (head, i) {
    if (!head.id) head.id = currentLang() + '-' + i;
    var link = document.createElement('a');
    link.href = '#' + head.id;
    link.textContent = head.textContent;
    link.className = head.tagName === 'H3' ? 'toc-sub' : 'toc-link';
    link.dataset.target = head.id;
    toc.appendChild(link);
  });
  observeHeads(doc);
}

var observer = null;
function observeHeads(doc) {
  if (observer) observer.disconnect();
  var links = document.querySelectorAll('#toc a');
  var heads = doc.querySelectorAll('h2, h3');
  if (!heads.length) return;
  observer = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (!entry.isIntersecting) return;
      links.forEach(function (link) {
        link.classList.toggle('active', link.dataset.target === entry.target.id);
      });
    });
  }, { rootMargin: '-80px 0px -70% 0px' });
  heads.forEach(function (head) { observer.observe(head); });
}

function setLanguage(lang) {
  var root = document.documentElement;
  root.classList.remove('lang-zh', 'lang-en');
  root.classList.add('lang-' + lang);
  root.lang = lang === 'zh' ? 'zh-Hans' : 'en';
  document.querySelectorAll('.lang__btn').forEach(function (btn) {
    btn.classList.toggle('active', btn.getAttribute('data-lang-set') === lang);
  });
  try { localStorage.setItem('decsurf-lang', lang); } catch (e) {}
  buildToc();
}

document.querySelectorAll('.code-container.has-copy-btn').forEach(function (box) {
  var btn = box.querySelector('.copy-btn');
  if (!btn) return;
  btn.addEventListener('click', function () {
    var pre = box.querySelector('pre');
    navigator.clipboard.writeText(pre.innerText).then(function () {
      btn.classList.add('done');
      setTimeout(function () { btn.classList.remove('done'); }, 1200);
    });
  });
});

document.querySelectorAll('.block pre').forEach(function (pre) {
  if (pre.closest('.code-container')) return;
  var box = document.createElement('div');
  box.className = 'code-container has-copy-btn';
  pre.parentNode.insertBefore(box, pre);
  box.appendChild(pre);
  var btn = document.createElement('button');
  btn.className = 'copy-btn';
  btn.type = 'button';
  btn.setAttribute('aria-label', 'Copy');
  btn.innerHTML = '<span class="copy-icon"><span class="square-back"></span><span class="square-front"></span></span>';
  box.appendChild(btn);
  btn.addEventListener('click', function () {
    navigator.clipboard.writeText(pre.innerText).then(function () {
      btn.classList.add('done');
      setTimeout(function () { btn.classList.remove('done'); }, 1200);
    });
  });
});

document.querySelectorAll('.block table').forEach(function (table) {
  var wrap = document.createElement('div');
  wrap.className = 'table-wrap';
  table.parentNode.insertBefore(wrap, table);
  wrap.appendChild(table);
});

(function () {
  var top = document.getElementById('to-top');
  var onScroll = function () { top.classList.toggle('show', window.scrollY > 600); };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
})();

(function () {
  var saved = null;
  try { saved = localStorage.getItem('decsurf-lang'); } catch (e) {}
  if (saved !== 'en' && saved !== 'zh') {
    saved = (navigator.language || 'en').toLowerCase().indexOf('zh') === 0 ? 'zh' : 'en';
  }
  setLanguage(saved);
})();
</script>
</body>
</html>
"""


def rewrite(html: str) -> str:
    # 图片地址换成本地 images/（页面和图片都在 gh-pages 分支里）
    html = html.replace(RAW_BASE + "share/", "images/")
    html = html.replace(RAW_BASE + "images/", "images/")
    html = html.replace("./share/", "images/")
    html = re.sub(r'src="\./images/', 'src="images/', html)
    # 许可证链接指向 GitHub 上的 LICENSE
    html = html.replace('href="./LICENSE"', f'href="{GITHUB_BLOB}LICENSE"')
    # 语言互链那行由页面自己的切换按钮代替
    html = re.sub(
        r'<p>(?:(?!</p>).)*?(?:href="\./README(?:-zh)?\.md")(?:(?!</p>).)*?</p>',
        "",
        html,
        flags=re.S,
    )
    return html


def render(readme_path: str) -> str:
    text = open(readme_path, encoding="utf-8").read()
    # 去掉开头的居中图标块（页面顶部不需要）
    text = re.sub(r'^<div align="center">.*?</div>\s*', "", text, flags=re.S | re.M)
    # 开头的一级标题由页面的 hero 承担，正文里不再重复
    text = re.sub(r"^# .*\n", "", text, count=1, flags=re.M)
    # 去掉开头的语言互链行（页面自己有切换）
    text = re.sub(r"^\*\*(English|简体中文)\*\* · \[[^\]]+\]\([^)]+\)\n", "", text, flags=re.M)
    html = markdown.markdown(text, extensions=["tables", "fenced_code", "sane_lists"])
    return sectionize(rewrite(html))


def sectionize(html: str) -> str:
    # 每个 h2 起一节，页面里一节就是一张玻璃卡片
    parts = [p.strip() for p in re.split(r"(?=<h2>)", html)]
    return "\n".join(f'<section class="block">{p}</section>' for p in parts if p)


def release_date(version: str) -> str:
    try:
        out = subprocess.run(
            ["git", "-C", REPO_ROOT, "log", "-1", "--format=%cs", f"v{version}"],
            capture_output=True,
            text=True,
            check=True,
        ).stdout.strip()
        if re.fullmatch(r"\d{4}-\d{2}-\d{2}", out):
            return out
    except Exception:
        pass
    return datetime.date.today().isoformat()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("out", help="输出目录（gh-pages 分支的工作副本）")
    parser.add_argument("--domain", default="decsurf.macwave.org", help="CNAME 里的自定义域名")
    args = parser.parse_args()

    out = os.path.abspath(args.out)
    os.makedirs(out, exist_ok=True)

    version = json.load(open(os.path.join(REPO_ROOT, "package.json"), encoding="utf-8"))["version"]
    date = release_date(version)
    html = (
        PAGE.replace("@@VERSION@@", version)
        .replace("@@DATE@@", date)
        .replace("@@ZH@@", render(os.path.join(REPO_ROOT, "README-zh.md")))
        .replace("@@EN@@", render(os.path.join(REPO_ROOT, "README.md")))
    )
    with open(os.path.join(out, "index.html"), "w", encoding="utf-8") as f:
        f.write(html)
    with open(os.path.join(out, "CNAME"), "w", encoding="utf-8") as f:
        f.write(args.domain + "\n")

    # 页面用到的图片：icon + share/ 下的截图
    images = os.path.join(out, "images")
    if os.path.isdir(images):
        shutil.rmtree(images)
    os.makedirs(images)
    shutil.copy2(os.path.join(REPO_ROOT, "images", "Decsurf-icon-1024.png"), images)
    shutil.copy2(os.path.join(REPO_ROOT, "images", "Decsurf-logo.png"), images)
    share_dir = os.path.join(REPO_ROOT, "share")
    for name in sorted(os.listdir(share_dir)):
        if name.endswith(".png"):
            shutil.copy2(os.path.join(share_dir, name), images)

    # Downloads 页面已经不单独做了，旧的重定向到根
    dl = os.path.join(out, "Downloads")
    if os.path.isdir(dl):
        shutil.rmtree(dl)

    print(f"site written to {out}")
    print("  index.html")
    print(f"  CNAME -> {args.domain}")
    print(f"  images/ ({len(os.listdir(images))} files)")


if __name__ == "__main__":
    main()
