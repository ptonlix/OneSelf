import { createElement, type ReactElement, type ReactNode } from "react";

import { readInputValue } from "./browser";
import { connectCommand } from "./continuity";
import { capturePointer, pointerOutside } from "./dom";
import type { PageFile } from "./http";
import { Icon, type IconName } from "./icons";
import { findInGraph, type FindHit } from "./nebula-model";
import { proseBlocks, type ProseAlign, type ProseBlock, type ProseInline } from "./nebula-prose";
import { h } from "./parts";
import type { AdminGraph, GraphPage } from "./types";

export type NebulaSelection =
  | { readonly kind: "source"; readonly id: string }
  | { readonly kind: "page"; readonly key: string }
  | null;

export type PageOriginals = {
  readonly status: "loading" | "ready" | "error";
  readonly files: readonly PageFile[];
};

const FILE_ID = /^file_[0-9a-f]{32}$/;
const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

/** Same-host media path. Rejects anything that is not a stored file id. */
export function originalMediaPath(id: string): string | null {
  if (!FILE_ID.test(id)) return null;
  return `/media/${id}`;
}

type PreviewDialogPlan = {
  readonly inert: boolean;
  readonly focus: "preview" | "confirm" | null;
  readonly escape: "close" | "disarm" | "ignore";
};

/** One modal at a time. Escape disarms the visibility confirm before it can close the page. */
export function previewDialogPlan(input: {
  readonly previewOpen: boolean;
  readonly confirmOpen: boolean;
}): PreviewDialogPlan {
  if (input.confirmOpen) return { inert: true, focus: "confirm", escape: "disarm" };
  if (input.previewOpen) return { inert: true, focus: "preview", escape: "close" };
  return { inert: false, focus: null, escape: "ignore" };
}

export function visibilityConfirmOpen(
  armed: string | null,
  pages: readonly { readonly source: string; readonly slug: string }[] | null,
): boolean {
  if (pages === null || armed === null || !armed.startsWith("visibility:")) return false;
  const key = armed.slice("visibility:".length);
  return pages.some((page) => `${page.source}/${page.slug}` === key);
}

