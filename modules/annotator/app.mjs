import {
  ANNOTATOR_FILES,
  buildAnnotationPackage,
  buildReviewMarkdown,
  buildRevisionInstructions,
  hashText,
  nextVersion,
  normalizeAnnotation,
} from "./lib/annotator-core.mjs";

const state = {
  directoryHandle: null,
  projectTitle: "未命名论文项目",
  verificationStatus: "verification_not_started",
  markdown: "",
  articleVersion: "v1",
  targetVersion: "v2",
  annotations: [],
  pendingSelection: null,
  instructions: "",
};

const els = {
  projectName: document.getElementById("projectName"),
  versionLabel: document.getElementById("versionLabel"),
  annotationCount: document.getElementById("annotationCount"),
  verificationStatus: document.getElementById("verificationStatus"),
  chooseProject: document.getElementById("chooseProject"),
  readDraft: document.getElementById("readDraft"),
  importDraft: document.getElementById("importDraft"),
  saveOutputs: document.getElementById("saveOutputs"),
  statusText: document.getElementById("statusText"),
  riskNotice: document.getElementById("riskNotice"),
  paperPreview: document.getElementById("paperPreview"),
  annotateSelection: document.getElementById("annotateSelection"),
  annotationsList: document.getElementById("annotationsList"),
  annotationDialog: document.getElementById("annotationDialog"),
  selectedTextPreview: document.getElementById("selectedTextPreview"),
  annotationComment: document.getElementById("annotationComment"),
  annotationPriority: document.getElementById("annotationPriority"),
  annotationCategory: document.getElementById("annotationCategory"),
  annotationAction: document.getElementById("annotationAction"),
  annotationRole: document.getElementById("annotationRole"),
  replacementHint: document.getElementById("replacementHint"),
  agentInstruction: document.getElementById("agentInstruction"),
  saveAnnotation: document.getElementById("saveAnnotation"),
  cancelAnnotation: document.getElementById("cancelAnnotation"),
  generateInstructions: document.getElementById("generateInstructions"),
  downloadPacket: document.getElementById("downloadPacket"),
  instructionOutput: document.getElementById("instructionOutput"),
};

function setStatus(message) {
  els.statusText.textContent = message;
}

function runTask(task) {
  task().catch((error) => setStatus(error.message || "操作失败。"));
}

function renderStatus() {
  els.projectName.textContent = state.projectTitle;
  els.versionLabel.textContent = state.markdown ? state.articleVersion : "未载入";
  els.annotationCount.textContent = String(state.annotations.length);
  els.verificationStatus.textContent = verificationLabel(state.verificationStatus);
  els.riskNotice.hidden = state.verificationStatus !== "verification_not_started";
}

function verificationLabel(value) {
  const labels = {
    verification_not_started: "尚未验真",
    verification_in_progress: "验真中",
    verification_has_risks: "存在疑点",
    verification_passed_with_notes: "已验真",
  };
  return labels[value] || "尚未验真";
}

async function chooseProjectDirectory() {
  if (typeof window.showDirectoryPicker !== "function") {
    setStatus("当前浏览器不支持目录授权。请使用新版 Chrome / Edge，并通过本地服务或 HTTPS 访问。");
    return;
  }
  state.directoryHandle = await window.showDirectoryPicker({ mode: "readwrite" });
  await ensurePermission();
  await readProjectMetadata();
  await ensureAnnotationWorkspace();
  setStatus("已连接当前论文项目目录。可以读取最新草稿并开始批注。");
  renderStatus();
}

async function ensurePermission() {
  if (!state.directoryHandle) throw new Error("请先选择论文项目目录。");
  const options = { mode: "readwrite" };
  if (await state.directoryHandle.queryPermission(options) === "granted") return true;
  if (await state.directoryHandle.requestPermission(options) === "granted") return true;
  throw new Error("未获得项目目录读写权限。");
}

async function readProjectMetadata() {
  const projectRaw = await readTextIfExists("paper-project.json");
  const backgroundRaw = await readTextIfExists("项目背景描述.json");
  const payload = parseJson(projectRaw) || parseJson(backgroundRaw) || {};
  state.projectTitle = payload.metadata?.title || payload.title || state.directoryHandle.name || "未命名论文项目";
  state.verificationStatus = payload.status?.verification || payload.verificationStatus || "verification_not_started";
}

