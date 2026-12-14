# PDFSandwich for Zotero

下载 [最新发布页](https://github.com/ASOAT/PDFSandwich/releases/latest) 的 `PDFSandwich-Zotero-版本号.xpi`，不必解压。在 Zotero 的“工具 → 插件”中点击齿轮，选择“从文件安装插件”。如果 0.6.15 安装失败，请手动安装 0.6.16 或更新版本。新版提供 Zotero 更新清单和 XPI 的 SHA-256 校验值。

在 Zotero 设置 → 高级开启“允许此计算机上的其他应用程序与 Zotero 通信”。安装并启动一次 PDFSandwich 后，在 Zotero 右键 PDF 附件或论文条目，选择“用 PDFSandwich 打开”。若有多个 PDF，默认选择首选顺序中第一份已下载的 PDF，也可以右键指定附件。Zotero 的默认阅读器保持不变。

PDFSandwich 的 Zotero 页签可浏览个人文库和群组文库，按分类筛选并搜索标题、作者、年份、标签。直接打开 Zotero 管理或链接的原 PDF，Ctrl+S 将批注写回该文件，备份保存在 PDFSandwich 用户数据目录。

中文译文及翻译记忆只在当前阅读会话使用，关闭文献、切换文献、退出或安装更新时清理，下次打开重新翻译。批注草稿、阅读位置及 Markdown 笔记持续保存。Zotero 内置批注存储于其数据库，导出至 PDF 后才会作为嵌入批注被外部阅读器读取。

直接使用 PDFSandwich 的 Zotero 页签无需安装插件。返回文库时自动检查版本，未变化时复用本地目录。缺少版本信息的旧版 Zotero 可点“刷新”重新读取。

插件使用 Zotero 官方本地 API、MenuManager 和外部协议接口，面向 Zotero 7 至 11。旧版菜单通过窗口生命周期注册。源码遵循项目 AGPL-3.0-only 许可证。
