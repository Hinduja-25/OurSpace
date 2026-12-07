import { Layer, Shape } from "react-konva";
import { GRID_SIZE } from "../../canvas/elementUtils.js";

// Dotted background drawn only for the visible area, so the canvas can be
// panned indefinitely. Not interactive.
export default function GridLayer({ viewport, size }) {
  const sceneFunc = (ctx) => {
    let spacing = GRID_SIZE;
    while (spacing * viewport.scale < 12) spacing *= 2;

    const left = -viewport.x / viewport.scale;
    const top = -viewport.y / viewport.scale;
    const right = left + size.width / viewport.scale;
    const bottom = top + size.height / viewport.scale;
    const dot = 1.6 / viewport.scale;

    ctx.setAttr("fillStyle", "#d4d4d8");
    for (let x = Math.floor(left / spacing) * spacing; x <= right; x += spacing) {
      for (let y = Math.floor(top / spacing) * spacing; y <= bottom; y += spacing) {
        ctx.fillRect(x - dot / 2, y - dot / 2, dot, dot);
      }
    }
  };

  return (
    <Layer listening={false} name="export-hidden">
      <Shape sceneFunc={sceneFunc} perfectDrawEnabled={false} />
    </Layer>
  );
}
