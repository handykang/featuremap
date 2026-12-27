import type { HomeContent } from './content'
import type { Language } from './entry'
import { mediaUrl } from './media'

interface CommentExampleProps {
  language: Language
  text: HomeContent['pullRequest']['comment']
}

const SCREENS = ['landing', 'folders'] as const

function Shot({ name, alt }: { name: string; alt: string }) {
  return (
    <img
      src={mediaUrl(`${name}-small.webp`)}
      alt={alt}
      width={480}
      height={300}
      loading="lazy"
      decoding="async"
      className="aspect-[8/5] h-auto w-full rounded-md object-cover object-top"
    />
  )
}

export function CommentExample({ language, text }: CommentExampleProps) {
  const [screen, before, after] = text.columns
  return (
    <div className="screen-frame bg-card text-[13px]">
      <p className="border-b border-border px-4 py-2.5 text-muted-foreground">
        <span className="font-semibold text-foreground">{text.author}</span> bot
      </p>
      <div className="p-4 sm:p-5">
        <p className="text-base font-semibold">{text.heading}</p>
        <table className="mt-3 w-full table-fixed border-collapse text-left">
          <thead>
            <tr>
              <th scope="col" className="w-[24%] border border-border px-2.5 py-2 font-semibold">{screen}</th>
              <th scope="col" className="border border-border px-2.5 py-2 font-semibold">{before}</th>
              <th scope="col" className="border border-border px-2.5 py-2 font-semibold">{after}</th>
            </tr>
          </thead>
          <tbody>
            {SCREENS.map((name) => (
              <tr key={name}>
                <th scope="row" className="border border-border px-2.5 py-2.5 align-middle font-semibold">
                  {text[name]}
                  <span className="mt-0.5 block font-normal text-muted-foreground">{text.changed}</span>
                </th>
                <td className="border border-border p-2"><Shot name={`${name}-before`} alt={`${text[name]} ${before}`} /></td>
                <td className="border border-border p-2"><Shot name={`${name}-${language}`} alt={`${text[name]} ${after}`} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
