# 论文工作台

`paper-workbench` 是发布到 `/tools/paper-workbench/` 的本地论文工作台。

当前版本是 **本地运行版**：所有论文处理任务均在用户本地环境运行，不会上传到服务器。页面提供统一三入口工作台，并内置“润色修正 / 二审”的批注工作区。

## 功能范围

- 三入口工作台：
  - 项目初始化 / 初稿
  - 验真 / 证据审计
  - 润色修正 / 二审
- 本地版边界说明。
- 内部批注模块：`/tools/paper-workbench/annotator/`。
- 批注模块在用户选择的论文项目目录下维护 `annotation-work/`，并输出 `reviews/human-second-review.md`、`manuscript/revision-guidance.md`、`revision-instructions.md`、`review-packet.md`。

当前版本不包含：

- 论文材料上传。
- 服务器端 Agent 执行。
- 登录、数据库、计费或云端存储。
- 模型 API key 或私有 token。
- 服务器端论文材料保存。

## 部署

远端工具项目目录：

```text
/home/work/project/paper-workbench/
```

nginx 转发后的对外 URI：

```text
/tools/paper-workbench/
```

批注模块主路径：

```text
/tools/paper-workbench/annotator/
```

如仍保留旧 `/tools/paper-annotator/`，应跳转或代理到该路径，不再作为独立部署单元。

不需要构建步骤。

如果使用 nginx 代理到本地静态服务，应在 `/home/work/project/paper-workbench/` 下启动服务，base path 应保持：

```text
/tools/paper-workbench/
```

## 运维获取

```bash
git clone git@github.com:julia3356/paper-workbench.git
cd paper-workbench
```

生产部署前请确认页面首屏包含：

```text
所有论文处理任务均在你的本地环境运行，不会上传到服务器。
```
