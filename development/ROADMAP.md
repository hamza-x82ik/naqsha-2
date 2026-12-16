# Naqsha roadmap

Updated 17 December 2026, after the product owner's manual test of Phase 1. This is the current plan. The acceptance criteria in section 15 of [CODEBASE_AUDIT.md](CODEBASE_AUDIT.md) still apply; this file adds to them. Nothing after Phase 1 has been started, and each phase needs its own approval.

| Phase | Goal | Status |
|---|---|---|
| 1 | Safe engineering foundation | Accepted for now. AI edit quality is an open issue |
| 2 | Document model, history, saving | Not started |
| 3 | Manual editor | Not started |
| 4 | Secure AI service | Not started |
| 5 | Naqsha Copilot | Not started |
| 6 | Accounts and cloud projects | Not started |
| 7 | Commercial readiness | Not started |

## New requirement: individual, editable objects

Furniture, cars, motorcycles and landscaping must each be an object that can be identified and edited. The manual editor and the Copilot must be able to change one object without regenerating any room.

**Why.** Today these items are not part of the design. They are worked out again from the rooms every time, and the AI never sees them. So an instruction such as "replace the car with a motorcycle" cannot work, whatever the AI answers. An AI edit also returns the whole house, which is how unrelated rooms can change.

### What Phase 2 must prepare

Objects are stored in the document beside rooms and openings. A proposal, to be reviewed at the start of Phase 2:

```json
{
  "objects": [
    { "id": "ob_7", "kind": "car", "roomId": "rm_p1", "x_ft": 3.5, "y_ft": 6.7,
      "rotation_deg": 0, "width_ft": 5.6, "length_ft": 12.5, "variant": "compact",
      "placedBy": "auto", "locked": false }
  ]
}
```

- **Permanent IDs**, never reused, as for rooms and openings.
- **Position measured from the room's front-left corner**, so objects move with their room.
- **Automatic placement only makes suggestions.** Once the user moves, replaces or deletes an object, it is never put back or rearranged automatically. A deleted car stays deleted.
- **One kind list** holds each object's size, whether it blocks walking, and how it is drawn in 2D and 3D. A motorcycle becomes one new entry.
- **Small commands** for both the editor and the Copilot: add, move, rotate, replace, remove and lock one object. Each is one undo step.
- **Shared rules.** Entrance and door clearance are checked for every object, whoever placed it. Automatic placement must obey them. A user's own choice gets a warning, not a silent change.
- **Old files** open with automatic objects, so existing designs look the same.

### Added acceptance criteria

Phase 2, document model:

- [ ] Every object has an ID that survives edits, saving and reloading.
- [ ] Changing one object leaves every room and every other object identical, checked automatically.
- [ ] A deleted or moved object stays that way after saving, reloading, undo and redo.
- [ ] Changing a room does not rearrange objects in other rooms.

Phase 3, manual editor:

- [ ] Furniture, cars, motorcycles and plants can be selected, moved, rotated, replaced and removed in 2D, by mouse and by touch.
- [ ] Blocking the entrance or a door shows a clear warning.

Phase 5, Copilot:

- [ ] "Replace the car with a motorcycle" changes exactly one object and no room.
- [ ] "Do not block the entrance" moves or removes only the objects in the way.
- [ ] "Make the porch slightly bigger and the lounge smaller" lists every other room that has to move, and why, before anything changes.
- [ ] When a request cannot be done, the Copilot says so instead of changing something else.
- [ ] The edits that gave poor layouts in Phase 1 are repeated with the real AI, and the product owner accepts the results: add a bedroom with its own bathroom, move the store to the back, make the kitchen bigger.

### Decisions needed at the start of Phase 2

1. When a room becomes too small for an object the user placed, should it be flagged (recommended) or removed?
2. Which objects come first? Recommended: the kinds that exist today plus a motorcycle.

## Other follow-ups from testing

- **AI edit quality.** The product owner will check it again in Phase 4 and Phase 5. If it is still poor, the approach to AI editing must change. Compare the "low" and "medium" thinking settings before then.
- **More than one door per room.** The product owner's guest room (baithaq) needs one door from outside and one into the house. Today each room has exactly one door. Phase 2 stores doors as separate objects, so a room must be able to have several, and the AI request format must allow it.
- **Lawn furniture**, such as a table and chairs, as new object kinds. Phase 3.
- **Motorcycle and bicycle parking** for porches too small for a car. Phase 3.
