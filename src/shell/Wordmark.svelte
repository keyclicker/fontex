<!--
@component
The app's name as its logo: `fontex` in Jost Medium, drawn from the
outlines in `wordmark.json`, so no font loads for it and none stands in
while one would. It takes the text colour; the parent sets its height.
-->
<script lang="ts" module>
  import wordmarkJson from "./wordmark.json?raw";

  /** What `npm run sync:wordmark` writes. */
  interface WordmarkFile {
    word: string;
    /** The ink's bounds, in font units. */
    viewBox: string;
    /** Every glyph of the word, as one SVG path. */
    d: string;
  }

  const WORDMARK = JSON.parse(wordmarkJson) as WordmarkFile;
</script>

<svg
  class="wordmark"
  viewBox={WORDMARK.viewBox}
  role="img"
  aria-label={WORDMARK.word}
>
  <path d={WORDMARK.d} />
</svg>

<style>
  .wordmark {
    display: block;
    width: auto;
    height: 100%;

    fill: currentColor;
  }
</style>
