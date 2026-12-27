export interface TerminalLine {
  command: string
  output?: string
}

export function Terminal({ lines, className = '' }: { lines: readonly TerminalLine[]; className?: string }) {
  return (
    <div className={`terminal ${className}`}>
      {lines.map(({ command, output }) => (
        <div key={command} className="not-first:mt-4">
          <code className="terminal-command">{command}</code>
          {output && <samp className="mt-1.5 block whitespace-pre-wrap text-muted-foreground">{output}</samp>}
        </div>
      ))}
    </div>
  )
}
