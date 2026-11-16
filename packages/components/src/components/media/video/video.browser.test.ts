import { brand } from '@starches/contracts';
import { commands, userEvent } from '@vitest/browser/context';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import './video.js';
import { embedUrl, type VideoPlayer } from './video.js';
import { expectNoAxeViolations } from '../../../../test/axe.js';

const tag = `${brand.elementPrefix}-video`;
const pixel = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';

async function video(attributes: string, inner = ''): Promise<VideoPlayer> {
  document.body.insertAdjacentHTML('beforeend', `<${tag} ${attributes}>${inner}</${tag}>`);
  const el = document.querySelector<VideoPlayer>(tag)!;
  await el.updateComplete;
  return el;
}

const transcript = '<div slot="transcript"><p>Welcome to the mill.</p></div>';

// The built default tokens, as a page links them: without them the transcript toggle has no padding.
beforeAll(async () => {
  const { css } = (await commands.builtTokens()) as unknown as { css: string };
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  document.adoptedStyleSheets = [sheet];
});

afterAll(() => {
  document.adoptedStyleSheets = [];
});

afterEach(() => {
  document.body.replaceChildren();
});

describe('embedUrl', () => {
  it.each([
    ['https://www.youtube.com/watch?v=abc123', 'https://www.youtube-nocookie.com/embed/abc123'],
    ['https://youtu.be/abc123', 'https://www.youtube-nocookie.com/embed/abc123'],
    ['https://www.youtube.com/embed/abc123', 'https://www.youtube-nocookie.com/embed/abc123'],
    ['https://vimeo.com/76979871', 'https://player.vimeo.com/video/76979871'],
    ['https://player.vimeo.com/video/76979871', 'https://player.vimeo.com/video/76979871'],
  ])('%s plays as %s', (src, expected) => {
    expect(embedUrl(src)).toBe(expected);
  });

  it('leaves a file and a relative path to play as files', () => {
    expect(embedUrl('https://example.org/tour.mp4')).toBeUndefined();
    expect(embedUrl('/media/tour.mp4')).toBeUndefined();
  });

  it('leaves YouTube and Vimeo addresses with no video id to play as files', () => {
    expect(embedUrl('https://www.youtube.com/channel/abc123')).toBeUndefined();
    expect(embedUrl('https://vimeo.com/channels/staffpicks')).toBeUndefined();
    expect(embedUrl('https://youtu.be/')).toBeUndefined();
  });
});

describe('video', () => {
  it('plays a file with controls and its captions track, and never autoplays', async () => {
    const el = await video('src="/media/tour.mp4" label="Mill tour" captions="/media/tour.vtt" captions-lang="cy"');
    const player = el.shadowRoot!.querySelector('video')!;
    expect(player.getAttribute('src')).toBe('/media/tour.mp4');
    expect(player.controls).toBe(true);
    expect(player.autoplay).toBe(false);
    expect(player.getAttribute('aria-label')).toBe('Mill tour');
    const track = player.querySelector('track')!;
    expect(track.kind).toBe('captions');
    expect(track.getAttribute('src')).toBe('/media/tour.vtt');
    expect(track.srclang).toBe('cy');
  });

  it('embeds YouTube in a titled frame that does not autoplay', async () => {
    const el = await video('src="https://www.youtube.com/watch?v=abc123" label="Mill tour"');
    const frame = el.shadowRoot!.querySelector('iframe')!;
    expect(frame.title).toBe('Mill tour');
    expect(frame.getAttribute('src')).toBe('https://www.youtube-nocookie.com/embed/abc123');
    expect(el.shadowRoot!.querySelector('video')).toBeNull();
  });

  it('shows the thumbnail with Watch and duration badges, and loads no player until activated', async () => {
    const el = await video(`src="https://vimeo.com/76979871" label="Mill tour" thumbnail="${pixel}" duration="3:20"`);
    const poster = el.shadowRoot!.querySelector<HTMLButtonElement>('button.poster')!;
    expect(poster.textContent!.replace(/\s+/g, ' ').trim()).toBe('Watch video: Mill tour , duration 3:20');
    expect(el.shadowRoot!.querySelector('iframe, video')).toBeNull();
    poster.focus();
    await userEvent.keyboard('{Enter}');
    await el.updateComplete;
    const frame = el.shadowRoot!.querySelector('iframe')!;
    expect(frame.getAttribute('src')).toBe('https://player.vimeo.com/video/76979871?autoplay=1');
    expect(el.shadowRoot!.activeElement).toBe(frame);
  });

  it('a file behind a thumbnail gets its player only once activated', async () => {
    const el = await video(`src="/media/tour.mp4" label="Mill tour" thumbnail="${pixel}"`);
    expect(el.shadowRoot!.querySelector('video')).toBeNull();
    el.shadowRoot!.querySelector<HTMLButtonElement>('button.poster')!.click();
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('video')!.autoplay).toBe(false);
  });

  it('toggles the transcript from the keyboard', async () => {
    const el = await video('src="/media/tour.mp4" label="Mill tour"', transcript);
    const details = el.shadowRoot!.querySelector('details')!;
    const summary = details.querySelector('summary')!;
    expect(summary.textContent).toBe('Transcript: Mill tour');
    expect(details.open).toBe(false);
    summary.focus();
    await userEvent.keyboard('{Enter}');
    expect(details.open).toBe(true);
    const slot = details.querySelector('slot')!;
    expect(slot.assignedElements()[0].textContent).toBe('Welcome to the mill.');
    await userEvent.keyboard('{Enter}');
    expect(details.open).toBe(false);
  });

  it('has no transcript toggle without a transcript', async () => {
    const el = await video('src="/media/tour.mp4" label="Mill tour"');
    expect(el.shadowRoot!.querySelector('video')).not.toBeNull();
    expect(el.shadowRoot!.querySelector('details')).toBeNull();
  });

  it.each([
    ['a file', 'src="/media/tour.mp4" captions="/media/tour.vtt"'],
    ['an embed', 'src="https://youtu.be/abc123"'],
    ['a thumbnail', `src="https://youtu.be/abc123" thumbnail="${pixel}" duration="3:20"`],
  ])('passes axe for %s with a transcript', async (_, attributes) => {
    const el = await video(`${attributes} label="Mill tour"`, transcript);
    await expectNoAxeViolations(el);
  });
});