async function ensureAnnotationWorkspace() {
  const dirs = [
    "annotation-work/articles/main/versions",
    "annotation-work/articles/main/review-notes/rounds",
    "annotation-work/articles/main/tips",
    "annotation-work/exports",
    "reviews",
    "manuscript",
    "lessons",
  ];
  for (const dir of dirs) {
    await getDirectoryHandle(dir, true);
  }
  const project = {
    schema: "paper-annotator-local/v1",
    projectSlug: "paper-project",
    metadata: { title: state.projectTitle },
    activeArticle: "main",
    updatedAt: new Date().toISOString(),
  };
  await writeText(ANNOTATOR_FILES.project, JSON.stringify(project, null, 2));
}

async function readLatestDraft() {
  await ensurePermission();
  const draft = await findLatestManuscriptDraft();
  if (draft) {
    state.markdown = draft.content;
    state.articleVersion = draft.version;
    state.targetVersion = nextVersion([state.articleVersion]);
    await loadExistingAnnotations();
    renderAll();
    setStatus(`已读取 ${draft.path}。`);
    return;
  }
  const legacy = await readTextIfExists("draft.md");
  if (legacy) {
    state.markdown = legacy;
    state.articleVersion = "v1";
    state.targetVersion = "v2";
    await loadExistingAnnotations();
    renderAll();
    setStatus("已读取项目根目录 draft.md，并将作为 v1 工作副本。");
    return;
  }
  setStatus("未找到 manuscript/draft-vNNN.md 或 draft.md。可以导入 Markdown 草稿。");
}

async function findLatestManuscriptDraft() {
  const manuscriptDir = await getDirectoryHandle("manuscript", false);
  if (!manuscriptDir) return null;
  const drafts = [];
  for await (const [name, handle] of manuscriptDir.entries()) {
    const match = name.match(/^draft-v([1-9][0-9]*)\.md$/);
    if (handle.kind === "file" && match) drafts.push({ name, number: Number(match[1]), handle });
  }
  drafts.sort((a, b) => b.number - a.number);
  if (!drafts.length) return null;
  const latest = drafts[0];
  const file = await latest.handle.getFile();
  return {
    path: `manuscript/${latest.name}`,
    version: `v${latest.number}`,
    content: await file.text(),
  };
}

function importDraftFile(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const text = String(reader.result || "");
    state.markdown = file.name.toLowerCase().endsWith(".txt")
      ? `# ${file.name.replace(/\.[^.]+$/, "")}\n\n${text.trim()}\n`
      : text;
    state.articleVersion = "v1";
    state.targetVersion = "v2";
    state.annotations = [];
    renderAll();
    setStatus(`已导入 ${file.name}。写入时会保存为 annotation-work 工作副本。`);
  };
  reader.onerror = () => setStatus("读取草稿失败。");
  reader.readAsText(file, "utf-8");
}

async function loadExistingAnnotations() {
  const raw = await readTextIfExists(ANNOTATOR_FILES.round(state.articleVersion));
  const payload = parseJson(raw);
  state.annotations = Array.isArray(payload?.items)
    ? payload.items.map(normalizeAnnotation)
    : [];
}

function renderAll() {
  renderStatus();
  renderPaper();
  renderAnnotations();
  renderInstructions();
}

function renderPaper() {
  if (!state.markdown.trim()) {
    els.paperPreview.innerHTML = '<p class="empty">尚未载入论文草稿。请选择项目目录后读取 `manuscript/draft-vNNN.md`，或导入 Markdown 草稿。</p>';
    return;
  }
  els.paperPreview.innerHTML = markdownToHtml(state.markdown);
}

