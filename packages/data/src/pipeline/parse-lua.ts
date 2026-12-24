import luaparse from 'luaparse';

export type LuaValue =
  | string
  | number
  | boolean
  | null
  | LuaValue[]
  | { [key: string]: LuaValue };

type AstNode = {
  type: string;
  [key: string]: unknown;
};

function isObjectTable(val: LuaValue): val is { [key: string]: LuaValue } {
  return val !== null && typeof val === 'object' && !Array.isArray(val);
}

/**
 * Safely evaluates a Lua module's return expression into plain JS values using
 * `luaparse` AST traversal (no `eval`, no arbitrary code execution).
 */
export function parseLuaModule(source: string, moduleName = '<lua>'): LuaValue {
  let ast: AstNode;
  try {
    ast = luaparse.parse(source, {
      luaVersion: '5.1',
      comments: false,
      locations: false,
    }) as unknown as AstNode;
  } catch (err) {
    throw new Error(`Lua parse error in ${moduleName}: ${(err as Error).message}`);
  }

  const body = (ast.body as AstNode[]) ?? [];
  const env = new Map<string, LuaValue>();

  for (const stmt of body) {
    if (stmt.type === 'LocalStatement') {
      const vars = (stmt.variables as AstNode[]) ?? [];
      const inits = (stmt.init as AstNode[]) ?? [];
      for (let i = 0; i < vars.length; i++) {
        const name = String(vars[i]!.name);
        const initNode = inits[i];
        env.set(name, initNode ? evalExpr(initNode, env) : null);
      }
    } else if (stmt.type === 'AssignmentStatement') {
      const vars = (stmt.variables as AstNode[]) ?? [];
      const inits = (stmt.init as AstNode[]) ?? [];
      for (let i = 0; i < vars.length; i++) {
        const target = vars[i]!;
        const value = inits[i] ? evalExpr(inits[i]!, env) : null;
        if (target.type === 'Identifier') {
          env.set(String(target.name), value);
        } else if (target.type === 'MemberExpression') {
          const base = evalExpr(target.base as AstNode, env);
          if (isObjectTable(base)) {
            const key = String((target.identifier as AstNode).name);
            base[key] = value;
          }
        } else if (target.type === 'IndexExpression') {
          const base = evalExpr(target.base as AstNode, env);
          const idx = evalExpr(target.index as AstNode, env);
          if (isObjectTable(base) && idx !== null) {
            base[String(idx)] = value;
          }
        }
      }
    } else if (stmt.type === 'ReturnStatement') {
      const args = (stmt.arguments as AstNode[]) ?? [];
      if (args.length === 0) return null;
      return evalExpr(args[0]!, env);
    }
  }

  throw new Error(`Lua module ${moduleName} did not contain a return statement`);
}

