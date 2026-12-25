// G코드와 줄마다의 설명
export function NotesTable({ lines, notes, isToolChange }: { lines: string[]; notes: string[]; isToolChange: RegExp }) {
  return (
    <div className="notes">
      <table>
        <tbody>
          {lines.map((line, i) => (
            <tr key={i} className={isToolChange.test(line) ? 'tc' : undefined}>
              <td className="ln">{i + 1}</td>
              <td className="c">{line}</td>
              <td className="n">{notes[i]}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
