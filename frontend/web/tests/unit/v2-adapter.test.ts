import { describe, expect, it } from "vitest";
import {
  adaptV2ItemToV1,
  adaptV2ProjectView,
  computeV2Readiness,
  summarizeRunChange,
  type V2ItemDto,
  type V2ProjectDto,
  type V2QuestionDto,
} from "../../src/state/v2/adapter";

const PROJECT_ID = "11111111-1111-4111-8111-111111111111";
const CLIENT_ID = "22222222-2222-4222-8222-222222222222";
const ITEM_ID = "33333333-3333-4333-8333-333333333333";
const SOURCE_ID = "44444444-4444-4444-8444-444444444444";
const SEG_ID = "55555555-5555-4555-8555-555555555555";
const EV_ID = "66666666-6666-4666-8666-666666666666";
const VER_ID = "77777777-7777-4777-8777-777777777777";
const Q_ID = "88888888-8888-4888-8888-888888888888";

const sampleProject: V2ProjectDto = {
  id: PROJECT_ID,
  clientId: CLIENT_ID,
  title: "Bakery website",
  status: "discovery",
  projectTypes: ["website"],
  activeSlots: ["deadline", "budget", "pages"],
  readinessPercent: 33,
  currentBriefVersion: 1,
  signedBriefVersion: null,
  openChangeRequests: 0,
  createdAt: "2026-12-12T10:00:00.000Z",
};

const sampleItem: V2ItemDto = {
  id: ITEM_ID,
  slot: "deadline",
  isAssumption: false,
  hidden: false,
  revision: 2,
  current: {
    id: VER_ID,
    number: 2,
    label: "confirmed",
    summary: "Launch by 20 December",
    reason: "Client stated an explicit date.",
    origin: "model",
    changedBy: "agent",
    overridden: false,
    createdAt: "2026-12-12T10:05:00.000Z",
    evidence: [
      {
        id: EV_ID,
        segmentId: SEG_ID,
        sourceId: SOURCE_ID,
        start: 0,
        end: 21,
        quote: "Launch by 20 December",
        matchMethod: "exact",
        role: "statement",
      },
    ],
  },
};

const sampleQuestion: V2QuestionDto = {
  id: Q_ID,
  slot: "budget",
  tensionId: null,
  text: "What budget range do you have in mind?",
  why: "Needed to price the work",
  tier: "ask_first",
  status: "draft",
  position: 0,
  userEdited: false,
  revision: 1,
};

describe("v2 to v1 adapter", () => {
  it("adapts a v2 item into the v1 Item contract", () => {
    const adapted = adaptV2ItemToV1(sampleItem);
    expect(adapted.id).toBe(ITEM_ID);
    expect(adapted.slot).toBe("deadline");
    expect(adapted.label).toBe("confirmed");
    expect(adapted.evidence[0]?.quote).toBe("Launch by 20 December");
    expect(adapted.evidence[0]?.repaired).toBe(false);
  });

  it("computes readiness excluding hidden items and assumptions", () => {
    const readiness = computeV2Readiness(
      [
        sampleItem,
        { ...sampleItem, id: "a", slot: "budget", isAssumption: true },
        { ...sampleItem, id: "b", slot: "pages", hidden: true },
      ],
      sampleProject.activeSlots,
    );
    expect(readiness).toEqual({
      confirmed: 1,
      unclear: 0,
      missing: 2,
      total: 3,
      percent: 33,
    });
  });

  it("builds a complete adapted project view with evidence jump links", () => {
    const view = adaptV2ProjectView({
      project: sampleProject,
      items: [sampleItem],
      questions: [sampleQuestion],
    });
    expect(view.items).toHaveLength(1);
    expect(view.questions).toHaveLength(1);
    expect(view.evidenceByItemId.get(ITEM_ID)?.[0]?.sourceId).toBe(SOURCE_ID);
  });

  it("formats accessible announcements and toast summaries", () => {
    expect(summarizeRunChange(3, 2)).toEqual({
      announcement: "Analysis complete: 3 items changed",
      toast: "2 items confirmed from the client's reply",
    });
    expect(summarizeRunChange(1, 0)).toEqual({
      announcement: "Analysis complete: 1 item changed",
      toast: "Analysis complete: 1 item changed",
    });
  });
});
