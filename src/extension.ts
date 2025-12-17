import * as vscode from 'vscode';
import { MapperIndex } from './indexing/mapperIndex';
import { JavaMapperCodeLensProvider } from './providers/javaCodeLensProvider';
import { XmlMapperCodeLensProvider } from './providers/xmlCodeLensProvider';
import { JavaMapperCompletionProvider } from './providers/javaCompletionProvider';

let mapperIndex: MapperIndex | undefined;
let outputChannel: vscode.OutputChannel | undefined;

export function getOutputChannel(): vscode.OutputChannel {
  if (!outputChannel) {
    outputChannel = vscode.window.createOutputChannel('NextMybatis');
  }
  return outputChannel;
}

export async function activate(context: vscode.ExtensionContext) {
  outputChannel = vscode.window.createOutputChannel('NextMybatis');

  mapperIndex = new MapperIndex(outputChannel);
  await mapperIndex.initialize();

  const javaLensProvider = new JavaMapperCodeLensProvider(() => mapperIndex!, outputChannel);
  const xmlLensProvider = new XmlMapperCodeLensProvider(() => mapperIndex!, outputChannel);

  const javaLensRegistration = vscode.languages.registerCodeLensProvider(
    { language: 'java', scheme: 'file' },
    javaLensProvider
  );
  const javaCompletionRegistration = vscode.languages.registerCompletionItemProvider(
    { language: 'java', scheme: 'file' },
    new JavaMapperCompletionProvider(() => mapperIndex!),
    ' ', '\t', '\n', '('
  );
  const xmlLensRegistration = vscode.languages.registerCodeLensProvider(
    { language: 'xml', scheme: 'file' },
    xmlLensProvider
  );

  const refreshCommand = vscode.commands.registerCommand('nextmybatis-extension.refreshIndex', async () => {
    if (!mapperIndex) {
      vscode.window.showWarningMessage('Mapper 索引尚未初始化');
      return;
    }
    await mapperIndex.refresh();
    vscode.window.showInformationMessage('Mapper 索引已刷新');
    javaLensProvider.refresh();
    xmlLensProvider.refresh();
  });

  const gotoXmlCommand = vscode.commands.registerCommand(
    'nextmybatis-extension.openXmlForMethod',
    async (namespace: string, methodName: string, parameterSignature?: string) => {
      if (!mapperIndex) {
        vscode.window.showWarningMessage('Mapper 索引尚未初始化');
        return;
      }
      const locations = mapperIndex.getXmlLocations(namespace, methodName, parameterSignature);
      if (!locations.length) {
        vscode.window.showInformationMessage(`未找到 ${namespace}.${methodName} 对应的 XML 映射`);
        return;
      }
      await openLocationPicker(locations, '选择目标 Mapper XML', parameterSignature);
    }
  );

  const gotoJavaCommand = vscode.commands.registerCommand(
    'nextmybatis-extension.openJavaForStatement',
    async (namespace: string, statementId: string, parameterSignature?: string) => {
      if (!mapperIndex) {
        vscode.window.showWarningMessage('Mapper 索引尚未初始化');
        return;
      }
      const locations = mapperIndex.getJavaLocations(namespace, statementId, parameterSignature);
      if (!locations.length) {
        vscode.window.showInformationMessage(`未找到 ${namespace}.${statementId} 对应的 Java 接口方法`);
        return;
      }
      await openLocationPicker(locations, '选择目标 Mapper 接口方法', parameterSignature);
    }
  );

  const createXmlCommand = vscode.commands.registerCommand(
    'nextmybatis-extension.createXmlForMethod',
    async (namespace: string, methodName: string, parameterSignature?: string) => {
      if (!mapperIndex) {
        vscode.window.showWarningMessage('Mapper 索引尚未初始化');
        return;
      }
      const target = await mapperIndex.prepareXmlInsertion(namespace);
      if (!target) {
        vscode.window.showInformationMessage('未找到可写入的 Mapper XML 文件');
        return;
      }
      await revealLocation(target.location);
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        return;
      }
      const snippet = buildXmlSnippet(methodName, parameterSignature);
      await editor.insertSnippet(snippet, target.insertPosition);
    }
  );

  const helloCommand = vscode.commands.registerCommand('nextmybatis-extension.helloWorld', () => {
    vscode.window.showInformationMessage('Hello from NextMybatis Extension!');
  });

  context.subscriptions.push(
    outputChannel,
    javaLensRegistration,
    xmlLensRegistration,
    javaCompletionRegistration,
    refreshCommand,
    gotoXmlCommand,
    gotoJavaCommand,
    createXmlCommand,
    helloCommand,
    mapperIndex
  );
}

export function deactivate() {
  outputChannel?.dispose();
  mapperIndex?.dispose();
}

async function openLocationPicker(
  locations: vscode.Location[],
  placeholder: string,
  parameterSignature?: string
) {
  if (locations.length === 1) {
    await revealLocation(locations[0]);
    return;
  }

  const items = locations.map((location) => {
    const relativePath = vscode.workspace.asRelativePath(location.uri, false);
    const line = location.range.start.line + 1;
    return {
      label: `${relativePath}:${line}`,
      description: parameterSignature,
      location,
    };
  });

  const picked = await vscode.window.showQuickPick(items, {
    placeHolder: parameterSignature ? `${placeholder} ${parameterSignature}` : placeholder,
  });
  if (picked) {
    await revealLocation(picked.location);
  }
}

async function revealLocation(location: vscode.Location) {
  const document = await vscode.workspace.openTextDocument(location.uri);
  await vscode.window.showTextDocument(document, { preview: true, selection: location.range });
}

function buildXmlSnippet(methodName: string, parameterSignature?: string): vscode.SnippetString {
  const parameterType = parameterSignature?.slice(1, -1) || 'Object';
  const snippet = new vscode.SnippetString();
  snippet.appendText(`  <select id="${methodName}" parameterType="${parameterType}">\n`);
  snippet.appendText('    SELECT *\n');
  snippet.appendText('    FROM table\n');
  snippet.appendText('    WHERE condition\n');
  snippet.appendText('  </select>\n');
  snippet.appendPlaceholder('');
  return snippet;
}
