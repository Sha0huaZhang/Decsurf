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
<title>Decsurf</title>
<link rel="icon" href="images/Decsurf-icon-1024.png">
<style>
:root {
  --bg: #061527;
  --text: #e8f1fb;
  --muted: #9fb8d6;
  --accent: #57a8ff;
  --accent-strong: #2f7fe0;
  --line: rgba(255, 255, 255, 0.10);
}
* { box-sizing: border-box; }
html { scroll-behavior: smooth; }
body {
  margin: 0;
  min-height: 100vh;
  color: var(--text);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, "PingFang SC", "Microsoft YaHei", sans-serif;
  line-height: 1.75;
  background:
    radial-gradient(1000px 520px at 50% -10%, rgba(87, 168, 255, 0.30), transparent 70%),
    radial-gradient(760px 420px at 110% 6%, rgba(111, 227, 255, 0.14), transparent 70%),
    var(--bg);
  background-attachment: fixed;
}
::selection { background: rgba(87, 168, 255, 0.4); }
.nav {
  position: sticky;
  top: 0;
  z-index: 60;
  background: rgba(6, 21, 39, 0.72);
  backdrop-filter: blur(16px) saturate(140%);
  border-bottom: 1px solid var(--line);
}
.nav-inner {
  max-width: 1120px;
  margin: 0 auto;
  padding: 10px 20px;
  display: flex;
  align-items: center;
  gap: 14px;
}
.brand {
  display: flex;
  align-items: center;
  gap: 10px;
  text-decoration: none;
  color: var(--text);
  font-weight: 700;
  font-size: 1.02rem;
}
.brand img { height: 30px; width: auto; display: block; }
.nav-spacer { flex: 1; }
.lang-switch {
  display: flex;
  gap: 4px;
  padding: 4px;
  border: 1px solid var(--line);
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.04);
}
.lang-btn {
  border: 0;
  background: transparent;
  color: var(--muted);
  font-size: 0.85rem;
  padding: 5px 13px;
  border-radius: 999px;
  cursor: pointer;
  transition: color 0.2s, background 0.2s;
}
.lang-btn:hover { color: #fff; }
.lang-btn.active {
  background: linear-gradient(135deg, var(--accent), var(--accent-strong));
  color: #fff;
  box-shadow: 0 4px 14px rgba(87, 168, 255, 0.4);
}
.icon-link {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: 12px;
  border: 1px solid var(--line);
  background: rgba(255, 255, 255, 0.04);
  color: var(--text);
  transition: 0.2s;
}
.icon-link:hover { background: rgba(255, 255, 255, 0.11); transform: translateY(-1px); }
.hero {
  max-width: 900px;
  margin: 0 auto;
  padding: 72px 20px 56px;
  text-align: center;
}
.hero-logo {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 14px;
  border-radius: 34px;
  background: linear-gradient(160deg, #ffffff, #e6f0ff);
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.45), 0 0 80px rgba(87, 168, 255, 0.35);
  animation: float 6s ease-in-out infinite;
}
@keyframes float {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-8px); }
}
.hero-logo img { height: 104px; width: auto; display: block; }
.tagline {
  font-size: 1.35rem;
  color: #dbe9f9;
  margin: 26px 0 14px;
  font-weight: 600;
  letter-spacing: 0.01em;
}
.chips { display: flex; justify-content: center; margin: 0 0 30px; }
.chips [data-lang] { display: flex; gap: 10px; flex-wrap: wrap; justify-content: center; }
.chip {
  padding: 7px 16px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background: rgba(255, 255, 255, 0.05);
  color: var(--muted);
  font-size: 0.92rem;
  backdrop-filter: blur(6px);
}
.hero-buttons { display: flex; gap: 14px; justify-content: center; flex-wrap: wrap; }
.btn {
  display: inline-flex;
  align-items: center;
  gap: 9px;
  padding: 13px 26px;
  border-radius: 14px;
  font-weight: 650;
  font-size: 1rem;
  text-decoration: none;
  border: 1px solid transparent;
  transition: transform 0.18s, box-shadow 0.18s, background 0.18s;
}
.btn-primary {
  background: linear-gradient(135deg, #57a8ff, #2f7fe0);
  color: #fff;
  box-shadow: 0 12px 30px rgba(47, 127, 224, 0.45);
}
.btn-primary:hover { transform: translateY(-2px); box-shadow: 0 18px 38px rgba(47, 127, 224, 0.6); }
.btn-ghost { background: rgba(255, 255, 255, 0.06); border-color: rgba(255, 255, 255, 0.22); color: #fff; }
.btn-ghost:hover { background: rgba(255, 255, 255, 0.13); transform: translateY(-2px); }
.layout {
  max-width: 1120px;
  margin: 0 auto;
  padding: 0 20px 96px;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 28px;
}
@media (min-width: 1080px) {
  .layout { grid-template-columns: minmax(0, 830px) 210px; justify-content: center; }
}
.doc {
  background: linear-gradient(180deg, rgba(255, 255, 255, 0.06), rgba(255, 255, 255, 0.018));
  border: 1px solid var(--line);
  border-radius: 26px;
  padding: 34px 38px 44px;
  box-shadow: 0 30px 80px rgba(0, 0, 0, 0.38);
}
@media (max-width: 640px) {
  .doc { padding: 22px 18px 30px; border-radius: 20px; }
}
.doc h2 {
  font-size: 1.45rem;
  margin: 2.1em 0 0.7em;
  padding-left: 14px;
  border-left: 4px solid var(--accent);
  scroll-margin-top: 90px;
}
.doc h2:first-child { margin-top: 0; }
.doc h3 { font-size: 1.13rem; color: #cfe5fc; margin: 1.7em 0 0.5em; scroll-margin-top: 90px; }
.doc p, .doc li { font-size: 1.02rem; color: #d8e6f6; line-height: 1.85; }
.doc strong { color: #fff; }
.doc a { color: var(--accent); text-decoration: none; border-bottom: 1px solid rgba(87, 168, 255, 0.35); transition: 0.2s; }
.doc a:hover { border-bottom-color: var(--accent); color: #8dc8ff; }
.doc img {
  max-width: 100%;
  height: auto;
  display: block;
  border-radius: 16px;
  border: 1px solid var(--line);
  box-shadow: 0 20px 46px rgba(0, 0, 0, 0.42);
  transition: transform 0.25s, box-shadow 0.25s;
}
.doc img:hover { transform: translateY(-3px); box-shadow: 0 26px 56px rgba(0, 0, 0, 0.5); }
.doc p > img { margin: 0 auto; }
.doc pre {
  position: relative;
  margin: 1.3em 0;
  padding: 18px 20px;
  background: #04101e;
  border: 1px solid var(--line);
  border-radius: 14px;
  overflow-x: auto;
  font-size: 0.9rem;
  line-height: 1.65;
}
.doc pre code {
  font-family: Menlo, Monaco, "Courier New", monospace;
  background: transparent;
  border: 0;
  padding: 0;
  color: #dbe9f9;
}
.doc code {
  font-family: Menlo, Monaco, "Courier New", monospace;
  background: rgba(87, 168, 255, 0.14);
  border: 1px solid rgba(87, 168, 255, 0.22);
  color: #bfe1ff;
  padding: 2px 6px;
  border-radius: 6px;
  font-size: 0.9em;
}
.copy-btn {
  position: absolute;
  top: 9px;
  right: 9px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border-radius: 9px;
  border: 1px solid var(--line);
  background: rgba(255, 255, 255, 0.06);
  color: var(--muted);
  cursor: pointer;
  opacity: 0;
  transition: 0.2s;
}
.doc pre:hover .copy-btn { opacity: 1; }
.copy-btn:hover { background: rgba(255, 255, 255, 0.14); color: #fff; }
.copy-btn.done { background: rgba(64, 200, 140, 0.25); border-color: rgba(64, 200, 140, 0.5); color: #7ff0bd; }
.table-wrap { overflow-x: auto; margin: 1.3em 0; border: 1px solid var(--line); border-radius: 14px; }
.doc table { width: 100%; border-collapse: collapse; font-size: 0.95rem; margin: 0; }
.doc th, .doc td { padding: 11px 14px; text-align: left; vertical-align: top; }
.doc th { background: rgba(87, 168, 255, 0.14); color: #fff; font-weight: 650; }
.doc td { border-top: 1px solid var(--line); }
.doc tr:hover td { background: rgba(255, 255, 255, 0.03); }
.doc blockquote {
  margin: 1.3em 0;
  padding: 10px 18px;
  border-left: 3px solid var(--accent);
  border-radius: 0 12px 12px 0;
  background: rgba(87, 168, 255, 0.09);
}
.doc ul, .doc ol { padding-left: 1.4em; }
.doc li::marker { color: var(--accent); }
.toc-wrap { display: none; }
@media (min-width: 1080px) { .toc-wrap { display: block; } }
.toc {
  position: sticky;
  top: 84px;
  display: flex;
  flex-direction: column;
  border-left: 1px solid var(--line);
  max-height: calc(100vh - 120px);
  overflow: auto;
}
.toc a {
  color: var(--muted);
  text-decoration: none;
  font-size: 0.88rem;
  padding: 5px 0 5px 13px;
  border-left: 2px solid transparent;
  margin-left: -1px;
  transition: 0.2s;
}
.toc a:hover { color: #fff; }
.toc a.toc-sub { padding-left: 26px; font-size: 0.82rem; color: #7f97b4; }
.toc a.active {
  color: #fff;
  border-left-color: var(--accent);
  background: linear-gradient(90deg, rgba(87, 168, 255, 0.16), transparent);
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
  border-radius: 14px;
  background: rgba(14, 44, 79, 0.85);
  border: 1px solid var(--line);
  color: var(--text);
  opacity: 0;
  pointer-events: none;
  transform: translateY(10px);
  transition: 0.25s;
  backdrop-filter: blur(8px);
}
.to-top.show { opacity: 1; pointer-events: auto; transform: none; }
.to-top:hover { background: rgba(87, 168, 255, 0.3); }
html.lang-zh [data-lang="en"],
html.lang-en [data-lang="zh"] { display: none; }
html.lang-zh .doc-en,
html.lang-en .doc-zh { display: none; }
</style>
</head>
<body id="top">
<header class="nav">
  <div class="nav-inner">
    <a class="brand" href="#top">
      <img src="images/Decsurf-logo.png" alt="">
      <span>Decsurf</span>
    </a>
    <div class="nav-spacer"></div>
    <div class="lang-switch">
      <button class="lang-btn" type="button" data-lang-set="en" onclick="setLanguage('en')">English</button>
      <button class="lang-btn" type="button" data-lang-set="zh" onclick="setLanguage('zh')">简体中文</button>
    </div>
    <a class="icon-link" href="https://github.com/Sha0huaZhang/Decsurf" aria-label="GitHub" title="GitHub">
      <svg width="18" height="18" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.42 7.42 0 0 1 2-.27c.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z"/></svg>
    </a>
  </div>
</header>
<main class="page">
  <section class="hero">
    <div class="hero-logo">
      <img src="images/Decsurf-logo.png" alt="Decsurf">
    </div>
    <p class="tagline" data-lang="en">Typhoon track simulator</p>
    <p class="tagline" data-lang="zh">台风路径模拟器</p>
    <div class="chips">
      <div data-lang="en">
        <span class="chip">Latest Version : @@VERSION@@</span>
        <span class="chip">Released on @@DATE@@</span>
      </div>
      <div data-lang="zh">
        <span class="chip">最新版本：@@VERSION@@</span>
        <span class="chip">发布于 @@DATE@@</span>
      </div>
    </div>
    <div class="hero-buttons">
      <a class="btn btn-ghost" href="https://github.com/Sha0huaZhang/Decsurf">
        <svg width="17" height="17" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.42 7.42 0 0 1 2-.27c.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z"/></svg>
        <span data-lang="en">View On GitHub</span>
        <span data-lang="zh">在 GitHub 上查看</span>
      </a>
      <a class="btn btn-primary" href="https://github.com/Sha0huaZhang/Decsurf/releases/latest">
        <svg width="17" height="17" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8.75 1.75a.75.75 0 0 0-1.5 0v6.44L5.03 5.97a.75.75 0 1 0-1.06 1.06l3.5 3.5a.75.75 0 0 0 1.06 0l3.5-3.5a.75.75 0 1 0-1.06-1.06L8.75 8.19V1.75Z"/><path d="M2.5 11.5a.75.75 0 0 0-1.5 0v1.25A2.25 2.25 0 0 0 3.25 15h9.5A2.25 2.25 0 0 0 15 12.75V11.5a.75.75 0 0 0-1.5 0v1.25a.75.75 0 0 1-.75.75h-9.5a.75.75 0 0 1-.75-.75V11.5Z"/></svg>
        <span data-lang="en">Download</span>
        <span data-lang="zh">下载</span>
      </a>
    </div>
  </section>
  <div class="layout">
    <article class="doc">
      <div class="doc-zh">@@ZH@@</div>
      <div class="doc-en">@@EN@@</div>
    </article>
    <aside class="toc-wrap"><nav id="toc" class="toc"></nav></aside>
  </div>
</main>
<a id="to-top" class="to-top" href="#top" aria-label="Top">
  <svg width="18" height="18" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 3.75a.75.75 0 0 1 .53.22l4 4a.75.75 0 1 1-1.06 1.06L8.75 6.31v5.94a.75.75 0 0 1-1.5 0V6.31L4.53 9.03a.75.75 0 0 1-1.06-1.06l4-4a.75.75 0 0 1 .53-.22Z"/></svg>
</a>
<script>
var COPY_ICON = '<svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M0 6.75C0 5.784.784 5 1.75 5h1.5a.75.75 0 0 1 0 1.5h-1.5a.25.25 0 0 0-.25.25v7.5c0 .138.112.25.25.25h7.5a.25.25 0 0 0 .25-.25v-1.5a.75.75 0 0 1 1.5 0v1.5A1.75 1.75 0 0 1 9.25 16h-7.5A1.75 1.75 0 0 1 0 14.25Z"/><path d="M5 1.75C5 .784 5.784 0 6.75 0h7.5C15.216 0 16 .784 16 1.75v7.5A1.75 1.75 0 0 1 14.25 11h-7.5A1.75 1.75 0 0 1 5 9.25Zm1.75-.25a.25.25 0 0 0-.25.25v7.5c0 .138.112.25.25.25h7.5a.25.25 0 0 0 .25-.25v-7.5a.25.25 0 0 0-.25-.25Z"/></svg>';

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
  var heads = doc.querySelectorAll('h2, h3');
  heads.forEach(function (head, i) {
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
  document.querySelectorAll('.lang-btn').forEach(function (btn) {
    btn.classList.toggle('active', btn.getAttribute('data-lang-set') === lang);
  });
  try { localStorage.setItem('decsurf-lang', lang); } catch (e) {}
  buildToc();
}

document.querySelectorAll('.doc pre').forEach(function (pre) {
  var btn = document.createElement('button');
  btn.className = 'copy-btn';
  btn.type = 'button';
  btn.innerHTML = COPY_ICON;
  btn.setAttribute('aria-label', 'Copy');
  btn.addEventListener('click', function () {
    var target = pre.querySelector('code') || pre;
    navigator.clipboard.writeText(target.innerText).then(function () {
      btn.classList.add('done');
      setTimeout(function () { btn.classList.remove('done'); }, 1200);
    });
  });
  pre.appendChild(btn);
});

document.querySelectorAll('.doc table').forEach(function (table) {
  var wrap = document.createElement('div');
  wrap.className = 'table-wrap';
  table.parentNode.insertBefore(wrap, table);
  wrap.appendChild(table);
});

(function () {
  var top = document.getElementById('to-top');
  var onScroll = function () {
    top.classList.toggle('show', window.scrollY > 600);
  };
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
    return rewrite(html)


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
