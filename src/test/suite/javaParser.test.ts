import * as assert from 'assert';
import * as vscode from 'vscode';
import { parseJavaMapper } from '../../indexing/javaParser';

suite('Java Mapper Parser', () => {
  async function parse(content: string) {
    const document = await vscode.workspace.openTextDocument({ language: 'java', content });
    return parseJavaMapper(document);
  }

  test('解析基本的 Mapper 接口', async () => {
    const result = await parse(`package demo.mapper;

public interface UserMapper {
    User findById(Long id);
    int insert(User user);
}`);
    assert.ok(result);
    assert.strictEqual(result?.namespace, 'demo.mapper.UserMapper');
    assert.strictEqual(result?.methods.length, 2);
    assert.strictEqual(result?.methods[0].name, 'findById');
    assert.strictEqual(result?.methods[0].parameterSignature, '(Long)');
  });

  test('忽略 default 与 static 方法', async () => {
    const result = await parse(`package demo;

public interface MixedMapper {
    User selectOne(Long id);
    default void log() {}
    static void helper() {}
}`);
    assert.ok(result);
    assert.strictEqual(result?.methods.length, 1);
    assert.strictEqual(result?.methods[0].name, 'selectOne');
    assert.strictEqual(result?.methods[0].parameterSignature, '(Long)');
  });

  test('支持带注解与多行签名', async () => {
    const result = await parse(`package demo;

public interface MultiLineMapper {
    @Select("select * from user where id = #{id}")
    User selectUser(
        @Param("id") Long id,
        @Param("name") String name
    );
}`);
    assert.ok(result);
    assert.strictEqual(result?.methods.length, 1);
    assert.strictEqual(result?.methods[0].name, 'selectUser');
    assert.strictEqual(result?.methods[0].parameterSignature, '(Long, String)');
  });

  test('支持泛型参数与可变参数', async () => {
    const result = await parse(`package demo;

public interface AdvancedMapper {
    List<User> selectAll();
    int batchInsert(List<User> users);
    int print(String... contents);
}`);
    assert.ok(result);
    const methods = result!.methods;
    assert.strictEqual(methods[0].parameterSignature, '()');
    assert.strictEqual(methods[1].parameterSignature, '(List<User>)');
    assert.strictEqual(methods[2].parameterSignature, '(String...)');
  });
});
