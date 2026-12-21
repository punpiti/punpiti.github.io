"""Build crawlable article cards from the registry; use --check before publishing."""

import argparse
import html
import hashlib
import json
import unicodedata
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
START = "    <!-- BEGIN GENERATED ARTICLE LIST -->"
END = "    <!-- END GENERATED ARTICLE LIST -->"


class ArticleText(HTMLParser):
    """Extract searchable text from article prose, original posts and Q&A."""

    CONTENT = {"content-panel", "original-text", "qa-question", "qa-answer"}
    VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"}
    BLOCK = {"div", "p", "h1", "h2", "h3", "h4", "li", "br", "tr", "td", "th", "pre", "blockquote", "figcaption"}

    def __init__(self):
        super().__init__()
        self.depth = 0
        self.parts = []

    def handle_starttag(self, tag, attrs):
        attributes = dict(attrs)
        if self.depth or self.CONTENT.intersection(attributes.get("class", "").split()):
            if tag in self.BLOCK:
                self.parts.append(" ")
            if tag == "img":
                self.parts.append(" " + attributes.get("alt", "") + " ")
            if tag not in self.VOID:
                self.depth += 1

    def handle_endtag(self, tag):
        if self.depth and tag not in self.VOID:
            self.depth -= 1
            if tag in self.BLOCK:
                self.parts.append(" ")

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        self.handle_endtag(tag)

    def handle_data(self, data):
        if self.depth:
            self.parts.append(data)

    def text(self):
        return " ".join(unicodedata.normalize("NFKC", "".join(self.parts)).lower().split())


def search_index(articles):
    index = {}
    for article in articles:
        parser = ArticleText()
        parser.feed((ROOT / article["archive_path"]).read_text())
        body = parser.text()
        if not body:
            raise ValueError(f'No searchable body in {article["archive_path"]}')
        index[article["slug"]] = body
    return json.dumps(index, ensure_ascii=False, indent=2) + "\n"


def render(articles, index_version):
    lines = [START, f'    <section id="article-list" class="article-list" aria-live="polite" data-search-index="assets/articles-search-index.json?v={index_version}">']
    for article in articles:
        esc = lambda value: html.escape(str(value or ""), quote=True)
        text_only = article.get("image_index") is None
        classes = "article-row article-row--text" if text_only else "article-row"
        lines.append(f'      <a class="{classes}" href="{esc(article["archive_path"])}">')
        if not text_only:
            image = article.get("image_index") or "assets/convergence.png"
            lines.append(f'        <img src="{esc(image)}" alt="{esc(article.get("image_alt"))}" loading="lazy" decoding="async">')
        meta = " / ".join(filter(None, [article.get("category"), article.get("display_date")]))
        lines.extend([
            '        <div class="article-row__body">',
            f'          <div class="meta">{esc(meta)}</div>',
            f'          <h3>{esc(article["title"])}</h3>',
            f'          <p>{esc(article.get("summary"))}</p>',
            '        </div>',
            '      </a>',
        ])
    lines.extend(['    </section>', END])
    return "\n".join(lines)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    path = ROOT / "articles.html"
    page = path.read_text()
    before, remaining = page.split(START, 1)
    _, after = remaining.split(END, 1)
    articles = json.loads((ROOT / "assets/articles-data.js").read_text().split("=", 1)[1].strip().rstrip(";"))
    index_path = ROOT / "assets/articles-search-index.json"
    index = search_index(articles)
    index_version = hashlib.sha256(index.encode()).hexdigest()[:12]
    expected = before + render(articles, index_version) + after
    if args.check:
        if not index_path.is_file() or index_path.read_text() != index:
            raise SystemExit("Article search index is stale: run python3 scripts/render_article_index.py")
        if expected != page:
            raise SystemExit("Article cards are stale: run python3 scripts/render_article_index.py")
        print("Static article index matches the registry")
    else:
        index_path.write_text(index)
        path.write_text(expected)
        print("Rendered article cards and full-text search index")


if __name__ == "__main__":
    main()
