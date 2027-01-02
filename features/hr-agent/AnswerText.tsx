// Jawaban model berupa markdown sederhana. Dirender sebagai elemen React (bukan HTML mentah), jadi
// isi database yang kebetulan mirip HTML tetap tampil sebagai teks.

function Inline({ text }: { text: string }) {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, i) => {
    if (/^\*\*[^*]+\*\*$/.test(part)) return <strong key={i} className="font-semibold">{part.slice(2, -2)}</strong>;
    if (/^`[^`]+`$/.test(part)) return <span key={i} className="nums">{part.slice(1, -1)}</span>;
    return part.replace(/<br\s*\/?>/gi, "\n");
  });
}

const isTableRow = (line: string) => line.trim().startsWith("|");
const isDivider = (line: string) => /^[\s|:-]+$/.test(line) && line.includes("-");
const cellsOf = (line: string) => line.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());

export function AnswerText({ text }: { text: string }) {
  const lines = text.split("\n");
  const blocks: React.ReactNode[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (isTableRow(line)) {
      const start = i;
      while (i + 1 < lines.length && isTableRow(lines[i + 1])) i += 1;
      const [header, ...rows] = lines.slice(start, i + 1).filter((l) => !isDivider(l)).map(cellsOf);
      if (!header) continue;
      blocks.push(
        <div key={start} className="overflow-x-auto rounded-md border border-line bg-surface">
          <table className="w-full border-collapse text-left text-[13px]">
            <thead className="bg-surface-2 text-ink-2">
              <tr>{header.map((cell, c) => <th key={c} className="px-3 py-2 font-medium"><Inline text={cell} /></th>)}</tr>
            </thead>
            <tbody>
              {rows.map((cells, r) => (
                <tr key={r} className="border-t border-line">
                  {cells.map((cell, c) => <td key={c} className="whitespace-pre-line px-3 py-2 align-top"><Inline text={cell} /></td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    const item = /^\s*([-*•]|\d+[.)])\s+(.+)$/.exec(line);
    const heading = /^#{1,6}\s+(.+)$/.exec(line);
    if (item) {
      blocks.push(
        <div key={i} className="flex gap-2">
          <span className="nums flex-none text-ink-2">{/\d/.test(item[1]) ? item[1] : "•"}</span>
          <span className="min-w-0 whitespace-pre-line"><Inline text={item[2]} /></span>
        </div>,
      );
    } else if (heading) {
      blocks.push(<p key={i} className="font-semibold"><Inline text={heading[1]} /></p>);
    } else if (line.trim() && !isDivider(line)) {
      blocks.push(<p key={i} className="whitespace-pre-line"><Inline text={line} /></p>);
    }
  }
  return <div className="space-y-2 leading-relaxed">{blocks}</div>;
}