export function NebulaHome(props: {
  readonly graph: AdminGraph | null;
  readonly loading: boolean;
  readonly error: string | null;
  readonly selection: NebulaSelection;
  readonly onSelect: (selection: NebulaSelection) => void;
  readonly onSkySelect: (selection: NebulaSelection) => void;
  readonly onSkyDown: (
    x: number,
    y: number,
    target: EventTarget | null,
    input: { button: number; shiftKey: boolean },
  ) => void;
  readonly onSkyMove: (x: number, y: number) => void;
  readonly onSkyUp: (x: number, y: number, target: EventTarget | null, outside: boolean) => void;
  readonly onSkyCancel: () => void;
  readonly onSkyLeave: () => void;
  readonly onSkyDouble: (x: number, y: number, target: EventTarget | null) => void;
  readonly hovered: string | null;
  readonly onWheel: (input: {
    ctrlKey: boolean;
    deltaX: number;
    deltaY: number;
    deltaMode: number;
    clientX: number | null;
    clientY: number | null;
  }) => void;
  readonly armed: string | null;
  readonly pending: boolean;
  readonly onArm: (id: string | null) => void;
  readonly onDelete: (id: string) => void;
  readonly onVisibility: (source: string, slug: string, visibility: "public" | "private") => void;
  readonly pageMarkdown: string | null;
  readonly pageLoading: boolean;
  readonly originals: PageOriginals;
  readonly selectedFileId: string | null;
  readonly onSelectFile: (id: string) => void;
  readonly originalOpen: boolean;
  readonly onOriginalOpen: (open: boolean) => void;
  readonly connectOrigin: string | null;
  readonly showConnect: boolean;
  readonly webgl: boolean;
  readonly reducedMotion: boolean;
  readonly zoom: number;
  readonly onZoom: (slider: number) => void;
  readonly findQuery: string;
  readonly findOpen: boolean;
  readonly findActive: number;
  readonly onFindQuery: (value: string) => void;
  readonly onFindOpen: (open: boolean) => void;
  readonly onFindActive: (index: number) => void;
  readonly onFindChoose: (hit: FindHit) => void;
  readonly onFindEscape: () => void;
}): ReactElement {
  const graph = props.graph;
  return h(
    "div",
    { className: props.reducedMotion ? "nebula-home reduced" : "nebula-home" },
    h(
      "div",
      {
        className: "nebula-sky",
        "data-nebula": "sky",
        "data-webgl": props.webgl ? "yes" : "no",
        onPointerDown: (event: {
          button: number;
          shiftKey?: boolean;
          pointerId: number;
          clientX: number;
          clientY: number;
          target: EventTarget | null;
          currentTarget: EventTarget | null;
          preventDefault?: () => void;
        }) => {
          if (event.button !== 0 && event.button !== 2) return;
          event.preventDefault?.();
          capturePointer(event.currentTarget, event.pointerId);
          props.onSkyDown(event.clientX, event.clientY, event.target, {
            button: event.button,
            shiftKey: event.shiftKey === true,
          });
        },
        onDoubleClick: (event: {
          clientX: number;
          clientY: number;
          target: EventTarget | null;
        }) => {
          props.onSkyDouble(event.clientX, event.clientY, event.target);
        },
        onContextMenu: (event: { preventDefault(): void }) => {
          event.preventDefault();
        },
        onPointerMove: (event: { clientX: number; clientY: number }) => {
          props.onSkyMove(event.clientX, event.clientY);
        },
        onPointerUp: (event: {
          clientX: number;
          clientY: number;
          target: EventTarget | null;
          currentTarget: EventTarget | null;
        }) => {
          props.onSkyUp(
            event.clientX,
            event.clientY,
            event.target,
            pointerOutside(event.currentTarget, event.clientX, event.clientY),
          );
        },
        onPointerCancel: () => {
          props.onSkyCancel();
        },
        onPointerLeave: () => {
          props.onSkyLeave();
        },
        onWheel: (event: {
          preventDefault(): void;
          ctrlKey: boolean;
          deltaX: number;
          deltaY: number;
          deltaMode: number;
          clientX?: number;
          clientY?: number;
        }) => {
          event.preventDefault();
          props.onWheel({
            ctrlKey: event.ctrlKey,
            deltaX: event.deltaX,
            deltaY: event.deltaY,
            deltaMode: event.deltaMode,
            clientX: typeof event.clientX === "number" ? event.clientX : null,
            clientY: typeof event.clientY === "number" ? event.clientY : null,
          });
        },
      },
      h("canvas", { className: "nebula-canvas", "aria-hidden": "true" }),
      // Do not set React `hidden` on these names. projectLabels owns that property;
      // a zoom re-render would hide them again, and reduced motion has no frame loop.
      h(
        "div",
        { className: props.webgl ? "nebula-labels" : "nebula-labels fallback" },
        ...(graph?.sources ?? []).map((source) =>
          h(
            "button",
            {
              key: source.id,
              type: "button",
              className: "cloud-label",
              "data-source": source.id,
              onClick: () => {
                props.onSkySelect({ kind: "source", id: source.id });
              },
            },
            source.id,
          ),
        ),
        ...(graph?.pages ?? []).map((page) =>
          h(
            "button",
            {
              key: pageKey(page),
              type: "button",
              className: pageLit(pageKey(page), props.hovered, props.selection)
                ? "pname lit"
                : "pname",
              "data-key": pageKey(page),
              onClick: () => {
                props.onSkySelect({ kind: "page", key: pageKey(page) });
              },
            },
            page.title,
          ),
        ),
        ...brokenLabels(graph).map((label) =>
          h("span", { key: label, className: "pname broken", "data-ghost": label }, label),
        ),
      ),
    ),
    props.showConnect && props.connectOrigin !== null
      ? h(
          "p",
          { className: "nebula-connect" },
          h("code", null, connectCommand(props.connectOrigin)),
        )
      : null,
    !props.webgl && graph !== null
      ? h("p", { className: "nebula-note" }, "无法显示星图，下面是页名。")
      : null,
    props.loading ? h("p", { className: "nebula-note" }, "正在读取…") : null,
    props.error !== null ? h("p", { className: "nebula-note", role: "alert" }, props.error) : null,
    findField(props),
    props.webgl ? skyHelp() : null,
    props.webgl
      ? h(
          "label",
          { className: "nebula-zoom" },
          h("span", { className: "zoom-far", "aria-hidden": "true" }),
          h("input", {
            type: "range",
            min: "0",
            max: "100",
            step: "1",
            value: String(Math.round(props.zoom * 100)),
            "aria-label": "缩放，向右拉近",
            onChange: (event: { currentTarget: EventTarget | null }) => {
              props.onZoom(Number(readInputValue(event.currentTarget)) / 100);
            },
          }),
          h("span", { className: "zoom-near", "aria-hidden": "true" }),
        )
      : null,
    dock(props),
    visibilityDialog(props),
  );
}

