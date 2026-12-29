// Keep examples, HTML literal blocks and block comments out of navigable Markdown.
export function outsideFenceLines(markdown) {
  let fence = "";
  let comment = false;
  let rawHtml = false;
  return markdown.replaceAll("\r\n", "\n").split("\n").map((line) => {
    // CommonMark type-1 HTML blocks take precedence over Markdown inside them.
    if (rawHtml || (!fence && !comment && /^ {0,3}<(?:pre|script|style|textarea)(?=[ \t>]|$)/i.test(line))) {
      rawHtml = !/<\/(?:pre|script|style|textarea)>/i.test(line);
      return "";
    }
    if (comment || (!fence && /^ {0,3}<!--/.test(line))) {
      comment = !line.includes("-->");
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
