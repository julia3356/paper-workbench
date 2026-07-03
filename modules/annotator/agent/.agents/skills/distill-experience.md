# distill-experience

从已完成批注中提取可复用的问题模式，沉淀到经验目录。

## 触发条件

当用户要求“沉淀批注经验”或需要从一轮批注中提取模式时适用。

## 工作流

1. 阅读指定版本的批注文件，例如 `annotation-work/articles/main/review-notes/rounds/vN.annotations.json`
2. 提取所有批注的 `comment`、`actionType`、`commentRole` 和原文上下文
3. 将批注按问题类型聚类：语气、结构、证据、数据溯源、其他
4. 判断是否出现新模式
5. 若出现新模式，创建或更新经验文件
6. 若为已有模式补充案例，在对应经验文件中添加代表性批注
7. 更新 `experiences/INDEX.md`

## 输出

- 新建或更新的经验 Markdown 文件
- 更新后的 `experiences/INDEX.md`
- 摘要：提取了多少条批注，匹配多少个已有场景，新增多少个场景