function dock(props: {
  graph: AdminGraph | null;
  selection: NebulaSelection;
  armed: string | null;
  pending: boolean;
  onArm: (id: string | null) => void;
  onDelete: (id: string) => void;
  onVisibility: (source: string, slug: string, visibility: "public" | "private") => void;
  onSelect: (selection: NebulaSelection) => void;
  pageMarkdown: string | null;
  pageLoading: boolean;
  originals: PageOriginals;
  selectedFileId: string | null;
  onSelectFile: (id: string) => void;
  originalOpen: boolean;
  onOriginalOpen: (open: boolean) => void;
}): ReactNode {
  const selection = props.selection;
  if (props.graph === null || selection === null) return null;
  if (selection.kind === "source") {
    const source = props.graph.sources.find((item) => item.id === selection.id);
    if (source === undefined) return null;
    const pages = props.graph.pages.filter((page) => page.source === source.id);
    return drawer(
      "目录",
      false,
      props,
      null,
      h("h2", null, source.id),
      h("p", { className: "dock-quiet" }, `${String(source.page_count)} 页`),
      h(
        "ul",
        { className: "dock-pages" },
        ...pages.map((page) =>
          h(
            "li",
            { key: pageKey(page) },
            h(
              "button",
              {
                type: "button",
                onClick: () => {
                  props.onSelect({ kind: "page", key: pageKey(page) });
                },
              },
              page.title,
            ),
          ),
        ),
      ),
      confirmButton(`source:${source.id}`, "删除目录", props),
    );
  }
  const page = props.graph.pages.find((item) => pageKey(item) === selection.key);
  if (page === undefined) return null;
  const outgoing = props.graph.links.filter((link) => linkKey(link.from) === pageKey(page));
  const incoming = props.graph.links.filter((link) => linkKey(link.to) === pageKey(page));
  return pageDialog(page, props, outgoing, incoming);
}

function pageDialog(
  page: GraphPage,
  props: {
    onSelect: (selection: NebulaSelection) => void;
    graph: AdminGraph | null;
    armed: string | null;
    onArm: (id: string | null) => void;
    pending: boolean;
    onDelete: (id: string) => void;
    onVisibility: (source: string, slug: string, visibility: "public" | "private") => void;
    pageMarkdown: string | null;
    pageLoading: boolean;
    originals: PageOriginals;
    selectedFileId: string | null;
    onSelectFile: (id: string) => void;
    originalOpen: boolean;
    onOriginalOpen: (open: boolean) => void;
  },
  outgoing: AdminGraph["links"],
  incoming: AdminGraph["links"],
): ReactElement {
  const available = originalsAvailable(page, props.originals);
  const open = props.originalOpen && available;
  const body = [
    h("h2", null, page.title),
    h("p", { className: "mono dock-path" }, pageKey(page)),
    originalsStatus(page, props.originals),
    prose(props),
    linkList(
      "指出",
      outgoing.map((link) => link.to),
      props.onSelect,
    ),
    linkList(
      "指回",
      incoming.map((link) => link.from),
      props.onSelect,
    ),
    confirmButton(`page:${pageKey(page)}`, "删除这一页", props),
  ];
  if (!open) {
    return drawer(
      "页",
      true,
      props,
      available ? previewEntry(props) : null,
      visibilityMark(page, props),
      ...body,
    );
  }
  const modal = !visibilityConfirmOpen(props.armed, props.graph?.pages ?? null);
  return h(
    "div",
    {
      className: "nebula-modal",
      onClick: (event: { target: EventTarget | null; currentTarget: EventTarget | null }) => {
        if (event.target === event.currentTarget) props.onSelect(null);
      },
    },
    h(
      "section",
      {
        className: "nebula-dock nebula-read nebula-frame",
        role: "dialog",
        tabIndex: -1,
        "aria-label": "页",
        ...(modal ? { "aria-modal": "true" } : {}),
      },
      h(
        "div",
        { className: "dock-bar frame-bar" },
        visibilityMark(page, props),
        closeButton(props),
      ),
      h(
        "div",
        { className: "nebula-windows" },
        h(
          "section",
          { className: "nebula-page", "aria-label": "正文" },
          h("div", { className: "dock-scroll" }, ...body),
        ),
        originalWindow(props),
      ),
    ),
  );
}