function markdownToHtml(markdown) {
  const lines = String(markdown || "").split(/\r?\n/);
  const html = [];
  let paragraph = [];
  let inCode = false;
  let code = [];
  const flush = () => {
    if (!paragraph.length) return;
    html.push(`<p>${renderInline(paragraph.join(" "))}</p>`);
    paragraph = [];
  };
  for (const line of lines) {
    if (line.trim().startsWith("```")) {
      if (inCode) {
        html.push(`<pre><code>${escapeHtml(code.join("\n"))}</code></pre>`);
        code = [];
        inCode = false;
      } else {
        flush();
        inCode = true;
      }
      continue;
    }
    if (inCode) {
      code.push(line);
      continue;
    }
    if (!line.trim()) {
      flush();
      continue;
    }
    const heading = line.match(/^(#{1,4})\s+(.+)$/);
    if (heading) {
      flush();
      const level = heading[1].length;
      html.push(`<h${level}>${renderInline(heading[2])}</h${level}>`);
      continue;
    }
    const list = line.match(/^\s*[-*]\s+(.+)$/);
    if (list) {
      flush();
      html.push(`<ul><li>${renderInline(list[1])}</li></ul>`);
      continue;
    }
    const quote = line.match(/^>\s?(.+)$/);
    if (quote) {
      flush();
      html.push(`<blockquote>${renderInline(quote[1])}</blockquote>`);
      continue;
    }
    paragraph.push(line.trim());
  }
  flush();
  if (inCode) html.push(`<pre><code>${escapeHtml(code.join("\n"))}</code></pre>`);
  return html.join("\n");
}

function renderInline(text) {
  let rendered = escapeHtml(text);
  const snippets = state.annotations
    .filter((annotation) => annotation.selectedText && annotation.status !== "obsolete")
    .map((annotation) => annotation.selectedText.trim())
    .filter((snippet, index, all) => snippet && all.indexOf(snippet) === index && snippet.length <= 500 && !snippet.includes("\n"))
    .sort((a, b) => b.length - a.length);
  for (const snippet of snippets) {
    const escaped = escapeHtml(snippet);
    rendered = rendered.replace(escaped, `<mark class="annotation-mark">${escaped}</mark>`);
  }
  return rendered
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/`([^`]+)`/g, "<code>$1</code>");
}

function openAnnotationDialog() {
  if (!state.markdown.trim()) {
    setStatus("请先读取或导入论文草稿。");
    return;
  }
  const selection = captureSelection();
  if (!selection) return;
  state.pendingSelection = selection;
  els.selectedTextPreview.value = selection.selectedText;
  els.annotationComment.value = "";
  els.replacementHint.value = "";
  els.agentInstruction.value = "";
  els.annotationDialog.showModal();
  els.annotationComment.focus();
}

function captureSelection() {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed) {
    setStatus("请先在正文中选中需要批注的文字。");
    return null;
  }
  if (!els.paperPreview.contains(selection.anchorNode) || !els.paperPreview.contains(selection.focusNode)) {
    setStatus("请在论文正文区域内选中文字。");
    return null;
  }
  const selectedText = selection.toString().trim();
  const index = state.markdown.indexOf(selectedText);
  return {
    selectedText,
    contextBefore: index >= 0 ? state.markdown.slice(Math.max(0, index - 300), index) : "",
    contextAfter: index >= 0 ? state.markdown.slice(index + selectedText.length, index + selectedText.length + 300) : "",
    anchorHash: hashText(selectedText),
  };
}

function saveAnnotation() {
  if (!state.pendingSelection) {
    setStatus("请先选中正文内容。");
    return;
  }
  const comment = els.annotationComment.value.trim();
  if (!comment) {
    setStatus("请填写批注意见。");
    return;
  }
  state.annotations.unshift(normalizeAnnotation({
    ...state.pendingSelection,
    comment,
    articleVersion: state.articleVersion,
    priority: els.annotationPriority.value,
    category: els.annotationCategory.value,
    actionType: els.annotationAction.value,
    commentRole: els.annotationRole.value,
    replacementHint: els.replacementHint.value,
    agentInstruction: els.agentInstruction.value,
  }));
  state.pendingSelection = null;
  els.annotationDialog.close();
  renderAll();
  setStatus("已保存批注。点击“写入批注与修订文件”可落盘到当前项目目录。");
}

function renderAnnotations() {
  if (!state.annotations.length) {
    els.annotationsList.innerHTML = '<p class="empty">还没有批注。请在左侧正文中选中文本后添加批注。</p>';
    return;
  }
  els.annotationsList.innerHTML = state.annotations.map((annotation, index) => {
    const item = normalizeAnnotation(annotation);
    return `<article class="annotation-item" data-id="${escapeHtml(item.id)}">
      <div class="annotation-item-head">
        <strong>H${String(index + 1).padStart(3, "0")}</strong>
        <span>${escapeHtml(item.priority)}</span>
        <span>${escapeHtml(item.category)}</span>
      </div>
      <blockquote>${escapeHtml(item.selectedText || "未记录选中文本")}</blockquote>
      <p>${escapeHtml(item.comment || "未填写批注意见")}</p>
      <div class="annotation-actions">
        <button type="button" data-action="toggle">${item.status === "applied" ? "重新打开" : "标记已处理"}</button>
        <button type="button" class="secondary" data-action="delete">删除</button>
      </div>
    </article>`;
  }).join("");
}

function handleAnnotationAction(event) {
  const button = event.target.closest("button");
  const item = event.target.closest(".annotation-item");
  if (!button || !item) return;
  const id = item.getAttribute("data-id");
  const action = button.getAttribute("data-action");
  if (action === "delete") {
    state.annotations = state.annotations.filter((annotation) => annotation.id !== id);
  }
  if (action === "toggle") {
    const annotation = state.annotations.find((entry) => entry.id === id);
    if (annotation) annotation.status = annotation.status === "applied" ? "new" : "applied";
  }
  renderAll();
}

function currentInstructions() {
  return buildRevisionInstructions({
    projectTitle: state.projectTitle,
    verificationStatus: state.verificationStatus,
    articleSlug: "main",
    sourceVersion: state.articleVersion,
    targetVersion: state.targetVersion,
    annotationCount: state.annotations.length,
  });
}

function renderInstructions() {
  state.instructions = currentInstructions();
  els.instructionOutput.value = state.instructions;
}

async function saveOutputs() {
  await ensurePermission();
  if (!state.markdown.trim()) {
    setStatus("请先读取或导入论文草稿。");
    return;
  }
  await ensureAnnotationWorkspace();
  const packageJson = JSON.stringify(buildAnnotationPackage({
    projectSlug: "paper-project",
    articleSlug: "main",
    articleVersion: state.articleVersion,
    annotations: state.annotations,
  }), null, 2);
  const reviewMarkdown = buildReviewMarkdown({
    markdown: state.markdown,
    annotations: state.annotations,
  });
  renderInstructions();
  await writeText(ANNOTATOR_FILES.version(state.articleVersion), state.markdown);
  await writeText(ANNOTATOR_FILES.round(state.articleVersion), packageJson);
  await writeText(ANNOTATOR_FILES.reviewNotes, reviewMarkdown);
  await writeText(ANNOTATOR_FILES.revisionGuidance, state.instructions);
  await writeText(ANNOTATOR_FILES.instructions, state.instructions);
  await writeText(ANNOTATOR_FILES.publicInstructions, state.instructions);
  await writeText(ANNOTATOR_FILES.reviewPacket, buildReviewPacket(reviewMarkdown, state.instructions));
  setStatus("已写入 annotation-work、reviews、manuscript 和 revision-instructions.md。");
}

function buildReviewPacket(reviewMarkdown, instructions) {
  return [
    "# 二审包",
    "",
    "## 修订指令",
    "",
    instructions.trim(),
    "",
    "## 人工二审",
    "",
    reviewMarkdown.trim(),
    "",
  ].join("\n");
}

function downloadPacket() {
  const content = buildReviewPacket(buildReviewMarkdown({
    markdown: state.markdown,
    annotations: state.annotations,
  }), currentInstructions());
  download("review-packet.md", content, "text/markdown;charset=utf-8");
}

function download(filename, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

async function readTextIfExists(relativePath) {
  const handle = await getFileHandle(relativePath, false);
  if (!handle) return "";
  const file = await handle.getFile();
  return file.text();
}

async function writeText(relativePath, content) {
  const handle = await getFileHandle(relativePath, true);
  const writable = await handle.createWritable();
  await writable.write(content);
  await writable.close();
}

async function getFileHandle(relativePath, create) {
  const parts = normalizeRelativePath(relativePath);
  let dir = state.directoryHandle;
  for (const part of parts.slice(0, -1)) {
    try {
      dir = await dir.getDirectoryHandle(part, { create });
    } catch (error) {
      if (!create && error.name === "NotFoundError") return null;
      throw error;
    }
  }
  try {
    return await dir.getFileHandle(parts.at(-1), { create });
  } catch (error) {
    if (!create && error.name === "NotFoundError") return null;
    throw error;
  }
}

async function getDirectoryHandle(relativePath, create) {
  const parts = normalizeRelativePath(relativePath);
  let dir = state.directoryHandle;
  for (const part of parts) {
    try {
      dir = await dir.getDirectoryHandle(part, { create });
    } catch (error) {
      if (!create && error.name === "NotFoundError") return null;
      throw error;
    }
  }
  return dir;
}

function normalizeRelativePath(relativePath) {
  const parts = String(relativePath || "").replace(/\\/g, "/").split("/").filter(Boolean);
  if (!parts.length || parts.some((part) => part === "." || part === "..") || String(relativePath).startsWith("/")) {
    throw new Error("路径必须位于当前项目目录内。");
  }
  return parts;
}

function parseJson(text) {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

els.chooseProject.addEventListener("click", () => runTask(chooseProjectDirectory));
els.readDraft.addEventListener("click", () => runTask(readLatestDraft));
els.importDraft.addEventListener("change", importDraftFile);
els.saveOutputs.addEventListener("click", () => runTask(saveOutputs));
els.annotateSelection.addEventListener("click", openAnnotationDialog);
els.saveAnnotation.addEventListener("click", saveAnnotation);
els.cancelAnnotation.addEventListener("click", () => els.annotationDialog.close());
els.annotationsList.addEventListener("click", handleAnnotationAction);
els.generateInstructions.addEventListener("click", () => {
  renderInstructions();
  setStatus("已生成修订指令预览。");
});
els.downloadPacket.addEventListener("click", downloadPacket);

renderAll();

