import { Rect, Ellipse, Line, Arrow, Text, Label as KonvaLabel, Tag } from "react-konva";
import { isConnectorType } from "@shared/elements.js";
import { dashArray } from "../../canvas/elementUtils.js";
import { FONT_FAMILY, LINE_HEIGHT, textPadding } from "../../canvas/textStyle.js";
import { canvasMeasure } from "../../canvas/svgExport.js";

const ACCENT = "#3b6cf6";

// Konva drawing for one element, in coordinates local to its group
// (top-left of the element at 0,0).

const Label = ({ element, hidden, verticalAlign = "middle" }) => {
  if (!element.text || hidden) return null;
  const padding = textPadding(element.type);

  return (
    <Text
      x={0}
      y={0}
      width={element.width}
      height={element.height}
      padding={padding}
      text={element.text}
      fontFamily={FONT_FAMILY}
      fontSize={element.fontSize ?? 18}
      fontStyle={element.fontWeight === "bold" ? "bold" : "normal"}
      fill={element.fontColor ?? "#1f2937"}
      align={element.align ?? "center"}
      verticalAlign={verticalAlign}
      lineHeight={LINE_HEIGHT}
      wrap="word"
      ellipsis
      listening={false}
      perfectDrawEnabled={false}
    />
  );
};

const strokeProps = (element) => ({
  stroke: element.stroke ?? "#1f2937",
  strokeWidth: element.strokeWidth ?? 2,
  dash: dashArray(element.dash, element.strokeWidth),
  strokeScaleEnabled: false,
});

export const LinearShape = ({ element, points, selected }) => {
  const sw = element.strokeWidth ?? 2;
  const common = {
    points,
    ...strokeProps(element),
    lineCap: "round",
    lineJoin: "round",
    hitStrokeWidth: Math.max(14, sw + 8),
    tension: element.type === "freehand" ? 0.4 : 0,
    perfectDrawEnabled: false,
  };

  const n = points.length;
  const labelled = isConnectorType(element.type) && element.text && n >= 4;

  return (
    <>
      {selected && (
        <Line
          name="export-hidden"
          points={points}
          stroke={ACCENT}
          strokeWidth={sw + 8}
          opacity={0.25}
          lineCap="round"
          listening={false}
        />
      )}
      {element.type === "arrow" || element.arrowEnd || element.arrowStart ? (
        <Arrow
          {...common}
          fill={element.stroke ?? "#1f2937"}
          pointerLength={8 + sw * 2}
          pointerWidth={8 + sw * 2}
          pointerAtBeginning={Boolean(element.arrowStart)}
          pointerAtEnding={element.arrowEnd !== false}
        />
      ) : (
        <Line {...common} />
      )}
      {labelled && <ConnectorLabel element={element} x={(points[0] + points[n - 2]) / 2} y={(points[1] + points[n - 1]) / 2} />}
    </>
  );
};

// A connector's label, centred on the line on a white tag.
const ConnectorLabel = ({ element, x, y }) => {
  const fontSize = element.fontSize ?? 14;
  const lines = String(element.text).split("\n");
  const height = lines.length * fontSize * LINE_HEIGHT + 8;
  const width = Math.max(...lines.map((line) => canvasMeasure(line, fontSize, "normal"))) + 8;

  return (
    <KonvaLabel x={x - width / 2} y={y - height / 2} listening={false}>
      <Tag fill="#ffffff" cornerRadius={4} />
      <Text
        text={element.text}
        fontFamily={FONT_FAMILY}
        fontSize={fontSize}
        lineHeight={LINE_HEIGHT}
        fill={element.fontColor ?? "#1f2937"}
        align="center"
        padding={4}
        perfectDrawEnabled={false}
      />
    </KonvaLabel>
  );
};

export default function ShapeBody({ element, hideText, selected }) {
  const { width = 0, height = 0 } = element;
  const fill = element.fill ?? "transparent";

  switch (element.type) {
    case "rectangle":
      return (
        <>
          <Rect width={width} height={height} fill={fill} cornerRadius={4} {...strokeProps(element)} />
          <Label element={element} hidden={hideText} />
        </>
      );

    case "circle":
    case "ellipse":
      return (
        <>
          <Ellipse
            x={width / 2}
            y={height / 2}
            radiusX={width / 2}
            radiusY={height / 2}
            fill={fill}
            {...strokeProps(element)}
          />
          <Label element={element} hidden={hideText} />
        </>
      );

    case "diamond":
      return (
        <>
          <Line
            points={[width / 2, 0, width, height / 2, width / 2, height, 0, height / 2]}
            closed
            fill={fill}
            lineJoin="round"
            {...strokeProps(element)}
          />
          <Label element={element} hidden={hideText} />
        </>
      );

    case "sticky":
      return (
        <>
          <Rect
            width={width}
            height={height}
            fill={element.fill ?? "#fef08a"}
            cornerRadius={3}
            shadowColor="#000"
            shadowBlur={8}
            shadowOpacity={0.12}
            shadowOffsetY={2}
            shadowForStrokeEnabled={false}
            perfectDrawEnabled={false}
          />
          <Label element={element} hidden={hideText} verticalAlign="top" />
        </>
      );

    case "text":
      return (
        <>
          {/* Transparent box so the whole text area is clickable. */}
          <Rect width={width} height={height} fill="transparent" />
          <Label element={element} hidden={hideText} verticalAlign="top" />
        </>
      );

    case "freehand":
    case "line":
    case "arrow":
      return <LinearShape element={element} points={element.points ?? []} selected={selected} />;

    default:
      return null;
  }
}
