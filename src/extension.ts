import * as vscode from 'vscode';
import { MapperIndex } from './indexing/mapperIndex';
import { JavaMapperCodeLensProvider } from './providers/javaCodeLensProvider';
import { XmlMapperCodeLensProvider } from './providers/xmlCodeLensProvider';

let mapperIndex: MapperIndex | undefined;

export async function activate(context: vscode.ExtensionContext) {
  mapperIndex = new MapperIndex();
  await mapperIndex.initialize();

  const javaLensProvider = new JavaMapperCodeLensProvider(() => mapperIndex!);
  const xmlLensProvider = new XmlMapperCodeLensProvider(() => mapperIndex!);

  const javaLensRegistration = vscode.languages.registerCodeLensProvider(
    { language: 'java', scheme: 'file' },
    javaLensProvider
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

  const helloCommand = vscode.commands.registerCommand('nextmybatis-extension.helloWorld', () => {
    vscode.window.showInformationMessage('Hello from NextMybatis Extension!');
  });

  context.subscriptions.push(
    javaLensRegistration,
    xmlLensRegistration,
    refreshCommand,
    gotoXmlCommand,
    gotoJavaCommand,
    helloCommand,
    mapperIndex
  );
}

export function deactivate() {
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
  const editor = await vscode.window.showTextDocument(document, { preview: true });
  editor.revealRange(location.range, vscode.TextEditorRevealType.InCenter);
  editor.selection = new vscode.Selection(location.range.start, location.range.end);
}
