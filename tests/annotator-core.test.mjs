import assert from "node:assert/strict";

import {
  ANNOTATOR_FILES,
  buildAnnotationPackage,
  buildRevisionInstructions,
  normalizeAnnotation,
  nextVersion,
} from "../modules/annotator/lib/annotator-core.mjs";

const annotation = normalizeAnnotation({
  selectedText: "This claim is too strong.",
  comment: "改成更谨慎的表达，并标记需要证据支持。",
  articleVersion: "v2",
  priority: "high",
  category: "evidence-check",
});

assert.equal(annotation.articleVersion, "v2");
assert.equal(annotation.actionType, "revise-selection");
assert.equal(annotation.commentRole, "agent-instruction");
assert.equal(annotation.status, "new");
assert.ok(annotation.id.startsWith("ann-v2-"));
assert.equal(annotation.selectedText, "This claim is too strong.");

assert.equal(nextVersion(["v1", "v2", "draft"]), "v3");
assert.equal(nextVersion([]), "v1");

const pack = buildAnnotationPackage({
  projectSlug: "demo-project",
  articleSlug: "main",
  articleVersion: "v2",
  annotations: [annotation],
});

assert.equal(pack.schema, "paper-annotator-local/v1/annotations");
assert.equal(pack.sourceFile, "annotation-work/articles/main/versions/v2.md");
assert.equal(pack.items.length, 1);

const instructions = buildRevisionInstructions({
  projectTitle: "示例论文",
  verificationStatus: "verification_not_started",
  articleSlug: "main",
  sourceVersion: "v2",
  targetVersion: "v3",
  annotationCount: 1,
});

assert.ok(instructions.includes("annotation-work/articles/main/versions/v2.md"));
assert.ok(instructions.includes("annotation-work/articles/main/review-notes/rounds/v2.annotations.json"));
assert.ok(instructions.includes("annotation-work/articles/main/versions/v3.md"));
assert.ok(instructions.includes("当前项目尚未完成证据验真"));
assert.equal(ANNOTATOR_FILES.workDir, "annotation-work");

const absoluteInstructions = buildRevisionInstructions({
  projectTitle: "示例论文",
  projectRootPath: "/Users/demo/paper-a",
  localAgent: "codex",
  articleSlug: "main",
  sourceVersion: "v2",
  targetVersion: "v3",
  annotationCount: 1,
});

assert.ok(absoluteInstructions.includes("/Users/demo/paper-a/annotation-work/articles/main/versions/v2.md"));
assert.ok(absoluteInstructions.includes("/Users/demo/paper-a/annotation-work/articles/main/versions/v3.md"));
assert.ok(absoluteInstructions.includes("如果当前版本未配置本地 Agent"));
assert.ok(absoluteInstructions.includes("建议使用：codex"));
