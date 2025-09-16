import * as vscode from 'vscode';
import { MapperIndex } from '../indexing/mapperIndex';
import { parseJavaMapper } from '../indexing/javaParser';

export class JavaMapperCodeLensProvider implements vscode.CodeLensProvider {
  private readonly changeEmitter = new vscode.EventEmitter<void>();
  readonly onDidChangeCodeLenses = this.changeEmitter.event;

  constructor(private readonly getIndex: () => MapperIndex) {}

  refresh(): void {
    this.changeEmitter.fire();
  }

  async provideCodeLenses(
    document: vscode.TextDocument,
    _token: vscode.CancellationToken
  ): Promise<vscode.CodeLens[]> {
    const index = this.getIndex();
    await index.reindexDocument(document);

    const parsed = parseJavaMapper(document);
    if (!parsed) {
      return [];
    }

    return parsed.methods.map((method) => {
      const command: vscode.Command = {
        title: `↗ MyBatis go to XML ${method.parameterSignature}`,
        command: 'nextmybatis-extension.openXmlForMethod',
        arguments: [parsed.namespace, method.name, method.parameterSignature],
      };
      return new vscode.CodeLens(method.range, command);
    });
  }
}
