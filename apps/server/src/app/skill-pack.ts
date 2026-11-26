import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";

const AGENT_SKILLS_SCHEMA = "https://schemas.agentskills.io/discovery/0.2.0/schema.json";

export type ServedSkill = {
  readonly entry: Uint8Array;
  readonly context: Uint8Array;
  readonly publicPage: Uint8Array;
  readonly philosophy: Uint8Array;
  readonly cognition: Uint8Array;
  readonly self: Uint8Array;
  readonly archive: Uint8Array;
  readonly digest: string;
  readonly description: string;
  readonly frontmatter: SkillFrontmatter;
};

export type SkillFrontmatter = {
  readonly name: string;
  readonly description: string;
  readonly [key: string]: unknown;
};

export type McpSkillFile = {
  readonly path: string;
  readonly uri: string;
  readonly data: Uint8Array;
  readonly digest: string;
  readonly size: number;
};

export type McpSkillRecord = {
  readonly uri: string;
  readonly frontmatter: SkillFrontmatter;
  readonly resources: readonly { uri: string; digest: string; size: number }[];
  readonly files: readonly McpSkillFile[];
};

export const ONESELF_SKILL_URI = "skill://oneself/SKILL.md";

export function loadServedSkill(input: {
  readonly entry: string;
  readonly context: Uint8Array;
  readonly publicPage: Uint8Array;
  readonly philosophy: Uint8Array;
  readonly cognition: Uint8Array;
  readonly self: Uint8Array;
  readonly origin: string;
}): ServedSkill {
  const description = skillDescription(input.entry);
  const entryText = injectSkillOrigin(input.entry, input.origin);
  const entry = Buffer.from(entryText, "utf8");
  const frontmatter = parseSkillFrontmatter(entryText);
  const archive = gzipSync(
    tar([
      { name: "SKILL.md", data: entry },
      { name: "references/context.md", data: input.context },
      { name: "references/public-page.md", data: input.publicPage },
      { name: "references/philosophy.md", data: input.philosophy },
      { name: "references/cognition.md", data: input.cognition },
      { name: "references/self.md", data: input.self },
    ]),
    { level: 9 },
  );
  // ZlibOptions has no mtime. Zero the gzip member time (bytes 4–7) so the served bytes stay stable.
  archive.fill(0, 4, 8);
  return {
    entry,
    context: input.context,
    publicPage: input.publicPage,
    philosophy: input.philosophy,
    cognition: input.cognition,
    self: input.self,
    archive,
    digest: `sha256:${createHash("sha256").update(archive).digest("hex")}`,
    description,
    frontmatter,
  };
}

export function mcpSkillRecord(served: ServedSkill): McpSkillRecord {
  const files = skillFiles(served).map((file) => {
    const digest = `sha256:${createHash("sha256").update(file.data).digest("hex")}`;
    return {
      path: file.path,
      uri: `skill://oneself/${file.path}`,
      data: file.data,
      digest,
      size: file.data.byteLength,
    };
  });
  return {
    uri: ONESELF_SKILL_URI,
    frontmatter: served.frontmatter,
    resources: files.map((file) => ({
      uri: file.uri,
      digest: file.digest,
      size: file.size,
    })),
    files,
  };
}

function skillFiles(served: ServedSkill): readonly { path: string; data: Uint8Array }[] {
  return [
    { path: "SKILL.md", data: served.entry },
    { path: "references/context.md", data: served.context },
    { path: "references/public-page.md", data: served.publicPage },
    { path: "references/philosophy.md", data: served.philosophy },
    { path: "references/cognition.md", data: served.cognition },
    { path: "references/self.md", data: served.self },
  ];
}

// 一层字段子集，不是 YAML。识别不了的形状直接失败，避免把注释、列表或数字当成字符串。
export function parseSkillFrontmatter(markdown: string): SkillFrontmatter {
  if (!markdown.startsWith("---\n")) {
    throw new Error("skill frontmatter is missing");
  }
  const end = markdown.indexOf("\n---\n", 4);
  if (end < 0) {
    throw new Error("skill frontmatter is unclosed");
  }
  const root: Record<string, unknown> = {};
  let nested: Record<string, unknown> | null = null;
  for (const line of markdown.slice(4, end).split("\n")) {
    if (line.includes("\t") || line.includes("\r")) {
      throw new Error("skill frontmatter is invalid");
    }
    if (line.trim() === "") {
      continue;
    }
    if (line.trimStart().startsWith("#") || /^ *-(\s|$)/.test(line)) {
      throw new Error("skill frontmatter is invalid");
    }
    if (line.startsWith("  ")) {
      if (nested === null || !/^  \S/.test(line)) {
        throw new Error("skill frontmatter is invalid");
      }
      const field = parseFrontmatterLine(line.slice(2));
      if (field.value === undefined) {
        throw new Error("skill frontmatter is invalid");
      }
      nested[field.key] = field.value;
      continue;
    }
    if (line.startsWith(" ")) {
      throw new Error("skill frontmatter is invalid");
    }
    const field = parseFrontmatterLine(line);
    if (field.value === undefined) {
      nested = {};
      root[field.key] = nested;
      continue;
    }
    nested = null;
    root[field.key] = field.value;
  }
  const name = root.name;
  const description = root.description;
  if (name !== "oneself" || typeof description !== "string" || description.length === 0) {
    throw new Error("skill frontmatter is invalid");
  }
  return root as SkillFrontmatter;
}

