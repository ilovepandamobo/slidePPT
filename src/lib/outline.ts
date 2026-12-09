import type { OutlinePage, PageType } from "@/types";
import { parseStructuredPageBody } from "@/lib/slide-content";

function detectPageType(title: string, sectionHint?: string): PageType {
  const text = `${title} ${sectionHint || ""}`.toLowerCase();
  if (/封面|cover/.test(text)) return "cover";
  if (/目录|toc|agenda|contents/.test(text)) return "toc";
  if (/章节|section|part\s*\d/.test(text)) return "section";
  if (/数据|图表|chart|metrics|统计/.test(text)) return "data";
  if (/结语|结尾|谢谢|感谢聆听|thank|contact|联系我们|q&a|qa|合作/.test(text))
    return "ending";
  if (/配图|图片|image\s*only/.test(text)) return "image";
  return "content";
}

function normalizeBullets(text: string): string {
  return text
    .split("\n")
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return "";
      const bulletMatch = trimmed.match(/^[●•○◦\-\*]\s*(.+)/);
      if (bulletMatch) return `• ${bulletMatch[1].trim()}`;
      const numMatch = trimmed.match(/^(\d+)[.、．)\]]\s*(.+)/);
      if (numMatch) return `• ${numMatch[2].trim()}`;
      return trimmed;
    })
    .filter(Boolean)
    .join("\n");
}

/** 第1页 / 第一页 / 第十七页 等页码（阿拉伯数字或中文数字，冒号可选） */
const PAGE_NUM = String.raw`(?:\d+|[一二三四五六七八九十百零〇两]+)`;
const PAGE_MARKER_RE = new RegExp(`第\\s*${PAGE_NUM}\\s*页`, "i");
const PAGE_HEADER_LINE_RE = new RegExp(
  `^第\\s*${PAGE_NUM}\\s*页\\s*[:：｜|\\-—]?\\s*(.*)$`,
  "i"
);
const PAGE_HEADER_RE = new RegExp(
  `^第\\s*${PAGE_NUM}\\s*页\\s*[:：｜|\\-—]?\\s*(.+?)(?:\\r?\\n|$)`,
  "i"
);
const ENGLISH_PAGE_HEADER_RE =
  /^(?:Page|Slide|PPT|幻灯片)\s*(\d+)\s*[:：\-—]?\s*(.*)$/i;
const BRACKET_PAGE_HEADER_RE = new RegExp(
  `^[【\\[]\\s*第\\s*${PAGE_NUM}\\s*页\\s*[】\\]]\\s*(.*)$`,
  "i"
);
/** `### 01　封面｜标题`、`### 31　试点`（仅三级标题；勿把 `## 11 月` 当成页码） */
const NUMERIC_SLIDE_DIGIT_RE =
  /^(?:0?[1-9]|[1-9]\d)(?:[｜|：:\u3000]|\s+)(.+)$/;
/** 备选 `### A　拉美市场` */
const NUMERIC_SLIDE_APPENDIX_RE =
  /^(?:备选\s*)?([A-Da-d])(?:[｜|：:\u3000]|\s+)(.+)$/;

function numericSlideTitleFromBody(body: string): string | null {
  const digitM = body.match(NUMERIC_SLIDE_DIGIT_RE);
  if (digitM?.[1]?.trim()) return digitM[1].trim();
  const appM = body.match(NUMERIC_SLIDE_APPENDIX_RE);
  if (appM?.[2]?.trim()) return appM[2].trim();
  return null;
}

