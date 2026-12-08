# Hosted release version

`VERSION` is the canonical hosted release label. When assigning a new release number, update `VERSION` and the header/footer labels of all five hosted pages in the same commit. `test_design.py` checks exact agreement and `browser_qa.py` checks the rendered labels in both themes across all viewport profiles. These are display labels, not a deployment identity; verify the exact deployed Git SHA in Render. This patch corrects the stale 0.13/0.14 labels to the current 0.17 release without changing APIs, settings or functionality.
