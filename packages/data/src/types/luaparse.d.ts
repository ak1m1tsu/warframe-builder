declare module 'luaparse' {
  export interface ParseOptions {
    luaVersion?: '5.1' | '5.2' | '5.3' | 'LuaJIT';
    comments?: boolean;
    locations?: boolean;
  }
  export function parse(code: string, options?: ParseOptions): {
    type: 'Chunk';
    body: unknown[];
  };
  const luaparse: { parse: typeof parse };
  export default luaparse;
}
