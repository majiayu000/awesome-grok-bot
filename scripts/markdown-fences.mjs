// GFM type-6 block tags consume literal HTML until a blank line, even after a closing tag.
const blockTag = /^ {0,3}<\/?(?:address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|fieldset|figcaption|figure|footer|form|frame|frameset|h[1-6]|head|header|hr|html|iframe|legend|li|link|main|menu|menuitem|nav|noframes|ol|optgroup|option|p|param|section|source|summary|table|tbody|td|tfoot|th|thead|title|tr|track|ul)(?=[ \t>]|\/>|$)/i;

// GFM type-7 blocks start with a complete tag on a line by itself. Unlike
// type 6 they cannot interrupt a paragraph. Recognize document-level block
// boundaries known to this lightweight scanner, without treating inline tags as blocks.
const standaloneTag = /^ {0,3}(?:<[A-Za-z][A-Za-z0-9-]*(?:[ \t]+[A-Za-z_:][A-Za-z0-9_.:-]*(?:[ \t]*=[ \t]*(?:[^ \t"'=<>\x60]+|"[^"]*"|'[^']*'))?)*[ \t]*\/?>|<\/[A-Za-z][A-Za-z0-9-]*[ \t]*>)[ \t]*$/;
const rawTag = /^ {0,3}<(?:pre|script|style|textarea)(?=[ \t>]|$)/i;

// A thematic break ends the paragraph; three or more dashes can also end a setext heading.
const thematicBreak = /^ {0,3}(?:(?:-[ \t]*){3,}|(?:\*[ \t]*){3,}|(?:_[ \t]*){3,})$/;

// Keep examples, HTML literal blocks and block comments out of navigable Markdown.
export function outsideFenceLines(markdown) {
  let fence = "";
  let terminator = "";
  let rawHtml = false;
  let blockHtml = false;
  let atBlockBoundary = true;
  return markdown.replaceAll("\r\n", "\n").split("\n").map((line) => {
    if (blockHtml || (!fence && !terminator && !rawHtml &&
        (blockTag.test(line) || (atBlockBoundary && !rawTag.test(line) && standaloneTag.test(line))))) {
      blockHtml = !/^[ \t]*$/.test(line);
      atBlockBoundary = !blockHtml;
      return "";
    }
    // CommonMark type-1 HTML blocks take precedence over Markdown inside them.
    if (rawHtml || (!fence && !terminator && rawTag.test(line))) {
      rawHtml = !/<\/(?:pre|script|style|textarea)>/i.test(line);
      atBlockBoundary = !rawHtml;
      return "";
    }
    // GFM HTML block types 2–5 end at their own delimiter, not a blank line.
    if (!fence && !terminator) {
      const opener = /^ {0,3}(<!--|<\?|<!\[CDATA\[|<![A-Za-z])/.exec(line)?.[1];
      if (opener) terminator = ({ "<!--": "-->", "<?": "?>", "<![CDATA[": "]]>" })[opener] ?? ">";
    }
    if (terminator) {
      if (line.includes(terminator)) terminator = "";
      atBlockBoundary = !terminator;
      return "";
    }
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence) {
      if (marker && marker[1].startsWith(fence) && /^[ \t]*$/.test(marker[2])) fence = "";
      atBlockBoundary = !fence;
      return "";
    }
    if (marker && (marker[1][0] === "~" || !marker[2].includes("`"))) {
      fence = marker[1];
      atBlockBoundary = false;
      return "";
    }
    atBlockBoundary = /^[ \t]*$/.test(line) || /^ {0,3}#{1,6}(?:[ \t]|$)/.test(line) || thematicBreak.test(line);
    return line;
  });
}
