// A technology's paragraph with its logo centred below and a "… logo"
// caption in the list of figures, kept together on one page:
//
//   #logo([Name], "file.svg")[Paragraph about it.]
//
// Give several files to show logos side by side. Wide wordmarks need
// `width:` instead of the default height.
#let logo(name, ..args, height: 1.6cm, width: auto) = {
  let files = args.pos().filter(a => type(a) == str)
  let body = args.pos().filter(a => type(a) == content).join()
  block(breakable: false, width: 100%, {
    body
    figure(
      kind: image,
      stack(
        dir: ltr,
        spacing: 0.8cm,
        ..files.map(file => if width == auto {
          image("../media/logos/" + file, height: height)
        } else {
          image("../media/logos/" + file, width: width)
        }),
      ),
      caption: [#name logo#if files.len() > 1 [s]],
    )
  })
}
