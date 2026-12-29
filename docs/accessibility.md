# Mobile and keyboard review

30 December 2026 · The public deployment and the existing local app were exercised in Comet.

## Hosted walkthrough

In the existing desktop tab, the reviewer could edit a suggested question, open source evidence, mark a reply Happy, give upload consent and attach the fictional PDF. The turns showed the supported Python evidence, dated company cards, comparison and undo. Opening the dashboard separately required a reviewer credential. Submitting an empty key showed an error. The retained chat returned on reopening.

At 400% zoom, the available viewport was approximately 378 × 203 CSS pixels. Initially, wrapped suggestions and the composer left very little transcript visible. The [compact layout](../src/app/globals.css) now scrolls suggestions horizontally on short screens. The start of the incoming reply was visible above the composer after the change. Tab reached the unchecked consent box and Escape returned focus to the attachment trigger. The desktop view was checked again at normal zoom.

The [chat component suite](../src/features/chat/chat.test.tsx) passed 63 checks. Run `rtk env GEMINI_MODE=simulated rtk bun test src/features/chat/chat.test.tsx`. These tests exercise state and interaction. Visual reflow was checked separately in Comet.

## Earlier local review

### Observed behavior

At 400% zoom in a 1,512-pixel-wide desktop Comet window, the idle development indicator initially covered the attachment button. After disabling the idle indicator, the paperclip was visible. Tab reached the consent control, Escape returned focus to the attachment trigger and the focus ring was visible. On the reviewer sign-in screen, Tab moved from the key field to Open dashboard. This exercises narrow reflow, not physical phone hardware.

The chat now has a keyboard skip link to the message input, numbered message headings, a focusable scrolling history and an error description connected to invalid input. The attachment panel withdraws consent on dismissal. The destructive confirmation focuses Cancel and can be dismissed with Escape. Selected ratings have an underline and a pressed state. The composer reserves space for the bottom safe area.

The dashboard uses a distinct page title, a 16-pixel sign-in field, linked sign-in errors, wrapping totals and single-column metrics below 22rem. The local HTTP response for denied access contained the password field's invalid state and matching error description. The authenticated page returned HTTP 200 and contained human and inferred summaries, responsive metrics and conversation disclosures.

### Evidence and limits

- `rtk proxy bun test --force-exit src/features/chat/chat.test.tsx` exercised 44 cases. All passed. Three added regressions cover the skip link and input errors, attachment dismissal and focus, and safe cancellation of deletion. DOM tests do not measure layout.
- The served stylesheet included the safe-area rule and focus outline. The former sky-blue outline measured 2.77:1 against white. The replacement dark outline measures 12.21:1 against white and uses a white inner ring for dark surfaces. The composer placeholder measured 4.65:1 against white and the white send icon measured 4.89:1 against its green background. These are selected color pairs, not an exhaustive contrast audit.
- Physical iOS and Android devices, virtual keyboards, screen readers and full WCAG conformance were not verified.
