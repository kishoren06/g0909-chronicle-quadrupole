# Chronicle Quadrupole — G0909

Physics · Medium · Team T174

In illuminated manuscript pages, the player must alternate four-pole fields around
parchment-seal quadrupole mechanisms.

## Play

Open `index.html` in a browser, or serve the folder statically:

```
python -m http.server 8000
```

Click or tap a seal (or press its number key) to strike it. `Reset` restarts the
current chapter.

## Rules

- Each seal is a pole: gold `+` or blue `−`.
- Striking a seal reverses its own polarity **and** both neighbours.
- Winning condition: no two adjacent seals share a polarity (alternating ring).
- Three chapters: 4 poles, then 6, then 8. Turn count is tracked per chapter.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | HUD, canvas page, condition panel |
| `styles.css` | Parchment / manuscript styling |
| `game.js` | Ring model, strike logic, page rendering |

## Implementation notes

- Each chapter starts from an alternating ring and is scrambled with legal
  strikes, so every board is solvable by construction.
- Strikes are XOR toggles, so a scramble is undone by the same set of strikes in
  any order.
- Poles are laid out on an ellipse so the ring fits any viewport, and hit
  testing is radial distance from each seal.