function drawer(
  label: string,
  reading: boolean,
  props: {
    onSelect: (selection: NebulaSelection) => void;
    graph: AdminGraph | null;
    armed: string | null;
  },
  bar: ReactNode,
  ...children: ReactNode[]
): ReactElement {
  const modal = !visibilityConfirmOpen(props.armed, props.graph?.pages ?? null);
  const className = reading ? "nebula-dock nebula-read" : "nebula-dock";
  return h(
    "div",
    {
      className: "nebula-modal",
      onClick: (event: { target: EventTarget | null; currentTarget: EventTarget | null }) => {
        if (event.target === event.currentTarget) props.onSelect(null);
      },
    },
    h(
      "section",
      {
        className,
        role: "dialog",
        tabIndex: -1,
        "aria-label": label,
        ...(modal ? { "aria-modal": "true" } : {}),
      },
      h("div", { className: "dock-bar" }, bar, closeButton(props)),
      h("div", { className: "dock-scroll" }, ...children),
    ),
  );
}

function closeButton(props: { onSelect: (selection: NebulaSelection) => void }): ReactElement {
  return h(
    "button",
    {
      className: "dock-close",
      type: "button",
      "aria-label": "关闭",
      onClick: () => {
        props.onSelect(null);
      },
    },
    "×",
  );
}

function originalsAvailable(page: GraphPage, originals: PageOriginals): boolean {
  if (originals.status === "loading" || originals.status === "error") return page.file_count > 0;
  return originals.files.length > 0;
}

function originalsStatus(page: GraphPage, originals: PageOriginals): ReactNode {
  if (!originalsAvailable(page, originals)) return null;
  if (originals.status === "loading") return h("p", { className: "dock-quiet" }, "正在读取原件");
  if (originals.status === "error") return h("p", { className: "dock-quiet" }, "原件没读到");
  return null;
}

function iconButton(label: string, name: IconName, onClick: () => void): ReactElement {
  return h(
    "button",
    {
      className: "icon-btn",
      type: "button",
      "aria-label": label,
      onClick,
    },
    Icon({ name, size: 16 }),
  );
}

function previewEntry(props: { onOriginalOpen: (open: boolean) => void }): ReactElement {
  return iconButton("预览原件", "file", () => {
    props.onOriginalOpen(true);
  });
}

function originalWindow(props: {
  originals: PageOriginals;
  selectedFileId: string | null;
  onSelectFile: (id: string) => void;
  onOriginalOpen: (open: boolean) => void;
}): ReactElement {
  const files = props.originals.files;
  const chosen = files.find((file) => file.id === props.selectedFileId) ?? files[0];
  const path = chosen === undefined ? null : originalMediaPath(chosen.id);
  return h(
    "section",
    { className: "nebula-original", role: "region", "aria-label": "原件" },
    h(
      "div",
      { className: "original-tools" },
      h("span", { className: "original-mark" }, Icon({ name: "file", size: 15 })),
      chosen === undefined ? null : h("span", { className: "dock-quiet" }, fileLabel(chosen)),
      h(
        "span",
        { className: "original-actions" },
        path === null
          ? null
          : h(
              "a",
              {
                className: "icon-btn",
                href: path,
                target: "_blank",
                rel: "noopener",
                "aria-label": "在新标签打开",
              },
              Icon({ name: "external", size: 16 }),
            ),
        iconButton("收起", "collapse", () => {
          props.onOriginalOpen(false);
        }),
      ),
    ),
    h("div", { className: "dock-scroll" }, originalsPane(props)),
  );
}

function originalsPane(props: {
  originals: PageOriginals;
  selectedFileId: string | null;
  onSelectFile: (id: string) => void;
}): ReactNode {
  if (props.originals.status === "loading") {
    return h("p", { className: "dock-quiet" }, "正在读取原件");
  }
  if (props.originals.status === "error") {
    return h("p", { className: "dock-quiet" }, "原件没读到");
  }
  const files = props.originals.files;
  const chosen = files.find((file) => file.id === props.selectedFileId) ?? files[0];
  return h(
    "div",
    { className: "dock-files" },
    files.length < 2
      ? null
      : h(
          "ul",
          { className: "dock-file-list" },
          ...files.map((file) =>
            h(
              "li",
              { key: file.id },
              h(
                "button",
                {
                  type: "button",
                  className: file.id === chosen?.id ? "dock-file on" : "dock-file",
                  "aria-pressed": file.id === chosen?.id,
                  onClick: () => {
                    props.onSelectFile(file.id);
                  },
                },
                fileLabel(file),
              ),
            ),
          ),
        ),
    chosen === undefined ? null : embeddedOriginal(chosen),
  );
}

