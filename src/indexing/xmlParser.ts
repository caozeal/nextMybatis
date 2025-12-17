import * as vscode from 'vscode';
import { XmlMapperParseResult, XmlMapperStatement } from './types';

const NAMESPACE_REGEX = /<mapper[^>]*\bnamespace\s*=\s*(['"])([^'"\s]+)\1/;
const STATEMENT_REGEX = /<(select|insert|update|delete)\b[^>]*\bid\s*=\s*(['"])([^'"\s]+)\2/gi;

export function parseXmlMapper(
  document: vscode.TextDocument,
  outputChannel?: vscode.OutputChannel
): XmlMapperParseResult | undefined {
  const text = document.getText();
  const namespaceMatch = text.match(NAMESPACE_REGEX);
  if (!namespaceMatch) {
    outputChannel?.appendLine(`[WARN] XML 缺少 namespace 属性: ${document.fileName}`);
    return undefined;
  }
  const namespace = namespaceMatch[2];
  outputChannel?.appendLine(`[INFO] 解析 XML namespace: ${namespace}`);
  const statements = collectStatements(document, text);
  if (!statements.length) {
    return undefined;
  }
  return {
    namespace,
    statements,
  };
}

function collectStatements(document: vscode.TextDocument, text: string): XmlMapperStatement[] {
  const results: XmlMapperStatement[] = [];
  let match: RegExpExecArray | null;
  while ((match = STATEMENT_REGEX.exec(text))) {
    const tagName = match[1];
    const id = match[3];
    const statementText = match[0];
    const attrMatch = /\bid\s*=\s*(['"])/i.exec(statementText);
    if (!attrMatch) {
      continue;
    }
    const attrOffset = attrMatch.index + attrMatch[0].length;
    const valueStart = match.index + attrOffset;
    const start = document.positionAt(valueStart);
    const end = document.positionAt(valueStart + id.length);
    const parameterSignature = extractParameterSignature(statementText);
    results.push({
      id,
      tagName,
      range: new vscode.Range(start, end),
      parameterSignature,
    });
  }
  return results;
}

function extractParameterSignature(statementText: string): string | undefined {
  const parameterTypeMatch = statementText.match(/\bparameterType\s*=\s*(['"])([^'"\s]+)\1/i);
  if (!parameterTypeMatch) {
    return undefined;
  }
  const normalized = normalizeType(parameterTypeMatch[2]);
  if (!normalized) {
    return undefined;
  }
  return `(${normalized})`;
}

function normalizeType(value: string): string {
  let cleaned = value.trim();
  if (!cleaned) {
    return cleaned;
  }
  cleaned = cleaned.replace(/([\w$]+\.)+([\w$]+)/g, '$2');
  return cleaned;
}
