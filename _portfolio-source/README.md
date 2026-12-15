# Portfolio source

The seven HTML files in the repository root are pre-rendered. The editable versions are in `original/`. All original images and document links are retained. The site does not need a JavaScript CDN or a browser-side compiler.

To rebuild from this directory: run `npm install`, `python3 -m pip install Pillow`, `python3 images.py`, and `node build.cjs`. Copy files from `publish/` into the repository root, preserving the `assets/portfolio/` paths. The image script reads original images from this repository. Keep the HTML and its new, fingerprinted assets in the same commit.
