/**
 * JSON Schema のうち、`schemas/*.schema.json` で実際に使われている範囲だけを検証する自前実装。
 * `Config`（#8）が起動時に4つの JSON を検証し、不整合があれば起動を止めるために使う想定。
 * 外部ライブラリ（ajv 等）は禁止のため、draft 2020-12 の全機能ではなく必要なキーワードのみ扱う。
 *
 * 対応キーワード: type, enum, required, additionalProperties, properties, items,
 * minItems, maxItems, minLength, maxLength, pattern, minimum, maximum,
 * exclusiveMinimum, exclusiveMaximum, $ref（同一ドキュメント内の `#/$defs/...` のみ）。
 * 非対応: allOf/if/then/oneOf/anyOf/not, $ref の外部ドキュメント参照, format, const。
 * towers.schema.json の `level.allOf` はこの非対応に該当する（splashRadius の下限をわずかに
 * 補強するだけの補助制約のため、構造検証としては properties 側の minimum で代替できる）。
 */

export type JsonSchemaType = 'object' | 'array' | 'string' | 'number' | 'integer' | 'boolean' | 'null';

export interface JsonSchema {
  readonly type?: JsonSchemaType | readonly JsonSchemaType[];
  readonly enum?: readonly unknown[];
  readonly required?: readonly string[];
  readonly additionalProperties?: boolean;
  readonly properties?: Readonly<Record<string, JsonSchema>>;
  readonly items?: JsonSchema;
  readonly minItems?: number;
  readonly maxItems?: number;
  readonly minLength?: number;
  readonly maxLength?: number;
  readonly pattern?: string;
  readonly minimum?: number;
  readonly maximum?: number;
  readonly exclusiveMinimum?: number;
  readonly exclusiveMaximum?: number;
  readonly $ref?: string;
  readonly $defs?: Readonly<Record<string, JsonSchema>>;
}

export interface ValidationError {
  /** 例: "towers[0].levels[2].splashRadius"。ルート直下の問題は "(root)"。 */
  readonly path: string;
  readonly message: string;
}

export interface ValidationResult {
  readonly valid: boolean;
  readonly errors: readonly ValidationError[];
}

const ROOT_PATH = '(root)';

/** インスタンスを持たない純粋な検証関数の集合。`Config` から静的メソッドとして呼び出す。 */
export class SchemaValidator {
  private constructor() {
    // ユーティリティクラスのため生成しない。
  }

  /** `schema` に対して `data` を検証し、見つかった問題をすべて集めて返す（最初の1件で止めない）。 */
  static validate(schema: JsonSchema, data: unknown): ValidationResult {
    const errors: ValidationError[] = [];
    validateNode(data, schema, schema, ROOT_PATH, errors);
    return { valid: errors.length === 0, errors };
  }

  /**
   * 検証して不正なら例外を投げる。CLAUDE.md の「不整合があればエラー画面を出して起動を止める」を
   * 満たすため、`Config` の読み込み処理はこれを呼ぶだけでよいようにする。
   */
  static assertValid(schema: JsonSchema, data: unknown, label: string): void {
    const result = SchemaValidator.validate(schema, data);
    if (!result.valid) {
      const details = result.errors.map((error) => `  ${error.path}: ${error.message}`).join('\n');
      throw new Error(`SchemaValidator: "${label}" failed validation:\n${details}`);
    }
  }
}

function validateNode(
  data: unknown,
  schema: JsonSchema,
  rootSchema: JsonSchema,
  path: string,
  errors: ValidationError[],
): void {
  const resolved = resolveSchema(schema, rootSchema);

  if (resolved.type !== undefined) {
    const types = Array.isArray(resolved.type) ? resolved.type : [resolved.type];
    if (!types.some((type) => matchesType(data, type))) {
      errors.push({ path, message: `must be of type ${types.join(' | ')}, got ${describeType(data)}` });
      // 型が合っていないと以降のキーワード検証が無意味なノイズになるため、ここで打ち切る。
      return;
    }
  }

  if (resolved.enum !== undefined && !resolved.enum.some((value) => deepEqual(value, data))) {
    errors.push({ path, message: `must be one of ${JSON.stringify(resolved.enum)}` });
  }

  if (typeof data === 'string') {
    validateString(data, resolved, path, errors);
  } else if (typeof data === 'number' && Number.isFinite(data)) {
    validateNumber(data, resolved, path, errors);
  } else if (Array.isArray(data)) {
    validateArray(data, resolved, rootSchema, path, errors);
  } else if (typeof data === 'object' && data !== null) {
    validateObject(data as Record<string, unknown>, resolved, rootSchema, path, errors);
  }
}