function parseFrontmatterLine(line: string): { key: string; value: string | undefined } {
  const split = line.indexOf(":");
  if (split <= 0) {
    throw new Error("skill frontmatter is invalid");
  }
  const key = line.slice(0, split);
  if (!/^[A-Za-z_][A-Za-z0-9_-]*$/.test(key)) {
    throw new Error("skill frontmatter is invalid");
  }
  const rest = line.slice(split + 1);
  if (rest.length === 0) {
    return { key, value: undefined };
  }
  if (!rest.startsWith(" ") || rest.slice(1).length === 0) {
    throw new Error("skill frontmatter is invalid");
  }
  return { key, value: parseFrontmatterScalar(rest.slice(1)) };
}

function parseFrontmatterScalar(raw: string): string {
  if (raw.startsWith('"')) {
    return unquoteYaml(raw);
  }
  if (
    raw.includes("#") ||
    raw.startsWith("|") ||
    raw.startsWith(">") ||
    raw === "-" ||
    raw.startsWith("- ") ||
    /^(?:true|false|yes|no|on|off|null|~)$/i.test(raw) ||
    /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(raw)
  ) {
    throw new Error("skill frontmatter is invalid");
  }
  return raw;
}

function unquoteYaml(raw: string): string {
  if (raw.length < 2 || !raw.startsWith('"') || !raw.endsWith('"')) {
    throw new Error("skill frontmatter is invalid");
  }
  let value = "";
  for (let index = 1; index < raw.length - 1; index += 1) {
    const char = raw[index];
    if (char === undefined || char === '"') {
      throw new Error("skill frontmatter is invalid");
    }
    if (char === "\\") {
      index += 1;
      if (index >= raw.length - 1) {
        throw new Error("skill frontmatter is invalid");
      }
      const escaped = raw[index];
      if (escaped !== '"' && escaped !== "\\") {
        throw new Error("skill frontmatter is invalid");
      }
      value += escaped;
      continue;
    }
    value += char;
  }
  return value;
}

export function agentSkillsIndex(
  origin: string,
  description: string,
  digest: string,
): Record<string, unknown> {
  return {
    $schema: AGENT_SKILLS_SCHEMA,
    skills: [
      {
        name: "oneself",
        description,
        type: "archive",
        url: `${origin}/skills/oneself.tar.gz`,
        digest,
      },
    ],
  };
}

export function injectSkillOrigin(source: string, origin: string): string {
  if (!source.startsWith("---\n")) {
    throw new Error("skill frontmatter is missing");
  }
  const end = source.indexOf("\n---\n", 4);
  if (end < 0) {
    throw new Error("skill frontmatter is unclosed");
  }
  const lines = source.slice(4, end).split("\n");
  const quoted = quoteYaml(origin);
  const metadataIndex = lines.findIndex((line) => line === "metadata:");
  if (metadataIndex < 0) {
    lines.push("metadata:", `  oneself_origin: ${quoted}`);
  } else {
    let insertAt = metadataIndex + 1;
    while (insertAt < lines.length && (lines[insertAt]?.startsWith(" ") ?? false)) {
      if (lines[insertAt]?.trimStart().startsWith("oneself_origin:") === true) {
        lines[insertAt] = `  oneself_origin: ${quoted}`;
        insertAt = -1;
        break;
      }
      insertAt += 1;
    }
    if (insertAt >= 0) {
      lines.splice(insertAt, 0, `  oneself_origin: ${quoted}`);
    }
  }
  const next = `---\n${lines.join("\n")}\n---\n${source.slice(end + "\n---\n".length)}`;
  if (!next.includes("name: oneself")) {
    throw new Error("skill name drifted");
  }
  if (!next.includes(`oneself_origin: ${quoted}`)) {
    throw new Error("skill origin was not written");
  }
  skillDescription(next);
  return next;
}

function skillDescription(source: string): string {
  const match = /^description:\s*(.+)$/m.exec(source);
  const description = match?.[1]?.trim() ?? "";
  if (description.length === 0 || description.length > 1024) {
    throw new Error("skill description is missing");
  }
  if (!description.includes("上下文") || !description.includes("公开宣传页")) {
    throw new Error("skill description must cover context and the public page");
  }
  return description;
}

function quoteYaml(value: string): string {
  if (value.includes("\n") || value.includes("\r")) {
    throw new Error("origin is not a single line");
  }
  return `"${value.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;
}

function tar(files: readonly { name: string; data: Uint8Array }[]): Buffer {
  const parts: Buffer[] = [];
  for (const file of files) {
    parts.push(header(file.name, file.data.byteLength), Buffer.from(file.data));
    const padding = (512 - (file.data.byteLength % 512)) % 512;
    if (padding > 0) {
      parts.push(Buffer.alloc(padding));
    }
  }
  parts.push(Buffer.alloc(1024));
  return Buffer.concat(parts);
}

function header(name: string, size: number): Buffer {
  if (name.length === 0 || name.length > 100 || name.includes("\0")) {
    throw new Error("skill archive path is invalid");
  }
  const buf = Buffer.alloc(512);
  writeString(buf, name, 0, 100);
  writeString(buf, octal(0o644, 8), 100, 8);
  writeString(buf, octal(0, 8), 108, 8);
  writeString(buf, octal(0, 8), 116, 8);
  writeString(buf, octal(size, 12), 124, 12);
  writeString(buf, octal(0, 12), 136, 12);
  buf.fill(0x20, 148, 156);
  buf[156] = 0x30;
  writeString(buf, "ustar\0", 257, 6);
  writeString(buf, "00", 263, 2);
  let sum = 0;
  for (const byte of buf) {
    sum += byte;
  }
  writeString(buf, `${octal(sum, 7)} `, 148, 8);
  return buf;
}

function octal(value: number, length: number): string {
  return `${value.toString(8).padStart(length - 1, "0")}\0`;
}

function writeString(buf: Buffer, value: string, offset: number, length: number): void {
  const bytes = Buffer.from(value);
  bytes.copy(buf, offset, 0, Math.min(bytes.length, length));
}
