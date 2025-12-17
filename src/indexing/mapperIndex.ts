import * as vscode from 'vscode';
import * as path from 'path';
import { parseJavaMapper } from './javaParser';
import { parseXmlMapper } from './xmlParser';
import { createMapperKey, JavaMapperMethod, MapperKey, XmlMapperStatement } from './types';

const JAVA_GLOB = '**/*Mapper{,Ex}.java';
const XML_GLOB = '**/*Mapper{,Ex}.xml';
const EXCLUDE_GLOB = '{**/node_modules/**,**/.git/**,**/target/**,**/build/**,**/out/**}';

interface JavaFileEntry {
  readonly uri: vscode.Uri;
  readonly namespace: string;
  readonly methods: JavaMapperMethod[];
}

interface XmlFileEntry {
  readonly uri: vscode.Uri;
  readonly namespace: string;
  readonly statements: XmlMapperStatement[];
}

export class MapperIndex implements vscode.Disposable {
  private readonly javaFiles = new Map<string, JavaFileEntry>();
  private readonly xmlFiles = new Map<string, XmlFileEntry>();
  private readonly javaIndex = new Map<MapperKey, vscode.Location[]>();
  private readonly xmlIndex = new Map<MapperKey, vscode.Location[]>();
  private readonly disposables: vscode.Disposable[] = [];
  private initialized = false;
  private refreshLock: Promise<void> = Promise.resolve();

  constructor(private readonly outputChannel?: vscode.OutputChannel) {}

  async initialize(): Promise<void> {
    if (this.initialized) {
      return;
    }
    await this.refresh();
    this.registerListeners();
    this.initialized = true;
  }

  async refresh(): Promise<void> {
    this.refreshLock = this.refreshLock.then(() => this.performRefresh());
    return this.refreshLock;
  }

  private async performRefresh(): Promise<void> {
    const startTime = Date.now();
    this.outputChannel?.appendLine('[INFO] 开始刷新 Mapper 索引');

    this.javaFiles.clear();
    this.xmlFiles.clear();
    this.javaIndex.clear();
    this.xmlIndex.clear();

    const javaUris = await vscode.workspace.findFiles(JAVA_GLOB, EXCLUDE_GLOB);
    const xmlUris = await vscode.workspace.findFiles(XML_GLOB, EXCLUDE_GLOB);

    for (const uri of javaUris) {
      await this.indexJavaFile(uri);
    }
    for (const uri of xmlUris) {
      await this.indexXmlFile(uri);
    }

    const durationMs = Date.now() - startTime;
    let xmlLocationCount = 0;
    for (const locations of this.xmlIndex.values()) {
      xmlLocationCount += locations.length;
    }
    this.outputChannel?.appendLine(
      `[INFO] 索引刷新完成: ${this.javaIndex.size} 个 Java 接口, ${xmlLocationCount} 个 XML 语句, 耗时 ${durationMs}ms`
    );
  }

  dispose(): void {
    while (this.disposables.length) {
      const disposable = this.disposables.pop();
      disposable?.dispose();
    }
  }

  getJavaLocations(namespace: string, methodName: string, parameterSignature?: string): vscode.Location[] {
    if (parameterSignature) {
      const signatureKey = createMapperKey(namespace, methodName, parameterSignature);
      const signatureLocations = this.javaIndex.get(signatureKey);
      if (signatureLocations?.length) {
        return signatureLocations;
      }
    }
    const key = createMapperKey(namespace, methodName);
    return this.javaIndex.get(key) ?? [];
  }

  getXmlLocations(namespace: string, methodName: string, parameterSignature?: string): vscode.Location[] {
    const attemptedSignature = Boolean(parameterSignature);
    if (parameterSignature) {
      const signatureKey = createMapperKey(namespace, methodName, parameterSignature);
      const signatureLocations = this.xmlIndex.get(signatureKey);
      if (signatureLocations?.length) {
        return signatureLocations;
      }
    }
    const key = createMapperKey(namespace, methodName);
    const locations = this.xmlIndex.get(key) ?? [];
    if (!locations.length) {
      this.outputChannel?.appendLine(`[INFO] 未找到 XML 映射: ${key}${attemptedSignature ? '，已尝试签名' : ''}`);
    }
    return locations;
  }

