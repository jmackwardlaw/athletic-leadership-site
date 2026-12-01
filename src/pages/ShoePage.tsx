import { useNavigate } from 'react-router-dom'
import { HorseshoeLogo } from '../components/Logos'
import SocialLinks from '../components/SocialLinks'
import Footer from '../components/Footer'
import { toEmbedUrl, DEFAULT_EMBED_RATIO } from '../lib/hub/embed'

// Add an episode by pasting its share link here — YouTube, Vimeo, Drive and
// Google links are normalised for you by toEmbedUrl(). Newest first.
// ponytail: a hard-coded list, not a CMS. Move it to Firestore if Coach
// Wardlaw ever needs to post episodes without a deploy.
const EPISODES: { title: string; date: string; blurb: string; url: string }[] = []

export default function ShoePage() {
  const navigate = useNavigate()

  return (
    <div className="pt-[88px] bg-surface-base min-h-screen">
      {/* ─── HERO ─────────────────────────────────────────────────────────── */}
      <section className="relative py-24 md:py-28 px-6 overflow-hidden bg-surface-base">
        <div className="absolute top-0 left-0 w-[700px] h-[700px] pointer-events-none"
          style={{ background: 'radial-gradient(circle at 0% 0%, rgba(216,19,0,0.22) 0%, rgba(216,19,0,0.05) 35%, transparent 65%)' }} />
        <div className="absolute right-0 bottom-0 translate-x-1/4 translate-y-1/4 pointer-events-none select-none opacity-[0.04]">
          <HorseshoeLogo className="w-[620px] h-[620px]" />
        </div>

        <div className="relative max-w-7xl mx-auto">
          <div className="reveal delay-0 flex items-center gap-3 mb-6">
            <div className="red-grad-rule w-12" />
            <span className="font-headline text-[11px] font-bold tracking-[0.22em] uppercase text-ink-secondary">
              The Podcast · Palmetto Athletic Leadership
            </span>
          </div>
          <h1 className="reveal delay-1 font-display text-5xl md:text-7xl font-black leading-[0.95] mb-5">
            The <span className="red-grad-text">Shoe</span>
          </h1>
          <p className="reveal delay-2 text-ink-secondary text-lg max-w-2xl leading-relaxed mb-10">
            Palmetto athletics from the inside — student-produced episodes, game-day coverage
            and the conversations that happen between the lines. New content drops on our
            channels first.
          </p>
          <div className="reveal delay-3">
            <SocialLinks variant="cards" />
          </div>
        </div>
      </section>

      {/* ─── EPISODES ─────────────────────────────────────────────────────── */}
      <section className="bg-surface-raised border-t border-white/[0.06] py-24 md:py-28 px-6">
        <div className="max-w-7xl mx-auto">
          <div className="flex items-center gap-3 mb-10">
            <div className="red-grad-rule w-10" />
            <span className="font-headline text-[11px] font-bold tracking-[0.22em] uppercase text-ink-secondary">Episodes</span>
          </div>

          {EPISODES.length === 0 ? (
            <div className="card-dark red-card-edge p-10 md:p-14 text-center max-w-2xl mx-auto">
              <h2 className="font-headline text-3xl md:text-4xl font-black text-ink-primary mb-4 leading-tight">
                Season one is <span className="red-grad-text">in production.</span>
              </h2>
              <p className="text-ink-muted leading-relaxed mb-8 max-w-md mx-auto">
                Episodes will land right here the moment they're live. Until then, follow the
                program — clips and behind-the-scenes go out on our channels first.
              </p>
              <SocialLinks />
            </div>
          ) : (
            <div className="grid md:grid-cols-2 gap-6">
              {EPISODES.map(({ title, date, blurb, url }) => {
                const embed = toEmbedUrl(url)
                return (
                  <article key={url} className="card-dark overflow-hidden">
                    {embed && (
                      <iframe
                        src={embed}
                        title={title}
                        style={{ aspectRatio: DEFAULT_EMBED_RATIO }}
                        className="w-full border-0 bg-black"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; picture-in-picture"
                        allowFullScreen
                      />
                    )}
                    <div className="p-6">
                      <div className="font-headline text-[10px] font-bold tracking-[0.22em] uppercase text-brand-red mb-2">{date}</div>
                      <h3 className="font-headline text-xl font-black text-ink-primary mb-2 leading-tight">{title}</h3>
                      <p className="text-ink-muted text-sm leading-relaxed">{blurb}</p>
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </div>
      </section>

      {/* ─── CTA ──────────────────────────────────────────────────────────── */}
      <section className="relative bg-surface-base py-24 md:py-28 px-6 overflow-hidden text-center">
        <div className="absolute bottom-0 right-0 w-[500px] h-[500px] pointer-events-none"
          style={{ background: 'radial-gradient(circle at 100% 100%, rgba(216,19,0,0.16) 0%, transparent 60%)' }} />
        <div className="relative max-w-2xl mx-auto">
          <h2 className="font-headline text-3xl md:text-5xl font-black text-ink-primary mb-4 leading-tight">
            Want to be <span className="red-grad-text">on the mic?</span>
          </h2>
          <p className="text-ink-secondary mb-8 leading-relaxed">
            The Shoe is produced by Athletic Leadership students — the same students running
            game day at Palmetto.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <button onClick={() => navigate('/apply')} className="btn btn-primary">
              Apply for Selection
            </button>
            <button onClick={() => navigate('/about')} className="btn btn-outline">
              Course Overview →
            </button>
          </div>
        </div>
      </section>

      <Footer />
    </div>
  )
}
