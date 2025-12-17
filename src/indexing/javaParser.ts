import * as vscode from 'vscode';
import { JavaMapperMethod, JavaMapperParseResult } from './types';

const PACKAGE_REGEX = /^\s*package\s+([\w\.]+)\s*;/m;
const INTERFACE_REGEX = /^\s*(?:public\s+)?interface\s+(\w+)/m;

export function parseJavaMapper(
  document: vscode.TextDocument,
  outputChannel?: vscode.OutputChannel
): JavaMapperParseResult | undefined {
  const text = document.getText();
  const packageMatch = text.match(PACKAGE_REGEX);
  const interfaceMatch = text.match(INTERFACE_REGEX);

  if (!interfaceMatch) {
    outputChannel?.appendLine(`[WARN] 未找到 interface 声明: ${document.fileName}`);
    return undefined;
  }

  const packageName = packageMatch ? packageMatch[1] : undefined;
  const interfaceName = interfaceMatch[1];
  const namespace = packageName ? `${packageName}.${interfaceName}` : interfaceName;

  const methods = collectMethods(document, outputChannel);
  if (!methods.length) {
    outputChannel?.appendLine(`[WARN] 接口 ${namespace} 无可索引方法`);
    return undefined;
  }

  return {
    namespace,
    methods,
  };
}

function collectMethods(
  document: vscode.TextDocument,
  outputChannel?: vscode.OutputChannel
): JavaMapperMethod[] {
  const results: JavaMapperMethod[] = [];
  let buffer = '';
  let signatureStart = -1;
  let inBlockComment = false;

  for (let line = 0; line < document.lineCount; line++) {
    const rawLine = document.lineAt(line).text;
    const processed = stripLineComments(rawLine, inBlockComment);
    inBlockComment = processed.inBlockComment;
    const content = processed.content.trim();

    if (inBlockComment) {
      continue;
    }
    if (!content) {
      continue;
    }

    if (content.startsWith('@') && signatureStart === -1) {
      continue;
    }

    if (signatureStart === -1) {
      const parenIndex = content.indexOf('(');
      if (parenIndex === -1) {
        continue;
      }
      const assignmentIndex = content.indexOf('=');
      if (assignmentIndex !== -1 && assignmentIndex < parenIndex) {
        continue;
      }
      if (/\b(class|interface|enum|record)\b/.test(content)) {
        continue;
      }
      signatureStart = line;
      buffer = processed.content;
    } else {
      buffer += `\n${processed.content}`;
    }

    if (content.includes(';')) {
      const method = buildMethod(document, buffer, signatureStart, line);
      if (method) {
        results.push(method);
      }
      buffer = '';
      signatureStart = -1;
    }
  }

  return results;
}

type StripResult = {
  content: string;
  inBlockComment: boolean;
};

function stripLineComments(line: string, inBlockComment: boolean): StripResult {
  let result = '';
  let i = 0;
  let insideBlock = inBlockComment;

  while (i < line.length) {
    if (!insideBlock && line.startsWith('//', i)) {
      break;
    }
    if (!insideBlock && line.startsWith('/*', i)) {
      insideBlock = true;
      i += 2;
      continue;
    }
    if (insideBlock) {
      const end = line.indexOf('*/', i);
      if (end === -1) {
        // 整行都在块注释中
        return { content: '', inBlockComment: true };
      }
      insideBlock = false;
      i = end + 2;
      continue;
    }
    result += line[i];
    i++;
  }

  return { content: result, inBlockComment: insideBlock };
}

