# Add images and video to a page

Put images and videos in a page's content. The page keeps its layout, and nothing in config changes. Hugo sites use the shortcodes below in Markdown. Other sites write the elements directly; in the examples, `prefix` stands for your element prefix.

The figure, image grid and video are default components, so `<slug>-components.js` holds them unless `components` in your config lists others. The gallery needs Swiper, so it is opt-in (see [Gallery](#gallery)).

{% raw %}
Paths in the shortcodes are from the site root (`/images/mill.jpg`). Hugo prefixes them with the site's base path.

## One image

```markdown
{{< figure src="/images/mill.jpg" alt="The mill from the river" caption="The mill in 1910." credit="Photo: County archive" original="/images/mill-full.jpg" >}}
```

`alt` describes the image for someone who cannot see it. Give it every time, because it is also the name of the button that opens the image. `caption` and `credit` show under the image. `original` is the full-size file offered for download in the larger view. Without it, the download is `src`.

Activating the image opens it larger in a dialog, with its caption and credit. Escape or Close returns to the page.

Written directly:

```html
<prefix-figure src="/images/mill.jpg" alt="The mill from the river" caption="The mill in 1910." credit="Photo: County archive"></prefix-figure>
```

## A grid of images

```markdown
{{< image-grid >}}
{{< figure src="/images/wheel.jpg" alt="The water wheel" caption="The wheel." >}}
{{< figure src="/images/race.jpg" alt="The mill race" caption="The race." >}}
{{< figure src="/images/yard.jpg" alt="The yard" caption="The yard." >}}
{{< /image-grid >}}
```

The grid has one column when narrow, two from 30rem and three from 48rem. The widths are those of the space the grid sits in, not the window. Directly, place `<prefix-figure>` elements inside `<prefix-image-grid>`.

## Video

A video file, with captions in a WebVTT file:

```markdown
{{< video src="/media/tour.mp4" title="A tour of the mill" captions="/media/tour.vtt" lang="en" />}}
```

A YouTube or Vimeo link, behind a thumbnail with its length:

```markdown
{{< video src="https://www.youtube.com/watch?v=abc123" title="The mill's history" thumbnail="/images/history.jpg" duration="3:20" />}}
```

- `title` names the video for screen readers: the embed's frame title, and the play button's name.
- `captions` and `lang` (default `en`) apply to a file. An embed's captions come from YouTube or Vimeo.
- `thumbnail` shows that image with "Watch" and `duration` badges until the visitor activates it. Without it, the player shows straight away.
- YouTube plays from `youtube-nocookie.com`. Any other address plays as a file.

Nothing plays until the visitor asks. After a thumbnail is activated, the video starts, and focus moves to the player.

To add a transcript, write it in Markdown between an opening and a closing shortcode. It shows under the video in a "Transcript" toggle:

```markdown
{{< video src="/media/tour.mp4" title="A tour of the mill" captions="/media/tour.vtt" >}}
Welcome to the mill. The wheel was built in 1820.
{{< /video >}}
```

A video without a transcript must end with `/>}}`. Hugo refuses an unclosed shortcode that can take inner content.

Directly, the attributes are `src`, `label` (for `title`), `captions`, `captions-lang`, `thumbnail` and `duration`. The transcript is a child with `slot="transcript"`:

```html
<prefix-video src="/media/tour.mp4" label="A tour of the mill" captions="/media/tour.vtt">
  <div slot="transcript"><p>Welcome to the mill.</p></div>
</prefix-video>
```

## Gallery

A carousel of images, each opening the larger view, with previous and next:

```markdown
{{< gallery config="coverflow" >}}
- src: /images/mill.jpg
  alt: The mill from the river
  caption: The mill in 1910.
- src: /images/wheel.jpg
  alt: The water wheel
  original: /images/wheel-full.jpg
{{< /gallery >}}
```

Each item takes `src`, `alt`, and optionally `caption`, `original`, and `type` (`video/mp4` for a video, which then plays in the larger view). `config` is `coverflow` (the default here) or `hero`. A `hero` gallery moves on by itself, so it has a "Pause slideshow" button. For a visitor who has asked for reduced motion, it starts paused.

The gallery needs Swiper, which your site installs. `init` adds it to your `package.json`. List `image-gallery` in `components` in your config so the components bundle includes it. The shortcode links Swiper's stylesheet.

## Check it

Build and open the page. Then:

- Tab to an image, press Enter, then Escape. Focus should be back on the image.
- Turn on the video's captions, and open its transcript.
- Run [the accessibility checks](howto-audit-accessibility.md). A good alt text and accurate captions still need a person to judge them.
{% endraw %}