  async prepareXmlInsertion(
    namespace: string
  ): Promise<{ location: vscode.Location; insertPosition: vscode.Position } | undefined> {
    const entry = [...this.xmlFiles.values()].find((file) => file.namespace === namespace);
    if (!entry) {
      return undefined;
    }
    const document = await vscode.workspace.openTextDocument(entry.uri);
    const text = document.getText();
    const closingIndex = text.lastIndexOf('</mapper>');
    const insertOffset = closingIndex >= 0 ? closingIndex : text.length;
    const insertPosition = document.positionAt(insertOffset);
    const location = new vscode.Location(entry.uri, new vscode.Range(insertPosition, insertPosition));
    return { location, insertPosition };
  }

  async reindexDocument(document: vscode.TextDocument): Promise<void> {
    try {
      if (document.languageId === 'java' && isJavaMapperPath(document.fileName)) {
        await this.indexJavaFile(document.uri, document);
      } else if (document.languageId === 'xml' && isXmlMapperPath(document.fileName)) {
        await this.indexXmlFile(document.uri, document);
      }
    } catch (error) {
      const fileName = path.basename(document.fileName || document.uri.fsPath);
      const reason = error instanceof Error ? error.message : String(error);
      this.outputChannel?.appendLine(`[ERROR] 重新索引失败: ${fileName}，原因: ${reason}`);
      throw error;
    }
  }

  private registerListeners() {
    this.disposables.push(
      vscode.workspace.onDidSaveTextDocument((doc) => {
        void this.reindexDocument(doc).catch((error) => {
          this.outputChannel?.appendLine(`刷新 Mapper 索引失败: ${String(error)}`);
          console.error('刷新 Mapper 索引失败', error);
        });
      }),
      vscode.workspace.onDidCreateFiles((event) => {
        void Promise.all(event.files.map((uri) => this.reindexUri(uri))).catch((error) => {
          this.outputChannel?.appendLine(`创建文件后刷新 Mapper 索引失败: ${String(error)}`);
          console.error('创建文件后刷新 Mapper 索引失败', error);
        });
      }),
      vscode.workspace.onDidDeleteFiles((event) => {
        for (const uri of event.files) {
          this.removeUri(uri);
        }
      })
    );
  }

  private async reindexUri(uri: vscode.Uri) {
    if (isJavaMapperPath(uri.fsPath)) {
      await this.indexJavaFile(uri);
    } else if (isXmlMapperPath(uri.fsPath)) {
      await this.indexXmlFile(uri);
    }
  }

  private async indexJavaFile(uri: vscode.Uri, providedDocument?: vscode.TextDocument) {
    try {
      const document = providedDocument ?? (await vscode.workspace.openTextDocument(uri));
      if (!isJavaMapperPath(uri.fsPath)) {
        this.removeJavaFile(uri);
        return;
      }

      const parsed = (parseJavaMapper as unknown as (
        document: vscode.TextDocument,
        outputChannel?: vscode.OutputChannel
      ) => ReturnType<typeof parseJavaMapper>)(document, this.outputChannel);

      if (!parsed) {
        this.removeJavaFile(uri);
        return;
      }
      this.storeJavaEntry({ uri, namespace: parsed.namespace, methods: parsed.methods });
      this.outputChannel?.appendLine(`[INFO] 索引 Java 文件: ${parsed.namespace}（${parsed.methods.length}）`);
    } catch (error) {
      const fileName = path.basename(uri.fsPath);
      const reason = error instanceof Error ? error.message : String(error);
      this.outputChannel?.appendLine(`[ERROR] 索引 Java 文件失败: ${fileName}，原因: ${reason}`);
      console.error('索引 Java 文件失败', { uri: uri.toString(), error });
      this.removeJavaFile(uri);
    }
  }

