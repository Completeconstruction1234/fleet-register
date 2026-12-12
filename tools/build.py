#!/usr/bin/env python3
"""Copy the Claude version of the Fleet register into the website, adding the website's sign-in and storage layer.
Run after every change to the Claude version:  python3 tools/build.py /path/to/claude/index.html"""
import sys, pathlib
src = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else 'index.claude.html').read_text()
root = pathlib.Path(__file__).resolve().parent.parent
assert src.startswith('<!DOCTYPE html>') and '\n<head>\n' in src
out = src.replace('\n<head>\n', '\n<head>\n<script src="/shim.js"></script>\n', 1)
out = out.replace("const APP='https://claude.ai/artifact/EuERvY3KK1JKVvc31QWLJ5';", "const APP=location.origin;")
out = out.replace('<meta name="claude:search"', '<meta name="robots" content="noindex,nofollow"><meta name="x-claude-search"', 1)
(root / 'public' / 'index.html').write_text(out)
print('public/index.html written,', len(out), 'bytes')
