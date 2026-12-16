'use client'

import { useState } from 'react'
import { ExternalLink, Loader2 } from 'lucide-react'
import { CTAButton } from '@/components/ui/CTAButton'
import { GradientText } from '@/components/ui/GradientText'
import { ACADEMY_EMBEDS, type AcademyEmbedKey } from '@/lib/academy/embeds'

export function AcademyEmbedPanel({ embed }: { embed: AcademyEmbedKey }) {
  const item = ACADEMY_EMBEDS[embed]
  const [loaded, setLoaded] = useState(false)

  return (
    <div className="mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6 sm:py-8">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <GradientText as="h1" className="text-2xl font-bold sm:text-3xl">
          {item.label}
        </GradientText>
        <CTAButton asChild variant="secondary" size="sm">
          <a href={item.iframeSrc} target="_blank" rel="noopener noreferrer">
            <ExternalLink className="mr-1.5 h-4 w-4" aria-hidden />
            Abrir en nueva pestaña
          </a>
        </CTAButton>
      </div>

      <div className="relative overflow-hidden rounded-2xl border border-border bg-black">
        {!loaded ? (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center gap-2 bg-background/80 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            Cargando…
          </div>
        ) : null}
        <iframe
          src={item.iframeSrc}
          title={item.label}
          className="block w-full"
          style={{ height: 'clamp(560px, calc(100dvh - 210px), 1200px)' }}
          allow="autoplay; fullscreen; camera; microphone; display-capture; clipboard-read; clipboard-write"
          allowFullScreen
          loading="eager"
          onLoad={() => setLoaded(true)}
        />
      </div>
    </div>
  )
}
