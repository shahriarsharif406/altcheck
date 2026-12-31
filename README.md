# AltCheck

**Does your chart's alt text tell the truth?** Paste the chart's data and its description. AltCheck marks each statement true or wrong, lists the key facts a screen-reader user never hears, and builds a description from the data.

Live: https://shahriarsharif406.github.io/altcheck/

## Why
A screen-reader user cannot look at the chart to catch a wrong description.

## How
Fixed rules in the browser (no AI model, no upload) read values, highest/lowest, rises and falls, percentages, comparisons, totals and averages, and recompute each from the rows.

## Limits
One data series, up to 40 rows, plain English. Statements it cannot read are marked "check by hand". It does not replace testing with screen-reader users.

## Run
Any static server, for example `python3 -m http.server`. Tests: `node test.mjs`.

## Credits
Fonts: Bricolage Grotesque and Atkinson Hyperlegible (SIL Open Font License). Built with AI assistance (Claude).
