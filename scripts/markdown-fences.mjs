// Blank out fenced examples and block HTML comments without shifting source line numbers.
export function outsideFenceLines(markdown) {
  let fence = "";
  let comment = false;
  return markdown.replaceAll("\r\n", "\n").split("\n").map((line) => {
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
