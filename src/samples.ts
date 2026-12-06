/** Sample texts for the text knob. */

/** A named text the panel can drop into the text field. */
export interface Sample {
  label: string;
  text: string;
}

export const SAMPLES: readonly Sample[] = [
  {
    label: "Mixed",
    text:
      "Hamburgefonstiv\n" +
      "Sphinx of black quartz, judge my vow.\n" +
      "0123456789 — rag, reify, illicit",
  },
  {
    label: "Paragraph",
    text:
      "A typeface is drawn once and read at every size. Small text " +
      "wants open counters, sturdy joins and generous spacing; large " +
      "text can afford tight fitting and finer detail. The optical " +
      "size axis lets one font file carry both sets of decisions and " +
      "slide between them.",
  },
  {
    label: "Кирилиця",
    text:
      "Жебракують філософи при ґанку церкви в Гадячі, ще й шатро " +
      "їхнє п’яне знаємо.\n" +
      "Щастям б’єш жук їх глицю в фон й ґедзь пріч.",
  },
  {
    label: "Spacing",
    text:
      "HHOHOOH nnonoon\n" +
      "HAHBHCHDHEHFHGH nanbncndnenfngn\n" +
      "0010203040506070809",
  },
];

export const DEFAULT_TEXT = SAMPLES[0].text;
