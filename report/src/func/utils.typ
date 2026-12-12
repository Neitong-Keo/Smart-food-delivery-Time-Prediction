// A code listing shown as a figure, with its language in the top-right corner.
// Usage:
//   #code-figure(
//     [```ts
//     const x = 1
//     ```],
//     caption: [What the code does],
//   ) <my_code>
#let code-figure(body, caption: none) = figure(
  block(width: 100%)[
    #align(left, body)
    // Placed after the code so it is drawn on top of the code's background.
    #place(top + right, dx: -8pt, dy: 6pt)[
      #text(size: 9pt, fill: rgb("0288D1"), weight: "medium")[#lower(body.lang)]
    ]
  ],
  caption: caption,
  kind: image,
  supplement: [Figure],
)