function fileLabel(file: PageFile): string {
  return `${file.media_type} · ${formatSize(file.byte_size)}`;
}

function formatSize(size: number): string {
  const kb = size / 1024;
  if (kb < 1024) return `${roundSize(kb)} KB`;
  return `${roundSize(kb / 1024)} MB`;
}

function roundSize(value: number): string {
  if (value >= 10) return String(Math.round(value));
  const digits = value >= 1 ? 1 : 2;
  return value.toFixed(digits).replace(/\.0+$/, "");
}

function embeddedOriginal(file: PageFile): ReactNode {
  const path = originalMediaPath(file.id);
  if (path === null) return null;
  const frame = IMAGE_TYPES.has(file.media_type)
    ? h("img", { src: path, alt: file.media_type })
    : file.media_type === "application/pdf"
      ? h("iframe", { title: "原件预览", src: path })
      : null;
  if (frame === null) return null;
  return h("div", { className: "dock-preview" }, frame);
}

function prose(props: {
  pageMarkdown: string | null;
  pageLoading: boolean;
  onSelect: (selection: NebulaSelection) => void;
}): ReactElement {
  if (props.pageLoading) return h("p", { className: "dock-quiet" }, "正在读取正文");
  if (props.pageMarkdown === null) return h("p", { className: "dock-quiet" }, "正文还没读到");
  const blocks = proseBlocks(props.pageMarkdown);
  if (blocks.length === 0) return h("p", { className: "dock-quiet" }, "这一页还没有正文");
  return h(
    "article",
    { className: "nebula-prose" },
    ...blockNodes(blocks, props.onSelect, "prose"),
  );
}

function blockNodes(
  blocks: readonly ProseBlock[],
  onSelect: (selection: NebulaSelection) => void,
  prefix: string,
): ReactNode[] {
  return blocks.map((block, index) => blockNode(block, onSelect, `${prefix}-${String(index)}`));
}

function blockNode(
  block: ProseBlock,
  onSelect: (selection: NebulaSelection) => void,
  key: string,
): ReactNode {
  if (block.kind === "heading") {
    return h(headingTag(block.level), { key }, ...inlineNodes(block.inlines, onSelect, key));
  }
  if (block.kind === "list") {
    return h(
      block.ordered ? "ol" : "ul",
      { key },
      ...block.items.map((item, itemIndex) =>
        h(
          "li",
          { key: `${key}-${String(itemIndex)}` },
          ...inlineNodes(item.inlines, onSelect, `${key}-${String(itemIndex)}`),
          ...blockNodes(item.nested, onSelect, `${key}-${String(itemIndex)}-nested`),
        ),
      ),
    );
  }
  if (block.kind === "code") return h("pre", { key }, h("code", null, block.text));
  if (block.kind === "quote") {
    return h("blockquote", { key }, ...blockNodes(block.blocks, onSelect, key));
  }
  if (block.kind === "table") return tableNode(block, onSelect, key);
  if (block.kind === "rule") return h("hr", { key });
  return h("p", { key }, ...inlineNodes(block.inlines, onSelect, key));
}

function headingTag(level: 1 | 2 | 3 | 4): "h3" | "h4" | "h5" {
  if (level === 1) return "h3";
  if (level === 2) return "h4";
  return "h5";
}

