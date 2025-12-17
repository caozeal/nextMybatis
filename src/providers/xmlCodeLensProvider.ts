import * as vscode from 'vscode';
import { MapperIndex } from '../indexing/mapperIndex';
import { parseXmlMapper } from '../indexing/xmlParser';

export class XmlMapperCodeLensProvider implements vscode.CodeLensProvider {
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
    const index = this.getIndex();
    await index.reindexDocument(document);

    const parsed = parseXmlMapper(document);
    if (!parsed) {
      return [];
    }

    return parsed.statements.map((statement) => {
      const command: vscode.Command = {
        title: statement.parameterSignature
          ? `↑ MyBatis go to interface ${statement.parameterSignature}`
          : '↑ MyBatis go to interface',
        command: 'nextmybatis-extension.openJavaForStatement',
        arguments: [parsed.namespace, statement.id, statement.parameterSignature],
      };
      return new vscode.CodeLens(statement.range, command);
    });
  }
}
