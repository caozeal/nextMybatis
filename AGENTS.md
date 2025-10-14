# Repository Guidelines

## 项目结构与模块划分
本仓库是 NextMybatis VS Code 扩展，TypeScript 源码统一存于 `src/` 并编译到 `dist/extension.js`。理解目录职责有助于快速定位问题与能力扩展。
- `src/extension.ts`：扩展激活入口，负责注册命令、补全与 CodeLens，所有全局初始化在此集中。
- `src/indexing/`：解析 Java 与 XML Mapper，维护 `MapperIndex`，新增语义能力请扩展对应解析器或索引方法。
- `src/providers/`：提供器层实现跳转与补全逻辑，遵循 `xxxProvider.ts` 命名，便于按功能分类。
- `src/test/`：VS Code 测试底座，`suite/*.test.ts` 编写 mocha 用例，`runTest.ts` 负责启动测试宿主。
- `dist/`：编译产物目录，严禁手工修改；`node_modules/` 仅存依赖，不纳入评审。

## 构建、测试与开发命令
在 Node.js 18+ 环境运行以下脚本完成日常工作流：
- `npm install`：安装或更新开发依赖，首次克隆与依赖升级后执行。
- `npm run compile`：调用 TypeScript 编译输出 `dist/`，发布与调试前的基础步骤。
- `npm run watch`：实时编译并监听变更，便于在 Extension Development Host 中迭代。
- `npm test`：先编译再借助 `@vscode/test-electron` 运行 `src/test/suite` 中的集成测试。
- `npm run package`：使用 `vsce` 生成 `.vsix`，提交发行包前请核对版本号与变更日志。

## 代码风格与命名约定
项目启用严格 TypeScript 编译选项，默认双空格缩进、单引号字符串、ES2022 目标。函数与变量采用 camelCase，类、接口及枚举使用 PascalCase，常量建议 ALL_CAPS。提交前请使用 VS Code Format Document 并确保 `npm run compile` 无错误；公共 API 与复杂逻辑添加中文说明性注释，降低上手门槛。

## 测试规范
测试框架为 mocha，结合 VS Code Extension Test Runner 运行。新增特性需至少覆盖 Mapper 索引与 Provider 行为的正反向场景，测试文件命名遵循 `featureName.test.ts`。如需构造示例工程，可在 `src/test/suite` 下新建子目录存放 fixture，并于测试结束后清理临时文件。调试时建议使用 `npm run watch` 搭配断点，快速追踪激活事件。

## 提交与 Pull Request 指南
当前历史使用约定式提交，如 `feat: 初始化 VS Code 扩展脚手架`，请沿用 `type: 描述` 结构并以中文概述变更。提交前确认排除 `dist/`、`node_modules/` 等衍生文件且 `npm test` 全绿。发起 Pull Request 时请包含：变更摘要、影响范围、验证步骤（命令输出或截图）与相关 Issue 链接；若涉及性能或索引策略调整，需附带风险评估与回滚建议。
