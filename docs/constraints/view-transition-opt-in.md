# Cross-document view transitions need both pages to opt in

- **Source:** [CSS View Transitions Level 2](https://drafts.csswg.org/css-view-transitions-2/#view-transition-rule), seen in Chrome.
- **Symptom:** when only the page being left has `@view-transition { navigation: auto }`, the page being opened logs `Transition was aborted because of invalid state. ViewTransition opt-in disabled`. It happens in both directions between a site and its map.
- **What we do:** the reader page opens with the rule, so a site that uses transitions gets one. On `pagereveal` it checks whether a transition took place. If not, it removes the rule so that leaving for a site without transitions stays silent, and it puts the rule back on `pagehide` for a return from the back/forward cache.
- **How to verify:** `packages/cli/e2e/reader.e2e.ts`, "moves between … and the map without a console error".
- **Remove when:** browsers stop reporting a missing opt-in as an error.
