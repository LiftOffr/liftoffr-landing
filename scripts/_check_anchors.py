#!/usr/bin/env python3
"""Check a page's clickable anchors the way a browser sees them.

Usage: _check_anchors.py PAGE TARGET [DEST/SLOT=URL ...] < page.html
- Prints the number of Whop checkout anchors (any scheme or host casing).
- TARGET (may be empty): every checkout anchor must equal it.
- Each DEST/SLOT=URL: exactly one anchor with that data-dest and data-cta-slot,
  and its href must equal URL. This pins the real purchase/access buttons, so a
  broken button cannot hide behind some other link that still works.
Exit 1 on any failure, with one line per problem on stdout after the count.
Self-test: _check_anchors.py --self-test
"""
import re
import sys
from html.parser import HTMLParser

# Browsers parse these as raw text until their own end tag: nothing inside is ever a tag.
RAW_TEXT = {"textarea", "title", "xmp", "iframe", "noembed", "noframes", "noscript"}
VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"}
# Browsers accept "</textarea/>" as an end tag; HTMLParser's raw-text mode does not.
# HTML whitespace only (not NBSP or other Unicode spaces).
END_TAG_SLASH = re.compile(r"</([a-zA-Z][a-zA-Z0-9]*)[ \t\n\f\r]*/[ \t\n\f\r]*>")
# A Whop checkout on any scheme/host casing; ordinary links like /blog/checkout-guide are not.
CHECKOUT = re.compile(r"(?i)^(https?:)?//([a-z0-9-]+\.)*whop\.com(:\d+)?/checkout(/|$|\?|#)")


def browser_href(value):
    # The URL parser drops tab/CR/LF anywhere and trims leading/trailing C0 controls and space.
    value = "".join(c for c in value if c not in "\t\n\r")
    return value.strip("".join(map(chr, range(33))))


class Anchors(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.tag_stack = []
        self.plaintext = False  # <plaintext> turns the rest of the document into text
        self.anchors = []

    def handle_starttag(self, tag, attrs):
        if self.plaintext:
            return
        if tag == "plaintext":
            self.plaintext = True
            return
        inert = tag == "template" or any(k == "inert" for k, _ in attrs)
        if self.tag_stack:
            inert = inert or self.tag_stack[-1][1]
        if tag not in VOID:
            self.tag_stack.append((tag, inert))
        if tag in RAW_TEXT:
            self.set_cdata_mode(tag)  # text until the matching end tag, like a browser
        if tag != "a" or inert:
            return
        first = {}
        for k, v in attrs:  # duplicate attributes: the browser keeps the FIRST
            first.setdefault(k, v)
        if first.get("href") is None:
            return
        self.anchors.append((first.get("data-dest"), first.get("data-cta-slot"), browser_href(first["href"])))

    def handle_startendtag(self, tag, attrs):
        # Browsers ignore the self-closing slash on HTML elements: <template/> opens a template.
        self.handle_starttag(tag, attrs)

    def handle_endtag(self, tag):
        if self.plaintext or tag in VOID:
            return
        for index in range(len(self.tag_stack) - 1, -1, -1):
            open_tag, _ = self.tag_stack[index]
            if open_tag == tag:
                del self.tag_stack[index:]
                return
            if open_tag == "template":
                return  # An end tag inside a template cannot close an outer element.


def check(page, target, expected, html):
    parser = Anchors()
    parser.feed(END_TAG_SLASH.sub(r"</\1>", html))
    parser.close()
    problems = []
    checkouts = [h for _, _, h in parser.anchors if CHECKOUT.match(h)]
    if target and any(h != target for h in checkouts):
        problems.append(f"  /{page} checkout target or markup check failed")
    for item in expected:
        key, _, url = item.partition("=")
        dest, _, slot = key.partition("/")
        hits = [h for d, s, h in parser.anchors if d == dest and s == slot]
        if hits != [url]:
            problems.append(f"  /{page} button {dest}/{slot} missing or wrong ({len(hits)} found)")
    return len(checkouts), problems


def self_test():
    t = "https://whop.com/checkout/plan_WHByzwILskLsc"
    a = f'<a href="{t}" data-dest="system_checkout" data-cta-slot="price_block">Buy</a>'
    slot = [f"system_checkout/price_block={t}"]
    # (label, html, expected pass)
    cases = [
        ("plain button", a, True),
        ("first duplicate href wrong", a.replace(f'href="{t}"', f'href="{t}x" href="{t}"'), False),
        ("first duplicate href right", a.replace(f'href="{t}"', f'href="{t}" href="{t}x"'), True),
        ("newline in href", a.replace(f'href="{t}"', f'href="{t}&#10;x"'), False),
        ("inside <template>", f"<template>{a}</template>", False),
        ("button in <div inert>", f"<div inert>{a}</div>", False),
        ("inert on the <a> itself", a.replace("<a ", "<a inert ", 1), False),
        ("after <div inert></div> closes", f"<div inert>x</div>{a}", True),
        ("inside <template/>", f"<template/>{a}", False),
        ("after <template/></template>", f"<template/></template>{a}", True),
        ("inside <textarea>", f"<textarea>{a}</textarea>", False),
        ("</template> text in <textarea>", f"<template></template><textarea></template>{a}</textarea>", False),
        ("after </textarea/>", f"<textarea>x</textarea/>{a}", True),
        ("after <plaintext>", f"<plaintext></plaintext>{a}", False),
        ("in a comment", f"<!-- {a} -->", False),
        ("NBSP is not whitespace in </textarea/>", f"<textarea>x</textarea />{a}", False),
    ]
    count, _ = check("", "", [], '<a href="/blog/checkout-guide">x</a><a href="HTTP://WHOP.COM/checkout/plan_x">y</a>')
    print(f"{'PASS' if count == 1 else 'FAIL'}: only Whop checkout URLs count ({count})")
    bad = int(count != 1)
    for label, html, want in cases:
        _, problems = check("system", t, slot, html)
        ok = not problems
        print(f"{'PASS' if ok == want else 'FAIL'}: {label} (verifier {'accepts' if ok else 'rejects'})")
        bad += ok != want
    return 1 if bad else 0


def main(argv):
    if argv[1:] == ["--self-test"]:
        return self_test()
    count, problems = check(argv[1], argv[2], argv[3:], sys.stdin.read())
    print(count)
    for p in problems:
        print(p)
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
