import { memo } from "react";
import { Layer, Group, Path, Label, Tag, Text } from "react-konva";
import { usePresenceStore } from "../../stores/presenceStore.js";
import { userColor } from "../ui/Brand.jsx";

const ARROW = "M0 0 L0 16 L4.5 12 L7.5 18.5 L10 17.4 L7.1 11 L12.5 11 Z";

// Collaborators' pointers with name labels. Drawn at constant screen size
// whatever the zoom level, and never intercepts input.
const Cursor = memo(function Cursor({ x, y, name, color, scale }) {
  return (
    <Group x={x} y={y} scaleX={1 / scale} scaleY={1 / scale}>
      <Path data={ARROW} fill={color} stroke="#ffffff" strokeWidth={1.2} />
      <Label x={12} y={18}>
        <Tag fill={color} cornerRadius={4} />
        <Text text={name} fontSize={12} fontStyle="500" fill="#ffffff" padding={4} />
      </Label>
    </Group>
  );
});

export default function CursorsLayer({ scale }) {
  const cursors = usePresenceStore((s) => s.cursors);

  return (
    <Layer listening={false} name="export-hidden">
      {Object.entries(cursors).map(([socketId, c]) => (
        <Cursor key={socketId} x={c.x} y={c.y} name={c.name} color={userColor(c.userId)} scale={scale} />
      ))}
    </Layer>
  );
}