function tableNode(
  block: Extract<ProseBlock, { kind: "table" }>,
  onSelect: (selection: NebulaSelection) => void,
  key: string,
): ReactElement {
  return h(
    "div",
    { key, className: "prose-table-wrap" },
    h(
      "table",
      null,
      h(
        "thead",
        null,
        h(
          "tr",
          null,
          ...block.headers.map((cell, index) =>
            h(
              "th",
              { key: `${key}-h-${String(index)}`, style: alignStyle(block.aligns[index]) },
              ...inlineNodes(cell, onSelect, `${key}-h-${String(index)}`),
            ),
          ),
        ),
      ),
      h(
        "tbody",
        null,
        ...block.rows.map((row, rowIndex) =>
          h(
            "tr",
            { key: `${key}-r-${String(rowIndex)}` },
            ...row.map((cell, cellIndex) =>
              h(
                "td",
                {
                  key: `${key}-r-${String(rowIndex)}-${String(cellIndex)}`,
                  style: alignStyle(block.aligns[cellIndex]),
                },
                ...inlineNodes(cell, onSelect, `${key}-r-${String(rowIndex)}-${String(cellIndex)}`),
              ),
            ),
          ),
        ),
      ),
    ),
  );
}

function alignStyle(align: ProseAlign | undefined): { textAlign: ProseAlign } | null {
  if (align === undefined || align === "left") return null;
  return { textAlign: align };
}

function inlineNodes(
  parts: readonly ProseInline[],
  onSelect: (selection: NebulaSelection) => void,
  prefix: string,
): ReactNode[] {
  return parts.map((part, index) => {
    const key = `${prefix}-${String(index)}`;
    if (part.kind === "strong") return h("strong", { key }, part.text);
    if (part.kind === "em") return h("em", { key }, part.text);
    if (part.kind === "del") return h("del", { key }, part.text);
    if (part.kind === "code") return h("code", { key }, part.text);
    if (part.kind === "url") {
      return h(
        "a",
        { key, href: part.href, target: "_blank", rel: "noopener noreferrer" },
        part.label,
      );
    }
    if (part.kind === "link") {
      return h(
        "button",
        {
          key,
          type: "button",
          className: "prose-link",
          onClick: () => {
            onSelect({ kind: "page", key: part.key });
          },
        },
        part.label,
      );
    }
    if (part.kind === "image") return h("img", { key, src: part.src, alt: part.alt });
    return part.text;
  });
}

function linkList(
  title: string,
  ends: readonly { readonly source: string; readonly slug: string }[],
  onSelect: (selection: NebulaSelection) => void,
): ReactElement | null {
  if (ends.length === 0) return null;
  return h(
    "div",
    { className: "dock-links" },
    h("p", { className: "dock-quiet" }, title),
    h(
      "ul",
      null,
      ...ends.map((end) =>
        h(
          "li",
          { key: linkKey(end) },
          h(
            "button",
            {
              type: "button",
              onClick: () => {
                onSelect({ kind: "page", key: linkKey(end) });
              },
            },
            linkKey(end),
          ),
        ),
      ),
    ),
  );
}

function visibilityMark(
  page: GraphPage,
  props: {
    pending: boolean;
    onArm: (id: string | null) => void;
  },
): ReactElement {
  return h(
    "div",
    { className: "dock-kicker" },
    page.visibility === "public" ? "公开" : "私有",
    h(
      "button",
      {
        className: "dock-vis-edit",
        type: "button",
        "aria-label": "修改可见性",
        disabled: props.pending,
        onClick: () => {
          props.onArm(`visibility:${pageKey(page)}`);
        },
      },
      createElement(Icon, { name: "pencil", size: 13 }),
    ),
  );
}

function visibilityDialog(props: {
  graph: AdminGraph | null;
  armed: string | null;
  pending: boolean;
  onArm: (id: string | null) => void;
  onVisibility: (source: string, slug: string, visibility: "public" | "private") => void;
}): ReactElement | null {
  if (props.graph === null || props.armed === null || !props.armed.startsWith("visibility:")) {
    return null;
  }
  const key = props.armed.slice("visibility:".length);
  const page = props.graph.pages.find((item) => pageKey(item) === key);
  if (page === undefined) return null;
  const next = page.visibility === "public" ? "private" : "public";
  const title = next === "private" ? "改为私有" : "改为公开";
  const note =
    next === "public"
      ? "这一页和挂接的原件会立刻匿名可读。已打进站点包的副本收不回，不必重新上线。"
      : "下一次公开读取不再返回这一页和这些原件。站点包里已有的副本还在。";
  return h(
    "div",
    { className: "vis-modal", role: "presentation" },
    h(
      "div",
      {
        className: "vis-card",
        role: "dialog",
        tabIndex: -1,
        "aria-modal": "true",
        "aria-label": title,
      },
      h("h2", null, title),
      h("p", null, note),
      h(
        "div",
        { className: "vis-actions" },
        h(
          "button",
          {
            className: "btn btn-sm btn-ghost",
            type: "button",
            disabled: props.pending,
            onClick: () => {
              props.onArm(null);
            },
          },
          "取消",
        ),
        h(
          "button",
          {
            className: "btn btn-sm btn-orbit",
            type: "button",
            disabled: props.pending,
            onClick: () => {
              props.onVisibility(page.source, page.slug, next);
            },
          },
          "确认",
        ),
      ),
    ),
  );
}

