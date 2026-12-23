<h1 align="center"><img src="favicon.svg" width="40" align="top" alt=""> Image2Keychain</h1>

<p align="center">Picture to two-colour keychain converter for 3D printing</p>

<p align="center">
  <a href="https://shaoth-c.github.io/image2keychain/"><img src="https://img.shields.io/badge/live_page-shaoth--c.github.io-f3b81a" alt="Live page"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/licence-MIT-7b868e" alt="MIT licence"></a>
</p>

<p align="center"><a href="https://shaoth-c.github.io/image2keychain/"><picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/demo-dark.webp">
  <img src="docs/demo.webp" width="900" alt="A drawing of a mushroom is dropped on the page and becomes a keychain. It is turned, the ring hole is dragged to the side and back, and the 3MF is downloaded.">
</picture></a></p>

Image2Keychain is a web page. Drop a picture on it to get a keychain with the base in one filament and the picture raised
in another. Turn it, drag the ring hole where you want it, and download a 3MF or an STL. The picture is not uploaded.

<table><tr>
<td width="25%" align="center"><img src="docs/base.webp" alt="The word HOME on a base that follows its outline, on a rectangle and on a circle"><br>three base shapes</td>
<td width="25%" align="center"><img src="docs/hole.webp" alt="The ring hole travels once around the edge of a cat"><br>ring hole anywhere</td>
<td width="25%" align="center"><img src="docs/colours.webp" alt="A planet with the orange raised, then the cream, then the blue"><br>any colours raised</td>
<td width="25%" align="center"><img src="docs/relief.webp" alt="The raised part of a cat grows to 3 mm, shrinks again and ends flush with the base"><br>0.4 to 3 mm, or flush</td>
</tr></table>

## Features

- pictures from a file, by drag and drop or from the clipboard, in any format the browser opens
- plain backgrounds are cut away
- raised part by brightness, or by colour with up to six colours to choose from
- brush and eraser for touch-ups
- holes in the drawing can go through the base
- picture size 20 to 100 mm, border 1 to 8 mm, base 1.2 to 6 mm thick
- ring hole of 3 to 8 mm, with at least 2.2 mm of wall around it
- plan with dimensions next to the 3D view
- English and Chinese, light and dark

### Thin lines

The plan marks lines too narrow for a 0.4 mm nozzle and dots under 0.5 mm in red. "Thicken" draws them at least 0.5 mm wide.

| <img src="docs/thin.webp" width="400" alt="A keychain of a bicycle drawn with hairlines"> | <img src="docs/thickened.webp" width="400" alt="The same bicycle with bolder lines"> |
| :-: | :-: |
| drawn with 0.3 mm lines | after "Thicken" |

## Printing

The 3MF is one object with two parts. Bambu Studio puts the base on filament 1 and the picture on filament 2.

The STL is a single solid. For a second colour on a printer with one nozzle, change the filament at the height of the base,
2.4 mm by default. A flush picture is engraved in the STL.

## How it works

The picture is scaled to at most 1100 px and converted to CIELAB. A flood fill from the rim takes out the background, then
a brightness threshold or colour clusters decide what is raised. The border and the tab for the ring hole are built with
signed distance fields. Marching squares traces the outlines, and one constrained Delaunay triangulation in whole
micrometres covers both parts, so they share every point where they meet.

A mesh is offered for download when each edge is used exactly once in each direction and the volume equals outline area
times height.

## Run it yourself

```
git clone https://github.com/ShaoTH-C/image2keychain
cd image2keychain
python -m http.server 8000
```

Then open http://localhost:8000. There is nothing to install or build, but opening `index.html` from the disk does not
work. `npm test` runs the tests with Node 21 or newer.

## Licence

MIT. The 3D view uses [three.js](https://threejs.org) (MIT) and the typeface is
[Rubik](https://github.com/googlefonts/rubik) (SIL OFL 1.1). Both are in `vendor/` with their licences.
