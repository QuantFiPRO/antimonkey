/** Public source identity; individual facts retain their slide and measurement date. */
export const UAMY_PRESENTATION = {
  date: "2026-08-12",
  title: "US Antimony investor presentation · August 2026",
  url: "https://usantimony.com/wp-content/uploads/gravity_forms/5-bb2404d2e0871868d6eaff6d8ea5afba/2026/08/UAMY-Investor-Presentation_2026-0812.pdf",
} as const;

export const presentationSlideUrl = (slide: number) => `${UAMY_PRESENTATION.url}#page=${slide}`;
