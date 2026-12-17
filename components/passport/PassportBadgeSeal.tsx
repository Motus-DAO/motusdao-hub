import { Award, LockKeyhole } from 'lucide-react'

type PassportBadgeSealProps = {
  title: string
  imageUrl: string | null
  earned: boolean
  size?: number
  className?: string
}

export function PassportBadgeSeal({
  title,
  imageUrl,
  earned,
  size = 72,
  className = '',
}: PassportBadgeSealProps) {
  return (
    <div
      role="img"
      aria-label={`${title}${earned ? ', sello obtenido' : ', sello pendiente'}`}
      className={`relative mx-auto shrink-0 rounded-full bg-gradient-to-br from-mauve-400 via-fuchsia-400 to-iris-500 p-[2px] ${
        earned ? 'shadow-[0_0_24px_rgba(168,85,247,0.18)]' : 'opacity-75'
      } ${className}`}
      style={{ width: size, height: size }}
    >
      <div className="flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-background p-[3px]">
        <div
          className={`flex h-full w-full items-center justify-center overflow-hidden rounded-full ${
            earned ? '' : 'grayscale opacity-45'
          }`}
          style={
            imageUrl
              ? {
                  backgroundImage: `url(${imageUrl})`,
                  backgroundSize: 'cover',
                  backgroundPosition: 'center',
                }
              : undefined
          }
        >
          {!imageUrl ? <Award className="h-6 w-6 text-mauve-300" aria-hidden /> : null}
        </div>
      </div>
      {!earned ? (
        <span className="absolute -bottom-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full border border-background bg-background text-muted-foreground">
          <LockKeyhole className="h-3 w-3" aria-hidden />
        </span>
      ) : null}
    </div>
  )
}
