// A reviver sees only the last occurrence of each key. Check decoded names
// per object and limit nesting before letting JSON.parse build the full tree.
export function parseStrictJSON(text, onRootKey) {
  const stack = [];
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '{' || ch === '[') {
      if (stack.length >= 128) throw SyntaxError('Excessive JSON nesting.');
      stack.push(ch === '{' ? new Set() : null);
    } else if (ch === '}' || ch === ']') {
      stack.pop();
    } else if (ch === '"') {
      const start = i;
      while (++i < text.length && text[i] !== '"') {
        if (text[i] === '\\') i++;
      }
      if (i >= text.length) throw SyntaxError('Unterminated JSON string.');
      const end = i + 1;
      while (/\s/.test(text[i + 1])) i++;
      if (text[i + 1] !== ':') continue;
      const keys = stack.at(-1);
      if (!keys) throw SyntaxError('Unexpected JSON key.');
      const key = JSON.parse(text.slice(start, end));
      if (keys.has(key)) throw SyntaxError('Duplicate JSON field.');
      keys.add(key);
      // The offset immediately after the colon preserves the original value
      // spelling, even for an escaped key. JSON.parse still validates syntax.
      if (stack.length === 1) onRootKey?.(key, i + 2);
    }
  }
  return JSON.parse(text);
}
