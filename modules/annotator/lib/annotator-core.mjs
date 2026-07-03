export const SCHEMA = "paper-annotator-local/v1";

export const ANNOTATOR_FILES = {
  workDir: "annotation-work",
  project: "annotation-work/annotator-project.json",
  articleMetadata: "annotation-work/articles/main/metadata.json",
  manifest: "annotation-work/articles/main/review-notes/manifest.json",
  version: (version) => `annotation-work/articles/main/versions/${safeVersion(version)}.md`,
  round: (version) => `annotation-work/articles/main/review-notes/rounds/${safeVersion(version)}.annotations.json`,
  revisionLog: "annotation-work/articles/main/review-notes/revision-log.json",
  instructions: "annotation-work/exports/revision-instructions.md",
  reviewNotes: "reviews/human-second-review.md",
  revisionGuidance: "manuscript/revision-guidance.md",
  publicInstructions: "revision-instructions.md",
  reviewPacket: "review-packet.md",
  paperLesson: "lessons/paper-specific.md",
  workflowLesson: "lessons/reusable-workflow-lessons.md",
};

const actionTypes = new Set([
  "replace-selection",
  "revise-selection",
  "delete-selection",
  "rewrite-section",
  "do-not-apply-directly",
]);

const commentRoles = new Set([
  "replacement-text",
  "replacement-direction",
  "agent-instruction",
  "diagnosis",
  "question",
  "workflow-rule",
]);

export function safeVersion(value) {
  const version = String(value || "v1").trim();
  return /^v[1-9][0-9]*$/.test(version) ? version : "v1";
}

export function nextVersion(versions) {
  const max = (versions || []).reduce((highest, version) => {
    const match = String(version).match(/^v([1-9][0-9]*)$/);
    return match ? Math.max(highest, Number(match[1])) : highest;
  }, 0);
  return `v${max + 1}`;
}

export function normalizeAnnotation(input = {}) {
  const articleVersion = safeVersion(input.articleVersion);
  const now = input.createdAt || new Date().toISOString();
  const selectedText = String(input.selectedText || input.quote || "").trim();
  const comment = String(input.comment || input.feedback || "").trim();
  return {
    id: String(input.id || makeAnnotationId(articleVersion, now)),
    projectSlug: String(input.projectSlug || "paper-project"),
    slug: String(input.slug || input.articleSlug || "main"),
    articleVersion,
    sourceSnapshot: String(input.sourceSnapshot || ANNOTATOR_FILES.version(articleVersion)),
    selectedText,
    comment,
    contextBefore: String(input.contextBefore || "").slice(-300),
    contextAfter: String(input.contextAfter || "").slice(0, 300),
    anchorHash: String(input.anchorHash || hashText(selectedText)),
    category: String(input.category || "next-draft"),
    priority: String(input.priority || "medium"),
    caseType: String(input.caseType || "single"),
    actionType: actionTypes.has(input.actionType) ? input.actionType : "revise-selection",
    commentRole: commentRoles.has(input.commentRole) ? input.commentRole : "agent-instruction",
    replacementHint: String(input.replacementHint || "").trim(),
    agentInstruction: String(input.agentInstruction || "").trim(),
    status: String(input.status || "new"),
    createdAt: now,
    updatedAt: String(input.updatedAt || now),
  };
}

export function buildAnnotationPackage({
  projectSlug = "paper-project",
  articleSlug = "main",
  articleVersion = "v1",
  annotations = [],
} = {}) {
  const version = safeVersion(articleVersion);
  return {
    schema: `${SCHEMA}/annotations`,
    projectSlug,
    articleSlug,
    articleVersion: version,
    sourceFile: `annotation-work/articles/${articleSlug}/versions/${version}.md`,
    items: annotations.map((annotation) => normalizeAnnotation({
      ...annotation,
      projectSlug,
      articleSlug,
      articleVersion: version,
    })),
    updatedAt: new Date().toISOString(),
  };
}

