import * as vscode from 'vscode';

export interface JavaMapperMethod {
  readonly name: string;
  readonly range: vscode.Range;
  readonly signature: string;
  readonly parameterTypes: string[];
  readonly parameterSignature: string;
}

export interface JavaMapperParseResult {
  readonly namespace: string;
  readonly methods: JavaMapperMethod[];
}

export interface XmlMapperStatement {
  readonly id: string;
  readonly tagName: string;
  readonly range: vscode.Range;
  readonly parameterSignature?: string;
}

export interface XmlMapperParseResult {
  readonly namespace: string;
  readonly statements: XmlMapperStatement[];
}

export type MapperKey = string;

export function createMapperKey(namespace: string, methodName: string, parameterSignature?: string): MapperKey {
  const base = `${namespace}.${methodName}`;
  if (parameterSignature && parameterSignature.length) {
    return `${base}|${parameterSignature}`;
  }
  return base;
}
