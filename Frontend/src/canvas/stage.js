// The Konva stage of the open board, for features outside the canvas
// component that need to render it (PNG export).

let stage = null;

export const setStage = (node) => {
  stage = node;
};

export const getStage = () => stage;