function confirmButton(
  id: string,
  label: string,
  props: {
    armed: string | null;
    pending: boolean;
    onArm: (id: string | null) => void;
    onDelete: (id: string) => void;
  },
): ReactElement {
  if (props.armed !== id) {
    return h(
      "button",
      {
        className: "btn btn-sm btn-danger",
        type: "button",
        disabled: props.pending,
        onClick: () => {
          props.onArm(id);
        },
      },
      label,
    );
  }
  return h(
    "button",
    {
      className: "btn btn-sm btn-danger",
      type: "button",
      disabled: props.pending,
      onClick: () => {
        props.onDelete(id);
      },
    },
    "确认删除",
  );
}

function brokenLabels(graph: AdminGraph | null): string[] {
  if (graph === null) return [];
  const live = new Set(graph.pages.map((page) => pageKey(page)));
  const labels = new Set<string>();
  for (const link of graph.links) {
    if (!link.broken) continue;
    const label = linkKey(link.to);
    if (!live.has(label)) labels.add(label);
  }
  return [...labels];
}

const SKY_HELP: readonly (readonly [string, string])[] = [
  ["拖动", "转动星图"],
  ["双指滑动", "同样转动"],
  ["Shift 或右键拖动", "平移"],
  ["Control 滚动，或捏合", "对着指针缩放"],
  ["滑条拉到最远", "只把注视点拉回中心"],
  ["点开目录或页", "飞过去，并打开侧栏"],
  ["指到星上", "显示收起的标题"],
  ["空白处双击", "回到全图"],
];

const DOUBLE_CLICK_IGNORE =
  ".nebula-labels, input, .nebula-modal, .nebula-dock, .nebula-zoom, .nebula-help, .nebula-mark, .nebula-menu, .nebula-skill, .nebula-find";

type FindBox = { getBoundingClientRect(): { top: number; bottom: number } };
type FindList = FindBox & { scrollTop: number; querySelector(selector: string): FindBox | null };
type FindField = { querySelector(selector: string): FindList | null };

function findField(props: {
  readonly graph: AdminGraph | null;
  readonly error: string | null;
  readonly selection: NebulaSelection;
  readonly findQuery: string;
  readonly findOpen: boolean;
  readonly findActive: number;
  readonly onFindQuery: (value: string) => void;
  readonly onFindOpen: (open: boolean) => void;
  readonly onFindActive: (index: number) => void;
  readonly onFindChoose: (hit: FindHit) => void;
  readonly onFindEscape: () => void;
}): ReactElement {
  const disabled = props.graph === null || props.error !== null;
  const hits = props.graph === null ? [] : findInGraph(props.graph, props.findQuery);
  const show = props.findOpen && props.findQuery.trim() !== "";
  const active = hits.length === 0 ? 0 : Math.min(props.findActive, hits.length - 1);
  const truncated = props.graph?.truncated === true;
  return h(
    "div",
    { className: "nebula-find", inert: props.selection !== null },
    h("input", {
      type: "search",
      value: props.findQuery,
      disabled,
      placeholder: "查找页或目录",
      "aria-label": "查找页或目录",
      "aria-describedby": truncated ? "nebula-find-scope" : undefined,
      role: "combobox",
      "aria-expanded": show,
      "aria-controls": "nebula-find-list",
      "aria-activedescendant": show && hits[active] !== undefined ? findHitId(active) : undefined,
      onChange: (event: { currentTarget: EventTarget | null }) => {
        props.onFindQuery(readInputValue(event.currentTarget));
        props.onFindOpen(true);
        props.onFindActive(0);
      },
      onFocus: () => {
        props.onFindOpen(true);
      },
      onKeyDown: (event: {
        key: string;
        nativeEvent: { isComposing: boolean; keyCode: number };
        currentTarget: { parentElement: FindField | null };
        preventDefault: () => void;
      }) => {
        // Safari 确认候选时可能已结束组字，但仍以 229 标记输入法按键。
        if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
        if (event.key === "Escape") {
          event.preventDefault();
          props.onFindEscape();
          return;
        }
        if (!show) return;
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          if (hits.length === 0) return;
          event.preventDefault();
          const step = event.key === "ArrowDown" ? 1 : -1;
          const next = (active + step + hits.length) % hits.length;
          props.onFindActive(next);
          scrollFindResult(event.currentTarget.parentElement, next);
        } else if (event.key === "Enter") {
          const hit = hits[active];
          if (hit === undefined) return;
          event.preventDefault();
          props.onFindChoose(hit);
        }
      },
    }),
    truncated
      ? h(
          "p",
          { id: "nebula-find-scope", className: "nebula-find-scope" },
          "星图没画全。查找只覆盖已经画出的页和目录。",
        )
      : null,
    show
      ? h(
          "ul",
          { id: "nebula-find-list", role: "listbox" },
          hits.length === 0
            ? h("li", { className: "find-empty" }, "没有匹配的页")
            : hits.map((hit, index) =>
                h(
                  "li",
                  { key: findHitKey(hit), role: "presentation" },
                  h(
                    "button",
                    {
                      type: "button",
                      id: findHitId(index),
                      role: "option",
                      tabIndex: -1,
                      "aria-selected": index === active,
                      className: index === active ? "active" : undefined,
                      onMouseEnter: () => {
                        props.onFindActive(index);
                      },
                      onClick: () => {
                        props.onFindChoose(hit);
                      },
                    },
                    hit.kind === "page"
                      ? [
                          h("span", { key: "title" }, hit.title),
                          h("span", { key: "path", className: "mono" }, hit.key),
                        ]
                      : h("span", null, hit.id),
                  ),
                ),
              ),
        )
      : null,
  );
}