function evalExpr(node: AstNode, env: Map<string, LuaValue>): LuaValue {
  switch (node.type) {
    case 'StringLiteral': {
      // luaparse v0.3 sets `raw` and sometimes leaves `value` null for long strings
      if (typeof node.value === 'string') return node.value;
      const raw = String(node.raw ?? '');
      if (raw.startsWith('"') && raw.endsWith('"')) {
        return unescapeLuaString(raw.slice(1, -1));
      }
      if (raw.startsWith("'") && raw.endsWith("'")) {
        return unescapeLuaString(raw.slice(1, -1));
      }
      const longMatch = raw.match(/^\[(=*)\[([\s\S]*)\]\1\]$/);
      if (longMatch) return longMatch[2]!;
      return raw;
    }

    case 'NumericLiteral':
      return Number(node.value);

    case 'BooleanLiteral':
      return Boolean(node.value);

    case 'NilLiteral':
      return null;

    case 'Identifier': {
      const name = String(node.name);
      return env.has(name) ? (env.get(name) ?? null) : null;
    }

    case 'UnaryExpression': {
      const arg = evalExpr(node.argument as AstNode, env);
      const op = String(node.operator);
      if (op === '-' && typeof arg === 'number') return -arg;
      if (op === 'not') return !arg;
      if (op === '#') {
        if (Array.isArray(arg)) return arg.length;
        if (typeof arg === 'string') return arg.length;
        if (isObjectTable(arg)) return Object.keys(arg).length;
      }
      return null;
    }

    case 'BinaryExpression': {
      const left = evalExpr(node.left as AstNode, env);
      const right = evalExpr(node.right as AstNode, env);
      const op = String(node.operator);
      if (op === '..') {
        return `${left ?? ''}${right ?? ''}`;
      }
      if (typeof left === 'number' && typeof right === 'number') {
        switch (op) {
          case '+':
            return left + right;
          case '-':
            return left - right;
          case '*':
            return left * right;
          case '/':
            return right === 0 ? 0 : left / right;
          case '%':
            return right === 0 ? 0 : left % right;
          case '^':
            return Math.pow(left, right);
        }
      }
      if (op === 'or') return left || right;
      if (op === 'and') return left && right;
      return null;
    }

    case 'LogicalExpression': {
      const left = evalExpr(node.left as AstNode, env);
      const op = String(node.operator);
      if (op === 'or') {
        return left !== null && left !== false ? left : evalExpr(node.right as AstNode, env);
      }
      if (op === 'and') {
        return left === null || left === false ? left : evalExpr(node.right as AstNode, env);
      }
      return null;
    }

    case 'MemberExpression': {
      const base = evalExpr(node.base as AstNode, env);
      const key = String((node.identifier as AstNode).name);
      if (isObjectTable(base)) {
        return base[key] ?? null;
      }
      return null;
    }

    case 'IndexExpression': {
      const base = evalExpr(node.base as AstNode, env);
      const idx = evalExpr(node.index as AstNode, env);
      if (Array.isArray(base) && typeof idx === 'number') {
        return base[idx - 1] ?? null;
      }
      if (isObjectTable(base) && idx !== null) {
        return base[String(idx)] ?? null;
      }
      return null;
    }

    case 'CallExpression': {
      // Handle safe helpers like `math.huge` or ignore `require(...)` calls cleanly
      return null;
    }

    case 'TableConstructorExpression': {
      const fields = (node.fields as AstNode[]) ?? [];
      if (fields.length === 0) return {};

      const isPureArray = fields.every((f) => f.type === 'TableValue');
      if (isPureArray) {
        const arr: LuaValue[] = [];
        for (const f of fields) {
          const val = evalExpr(f.value as AstNode, env);
          arr.push(val);
        }
        return arr;
      }

      const obj: { [key: string]: LuaValue } = {};
      let arrayIndex = 1;
      for (const f of fields) {
        if (f.type === 'TableKeyString') {
          const key = String((f.key as AstNode).name);
          obj[key] = evalExpr(f.value as AstNode, env);
        } else if (f.type === 'TableKey') {
          const key = evalExpr(f.key as AstNode, env);
          if (key !== null) {
            obj[String(key)] = evalExpr(f.value as AstNode, env);
          }
        } else if (f.type === 'TableValue') {
          obj[String(arrayIndex)] = evalExpr(f.value as AstNode, env);
          arrayIndex++;
        }
      }
      return obj;
    }

    default:
      return null;
  }
}

function unescapeLuaString(s: string): string {
  return s.replace(/\\([\\'"nrtabfv0-9])/g, (_, ch: string) => {
    switch (ch) {
      case 'n':
        return '\n';
      case 'r':
        return '\r';
      case 't':
        return '\t';
      case 'a':
        return '\x07';
      case 'b':
        return '\b';
      case 'f':
        return '\f';
      case 'v':
        return '\v';
      case '\\':
        return '\\';
      case '"':
        return '"';
      case "'":
        return "'";
      default:
        return ch;
    }
  });
}
