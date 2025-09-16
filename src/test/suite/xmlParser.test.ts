import * as assert from 'assert';
import * as vscode from 'vscode';
import { parseXmlMapper } from '../../indexing/xmlParser';

suite('XML Mapper Parser', () => {
  async function parse(content: string) {
    const document = await vscode.workspace.openTextDocument({ language: 'xml', content });
    return parseXmlMapper(document);
  }

  test('解析 namespace 与 SQL 节点', async () => {
    const result = await parse(`<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE mapper PUBLIC "-//mybatis.org//DTD Mapper 3.0//EN" "http://mybatis.org/dtd/mybatis-3-mapper.dtd">
<mapper namespace="demo.mapper.UserMapper">
  <select id="findAll">SELECT * FROM user</select>
  <insert id='insertUser' parameterType="com.demo.User">INSERT</insert>
</mapper>`);
    assert.ok(result);
    assert.strictEqual(result?.namespace, 'demo.mapper.UserMapper');
    assert.strictEqual(result?.statements.length, 2);
    assert.strictEqual(result?.statements[0].id, 'findAll');
    assert.strictEqual(result?.statements[1].id, 'insertUser');
    assert.strictEqual(result?.statements[0].parameterSignature, undefined);
    assert.strictEqual(result?.statements[1].parameterSignature, '(User)');
  });

  test('忽略缺少 id 的节点', async () => {
    const result = await parse(`<mapper namespace="demo.TestMapper">
  <select id="selectOne"></select>
  <select>无 id</select>
</mapper>`);
    assert.ok(result);
    assert.strictEqual(result?.statements.length, 1);
    assert.strictEqual(result?.statements[0].id, 'selectOne');
  });
});
