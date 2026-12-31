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

PAGE = """<!DOCTYPE html>
<html lang="zh-Hans" class="lang-zh">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Decsurf</title>
<style>
:root {{
  --bg: #0C3A7A;
  --text: #E7F0FA;
  --accent: #2F86E0;
  --panel: #12417d;
  --border: #2a5f9e;
}}
* {{ box-sizing: border-box; }}
body {{
  margin: 0;
  background: var(--bg);
  color: var(--text);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, "PingFang SC", "Microsoft YaHei", sans-serif;
  line-height: 1.7;
}}
.topband {{
  background: #ffffff;
  color: #10305e;
  border-radius: 0 0 28px 28px;
  padding-bottom: 12px;
  margin-bottom: 44px;
  box-shadow: 0 8px 30px rgba(0, 0, 0, 0.25);
}}
.topbar {{
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding: 16px 20px 0;
}}
.lang-btn {{
  border: 1px solid #a9c4e2;
  background: transparent;
  color: #12417d;
  border-radius: 20px;
  padding: 5px 14px;
  font-size: 0.9rem;
  cursor: pointer;
}}
.lang-btn.active {{
  background: var(--accent);
  border-color: var(--accent);
  color: #fff;
}}
main {{
  max-width: 860px;
  margin: 0 auto;
  padding: 0 20px 64px;
}}
.hero {{
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  max-width: 860px;
  margin: 8px auto 0;
  padding: 8px 20px 28px;
}}
.logo-wrapper {{
  border-radius: 30px;
  padding: 9px 12.5px;
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 25px;
  box-shadow: 0 8px 22px rgba(12, 58, 122, 0.18);
  min-height: 87.5px;
  box-sizing: border-box;
}}
.logo-img {{
  height: 96px;
  width: auto;
  display: block;
}}
.tagline {{
  font-size: 1.1rem;
  color: #123a6b;
  max-width: 820px;
  margin: 0 0 10px;
}}
.version-block {{
  color: #5b7fa8;
  font-size: 0.95rem;
  margin-bottom: 28px;
}}
.version-block .v-line:first-child {{
  margin-right: 2.5em;
}}
.hero-buttons {{
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 18px;
}}
.btn {{
  display: inline-block;
  background-color: var(--accent);
  color: #ffffff;
  padding: 14px 32px;
  border-radius: 30px;
  text-decoration: none;
  font-weight: 600;
  font-size: 1.1rem;
  transition: transform 0.2s ease, box-shadow 0.2s ease;
  white-space: nowrap;
}}
.btn:hover {{
  transform: translateY(-2px);
  box-shadow: 0 8px 20px rgba(47, 134, 224, 0.35);
}}
h1 {{
  font-size: 2.4rem;
  margin: 0;
}}
h2 {{
  font-size: 1.6rem;
  margin: 2.2em 0 0.6em;
  padding-bottom: 8px;
  border-bottom: 2px solid var(--accent);
}}
h3 {{
  font-size: 1.2rem;
  margin: 1.6em 0 0.4em;
}}
p, li {{
  font-size: 1.05rem;
}}
a {{ color: #8FC2FF; }}
img {{ max-width: 100%; height: auto; }}
.main img:not(.logo-img) {{
  border-radius: 10px;
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.35);
}}
pre {{
  background: #072a56;
  color: #E7F0FA;
  border-radius: 12px;
  padding: 16px 20px;
  overflow-x: auto;
  font-family: Menlo, Monaco, "Courier New", monospace;
  font-size: 0.9rem;
}}
code {{
  background: #1d5fae;
  color: #EAF3FF;
  padding: 2px 6px;
  border-radius: 4px;
  font-size: 0.92em;
}}
pre code {{
  background: transparent;
  padding: 0;
}}
table {{
  width: 100%;
  border-collapse: collapse;
  margin: 1em 0;
  font-size: 0.98rem;
}}
th, td {{
  border: 1px solid var(--border);
  padding: 8px 10px;
  text-align: left;
  vertical-align: top;
}}
th {{ background: var(--panel); }}
blockquote {{
  margin: 1em 0;
  padding: 6px 16px;
  border-left: 4px solid var(--accent);
  background: rgba(255, 255, 255, 0.08);
}}
html.lang-zh [data-lang="en"],
html.lang-en [data-lang="zh"] {{
  display: none;
}}
html.lang-zh .doc-en,
html.lang-en .doc-zh {{
  display: none;
}}
</style>
</head>
<body>
<div class="topband">
  <div class="topbar">
    <button class="lang-btn" type="button" data-lang-set="en" onclick="setLanguage('en')">English</button>
    <button class="lang-btn" type="button" data-lang-set="zh" onclick="setLanguage('zh')">简体中文</button>
  </div>
  <div class="hero">
  <div class="logo-wrapper">
    <img src="images/Decsurf-logo.png" alt="Decsurf" class="logo-img">
  </div>
  <p class="tagline" data-lang="en">Typhoon track simulator</p>
  <p class="tagline" data-lang="zh">台风路径模拟器</p>
  <div class="version-block">
    <div data-lang="en">
      <span class="v-line">Latest Version : {version}</span>
      <span class="v-line">Released on {date}</span>
    </div>
    <div data-lang="zh">
      <span class="v-line">最新版本：{version}</span>
      <span class="v-line">发布于 {date}</span>
    </div>
  </div>
  <div class="hero-buttons">
    <a href="https://github.com/Sha0huaZhang/Decsurf" class="btn">
      <span data-lang="en">View On GitHub</span>
      <span data-lang="zh">在 GitHub 上查看</span>
    </a>
    <a href="https://github.com/Sha0huaZhang/Decsurf/releases/latest" class="btn">
      <span data-lang="en">Download</span>
      <span data-lang="zh">下载</span>
    </a>
  </div>
  </div>
</div>
<main class="main">
<div class="doc-zh">
{zh}
</div>
<div class="doc-en">
{en}
</div>
</main>
<script>
function setLanguage(lang) {{
  var root = document.documentElement;
  root.classList.remove('lang-zh', 'lang-en');
  root.classList.add('lang-' + lang);
  root.lang = lang === 'zh' ? 'zh-Hans' : 'en';
  document.querySelectorAll('.lang-btn').forEach(function (btn) {{
    btn.classList.toggle('active', btn.getAttribute('data-lang-set') === lang);
  }});
  try {{ localStorage.setItem('decsurf-lang', lang); }} catch (e) {{}}
}}
(function () {{
  var saved = null;
  try {{ saved = localStorage.getItem('decsurf-lang'); }} catch (e) {{}}
  if (saved !== 'en' && saved !== 'zh') {{
    saved = (navigator.language || 'en').toLowerCase().indexOf('zh') === 0 ? 'zh' : 'en';
  }}
  setLanguage(saved);
}})();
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
    html = PAGE.format(
        version=version,
        date=date,
        zh=render(os.path.join(REPO_ROOT, "README-zh.md")),
        en=render(os.path.join(REPO_ROOT, "README.md")),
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
