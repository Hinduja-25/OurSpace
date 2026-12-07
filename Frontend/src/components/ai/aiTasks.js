import { Lightbulb, ListTree, MessageSquareText, PencilLine, Wand2 } from "lucide-react";

// The assistant's modes, in the order shown. `permission` matches
// Backend/shared/permissions.js; the server enforces it too.
export const AI_TASKS = [
  {
    id: "generate",
    label: "Create",
    icon: Wand2,
    permission: "useAI",
    usesBoard: false,
    placeholder: "Describe a diagram, e.g. a flowchart for password reset",
    suggestions: [
      "Flowchart for a user signing up and verifying their email",
      "Architecture of a web app with React, an API, a database and a cache",
      "Mind map for planning a product launch",
      "ERD for a blog with users, posts, comments and tags",
    ],
  },
  {
    id: "brainstorm",
    label: "Brainstorm",
    icon: Lightbulb,
    permission: "useAI",
    usesBoard: false,
    placeholder: "A topic or question to brainstorm",
    suggestions: [
      "Ways to improve onboarding for new users",
      "Names for a productivity app, grouped by style",
      "Risks and mitigations for moving to the cloud",
    ],
  },
  {
    id: "modify",
    label: "Edit",
    icon: PencilLine,
    permission: "useAI",
    usesBoard: true,
    placeholder: "What should change? e.g. make all boxes the same size",
    suggestions: [
      "Make all boxes the same size",
      "Add a step for error handling",
      "Turn the decisions into yellow diamonds",
      "Align these and space them evenly",
    ],
  },
  {
    id: "organize",
    label: "Organize",
    icon: ListTree,
    permission: "useAI",
    usesBoard: true,
    optionalPrompt: true,
    placeholder: "Optional: how to arrange, e.g. left to right",
    suggestions: ["Tidy this up", "Arrange left to right", "Make it a mind map around the main idea"],
  },
  {
    id: "explain",
    label: "Explain",
    icon: MessageSquareText,
    permission: "explainWithAI",
    usesBoard: true,
    optionalPrompt: true,
    placeholder: "Optional: ask a question about the board",
    suggestions: ["What does this diagram show?", "What's missing or unclear here?", "Summarise this for a newcomer"],
  },
];

export const taskById = (id) => AI_TASKS.find((t) => t.id === id) ?? AI_TASKS[0];
