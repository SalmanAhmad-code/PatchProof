import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  NOT_PROVIDED,
  escapeInlineMarkdown,
  formatMarkdownText,
  formatMarkdownValue,
  formatMarkdownValueOrFallback,
  looksLikeLog,
  toMarkdownCodeBlock,
  toSingleLine,
} from "./markdown-format";

describe("escapeInlineMarkdown", () => {
  test("escapes Markdown formatting characters", () => {
    const escaped = escapeInlineMarkdown(
      "# Heading *bold* _em_ [link](https://example.com) | pipe | ~strike~",
    );

    assert.equal(
      escaped,
      "\\# Heading \\*bold\\* \\_em\\_ \\[link\\](https://example.com) \\| pipe \\| \\~strike\\~",
    );
  });

  test("escapes HTML-like strings so they cannot render as markup", () => {
    const escaped = escapeInlineMarkdown(
      '<script>alert("xss")</script><img src=x onerror=alert(1)>',
    );

    assert.equal(
      escaped,
      '&lt;script&gt;alert("xss")&lt;/script&gt;&lt;img src=x onerror=alert(1)&gt;',
    );
    assert.doesNotMatch(escaped, /<script>/);
  });

  test("escapes ampersands exactly once", () => {
    assert.equal(
      escapeInlineMarkdown("Tom & Jerry &amp; friends"),
      "Tom &amp; Jerry &amp;amp; friends",
    );
  });
});

describe("formatMarkdownText", () => {
  test("defuses list and thematic-break markers at the start of a line", () => {
    assert.equal(
      formatMarkdownText("- item one\n+ item two\n1. first\n---"),
      "\\- item one\n\\+ item two\n1\\. first\n\\---",
    );
  });

  test("normalizes Windows line endings and trims outer whitespace", () => {
    assert.equal(
      formatMarkdownText("Known facts:\r\n\r\n- it breaks"),
      "Known facts:\n\n\\- it breaks",
    );
  });

  test("returns an empty string for blank input", () => {
    assert.equal(formatMarkdownText("  \n\t "), "");
  });
});

describe("toMarkdownCodeBlock", () => {
  test("wraps a multiline log in a fence", () => {
    const block = toMarkdownCodeBlock(
      "Error: request failed\n    at login (app.js:10:3)\nstatus 500",
    );

    assert.match(block, /^```\n/);
    assert.match(block, /\n```$/);
    assert.match(block, /at login \(app\.js:10:3\)/);
  });

  test("chooses a fence longer than any backtick run in the content", () => {
    const block = toMarkdownCodeBlock("before\n```\ninside\n```\nafter");

    assert.match(block, /^````\n/);
    assert.match(block, /\n````$/);
    assert.match(block, /```\ninside\n```/);
  });

  test("sanitizes an optional language label", () => {
    const block = toMarkdownCodeBlock("line", "text; rm -rf /");

    assert.match(block, /^```textrm-rf\n/);
  });
});

describe("formatMarkdownValue", () => {
  test("uses inline escaping for a single-line value", () => {
    assert.equal(
      formatMarkdownValue("<b>Invalid</b> *credentials*"),
      "&lt;b&gt;Invalid&lt;/b&gt; \\*credentials\\*",
    );
  });

  test("keeps ordinary multi-paragraph prose as prose", () => {
    assert.equal(
      formatMarkdownValue("Login fails.\n\nThe page reloads instead."),
      "Login fails.\n\nThe page reloads instead.",
    );
  });

  test("uses a code fence for multiline content", () => {
    const value = formatMarkdownValue(
      'TypeError: x is undefined\n    at handler (app.js:4:9)\n{"status":500}',
    );

    assert.match(value, /^```\n/);
    assert.match(value, /\n```$/);
    assert.match(value, /at handler \(app\.js:4:9\)/);
  });

  test("uses a code fence when the value already contains a fence", () => {
    const value = formatMarkdownValue("log:\n```\nraw\n```");

    assert.match(value, /^````\n/);
  });

  test("falls back for blank values", () => {
    assert.equal(formatMarkdownValue(""), "");
    assert.equal(formatMarkdownValueOrFallback("   "), NOT_PROVIDED);
  });
});

describe("toSingleLine", () => {
  test("collapses whitespace for headings and titles", () => {
    assert.equal(
      toSingleLine("  Login\n  submission\tfails  "),
      "Login submission fails",
    );
  });
});

describe("looksLikeLog", () => {
  test("recognizes stack traces, errors, and HTTP lines", () => {
    assert.equal(
      looksLikeLog("TypeError: x is undefined\n    at submit (app.js:4:9)"),
      true,
    );
    assert.equal(looksLikeLog("Error: request failed\nstatus 500"), true);
    assert.equal(looksLikeLog("GET /login 500\nPOST /login 500"), true);
  });

  test("does not treat ordinary multi-paragraph prose as a log", () => {
    assert.equal(
      looksLikeLog("Login fails.\n\nThe page reloads instead."),
      false,
    );
    assert.equal(looksLikeLog("One single line"), false);
  });
});
