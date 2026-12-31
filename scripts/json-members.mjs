/** Parse JSON without silently collapsing repeated object member names. */
export function parseUniqueJson(text) {
  // Let the platform parser validate the full grammar first. Scan only string
  // and structural tokens afterward, so quoted punctuation is not mistaken
  // for syntax and numeric handling stays identical to JSON.parse.
  const value = JSON.parse(text);
  const stack = [];
  for (const [token] of text.matchAll(/"(?:[^"\\]|\\[\s\S])*"|[{}\[\],]/g)) {
    if (token === "{") {
      stack.push({ keys: new Set(), expectingKey: true });
    } else if (token === "[") {
      stack.push(null);
    } else if (token === "}" || token === "]") {
      stack.pop();
    } else {
      const object = stack.at(-1);
      if (!object) continue;
      if (token === ",") {
        object.expectingKey = true;
      } else if (object.expectingKey) {
        const key = JSON.parse(token);
        if (object.keys.has(key)) throw new SyntaxError(`Duplicate JSON member ${JSON.stringify(key)}`);
        object.keys.add(key);
        object.expectingKey = false;
      }
    }
  }
  return value;
}