function buildMethod(
  document: vscode.TextDocument,
  signature: string,
  startLine: number,
  endLine: number
): JavaMapperMethod | undefined {
  const signatureText = signature.replace(/\s+/g, ' ').trim();
  if (!signatureText.endsWith(';')) {
    return undefined;
  }
  if (/\b(default|static|private)\b/.test(signatureText)) {
    return undefined;
  }

  const methodNameMatch = signatureText.match(/([A-Za-z_][$\w]*)\s*\(/);
  if (!methodNameMatch) {
    return undefined;
  }
  const methodName = methodNameMatch[1];

  const parameterSection = extractParameterSection(signature);
  const parameterTypes = parseParameterTypes(parameterSection);
  const parameterSignature = buildParameterSignature(parameterTypes);

  const range = locateMethodRange(document, methodName, startLine, endLine);

  return {
    name: methodName,
    range,
    signature: signatureText,
    parameterTypes,
    parameterSignature,
  };
}

function locateMethodRange(
  document: vscode.TextDocument,
  methodName: string,
  startLine: number,
  endLine: number
): vscode.Range {
  for (let line = startLine; line <= endLine; line++) {
    const text = document.lineAt(line).text;
    const index = text.indexOf(methodName);
    if (index >= 0) {
      const start = new vscode.Position(line, index);
      const end = new vscode.Position(line, index + methodName.length);
      return new vscode.Range(start, end);
    }
  }

  const start = new vscode.Position(startLine, 0);
  const end = new vscode.Position(endLine, document.lineAt(endLine).text.length);
  return new vscode.Range(start, end);
}

function extractParameterSection(signature: string): string {
  const start = signature.indexOf('(');
  if (start === -1) {
    return '';
  }
  let depth = 0;
  for (let i = start; i < signature.length; i++) {
    const char = signature[i];
    if (char === '(') {
      depth++;
      continue;
    }
    if (char === ')') {
      depth--;
      if (depth === 0) {
        return signature.slice(start + 1, i);
      }
    }
  }
  return '';
}

function parseParameterTypes(section: string): string[] {
  const params = splitParameters(section);
  return params
    .map((param) => normalizeParameterType(param))
    .filter((param): param is string => Boolean(param));
}

function splitParameters(section: string): string[] {
  const result: string[] = [];
  let current = '';
  let angleDepth = 0;
  let parenDepth = 0;
  let braceDepth = 0;

  for (let i = 0; i < section.length; i++) {
    const char = section[i];
    if (char === '<') {
      angleDepth++;
    } else if (char === '>') {
      if (angleDepth > 0) {
        angleDepth--;
      }
    } else if (char === '(') {
      parenDepth++;
    } else if (char === ')') {
      if (parenDepth > 0) {
        parenDepth--;
      }
    } else if (char === '{') {
      braceDepth++;
    } else if (char === '}') {
      if (braceDepth > 0) {
        braceDepth--;
      }
    }

    if (char === ',' && angleDepth === 0 && parenDepth === 0 && braceDepth === 0) {
      result.push(current);
      current = '';
      continue;
    }

    current += char;
  }

  if (current.trim().length) {
    result.push(current);
  }

  return result;
}

function normalizeParameterType(param: string): string | undefined {
  let cleaned = param.trim();
  if (!cleaned) {
    return undefined;
  }

  // 移除注解
  cleaned = cleaned.replace(/@[^\s]+(?:\s*\([^)]*\))?\s*/g, '');
  // 移除修饰符
  cleaned = cleaned.replace(/\b(final|volatile|transient)\s+/g, '');

  // 移除形参名
  cleaned = cleaned.replace(/\s+[\w$]+$/g, '');

  cleaned = cleaned.replace(/\s+/g, ' ').trim();

  if (!cleaned) {
    return undefined;
  }

  // 标准化包名，保留类型简单名称
  cleaned = cleaned.replace(/([\w$]+\.)+([\w$]+)/g, '$2');

  // 规范逗号与尖括号间距
  cleaned = cleaned.replace(/\s*,\s*/g, ', ');
  cleaned = cleaned.replace(/\s*<\s*/g, '<');
  cleaned = cleaned.replace(/\s*>\s*/g, '>');

  return cleaned;
}

function buildParameterSignature(parameters: string[]): string {
  if (!parameters.length) {
    return '()';
  }
  return `(${parameters.join(', ')})`;
}
