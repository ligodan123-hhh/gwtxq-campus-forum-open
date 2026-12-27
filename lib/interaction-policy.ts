export type InteractionIntent =
  | "reversible"
  | "undoable"
  | "reason_required"
  | "destructive"
  | "transactional";

export type InteractionPolicy = {
  intent: InteractionIntent;
  confirmation: "none" | "form" | "confirm" | "review";
  feedback: "inline" | "toast" | "receipt";
  supportsUndo: boolean;
};

export const interactionPolicies = {
  like: {
    intent: "reversible",
    confirmation: "none",
    feedback: "inline",
    supportsUndo: true,
  },
  save: {
    intent: "reversible",
    confirmation: "none",
    feedback: "inline",
    supportsUndo: true,
  },
  follow: {
    intent: "reversible",
    confirmation: "none",
    feedback: "inline",
    supportsUndo: true,
  },
  hide: {
    intent: "undoable",
    confirmation: "none",
    feedback: "toast",
    supportsUndo: true,
  },
  reduceSimilar: {
    intent: "undoable",
    confirmation: "none",
    feedback: "toast",
    supportsUndo: true,
  },
  report: {
    intent: "reason_required",
    confirmation: "form",
    feedback: "receipt",
    supportsUndo: false,
  },
  delete: {
    intent: "destructive",
    confirmation: "confirm",
    feedback: "toast",
    supportsUndo: false,
  },
  block: {
    intent: "destructive",
    confirmation: "confirm",
    feedback: "toast",
    supportsUndo: false,
  },
  leaveRelationship: {
    intent: "destructive",
    confirmation: "confirm",
    feedback: "toast",
    supportsUndo: false,
  },
  payment: {
    intent: "transactional",
    confirmation: "review",
    feedback: "receipt",
    supportsUndo: false,
  },
} satisfies Record<string, InteractionPolicy>;

