import * as vscode from 'vscode';
import { MapperIndex } from '../indexing/mapperIndex';
import { parseJavaMapper } from '../indexing/javaParser';

interface CompletionContext {
  readonly namespace: string;
  readonly methods: Map<string, MethodInfo[]>;
}

interface MethodInfo {
  readonly name: string;
  readonly parameterSignature: string;
}

export class JavaMapperCompletionProvider implements vscode.CompletionItemProvider {
  constructor(private readonly getIndex: () => MapperIndex) {}

  async provideCompletionItems(
    document: vscode.TextDocument,
    position: vscode.Position,
    token: vscode.CancellationToken,
    context: vscode.CompletionContext
  ): Promise<vscode.CompletionItem[] | undefined> {
    if (!isCompletionTrigger(context)) {
      return undefined;
    }

    const mapperContext = await this.resolveContext(document, token);
    if (!mapperContext) {
      return undefined;
    }

    const index = this.getIndex();
    const existingItems: vscode.CompletionItem[] = [];
    const missingItems: vscode.CompletionItem[] = [];

    for (const [methodName, methods] of mapperContext.methods.entries()) {
      for (const methodInfo of methods) {
        const keySignature = methodInfo.parameterSignature === '()' ? undefined : methodInfo.parameterSignature;
        const xmlLocations = index.getXmlLocations(mapperContext.namespace, methodName, keySignature);
        const label = `${methodName}${methodInfo.parameterSignature}`;
        if (xmlLocations.length) {
          const item = new vscode.CompletionItem(label, vscode.CompletionItemKind.Reference);
          item.detail = `${mapperContext.namespace}.${label}`;
          item.documentation = new vscode.MarkdownString('跳转到对应的 Mapper XML 节点。');
          item.command = {
            title: 'Open Mapper XML',
            command: 'nextmybatis-extension.openXmlForMethod',
            arguments: [mapperContext.namespace, methodName, keySignature],
          };
          item.insertText = methodName;
          item.sortText = `0_${label}`;
          existingItems.push(item);
        } else {
          const item = new vscode.CompletionItem(label, vscode.CompletionItemKind.Snippet);
          item.detail = `${mapperContext.namespace}.${label}`;
          item.documentation = new vscode.MarkdownString('未找到对应 Mapper XML，生成模板。');
          item.insertText = methodName;
          item.sortText = `1_${label}`;
          item.command = {
            title: 'Create Mapper XML',
            command: 'nextmybatis-extension.createXmlForMethod',
            arguments: [mapperContext.namespace, methodName, keySignature],
          };
          missingItems.push(item);
        }
      }
    }

    return existingItems.concat(missingItems);
  }

  private async resolveContext(document: vscode.TextDocument, token: vscode.CancellationToken): Promise<CompletionContext | undefined> {
    const parsed = parseJavaMapper(document);
    if (!parsed) {
      return undefined;
    }

    const map = new Map<string, MethodInfo[]>();
    for (const method of parsed.methods) {
      if (token.isCancellationRequested) {
        return undefined;
      }
      const list = map.get(method.name) ?? [];
      list.push({ name: method.name, parameterSignature: method.parameterSignature });
      map.set(method.name, list);
    }

    return {
      namespace: parsed.namespace,
      methods: map,
    };
  }
}

function isCompletionTrigger(context: vscode.CompletionContext): boolean {
  if (context.triggerKind === vscode.CompletionTriggerKind.Invoke) {
    return true;
  }
  if (context.triggerKind === vscode.CompletionTriggerKind.TriggerCharacter) {
    return [' ', '\t', '\n', '('].includes(context.triggerCharacter ?? '');
  }
  return false;
}
