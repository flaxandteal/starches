import { brand } from '@starches/contracts';

/** The headings the statement must carry, in order; the test checks each is present. */
export const STATEMENT_HEADINGS = [
  'About this statement',
  'How accessible this website is',
  'Feedback and contact information',
  'Enforcement procedure',
  'Technical information about this website’s accessibility',
  'Non-accessible content',
  'What we are doing to improve accessibility',
  'How we tested this website',
  'Preparation of this statement',
];

/** The accessibility statement page for a new site, as Markdown with placeholders in [SQUARE BRACKETS] for the site owner. */
export function accessibilityStatement(): string {
  return `---
title: Accessibility statement
draft: true
---

<!-- Complete every [PLACEHOLDER], delete this comment and the notes in italics, then remove "draft: true" above to publish. -->

## ${STATEMENT_HEADINGS[0]}

This accessibility statement applies to [WEBSITE ADDRESS], run by [ORGANISATION NAME]. It covers [WHAT THE STATEMENT COVERS, FOR EXAMPLE THE WHOLE SITE OR ONLY THE HERITAGE SEARCH AND MAP]. The site is built with ${brand.name}.

We want as many people as possible to be able to use this website. For example, that means you should be able to:

- change colours, contrast levels and fonts
- zoom in up to 300% without the text spilling off the screen
- navigate the website using just a keyboard or speech recognition software
- listen to the website using a screen reader

## ${STATEMENT_HEADINGS[1]}

[DESCRIBE WHAT IS KNOWN NOT TO WORK, FOR EXAMPLE: "SOME MAP CONTROLS CAN'T BE REACHED BY KEYBOARD". IF NOTHING IS KNOWN YET, SAY THAT THE SITE HAS NOT YET BEEN ASSESSED.]

## ${STATEMENT_HEADINGS[2]}

If you find a problem not listed on this page, or you need information in another format, contact us:

- email: [EMAIL ADDRESS]
- telephone: [TELEPHONE NUMBER AND OPENING HOURS]
- post: [POSTAL ADDRESS]

We will consider your request and get back to you within [NUMBER] working days.

## ${STATEMENT_HEADINGS[3]}

*Keep the paragraph that applies to you and delete the other.*

*Great Britain:* The Equality and Human Rights Commission (EHRC) is responsible for enforcing the Public Sector Bodies (Websites and Mobile Applications) (No. 2) Accessibility Regulations 2018 (the "accessibility regulations"). If you are not happy with how we respond to your complaint, contact the [Equality Advisory and Support Service (EASS)](https://www.equalityadvisoryservice.com/).

*Northern Ireland:* The Equality Commission for Northern Ireland (ECNI) is responsible for enforcing the accessibility regulations in Northern Ireland. If you are not happy with how we respond to your complaint, contact the [Equality Commission for Northern Ireland](https://www.equalityni.org/).

## ${STATEMENT_HEADINGS[4]}

[ORGANISATION NAME] is committed to making its website accessible, in accordance with the accessibility regulations.

This website is **[NOT YET ASSESSED: CHANGE TO "FULLY COMPLIANT", "PARTIALLY COMPLIANT" OR "NOT COMPLIANT" ONCE THE AUDIT IS DONE]** with the Web Content Accessibility Guidelines (WCAG) version 2.2 level AA.

## ${STATEMENT_HEADINGS[5]}

The content listed below is non-accessible for the following reasons.

### Non-compliance with the accessibility regulations

[LIST EACH FAILURE: WHAT IT IS, WHICH WCAG SUCCESS CRITERION IT FAILS, AND WHEN IT WILL BE FIXED.]

### Disproportionate burden

[LIST ANYTHING YOU CLAIM WOULD BE A DISPROPORTIONATE BURDEN TO FIX, WITH THE ASSESSMENT. DELETE IF NONE.]

### Content that is not within the scope of the accessibility regulations

[FOR EXAMPLE, PDFS AND OTHER DOCUMENTS PUBLISHED BEFORE 23 SEPTEMBER 2018 THAT ARE NOT NEEDED FOR ACTIVE ADMINISTRATIVE PROCESSES. DELETE IF NONE.]

## ${STATEMENT_HEADINGS[6]}

[DESCRIBE THE PLAN: WHAT WILL BE FIXED, AND BY WHEN.]

## ${STATEMENT_HEADINGS[7]}

This website was last tested on [DATE] by [WHO TESTED IT]. The test covered [WHICH PAGES AND FEATURES], using [METHOD, FOR EXAMPLE AN AUTOMATED CHECKER AND MANUAL TESTING WITH A SCREEN READER].

## ${STATEMENT_HEADINGS[8]}

This statement was prepared on [DATE]. It was last reviewed on [DATE]. Review it at least once a year, and whenever the site changes significantly.
`;
}
