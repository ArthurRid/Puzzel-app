# Puzzeltijd updates

- Check the current target branch and src/collections.ts before preparing changes. Reuse existing artwork, thumbnails and Git objects. Skip unchanged files.
- For an authorized push, prepare and test the complete change locally. Prefer one commit and one push. With the GitHub connector, batch changed text files in one tree based on the latest commit, then create one commit and update the branch once without forcing it.
- For new binary artwork prefer a single native Git push when available. If individual uploads are required, deduplicate by Git object ID and explain any expected repeated reviews before starting. Never bypass approval checks.
- Keep dist-single in sync with the sources. Check collection navigation, image paths and saved-game behavior when changing the gallery.
