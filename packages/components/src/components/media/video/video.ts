import { brand } from '@starches/contracts/runtime';
import { LitElement, css, html, nothing, type PropertyValues } from 'lit';
import { property, state } from 'lit/decorators.js';
import { define } from '../../../utils/define.js';
import { structure } from '../../../styles/structure.js';
import { token } from '../../../styles/token.js';

/** The player address for a YouTube or Vimeo link, or undefined for anything else, which plays as a file. */
export function embedUrl(src: string): string | undefined {
  let url: URL;
  try {
    url = new URL(src);
  } catch {
    return undefined;
  }
  const host = url.hostname.replace(/^www\./, '');
  let id: string | undefined;
  if (host === 'youtu.be') {
    id = url.pathname.slice(1);
  } else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    id = url.searchParams.get('v') ?? url.pathname.match(/^\/(?:embed|shorts)\/([^/]+)/)?.[1];
  } else if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const vimeo = url.pathname.match(/(\d+)\/?$/)?.[1];
    return vimeo ? `https://player.vimeo.com/video/${vimeo}` : undefined;
  } else {
    return undefined;
  }
  return id ? `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}` : undefined;
}

/** A video file with its captions track, or a YouTube or Vimeo embed; with a `thumbnail` it shows that until activated, and a child with `slot="transcript"` goes in a transcript toggle. Never plays by itself. */
export class VideoPlayer extends LitElement {
  static styles = [
    structure,
    css`
      :host {
        container-type: inline-size;
      }

      .frame {
        position: relative;
        aspect-ratio: 16 / 9;
        background: ${token('media.backdrop.background')};
      }

      video,
      iframe,
      .poster,
      .poster img {
        display: block;
        border: 0;
        width: 100%;
        height: 100%;
      }

      .poster {
        position: relative;
        padding: 0;
        background: none;
        cursor: pointer;
      }

      .poster img {
        object-fit: cover;
      }

      .badges {
        display: flex;
        position: absolute;
        inset: auto 0 0 0;
        justify-content: space-between;
        padding: ${token('space.sm')};
      }

      .badge {
        padding: ${token('space.xs')} ${token('space.sm')};
        border-radius: ${token('radius.default')};
        font-size: ${token('font.size.sm')};
        color: ${token('media.overlay.text')};
        background: ${token('media.overlay.background')};
      }

      details {
        margin-top: ${token('space.sm')};
        border: 1px solid ${token('accordion.border')};
      }

      summary {
        padding: ${token('accordion.padding')};
        color: ${token('accordion.summary.text')};
        background: ${token('accordion.summary.background')};
        cursor: pointer;
      }

      .transcript {
        padding: ${token('accordion.padding')};
      }

      summary::marker {
        color: ${token('accordion.icon')};
      }

      @container (min-width: 30rem) {
        .badge {
          font-size: ${token('font.size.base')};
        }
      }
    `,
  ];

  @property()
  src: string = '';

  /** The video's title: the embed's frame title and the play button's name. */
  @property()
  label: string = 'Video';

  @property()
  captions: string = '';

  @property({ attribute: 'captions-lang' })
  captionsLang: string = 'en';

  @property()
  thumbnail: string = '';

  @property()
  duration: string = '';

  @state()
  playing = false;

  // The poster button goes once activated, so focus moves to the player that replaced it, and a file starts as asked.
  updated(changed: PropertyValues): void {
    if (!changed.has('playing') || !this.playing) return;
    const player = this.renderRoot.querySelector<HTMLVideoElement | HTMLIFrameElement>('video, iframe');
    player?.focus();
    if (player instanceof HTMLVideoElement) player.play().catch(() => undefined);
  }

  render() {
    const embed = embedUrl(this.src);
    const showPoster = !!this.thumbnail && !this.playing;
    const hasTranscript = this.querySelector(':scope > [slot="transcript"]') !== null;
    // Only after the visitor activates the poster does the embed ask to start.
    const embedSrc = embed && this.playing ? `${embed}?autoplay=1` : embed;

    const player = embed
      ? html`<iframe part="player" title=${this.label} src=${embedSrc} allow="fullscreen; picture-in-picture; autoplay" allowfullscreen loading="lazy"></iframe>`
      : html`
        <video part="player" controls preload="metadata" playsinline src=${this.src} aria-label=${this.label}>
          ${this.captions ? html`<track kind="captions" src=${this.captions} srclang=${this.captionsLang} label="Captions" default>` : nothing}
        </video>
      `;

    return html`
      <div class="frame" part="frame">
        ${showPoster ? html`
          <button type="button" class="poster" part="poster" @click=${() => { this.playing = true; }}>
            <img src=${this.thumbnail} alt="">
            <span class="badges">
              <span class="badge">Watch<span class="sr-only"> video: ${this.label}</span></span>
              ${this.duration ? html`<span class="badge"><span class="sr-only">, duration </span>${this.duration}</span>` : nothing}
            </span>
          </button>
        ` : player}
      </div>
      ${hasTranscript ? html`
        <details part="transcript">
          <summary>Transcript<span class="sr-only">: ${this.label}</span></summary>
          <div class="transcript"><slot name="transcript"></slot></div>
        </details>
      ` : nothing}
    `;
  }
}

define('video', VideoPlayer);

type VideoPlayerTag = Record<`${typeof brand.elementPrefix}-video`, VideoPlayer>;

declare global {
  interface HTMLElementTagNameMap extends VideoPlayerTag {}
}