export function buildReviewMarkdown({ markdown = "", annotations = [] } = {}) {
  const lines = [
    markdown.trimEnd(),
    "",
    "---",
    "",
    "# 人工二审批注",
    "",
  ];
  if (!annotations.length) {
    lines.push("暂无批注。");
  }
  annotations.forEach((annotation, index) => {
    const item = normalizeAnnotation(annotation);
    lines.push(
      `## H${String(index + 1).padStart(3, "0")} - ${item.priority} - ${item.category}`,
      "",
      `- 状态：${item.status}`,
      `- 版本：${item.articleVersion}`,
      `- 处理动作：${item.actionType}`,
      `- 批注角色：${item.commentRole}`,
      "",
      item.selectedText ? `> ${item.selectedText.replace(/\n/g, "\n> ")}` : "> 未记录选中文本。",
      "",
      item.comment || "未填写批注意见。",
      "",
    );
    if (item.replacementHint) lines.push(`替换方向：${item.replacementHint}`, "");
    if (item.agentInstruction) lines.push(`Agent 执行边界：${item.agentInstruction}`, "");
  });
  return `${lines.join("\n").replace(/\n{3,}/g, "\n\n").trim()}\n`;
}

export function buildRevisionInstructions({
  projectTitle = "未命名论文项目",
  projectRootPath = "",
  localAgent = "",
  verificationStatus = "verification_not_started",
  articleSlug = "main",
  sourceVersion = "v1",
  targetVersion = "",
  annotationCount = 0,
} = {}) {
  const source = safeVersion(sourceVersion);
  const target = targetVersion ? safeVersion(targetVersion) : nextVersion([source]);
  const sourceFile = joinProjectPath(projectRootPath, `annotation-work/articles/${articleSlug}/versions/${source}.md`);
  const annotationsFile = joinProjectPath(projectRootPath, `annotation-work/articles/${articleSlug}/review-notes/rounds/${source}.annotations.json`);
  const outputFile = joinProjectPath(projectRootPath, `annotation-work/articles/${articleSlug}/versions/${target}.md`);
  const revisionLogFile = joinProjectPath(projectRootPath, `annotation-work/articles/${articleSlug}/tips/<task-id>.md`);
  const reviewNotesFile = joinProjectPath(projectRootPath, "reviews/human-second-review.md");
  const revisionGuidanceFile = joinProjectPath(projectRootPath, "manuscript/revision-guidance.md");
  const warning = verificationStatus === "verification_not_started"
    ? "当前项目尚未完成证据验真。可以进行语言润色，但涉及结论、数据和引用的修改应先进入“验真 / 证据审计”确认。"
    : "请遵守当前项目的证据验真结果，不能放大或虚构结论。";
  return [
    "# 论文修订指令",
    "",
    `项目：${projectTitle}`,
    "",
    "## 本地运行边界",
    "",
    "所有任务均在本地运行，不会上传服务器。请只读取当前项目目录内的文件，并只写回指定输出路径。",
    "",
    "如果当前版本未配置本地 Agent，请复制下面整段指令，粘贴到 Claude、Codex 或其他本地 Agent 工具页面的输入框中执行。",
    localAgent ? `建议使用：${localAgent}` : "建议使用：页面中已选择的本地 Agent。",
    "",
    "## 输入文件",
    "",
    `- 当前草稿：${sourceFile}`,
    `- 批注文件：${annotationsFile}`,
    `- 批注数量：${annotationCount}`,
    "",
    "## 输出文件",
    "",
    `- 下一版草稿：${outputFile}`,
    `- 修订记录：${revisionLogFile}`,
    `- 人工二审：${reviewNotesFile}`,
    `- 修订指导：${revisionGuidanceFile}`,
    "",
    "## 风险提示",
    "",
    warning,
    "",
    "## 执行要求",
    "",
    "1. 逐条读取批注，理解 selectedText、comment、actionType、commentRole、replacementHint、agentInstruction。",
    "2. 输出完整 Markdown，不要只输出片段。",
    "3. 不得虚构引用、数据、实验结果、统计结论或证据出处。",
    "4. 无法处理或需要新证据的问题，写入待人工确认清单。",
    "",
  ].join("\n");
}

export function joinProjectPath(projectRootPath, relativePath) {
  const relative = String(relativePath || "").replace(/\\/g, "/").replace(/^\/+/, "");
  const root = String(projectRootPath || "").trim().replace(/\\/g, "/").replace(/\/+$/, "");
  return root ? `${root}/${relative}` : relative;
}

export function hashText(text) {
  let hash = 0;
  const value = String(text || "");
  for (let index = 0; index < value.length; index += 1) {
    hash = ((hash << 5) - hash) + value.charCodeAt(index);
    hash |= 0;
  }
  return `h${Math.abs(hash)}`;
}

function makeAnnotationId(version, createdAt) {
  const stamp = String(createdAt).replace(/[-:.TZ]/g, "").slice(0, 14) || String(Date.now());
  const suffix = Math.floor(Math.random() * 1000).toString().padStart(3, "0");
  return `ann-${safeVersion(version)}-${stamp}-${suffix}`;
}
