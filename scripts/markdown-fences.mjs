// GFM type-6 block tags consume literal HTML until a blank line, even after a closing tag.
const blockTag = /^ {0,3}<\/?(?:address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|fieldset|figcaption|figure|footer|form|frame|frameset|h[1-6]|head|header|hr|html|iframe|legend|li|link|main|menu|menuitem|nav|noframes|ol|optgroup|option|p|param|section|source|summary|table|tbody|td|tfoot|th|thead|title|tr|track|ul)(?=[ \t>]|\/>|$)/i;

// Keep examples, HTML literal blocks and block comments out of navigable Markdown.
export function outsideFenceLines(markdown) {
  let fence = "";
  let terminator = "";
  let rawHtml = false;
  let blockHtml = false;
  return markdown.replaceAll("\r\n", "\n").split("\n").map((line) => {
    if (blockHtml || (!fence && !terminator && !rawHtml && blockTag.test(line))) {
      blockHtml = !/^[ \t]*$/.test(line);
      return "";
    }
    // CommonMark type-1 HTML blocks take precedence over Markdown inside them.
    if (rawHtml || (!fence && !terminator && /^ {0,3}<(?:pre|script|style|textarea)(?=[ \t>]|$)/i.test(line))) {
      rawHtml = !/<\/(?:pre|script|style|textarea)>/i.test(line);
      return "";
    }
    // GFM HTML block types 2–5 end at their own delimiter, not a blank line.
    if (!fence && !terminator) {
      const opener = /^ {0,3}(<!--|<\?|<!\[CDATA\[|<![A-Za-z])/.exec(line)?.[1];
      if (opener) terminator = ({ "<!--": "-->", "<?": "?>", "<![CDATA[": "]]>" })[opener] ?? ">";
    }
    if (terminator) {
      if (line.includes(terminator)) terminator = "";
      return "";
    }
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence) {
      if (marker && marker[1].startsWith(fence) && /^[ \t]*$/.test(marker[2])) fence = "";
      return "";
    }
    if (marker && (marker[1][0] === "~" || !marker[2].includes("`"))) {
      fence = marker[1];
      return "";
    }
    return line;
  });
}
