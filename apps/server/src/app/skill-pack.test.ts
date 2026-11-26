import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { loadServedSkill, mcpSkillRecord, parseSkillFrontmatter } from "./skill-pack.ts";

const skillRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../../../skills/oneself");

describe("served skill manifest", () => {
  it("parses nested frontmatter without changing quoted values", () => {
    expect(
      parseSkillFrontmatter(
        '---\nname: oneself\ndescription: 上下文与公开宣传页\nmetadata:\n  version: "6"\n  oneself_origin: "http://a\\"b"\n---\n\n# oneself\n',
      ),
    ).toEqual({
      name: "oneself",
      description: "上下文与公开宣传页",
      metadata: { version: "6", oneself_origin: 'http://a"b' },
    });
  });

  it("lists the served files and their digests", () => {
    const origin = "http://127.0.0.1:3000";
    const served = loadServedSkill({
      entry: readFileSync(resolve(skillRoot, "SKILL.md"), "utf8"),
      context: readFileSync(resolve(skillRoot, "references/context.md")),
      publicPage: readFileSync(resolve(skillRoot, "references/public-page.md")),
      philosophy: readFileSync(resolve(skillRoot, "references/philosophy.md")),
      cognition: readFileSync(resolve(skillRoot, "references/cognition.md")),
      self: readFileSync(resolve(skillRoot, "references/self.md")),
      origin,
    });
    const record = mcpSkillRecord(served);
    expect(record.uri).toBe("skill://oneself/SKILL.md");
    expect(record.frontmatter).toEqual({
      name: "oneself",
      description:
        "用更少、更准确的判断逐渐理解一个人，而不是只保存更多资料。管理个人上下文，把文字写成页并挂上原件；同时定制唯一的个人公开宣传页。接口细节以本站 PCP 发现文档和 OpenAPI 为准。每次处理新的个人上下文时都读 references/philosophy.md 与 references/cognition.md，不限于修改画像。要判断这个人是谁、最近的生活怎样，或写入可能改变长期画像、近期状态的资料之前，必须再读 references/self.md；能读 self 时再读 self/soul 与 self/recent，whoami 读不到 self 时跳过，不要另起总览。写、改、删或挂接文件之前，必须先读 references/context.md。定制、上传、预览或申请上线公开页之前，必须先读 references/public-page.md。",
      compatibility: "OneSelf PCP。",
      metadata: {
        author: "oneself",
        version: "6",
        oneself_origin: origin,
      },
    });
    expect(record.resources.map((file) => file.uri)).toEqual([
      "skill://oneself/SKILL.md",
      "skill://oneself/references/context.md",
      "skill://oneself/references/public-page.md",
      "skill://oneself/references/philosophy.md",
      "skill://oneself/references/cognition.md",
      "skill://oneself/references/self.md",
    ]);
    expect(record.resources[0]).toEqual({
      uri: "skill://oneself/SKILL.md",
      size: served.entry.byteLength,
      digest: `sha256:${createHash("sha256").update(served.entry).digest("hex")}`,
    });
    expect(new TextDecoder().decode(served.context)).not.toContain(origin);
  });

  it.each([
    { label: "comment", body: "name: oneself\n# comment\ndescription: 上下文" },
    {
      label: "inline comment",
      body: "name: oneself\ndescription: 上下文与公开宣传页 # note",
    },
    { label: "list item", body: "name: oneself\ndescription: 上下文\n- item: value" },
    {
      label: "nested list",
      body: "name: oneself\ndescription: 上下文\nmetadata:\n  - item: value",
    },
    { label: "block scalar", body: "name: oneself\ndescription: |" },
    { label: "folded scalar", body: "name: oneself\ndescription: >" },
    { label: "block chomp", body: "name: oneself\ndescription: |-" },
    {
      label: "four-space indent",
      body: "name: oneself\ndescription: 上下文\nmetadata:\n    author: oneself",
    },
    {
      label: "one-space indent",
      body: "name: oneself\ndescription: 上下文\nmetadata:\n author: oneself",
    },
    {
      label: "third nesting level",
      body: "name: oneself\ndescription: 上下文\nmetadata:\n  author: oneself\n    extra: nested",
    },
    {
      label: "tab",
      body: "name: oneself\ndescription: 上下文\nmetadata:\n\tauthor: oneself",
    },
    { label: "unquoted true", body: "name: oneself\ndescription: 上下文\nflag: true" },
    { label: "unquoted TRUE", body: "name: oneself\ndescription: 上下文\nflag: TRUE" },
    { label: "unquoted false", body: "name: oneself\ndescription: 上下文\nflag: false" },
    { label: "unquoted null", body: "name: oneself\ndescription: 上下文\nflag: null" },
    { label: "unquoted tilde", body: "name: oneself\ndescription: 上下文\nflag: ~" },
    {
      label: "unquoted number",
      body: "name: oneself\ndescription: 上下文\nmetadata:\n  version: 6",
    },
  ])("rejects $label", ({ body }) => {
    expect(() => parseSkillFrontmatter(`---\n${body}\n---\n\n# oneself\n`)).toThrow(
      "skill frontmatter is invalid",
    );
  });
});