  private async indexXmlFile(uri: vscode.Uri, providedDocument?: vscode.TextDocument) {
    try {
      const document = providedDocument ?? (await vscode.workspace.openTextDocument(uri));
      if (!isXmlMapperPath(uri.fsPath)) {
        this.removeXmlFile(uri);
        return;
      }

      const parsed = (parseXmlMapper as unknown as (
        document: vscode.TextDocument,
        outputChannel?: vscode.OutputChannel
      ) => ReturnType<typeof parseXmlMapper>)(document, this.outputChannel);

      if (!parsed) {
        this.removeXmlFile(uri);
        return;
      }
      this.storeXmlEntry({ uri, namespace: parsed.namespace, statements: parsed.statements });
      this.outputChannel?.appendLine(`[INFO] 索引 XML 文件: ${parsed.namespace}（${parsed.statements.length}）`);
    } catch (error) {
      const fileName = path.basename(uri.fsPath);
      const reason = error instanceof Error ? error.message : String(error);
      this.outputChannel?.appendLine(`[ERROR] 索引 XML 文件失败: ${fileName}，原因: ${reason}`);
      console.error('索引 XML 文件失败', { uri: uri.toString(), error });
      this.removeXmlFile(uri);
    }
  }

  private storeJavaEntry(entry: JavaFileEntry) {
    const key = entry.uri.toString();
    this.removeJavaFile(entry.uri);
    this.javaFiles.set(key, entry);
    for (const method of entry.methods) {
      const baseKey = createMapperKey(entry.namespace, method.name);
      this.addLocation(this.javaIndex, baseKey, entry.uri, method.range);

      if (method.parameterSignature) {
        const signatureKey = createMapperKey(entry.namespace, method.name, method.parameterSignature);
        this.addLocation(this.javaIndex, signatureKey, entry.uri, method.range);
      }
    }
  }

  private storeXmlEntry(entry: XmlFileEntry) {
    const key = entry.uri.toString();
    this.removeXmlFile(entry.uri);
    this.xmlFiles.set(key, entry);
    for (const statement of entry.statements) {
      const baseKey = createMapperKey(entry.namespace, statement.id);
      this.addLocation(this.xmlIndex, baseKey, entry.uri, statement.range);

      if (statement.parameterSignature) {
        const signatureKey = createMapperKey(entry.namespace, statement.id, statement.parameterSignature);
        this.addLocation(this.xmlIndex, signatureKey, entry.uri, statement.range);
      }
    }
  }

  private addLocation(
    index: Map<MapperKey, vscode.Location[]>,
    key: MapperKey,
    uri: vscode.Uri,
    range: vscode.Range
  ) {
    const locations = index.get(key) ?? [];
    locations.push(new vscode.Location(uri, range));
    index.set(key, locations);
  }

  private removeUri(uri: vscode.Uri) {
    if (isJavaMapperPath(uri.fsPath)) {
      this.removeJavaFile(uri);
    }
    if (isXmlMapperPath(uri.fsPath)) {
      this.removeXmlFile(uri);
    }
  }

  private removeJavaFile(uri: vscode.Uri) {
    const key = uri.toString();
    const existing = this.javaFiles.get(key);
    if (!existing) {
      return;
    }
    this.javaFiles.delete(key);
    for (const method of existing.methods) {
      this.removeLocation(this.javaIndex, createMapperKey(existing.namespace, method.name), key);
      if (method.parameterSignature) {
        this.removeLocation(
          this.javaIndex,
          createMapperKey(existing.namespace, method.name, method.parameterSignature),
          key
        );
      }
    }
  }

  private removeXmlFile(uri: vscode.Uri) {
    const key = uri.toString();
    const existing = this.xmlFiles.get(key);
    if (!existing) {
      return;
    }
    this.xmlFiles.delete(key);
    for (const statement of existing.statements) {
      this.removeLocation(this.xmlIndex, createMapperKey(existing.namespace, statement.id), key);
      if (statement.parameterSignature) {
        this.removeLocation(
          this.xmlIndex,
          createMapperKey(existing.namespace, statement.id, statement.parameterSignature),
          key
        );
      }
    }
  }

  private removeLocation(index: Map<MapperKey, vscode.Location[]>, key: MapperKey, uriKey: string) {
    const locations = index.get(key);
    if (!locations) {
      return;
    }
    const filtered = locations.filter((loc) => loc.uri.toString() !== uriKey);
    if (filtered.length) {
      index.set(key, filtered);
    } else {
      index.delete(key);
    }
  }
}

function isJavaMapperPath(path: string): boolean {
  return /Mapper\.java$/i.test(path) || /MapperEx\.java$/i.test(path);
}

function isXmlMapperPath(path: string): boolean {
  return /Mapper\.xml$/i.test(path) || /MapperEx\.xml$/i.test(path);
}