function isNumericSlideMarkdownHeader(line: string): boolean {
  const t = line.trim();
  /** 与 `### 01　封面` 一致；`## 01 章` / `## 11 月…` 不算分页 */
  if (!/^###\s+/.test(t)) return false;
  const body = normalizeOutlineLine(t);
  return numericSlideTitleFromBody(body) !== null;
}

function hasNumericSlideMarkers(raw: string): boolean {
  let count = 0;
  for (const line of raw.split("\n")) {
    if (isNumericSlideMarkdownHeader(line)) {
      count++;
      if (count >= 2) return true;
    }
  }
  return false;
}

function countNumericSlideMarkers(raw: string): number {
  let count = 0;
  for (const line of raw.split("\n")) {
    if (isNumericSlideMarkdownHeader(line)) count++;
  }
  return count;
}

/** 统一全角数字/标点、换行，减少「格式细微不同」导致的漏识别 */
export function normalizeOutlineInput(raw: string): string {
  return raw
    .replace(/\r\n/g, "\n")
    .replace(/\u00A0/g, " ")
    .replace(/[\uFF10-\uFF19]/g, (c) =>
      String.fromCharCode(c.charCodeAt(0) - 0xff10 + 0x30)
    )
    .replace(/[\uFF01-\uFF5E]/g, (c) =>
      String.fromCharCode(c.charCodeAt(0) - 0xfee0)
    )
    .trim();
}

function hasEnglishPageMarkers(raw: string): boolean {
  for (const line of raw.split("\n")) {
    const trimmed = line.replace(/^#+\s*/, "").trim();
    if (ENGLISH_PAGE_HEADER_RE.test(trimmed)) return true;
  }
  return false;
}

function hasBracketPageMarkers(raw: string): boolean {
  return new RegExp(`(?:^|\\n)\\s*[【\\[]\\s*第\\s*${PAGE_NUM}\\s*页`, "im").test(
    raw
  );
}

/** 去掉 Markdown # 前缀，便于识别 ## 第 1 页｜标题 */
function normalizeOutlineLine(line: string): string {
  return line.replace(/^#+\s*/, "").trim();
}

function isPageHeaderLine(line: string): boolean {
  const trimmed = normalizeOutlineLine(line);
  if (!trimmed) return false;
  if (PAGE_HEADER_LINE_RE.test(trimmed)) return true;
  if (BRACKET_PAGE_HEADER_RE.test(trimmed)) return true;
  if (ENGLISH_PAGE_HEADER_RE.test(trimmed)) return true;
  if (isNumericSlideMarkdownHeader(line)) return true;
  return false;
}

function extractPageTitleFromHeader(headerLine: string): string {
  const line = normalizeOutlineLine(headerLine);
  const numericTitle = numericSlideTitleFromBody(line);
  if (numericTitle) return numericTitle;
  for (const re of [
    BRACKET_PAGE_HEADER_RE,
    PAGE_HEADER_LINE_RE,
    ENGLISH_PAGE_HEADER_RE,
  ]) {
    const m = line.match(re);
    if (m) {
      const title = (m[m.length - 1] || "").trim();
      if (title) return title;
    }
  }
  const glued = line.match(new RegExp(`^第\\s*${PAGE_NUM}\\s*页(.+)$`, "i"));
  if (glued?.[1]?.trim()) return glued[1].trim();
  return "未命名页面";
}

function processPageBody(body: string): {
  content: string;
  notes?: string;
  titleFromBody?: string;
} {
  body = body
    .replace(/^核心(?:内容|表达)\s*[:：]?\s*/i, "")
    .replace(/^内容(?:建议)?\s*[:：]?\s*/im, "")
    .trim();

  const structured = parseStructuredPageBody(body);
  const content = normalizeBullets(structured.content);
  let notes = structured.notes;

  if (notes && !/^排版设计|^配图指引|^画面/m.test(notes)) {
    notes = `配图指引：\n${normalizeBullets(notes.replace(/^画面\s*[:：]\s*/i, ""))}`;
  }

  return {
    content,
    notes: notes || undefined,
    titleFromBody: structured.titleFromBody,
  };
}

function parsePageBlock(block: string): OutlinePage {
  const lines = block.split("\n");
  const headerLine = lines[0]?.trim() || "";
  const sectionLabel = extractPageTitleFromHeader(headerLine);
  const body = processPageBody(lines.slice(1).join("\n").trim());
  const pageTitle = body.titleFromBody || sectionLabel;
  return {
    pageType: detectPageType(sectionLabel || pageTitle),
    title: pageTitle,
    content: body.content,
    notes: body.notes,
  };
}

function hasAnyExplicitSlideMarkers(text: string): boolean {
  return (
    PAGE_MARKER_RE.test(text) ||
    hasEnglishPageMarkers(text) ||
    hasBracketPageMarkers(text) ||
    hasNumericSlideMarkers(text)
  );
}

/** 按行首页标记切出原文块（供分块 AI 与解析复用） */
function collectExplicitPageBlocks(text: string): string[] {
  const lines = text.split("\n");
  const blocks: string[] = [];
  let current: string[] = [];
  let seenPage = false;

  const flush = () => {
    const joined = current.join("\n").trim();
    if (joined) blocks.push(joined);
    current = [];
  };

  for (const line of lines) {
    if (isPageHeaderLine(line)) {
      if (seenPage) flush();
      else seenPage = true;
      current.push(normalizeOutlineLine(line));
    } else if (seenPage) {
      if (/^---+$/.test(line.trim())) continue;
      current.push(line);
    }
  }
  flush();
  return blocks;
}

/** 显式页标记下的每页原文（### 01 / 第N页 / Slide NN），用于长稿分块 LLM */
export function splitOutlineRawIntoPageBlocks(raw: string): string[] | null {
  const text = normalizeOutlineInput(raw);
  if (!hasAnyExplicitSlideMarkers(text)) return null;
  const blocks = collectExplicitPageBlocks(text);
  return blocks.length > 0 ? blocks : null;
}

/**
 * 解析「第N页：标题」/「第 1 页：封面」/「第1页封面」/「Page 1:」/「【第1页】」等
 * 仅在行首识别页标记，避免正文里的「参见第2页」误拆
 */
function parseChinesePageFormat(raw: string): OutlinePage[] | null {
  const text = normalizeOutlineInput(raw);
  if (!hasAnyExplicitSlideMarkers(text)) return null;

  const blocks = collectExplicitPageBlocks(text);
  if (blocks.length === 0) return null;
  return blocks.map(parsePageBlock);
}

/** Markdown / 混合格式（# 标题、--- 分隔，不误伤正文编号列表） */
function parseMarkdownFormat(raw: string): OutlinePage[] {
  const lines = raw.split("\n");
  const pages: OutlinePage[] = [];
  let current: OutlinePage | null = null;
  let inNotes = false;

  const flush = () => {
    if (current) {
      const structured = parseStructuredPageBody(current.content.trim());
      current.content = normalizeBullets(structured.content);
      if (structured.notes) {
        current.notes = current.notes
          ? `${current.notes.trim()}\n${structured.notes}`
          : structured.notes;
      }
      if (current.notes) current.notes = current.notes.trim();
      pages.push(current);
      current = null;
    }
    inNotes = false;
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (/^---+$/.test(line)) {
      flush();
      continue;
    }

    if (isPageHeaderLine(line)) {
      flush();
      const title = extractPageTitleFromHeader(line);
      current = {
        pageType: detectPageType(title),
        title: title || `第 ${pages.length + 1} 页`,
        content: "",
      };
      continue;
    }

    if (/^#{1,3}\s+/.test(line)) {
      flush();
      const title = line.replace(/^#+\s*/, "").trim();
      current = {
        pageType: detectPageType(title),
        title,
        content: "",
      };
      continue;
    }

    if (/^配图指引\s*[:：]?/.test(line)) {
      inNotes = true;
      if (current) {
        current.notes = (current.notes || "") + line + "\n";
      }
      continue;
    }

    if (/^核心内容\s*[:：]?$/.test(line)) {
      inNotes = false;
      continue;
    }

    if (!current) {
      current = {
        pageType: detectPageType(line),
        title: inferShortTitle(line),
        content: line,
      };
      continue;
    }

    const isBullet =
      /^[●•○◦\-\*]\s/.test(line) || /^\d+[\.\)、．]\s/.test(line);

    if (inNotes) {
      current.notes = (current.notes || "") + line + "\n";
    } else if (isBullet) {
      const bullet = line
        .replace(/^[●•○◦\-\*]\s*/, "")
        .replace(/^\d+[\.\)、．]\s*/, "")
        .trim();
      current.content += (current.content ? "\n" : "") + `• ${bullet}`;
    } else if (line.startsWith(">")) {
      current.notes = (current.notes || "") + line.replace(/^>\s*/, "") + "\n";
    } else {
      current.content += (current.content ? "\n" : "") + line;
    }
  }

  flush();
  return pages;
}

/** 用户用「第1页：」/「第一页」/「Page 1:」等标记时，页数与边界以大纲为准 */
/** 多页设计稿（按 排版指令 分页），用于 UI 关闭 autoSplit */
export function hasLayoutDirectiveBrief(raw: string): boolean {
  return countLayoutDirectiveMarkers(raw) >= 2;
}

export function hasExplicitPageMarkers(raw: string): boolean {
  const text = normalizeOutlineInput(raw);
  return (
    PAGE_MARKER_RE.test(text) ||
    hasEnglishPageMarkers(text) ||
    hasBracketPageMarkers(text) ||
    hasNumericSlideMarkers(text)
  );
}

/** 统计行首页标记数量（用于置信度与 LLM 兜底判断） */
export function countExplicitPageMarkers(raw: string): number {
  const text = normalizeOutlineInput(raw);
  let count = 0;
  for (const line of text.split("\n")) {
    const trimmed = line.replace(/^#+\s*/, "").trim();
    if (!trimmed) continue;
    if (isNumericSlideMarkdownHeader(line)) count++;
    else if (PAGE_HEADER_LINE_RE.test(trimmed)) count++;
    else if (BRACKET_PAGE_HEADER_RE.test(trimmed)) count++;
    else if (ENGLISH_PAGE_HEADER_RE.test(trimmed)) count++;
  }
  return count;
}

function hasMarkdownHeaders(raw: string): boolean {
  return /^#{1,3}\s+/m.test(raw);
}

/** 从正文提取短标题（不把正文截断进 title） */
export function inferShortTitle(text: string): string {
  const line = text.split("\n")[0].trim();
  const colonIdx = line.search(/[：:]/);
  if (colonIdx > 0 && colonIdx <= 72) {
    return line.slice(0, colonIdx).trim();
  }
  if (line.length <= 48) return line;
  return `${line.slice(0, 48)}…`;
}

/** 单页 brief：一、页面文案 + 二、排版设计，或文末标明 1 页 */
function looksLikeSingleSlideBrief(raw: string): boolean {
  const text = normalizeOutlineInput(raw);
  if (/就\s*1\s*页|仅\s*1\s*页|单页\s*ppt|一页\s*ppt|只[做要]\s*1\s*页/i.test(text)) {
    return true;
  }
  const hasCopy = /(?:^|\n)\s*[一二三四五六七八九十]+、\s*页面文案\b/m.test(
    text
  );
  const hasLayout = /(?:^|\n)\s*[一二三四五六七八九十]+、\s*排版设计\b/m.test(
    text
  );
  if (hasCopy && hasLayout) return true;

  if (
    !hasExplicitPageMarkers(text) &&
    /(?:^|\n)\s*标题\s*[:：]/m.test(text) &&
    /(?:^|\n)\s*副标题\s*[:：]/m.test(text) &&
    (/排版设计/m.test(text) || /视觉风格/m.test(text))
  ) {
    const paras = text.split(/\n\s*\n/).filter((p) => p.trim());
    return paras.length >= 4;
  }
  return false;
}

const TRAILING_LAYOUT_HEAD_RE =
  /^\s*(?:排版设计|排版指令|排版|视觉风格|配图指引)(?:\s*[:：]|\s|\u3000|$)/u;

/** 文末单独一块「排版…」→ 归入 notes，不单独成页 */
function splitTrailingLayoutSection(text: string): {
  copy: string;
  layout: string | null;
} {
  const parts = text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  if (parts.length < 2) return { copy: text, layout: null };
  const last = parts[parts.length - 1]!;
  if (!TRAILING_LAYOUT_HEAD_RE.test(last)) return { copy: text, layout: null };
  if (/^排版指令/.test(last.trim())) return { copy: text, layout: null };
  return {
    copy: parts.slice(0, -1).join("\n\n").trim(),
    layout: last,
  };
}

function buildSinglePlainPage(copy: string, layout: string | null): OutlinePage {
  const title = inferShortTitle(copy);
  const layoutBody = layout
    ? layout.replace(
        /^\s*(?:排版设计|排版|视觉风格|配图指引)\s*[:：]?\s*/iu,
        ""
      )
    : "";
  return {
    pageType: detectPageType(title),
    title,
    content: normalizeBullets(copy),
    notes: layoutBody
      ? `排版设计：\n${normalizeBullets(layoutBody)}`
      : undefined,
  };
}

function parsePlainTextSlides(text: string): OutlinePage[] {
  const multi = parseLayoutDirectiveSlides(text);
  if (multi && multi.length >= 2) return multi;

  const { copy, layout } = splitTrailingLayoutSection(text);
  if (layout) {
    return [buildSinglePlainPage(copy, layout)];
  }

  if (looksLikeSingleSlideBrief(text)) {
    return [parseSingleSlideBrief(text)];
  }

  return [buildSinglePlainPage(text, null)];
}

/** 仅顶层一个 # 文档名，不含 ## / ### 页标题 */
function isDocumentTitleOnlyMarkdown(raw: string): boolean {
  const lines = raw.split("\n").map((l) => l.trim()).filter(Boolean);
  const headers = lines.filter((l) => /^#+\s+/.test(l));
  if (headers.length !== 1) return false;
  return /^#\s+\S/.test(headers[0]!) && !/^##/.test(headers[0]!);
}

function stripLeadingDocumentTitle(raw: string): string {
  return raw.replace(/^#\s+[^\n]+\n+/, "").trim();
}

/** 设计 brief：每页以行首「排版指令」结尾（蒙牛类两页稿） */
export function countLayoutDirectiveMarkers(raw: string): number {
  const text = normalizeOutlineInput(raw);
  return (text.match(/^\s*排版指令/img) || []).length;
}

function titleFromLayoutBriefBlock(block: string): string {
  const lines = block
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  for (let i = 0; i < lines.length - 1; i++) {
    if (lines[i] === "副标题" || lines[i] === "副标题原文") {
      const next = lines[i + 1];
      if (next && next.length <= 80) return next;
    }
  }
  const banner = lines.find((l) => /^右侧通栏标题\s+/.test(l));
  if (banner) {
    return banner.replace(/^右侧通栏标题\s+/, "").trim().slice(0, 64);
  }
  return inferShortTitle(block) || "单页内容";
}

function parseLayoutDirectiveSlides(raw: string): OutlinePage[] | null {
  const text = normalizeOutlineInput(raw);
  if (hasExplicitPageMarkers(text)) return null;

  const matches = [...text.matchAll(/^\s*排版指令[^\n]*/gim)];
  if (matches.length < 2) return null;

  const n = matches.length;
  const copies: string[] = [text.slice(0, matches[0].index!).trim()];
  for (let i = 1; i < n; i++) {
    let seg = text.slice(matches[i - 1].index!, matches[i].index!).trim();
    seg = seg.replace(/^\s*排版指令[^\n]*\n?/i, "").trim();
    copies.push(seg);
  }

  return copies.map((copy, i) => {
    const layoutLine = matches[i][0].replace(/^\s*排版指令\s*/i, "").trim();
    const title = titleFromLayoutBriefBlock(copy);
    return {
      pageType: detectPageType(title),
      title,
      content: normalizeBullets(copy),
      notes: layoutLine
        ? `排版设计：\n${normalizeBullets(layoutLine)}`
        : undefined,
    };
  });
}

function stripOnePageHint(text: string): string {
  return text.replace(/\s*以上内容就\s*1\s*页\s*ppt\s*$/i, "").trim();
}

function parseSingleSlideBrief(raw: string): OutlinePage {
  const text = stripOnePageHint(normalizeOutlineInput(raw));
  const layoutSplit = text.split(
    /(?:^|\n)\s*[一二三四五六七八九十]+、\s*排版设计\s*/im
  );
  let copyPart = (layoutSplit[0] ?? text).replace(
    /(?:^|\n)\s*[一二三四五六七八九十]+、\s*页面文案\s*/im,
    "\n"
  );
  copyPart = copyPart.trim();
  const layoutPart = stripOnePageHint(layoutSplit.slice(1).join("\n").trim());

  let slideTitle = "";
  const bodyLines: string[] = [];

  for (const line of copyPart.split("\n")) {
    const t = line.trim();
    if (!t) continue;
    const titleM = t.match(/^标题\s*[:：]\s*(.+)$/i);
    if (titleM) {
      slideTitle = titleM[1].trim();
      continue;
    }
    const subM = t.match(/^副标题\s*[:：]\s*(.+)$/i);
    if (subM) {
      bodyLines.push(`副标题：${subM[1].trim()}`);
      continue;
    }
    if (/^产品介绍\s*$/i.test(t)) continue;
    bodyLines.push(t);
  }

  const content = normalizeBullets(bodyLines.join("\n"));
  const notes = layoutPart
    ? `排版设计：\n${normalizeBullets(layoutPart)}`
    : undefined;

  if (!slideTitle) {
    slideTitle = inferShortTitle(copyPart) || "单页内容";
  }

  return {
    pageType: detectPageType(slideTitle),
    title: slideTitle,
    content,
    notes,
  };
}

/**
 * 用户直接粘贴一段话（无「第N页」、无 # 标题）→ 单页或多段，正文完整保留
 */
function parseFreeformText(raw: string): OutlinePage[] {
  const paragraphs = raw
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (paragraphs.length === 0) return [];

  return paragraphs.map((para, i) => ({
    pageType: detectPageType(para),
    title: inferShortTitle(para) || `第 ${i + 1} 页`,
    content: normalizeBullets(para),
  }));
}

export function parseOutline(raw: string): OutlinePage[] {
  let trimmed = normalizeOutlineInput(raw);
  if (!trimmed) return [];

  if (isDocumentTitleOnlyMarkdown(trimmed)) {
    trimmed = stripLeadingDocumentTitle(trimmed);
  }

  const chinese = parseChinesePageFormat(trimmed);
  if (chinese && chinese.length > 0) return chinese;

  if (!hasExplicitPageMarkers(trimmed)) {
    const multi = parseLayoutDirectiveSlides(trimmed);
    if (multi && multi.length >= 2) return multi;
    if (!hasMarkdownHeaders(trimmed)) {
      return parsePlainTextSlides(trimmed);
    }
  }

  const markdown = parseMarkdownFormat(trimmed);
  if (markdown.length > 0) return markdown;

  return [];
}

/**
 * 仅对无「第N页」标记的 Markdown 大纲做可选拆分。
 * 有明确页标记时由 AI 在单页内排版，不生成「续N」页。
 */
export function suggestPageSplit(
  pages: OutlinePage[],
  options?: { strictPageBoundaries?: boolean }
): OutlinePage[] {
  if (options?.strictPageBoundaries) {
    return pages;
  }

  const result: OutlinePage[] = [];

  for (const page of pages) {
    if (
      page.pageType === "cover" ||
      page.pageType === "toc" ||
      page.pageType === "section"
    ) {
      result.push(page);
      continue;
    }

    const bulletLines = page.content
      .split("\n")
      .filter((l) => l.trim().startsWith("•"));
    if (bulletLines.length > 12) {
      const chunks: string[][] = [];
      for (let i = 0; i < bulletLines.length; i += 6) {
        chunks.push(bulletLines.slice(i, i + 6));
      }
      chunks.forEach((chunk, i) => {
        result.push({
          ...page,
          title: i === 0 ? page.title : `${page.title}（续${i}）`,
          content: chunk.join("\n"),
        });
      });
    } else {
      result.push(page);
    }
  }
  return result;
}

export function estimateDuration(pages: OutlinePage[]): number {
  return Math.max(1, Math.ceil(pages.length * 1.5));
}

/** 从大纲推断演示文稿标题 */
export function inferPresentationTitle(pages: OutlinePage[], raw: string): string {
  const cover = pages.find((p) => p.pageType === "cover");
  if (cover?.content) {
    const mainTitle = cover.content
      .split("\n")
      .find((l) => /主标题|title/i.test(l) || l.includes("："));
    if (mainTitle) {
      const t = mainTitle.replace(/^[•●\-\*]*\s*/, "").replace(/^主标题\s*[:：]\s*/i, "").trim();
      if (t.length > 2 && t.length < 80) return t;
    }
  }
  if (cover?.title && cover.title !== "封面") return cover.title;
  const m = raw.match(/主标题\s*[:：]\s*(.+)/);
  if (m) return m[1].trim().slice(0, 80);
  return "我的演示文稿";
}

export const OUTLINE_EXAMPLES = [
  {
    name: "产品路演（简版）",
    outline: `# 封面：智能 PPT 助手
# 目录
## 痛点：做 PPT 太费时
- 设计难
- 风格不统一
## 解决方案
- AI 一键生成
- 风格锁定
# 结语：联系我们`,
  },
  {
    name: "商业方案（完整）",
    outline: `第1页：封面
核心内容
●主标题：智能演示文稿助手
●副标题：AI 驱动，五分钟做出专业 PPT
配图指引
●科技蓝渐变背景，居中标题

第2页：目录
核心内容
1.产品简介
2.核心痛点
3.解决方案
4.功能亮点
配图指引
●左侧数字目录，右侧简约图标

第3页：核心痛点
核心内容
●设计耗时：从零排版平均需要数小时
●风格混乱：多页之间视觉不统一
●修改困难：改一版就要重做布局
配图指引
●三列卡片布局，每列一个痛点`,
  },
];
