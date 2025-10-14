# NextMybatis Extension

This VS Code extension is the starting point for tools that integrate with the NextMybatis project.

## Features
- 在 Mapper 接口方法与 XML SQL 节点上显示 MyBatis CodeLens，点击即可在二者之间跳转。
- Java Mapper 中提供补全：列出已存在的 XML `id`，并可一键生成缺失的 SQL 模板。
- `NextMybatis: Refresh Mapper Index` 命令可手动刷新索引。
- `NextMybatis: Hello World` 仍保留用于快速验证扩展激活。

## Getting Started
1. Install dependencies with `npm install`.
2. Open this folder in VS Code and press `F5` to launch the Extension Development Host.
3. 将光标放在 Mapper 方法或 XML `id` 附近，点击出现的 MyBatis CodeLens 进行跳转；如索引异常，可执行 `NextMybatis: Refresh Mapper Index` 命令手动重建。

## Scripts
- `npm run compile` – build the TypeScript sources into `dist`.
- `npm run watch` – build in watch mode while developing.
- `npm test` – run the sample extension tests.
- `npm run package` – create a VSIX bundle via `vsce` (requires the `vsce` CLI).

## Packaging
Install `vsce` globally (`npm install -g @vscode/vsce`) or run the included `npm run package` script to build a `.vsix` file that can be installed locally.
