import * as vscode from 'vscode';
import { MapperIndex } from '../indexing/mapperIndex';
import { parseJavaMapper } from '../indexing/javaParser';

export class JavaMapperCodeLensProvider implements vscode.CodeLensProvider {
  private readonly changeEmitter = new vscode.EventEmitter<void>();
  readonly onDidChangeCodeLenses = this.changeEmitter.event;

  constructor(
    private readonly getIndex: () => MapperIndex,
    private readonly outputChannel: vscode.OutputChannel
  ) {}

  refresh(): void {
    this.changeEmitter.fire();
  }

  async provideCodeLenses(
    document: vscode.TextDocument,
    _token: vscode.CancellationToken
  ): Promise<vscode.CodeLens[]> {
    // 仅在 *Mapper.java 和 *MapperEx.java 文件中启用 CodeLens，避免普通接口误报
    if (!/Mapper\.java$/i.test(document.fileName) && !/MapperEx\.java$/i.test(document.fileName)) {
      return [];
    }

    const index = this.getIndex();
    try {
      await index.reindexDocument(document);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.outputChannel.appendLine(
        `[ERROR] 索引刷新失败: ${document.fileName}，原因: ${message}`
      );
    }

    let parsed: ReturnType<typeof parseJavaMapper>;
    try {
      parsed = parseJavaMapper(document);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.outputChannel.appendLine(
        `[ERROR] 解析 Java Mapper 失败: ${document.fileName}，原因: ${message}`
      );
      return [];
    }

    if (parsed === undefined) {
      return [];
    }

    const lenses: vscode.CodeLens[] = [];
    for (const method of parsed.methods) {
      try {
        const keySignature =
          method.parameterSignature === '()' ? undefined : method.parameterSignature;

        // 仅在存在对应 XML 映射时显示“go to XML”
        const xmlLocations = index.getXmlLocations(parsed.namespace, method.name, keySignature);
        if (!xmlLocations.length) {
          continue;
        }

        const command: vscode.Command = {
          title: `↗ MyBatis go to XML ${method.parameterSignature}`,
          command: 'nextmybatis-extension.openXmlForMethod',
          arguments: [parsed.namespace, method.name, keySignature],
        };
        lenses.push(new vscode.CodeLens(method.range, command));
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        this.outputChannel.appendLine(
          `[ERROR] 处理方法失败: ${document.fileName}，方法: ${method.name}，原因: ${message}`
        );
        continue;
      }
    }

    return lenses;
  }
}