function scrollFindResult(field: FindField | null, index: number): void {
  const list = field?.querySelector("#nebula-find-list");
  const row = list?.querySelector(`#${findHitId(index)}`);
  if (!list || !row) return;
  const viewport = list.getBoundingClientRect();
  const bounds = row.getBoundingClientRect();
  list.scrollTop +=
    Math.min(0, bounds.top - viewport.top) + Math.max(0, bounds.bottom - viewport.bottom);
}

function findHitKey(hit: FindHit): string {
  return hit.kind === "page" ? `page:${hit.key}` : `source:${hit.id}`;
}

function findHitId(index: number): string {
  return `nebula-find-${String(index)}`;
}

/** A title sits under its star, so a label miss must not be treated as empty sky. */
export function homeOnEmptyDoubleClick(input: {
  target: EventTarget | null;
  picked: unknown;
  home: () => void;
}): void {
  if (input.picked !== null && input.picked !== undefined) return;
  if (!pointsAtEmptySky(input.target)) return;
  input.home();
}

function pointsAtEmptySky(target: EventTarget | null): boolean {
  const node = skyElement(target);
  if (node === null) return true;
  return node.closest(DOUBLE_CLICK_IGNORE) === null;
}

function skyElement(target: EventTarget | null): { closest(selector: string): unknown } | null {
  const direct = closestHost(target);
  if (direct !== null) return direct;
  if (target === null || typeof target !== "object" || !("parentElement" in target)) return null;
  return closestHost((target as { parentElement?: EventTarget | null }).parentElement ?? null);
}

function closestHost(target: EventTarget | null): { closest(selector: string): unknown } | null {
  if (target === null || typeof target !== "object" || !("closest" in target)) return null;
  const closest = target.closest;
  if (typeof closest !== "function") return null;
  return target as { closest(selector: string): unknown };
}

function skyHelp(): ReactElement {
  return h(
    "details",
    { className: "nebula-help" },
    h("summary", null, "手势"),
    h(
      "dl",
      null,
      ...SKY_HELP.flatMap(([gesture, effect]) => [
        h("dt", { key: `${gesture}-name` }, gesture),
        h("dd", { key: `${gesture}-effect` }, effect),
      ]),
    ),
  );
}

function pageLit(key: string, hovered: string | null, selection: NebulaSelection): boolean {
  return key === hovered || (selection?.kind === "page" && selection.key === key);
}

function pageKey(page: Pick<GraphPage, "source" | "slug">): string {
  return `${page.source}/${page.slug}`;
}

function linkKey(end: { readonly source: string; readonly slug: string }): string {
  return `${end.source}/${end.slug}`;
}
