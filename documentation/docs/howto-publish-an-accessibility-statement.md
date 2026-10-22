# Publish an accessibility statement

UK public sector websites must publish an accessibility statement under the Public Sector Bodies (Websites and Mobile Applications) (No. 2) Accessibility Regulations 2018. `{{ cli }} init` writes a starting point at `content/accessibility.md`.

## What `init` writes

The page has the sections the regulations and the GOV.UK sample statement ask for:

- About this statement
- How accessible this website is
- Feedback and contact information
- Enforcement procedure
- Technical information about this website's accessibility
- Non-accessible content
- What we are doing to improve accessibility
- How we tested this website
- Preparation of this statement

What only the site owner or the audit can supply is marked `[IN SQUARE BRACKETS]`. The compliance status reads "not yet assessed", so the page never claims compliance it has not earned. The front matter sets `draft: true`, so Hugo does not publish the page until you remove that line.

`init` never overwrites the file. Run it again and your edits stay.

## Complete it

1. Run the audit and keep its checklist to hand.
2. Fill in the organisation name, the site address and what the statement covers.
3. Set the compliance status to fully, partially or not compliant with WCAG 2.2 AA, as the audit found.
4. List each failure under non-accessible content, with the WCAG criterion it fails and when it will be fixed. Add any disproportionate burden claim with its assessment, and any content outside the regulations.
5. Add the contact details and the number of working days in which you will reply.
6. Keep only the enforcement paragraph that applies: the Equality and Human Rights Commission for Great Britain, or the Equality Commission for Northern Ireland.
7. Fill in how the site was tested: the date, who tested it, and which pages.
8. Delete the comment at the top and the `draft: true` line, then build.

## Keep it current

Review the statement at least once a year, and whenever the site changes significantly or the audit is repeated. Update the "last reviewed" date each time. Link to the page from the site footer.

This page is a template, not legal advice: have the finished statement checked by the person responsible for your organisation's accessibility compliance.
