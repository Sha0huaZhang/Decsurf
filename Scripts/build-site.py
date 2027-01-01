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
  --bg: #0C3A7A;
  --panel: rgba(255, 255, 255, 0.06);
  --line: rgba(255, 255, 255, 0.14);
  --line-strong: rgba(255, 255, 255, 0.26);
  --ink: #E7F0FA;
  --muted: #A9C6E8;
  --accent: #2F86E0;
  --accent-2: #8FC2FF;
  --code-bg: #072A56;
  --radius: 18px;
  --column: 1520px;
  --mono: "ui-monospace", "SF Mono", "Monaco", "Menlo", "Consolas", monospace;
}
* { box-sizing: border-box; }
html { scroll-behavior: smooth; }
body {
  margin: 0;
  min-height: 100vh;
  color: var(--ink);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, "PingFang SC", "Microsoft YaHei", sans-serif;
  line-height: 1.65;
  background: var(--bg);
  -webkit-font-smoothing: antialiased;
}
img { max-width: 100%; }
:focus-visible { outline: 2px solid var(--accent-2); outline-offset: 2px; }
::selection { background: rgba(143, 194, 255, 0.35); }

.topbar {
  position: sticky;
  top: 0;
  z-index: 900;
  height: 64px;
  display: flex;
  align-items: center;
  background: rgba(9, 45, 95, 0.85);
  -webkit-backdrop-filter: blur(16px);
  backdrop-filter: blur(16px);
  border-bottom: 1px solid var(--line);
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
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--panel);
}
.lang__btn {
  border: 0;
  background: transparent;
  color: var(--muted);
  font: inherit;
  font-size: 0.86rem;
  padding: 6px 14px;
  border-radius: 999px;
  cursor: pointer;
  transition: background-color 0.18s ease, color 0.18s ease;
  -webkit-tap-highlight-color: transparent;
}
.lang__btn:hover { color: #fff; }
.lang__btn.active { background: var(--accent); color: #fff; }
.icon-btn {
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  border: 1px solid var(--line);
  border-radius: 50%;
  background: var(--panel);
  color: #fff;
  text-decoration: none;
  transition: background-color 0.18s ease;
}
.icon-btn:hover { background: rgba(255, 255, 255, 0.14); }

.hero {
  position: relative;
  overflow: hidden;
  padding: clamp(52px, 6.4vw, 112px) 0 76px;
}
.hero__inner {
  position: relative;
  z-index: 2;
  width: 100%;
  max-width: var(--column);
  margin: 0 auto;
  padding: 0 22px;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 28px;
  align-items: start;
}
.hero__head { text-align: center; }
.hero__meta { display: flex; flex-direction: column; align-items: center; gap: 34px; text-align: center; }
.hero__brand {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: clamp(24px, 3.4vw, 56px);
  margin-bottom: 12px;
}
.hero__logo {
  width: clamp(58px, 6.2vw, 92px);
  height: auto;
  display: block;
  animation: float 7s ease-in-out infinite alternate;
}
@keyframes float {
  from { transform: translateY(-3px); }
  to { transform: translateY(3px); }
}
.hero__title {
  margin: 0;
  font-size: clamp(3rem, 7.4vw, 6.2rem);
  font-weight: 650;
  line-height: 1;
  letter-spacing: -0.035em;
  color: #fff;
}
.tagline {
  margin: 0 auto;
  max-width: 30em;
  font-size: clamp(1.05rem, 1.5vw, 1.4rem);
  color: #CFE2F6;
}
.hero__cta { display: flex; flex-wrap: wrap; justify-content: center; gap: 16px 26px; align-items: center; }
.btn-primary {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  padding: 9px 32px;
  border-radius: 999px;
  background: var(--accent);
  color: #fff;
  font-weight: 650;
  font-size: clamp(0.98rem, 1.05vw, 1.1rem);
  text-decoration: none;
  transition: background-color 0.18s ease, transform 0.18s ease;
}
.btn-primary:hover { background: #3d93ea; transform: translateY(-2px); }
.btn-ghost {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  padding: 8px 26px;
  border-radius: 999px;
  border: 1px solid var(--line-strong);
  background: transparent;
  color: var(--ink);
  font-weight: 600;
  font-size: clamp(0.98rem, 1.05vw, 1.1rem);
  text-decoration: none;
  transition: border-color 0.18s ease, background-color 0.18s ease, transform 0.18s ease;
}
.btn-ghost:hover { border-color: var(--accent-2); background: rgba(255, 255, 255, 0.08); transform: translateY(-2px); }
.version-block {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 10px 1.2em;
  align-self: center;
  padding: 7px 1.1em;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: var(--panel);
  font-size: clamp(0.86rem, 0.92vw, 0.96rem);
  color: var(--muted);
}
.version-block > div { display: flex; flex-wrap: wrap; gap: 10px 1.2em; }
.version-block .v-line:first-child { color: #fff; font-weight: 600; }
.page {
  width: 100%;
  max-width: var(--column);
  margin: 0 auto;
  padding: 0 22px 90px;
}
.doc-zh .block + .block,
.doc-en .block + .block { margin-top: 30px; }
.block {
  padding: 26px 30px;
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--ink);
}
@media (max-width: 640px) {
  .block { padding: 20px 16px; border-radius: 14px; }
}
.block h2 {
  position: relative;
  margin: 0 0 18px;
  padding-bottom: 12px;
  font-size: clamp(1.45rem, 2.1vw, 2rem);
  font-weight: 650;
  letter-spacing: -0.01em;
  color: #fff;
}
.block h2::after {
  content: "";
  position: absolute;
  left: 0;
  bottom: 0;
  width: 56px;
  height: 3px;
  border-radius: 3px;
  background: var(--accent-2);
}
.block h3 {
  margin: 1.6em 0 0.5em;
  font-size: clamp(1.08rem, 1.2vw, 1.28rem);
  font-weight: 650;
  color: #D5E6F8;
}
.block h3:first-child { margin-top: 0; }
.block p, .block li { margin: 14px 0; font-size: clamp(1.02rem, 1.05vw, 1.14rem); line-height: 1.72; color: var(--ink); }
.block strong { color: #fff; font-weight: 650; }
.block a {
  color: var(--accent-2);
  text-decoration: underline;
  text-underline-offset: 3px;
  text-decoration-color: rgba(143, 194, 255, 0.5);
}
.block a:hover { text-decoration-color: var(--accent-2); }
.block ul, .block ol { padding-left: 1.35em; }
.block img {
  display: block;
  max-width: 100%;
  height: auto;
  margin: 0 auto;
  border-radius: 12px;
  border: 1px solid var(--line);
}
.code-container { position: relative; margin: 18px 0; max-width: 100%; }
pre {
  margin: 0;
  padding: 20px 22px;
  background: var(--code-bg);
  border: 1px solid var(--line);
  border-radius: var(--radius);
  color: var(--ink);
  font-family: var(--mono);
  font-size: 0.94rem;
  line-height: 1.55;
  white-space: pre-wrap;
  word-break: normal;
  overflow-wrap: anywhere;
  text-align: left;
  overflow-x: auto;
}
.code-container.has-copy-btn pre { padding-right: 62px; }
.block pre code { font-family: inherit; background: none; border: 0; padding: 0; color: inherit; }
.block code {
  font-family: var(--mono);
  background-color: #1d5fae;
  border: 0;
  padding: 2px 6px;
  border-radius: 4px;
  color: #EAF3FF;
  font-size: 0.92em;
}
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
.copy-btn:hover { background-color: rgba(255, 255, 255, 0.1); }
.copy-icon { position: relative; width: 18px; height: 18px; display: block; }
.square-back, .square-front {
  position: absolute;
  width: 14px;
  height: 14px;
  border: 1.5px solid #A9C6E8;
  border-radius: 2px;
  transition: all 0.2s ease;
}
.square-back { top: 0; left: 0; opacity: 0.7; }
.square-front { bottom: 0; right: 0; background-color: rgba(12, 58, 122, 0.5); transform: translate(-4.5px, -4.5px); }
.copy-btn:hover .square-back, .copy-btn:hover .square-front { border-color: #fff; }
.copy-btn.done .square-front { border-color: #7ee2c0; background-color: rgba(126, 226, 192, 0.25); }
.table-wrap {
  overflow-x: auto;
  margin: 18px 0;
  border: 1px solid var(--line);
  border-radius: var(--radius);
}
.block table { width: 100%; border-collapse: collapse; font-size: 0.95rem; margin: 0; }
.block th, .block td { padding: 12px 14px; text-align: left; vertical-align: top; }
.block th { background: rgba(255, 255, 255, 0.09); color: #fff; font-weight: 650; }
.block td { border-top: 1px solid var(--line); }
.block tr:hover td { background: rgba(255, 255, 255, 0.04); }
.block blockquote {
  margin: 16px 0;
  padding: 10px 18px;
  border-left: 3px solid var(--accent-2);
  border-radius: 0 10px 10px 0;
  background: rgba(255, 255, 255, 0.06);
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
  background: rgba(9, 45, 95, 0.9);
  border: 1px solid var(--line-strong);
  color: #fff;
  opacity: 0;
  pointer-events: none;
  transform: translateY(10px);
  transition: 0.25s ease;
}
.to-top.show { opacity: 1; pointer-events: auto; transform: none; }
.to-top:hover { background: var(--accent); }
html.lang-zh [data-lang="en"],
html.lang-en [data-lang="zh"] { display: none; }
html.lang-zh .doc-en,
html.lang-en .doc-zh { display: none; }
@media (max-width: 690.98px) {
  .hero { padding-top: 34px; }
  .page, .topbar__in, .hero__inner { padding-left: 18px; padding-right: 18px; }
  .hero__cta { gap: 14px 18px; }
  .btn-primary { padding: 12px 34px; }
  .btn-ghost { padding: 11px 28px; }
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

      <div class="hero__meta">
        <div class="hero__cta">
          <a class="btn-ghost" href="https://github.com/Sha0huaZhang/Decsurf">
            <svg width="17" height="17" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.42 7.42 0 0 1 2-.27c.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z"/></svg>
            <span data-lang="en">GitHub</span>
            <span data-lang="zh">GitHub</span>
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

  </section>

  <div class="page">
    <div class="doc-zh">@@ZH@@</div>
    <div class="doc-en">@@EN@@</div>
  </div>
</main>

<a id="to-top" class="to-top" href="#top" aria-label="Top">
  <svg width="18" height="18" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 3.75a.75.75 0 0 1 .53.22l4 4a.75.75 0 1 1-1.06 1.06L8.75 6.31v5.94a.75.75 0 0 1-1.5 0V6.31L4.53 9.03a.75.75 0 0 1-1.06-1.06l4-4a.75.75 0 0 1 .53-.22Z"/></svg>
</a>

<script>
function setLanguage(lang) {
  var root = document.documentElement;
  root.classList.remove('lang-zh', 'lang-en');
  root.classList.add('lang-' + lang);
  root.lang = lang === 'zh' ? 'zh-Hans' : 'en';
  document.querySelectorAll('.lang__btn').forEach(function (btn) {
    btn.classList.toggle('active', btn.getAttribute('data-lang-set') === lang);
  });
  try { localStorage.setItem('decsurf-lang', lang); } catch (e) {}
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
    html = rewrite(html)
    # 图片多且大，懒加载，避免一次性把首屏外的截图全拉下来
    html = re.sub(r"<img (?![^>]*loading=)", '<img loading="lazy" decoding="async" ', html)
    return sectionize(html)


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
    # 纯静态站点，跳过 Jekyll 处理
    with open(os.path.join(out, ".nojekyll"), "w", encoding="utf-8") as f:
        f.write("")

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
