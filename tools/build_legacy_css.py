#!/usr/bin/env python3
import argparse
import re
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "src/styles.css"
OUTPUT = ROOT / "src/styles-tizen-legacy.css"
OVERRIDES = """
html.legacy-tizen .modal-backdrop,
html.legacy-tizen .confirm-backdrop {
  display: flex;
  align-items: center;
  justify-content: center;
}
html.legacy-tizen .history-poster-fallback {
  display: flex;
  align-items: center;
  justify-content: center;
}
html.legacy-tizen .adult-pad {
  display: flex;
  flex-wrap: wrap;
  margin-left: -1%;
}
html.legacy-tizen .adult-pad .adult-key {
  flex: 0 0 31%;
  margin: 0 1% 12px;
}
html.legacy-tizen .poster-grid {
  display: flex;
  flex-wrap: wrap;
  align-content: flex-start;
}
html.legacy-tizen .poster-grid .poster-card {
  flex: 0 0 calc((100% - 72px) / 7);
  width: calc((100% - 72px) / 7);
  margin: 0 12px 18px 0;
}
html.legacy-tizen .poster-grid .poster-card:nth-child(7n) {
  margin-right: 0;
}
html.legacy-tizen .poster-grid .list-status,
html.legacy-tizen .poster-grid .secondary-button {
  flex: 0 0 100%;
  width: 100%;
}
html.legacy-tizen .episode-list,
html.legacy-tizen .player-episode-list {
  display: flex;
  flex-wrap: wrap;
  align-content: flex-start;
}
html.legacy-tizen .episode-list .episode-button,
html.legacy-tizen .player-episode-list .player-episode-choice {
  flex: 0 0 calc((100% - 60px) / 6);
  width: calc((100% - 60px) / 6);
  margin: 0 12px 12px 0;
}
html.legacy-tizen .episode-list .episode-button:nth-child(6n),
html.legacy-tizen .player-episode-list .player-episode-choice:nth-child(6n) {
  margin-right: 0;
}
html.legacy-tizen .episode-list .list-status,
html.legacy-tizen .player-episode-list .player-line-empty {
  flex: 0 0 100%;
  width: 100%;
}
html.legacy-tizen #toggle-theme,
html.legacy-tizen [data-theme-choice] {
  display: none !important;
}
"""


def build():
    source = SOURCE.read_text(encoding="utf-8")
    root = re.search(r"(?m)^:root\s*\{([^}]*)\}", source)
    if not root:
        raise SystemExit("Could not locate the default theme in styles.css")
    variables = dict(re.findall(r"(--[\w-]+)\s*:\s*([^;]+);", root.group(1)))
    variables["--border"] = "#e6e8ef"

    def replace(match):
        name, fallback = match.groups()
        value = variables.get(name, fallback)
        if value is None:
            raise SystemExit("No fallback value for CSS variable " + name)
        return value.strip()

    output = re.sub(r"var\(\s*(--[\w-]+)\s*(?:,\s*([^)]*))?\)", replace, source)
    if re.search(r"var\(\s*--", output):
        raise SystemExit("Unresolved CSS variable in generated legacy stylesheet")
    return output.rstrip() + "\n\n/* Tizen 2.x layout fallbacks. */\n" + OVERRIDES.lstrip()


def main():
    parser = argparse.ArgumentParser(description="Generate static CSS for older Tizen WebKit.")
    parser.add_argument("--check", action="store_true", help="fail if the generated stylesheet is stale")
    args = parser.parse_args()
    generated = build()
    if args.check:
        if not OUTPUT.exists() or OUTPUT.read_text(encoding="utf-8") != generated:
            raise SystemExit("src/styles-tizen-legacy.css is stale; run tools/build_legacy_css.py")
        return
    OUTPUT.write_text(generated, encoding="utf-8")


if __name__ == "__main__":
    main()