function validateObject(
  data: Readonly<Record<string, unknown>>,
  schema: JsonSchema,
  rootSchema: JsonSchema,
  path: string,
  errors: ValidationError[],
): void {
  if (schema.required !== undefined) {
    for (const key of schema.required) {
      if (!(key in data)) {
        errors.push({ path, message: `missing required property "${key}"` });
      }
    }
  }

  const properties = schema.properties ?? {};
  if (schema.additionalProperties === false) {
    for (const key of Object.keys(data)) {
      if (!(key in properties)) {
        errors.push({ path, message: `unexpected property "${key}"` });
      }
    }
  }

  for (const [key, propSchema] of Object.entries(properties)) {
    if (key in data) {
      validateNode(data[key], propSchema, rootSchema, childPath(path, key), errors);
    }
  }
}

function validateArray(
  data: readonly unknown[],
  schema: JsonSchema,
  rootSchema: JsonSchema,
  path: string,
  errors: ValidationError[],
): void {
  if (schema.minItems !== undefined && data.length < schema.minItems) {
    errors.push({ path, message: `must have at least ${schema.minItems} items, got ${data.length}` });
  }
  if (schema.maxItems !== undefined && data.length > schema.maxItems) {
    errors.push({ path, message: `must have at most ${schema.maxItems} items, got ${data.length}` });
  }
  if (schema.items !== undefined) {
    data.forEach((item, index) => {
      validateNode(item, schema.items as JsonSchema, rootSchema, `${path}[${index}]`, errors);
    });
  }
}

function validateString(data: string, schema: JsonSchema, path: string, errors: ValidationError[]): void {
  if (schema.minLength !== undefined && data.length < schema.minLength) {
    errors.push({ path, message: `must have length >= ${schema.minLength}, got ${data.length}` });
  }
  if (schema.maxLength !== undefined && data.length > schema.maxLength) {
    errors.push({ path, message: `must have length <= ${schema.maxLength}, got ${data.length}` });
  }
  if (schema.pattern !== undefined && !new RegExp(schema.pattern).test(data)) {
    errors.push({ path, message: `must match pattern ${schema.pattern}` });
  }
}

function validateNumber(data: number, schema: JsonSchema, path: string, errors: ValidationError[]): void {
  if (schema.minimum !== undefined && data < schema.minimum) {
    errors.push({ path, message: `must be >= ${schema.minimum}, got ${data}` });
  }
  if (schema.maximum !== undefined && data > schema.maximum) {
    errors.push({ path, message: `must be <= ${schema.maximum}, got ${data}` });
  }
  if (schema.exclusiveMinimum !== undefined && data <= schema.exclusiveMinimum) {
    errors.push({ path, message: `must be > ${schema.exclusiveMinimum}, got ${data}` });
  }
  if (schema.exclusiveMaximum !== undefined && data >= schema.exclusiveMaximum) {
    errors.push({ path, message: `must be < ${schema.exclusiveMaximum}, got ${data}` });
  }
}

function matchesType(data: unknown, type: JsonSchemaType): boolean {
  switch (type) {
    case 'object':
      return typeof data === 'object' && data !== null && !Array.isArray(data);
    case 'array':
      return Array.isArray(data);
    case 'string':
      return typeof data === 'string';
    case 'boolean':
      return typeof data === 'boolean';
    case 'null':
      return data === null;
    case 'number':
      return typeof data === 'number' && Number.isFinite(data);
    case 'integer':
      return typeof data === 'number' && Number.isFinite(data) && Number.isInteger(data);
  }
}

/** `$ref` を1段解決する。参照先がさらに `$ref` を持つケースは今のスキーマ群には無いため非対応。 */
function resolveSchema(schema: JsonSchema, rootSchema: JsonSchema): JsonSchema {
  if (schema.$ref === undefined) {
    return schema;
  }
  return resolvePointer(schema.$ref, rootSchema);
}

/** ローカルの JSON Pointer（"#/$defs/tower" など）のみ対応。外部ファイル参照は行わない。 */
function resolvePointer(ref: string, rootSchema: JsonSchema): JsonSchema {
  if (!ref.startsWith('#/')) {
    throw new Error(`SchemaValidator: only local pointers ("#/...") are supported, got "${ref}"`);
  }
  const segments = ref
    .slice(2)
    .split('/')
    .map((segment) => segment.replace(/~1/g, '/').replace(/~0/g, '~'));

  let node: unknown = rootSchema;
  for (const segment of segments) {
    if (typeof node !== 'object' || node === null || !(segment in node)) {
      throw new Error(`SchemaValidator: $ref "${ref}" does not resolve to a schema node`);
    }
    node = (node as Record<string, unknown>)[segment];
  }
  return node as JsonSchema;
}

function childPath(path: string, key: string): string {
  return path === ROOT_PATH ? key : `${path}.${key}`;
}

function describeType(data: unknown): string {
  if (data === null) {
    return 'null';
  }
  if (Array.isArray(data)) {
    return 'array';
  }
  return typeof data;
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) {
    return true;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((value, index) => deepEqual(value, b[index]));
  }
  if (typeof a === 'object' && a !== null && typeof b === 'object' && b !== null) {
    const aKeys = Object.keys(a as Record<string, unknown>);
    const bKeys = Object.keys(b as Record<string, unknown>);
    return (
      aKeys.length === bKeys.length &&
      aKeys.every((key) => deepEqual((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]))
    );
  }
  return false;
}
