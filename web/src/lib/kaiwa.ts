import type { Dialogue, DialogueRole } from '../types/index.ts';

const PITCHES = [1, 0.8, 1.25, 0.9, 1.15] as const;

export function dialogueAnchorId(dialogueId: string, lineIndex: number): string {
  return `dialogue-${dialogueId}-${lineIndex}`;
}

export function vocabDialogueAnchors(dialogues: Dialogue[]): Record<string, string> {
  const anchors: Record<string, string> = {};
  for (const dialogue of dialogues) {
    dialogue.lines.forEach((line, lineIndex) => {
      if (!line.vocabIds) return;
      for (const vocabId of line.vocabIds) {
        if (!(vocabId in anchors)) {
          anchors[vocabId] = dialogueAnchorId(dialogue.id, lineIndex);
        }
      }
    });
  }
  return anchors;
}

export function rolePitch(roles: DialogueRole[], roleId: string): number {
  const index = roles.findIndex((r) => r.id === roleId);
  if (index === -1) return 1;
  return PITCHES[index % PITCHES.length] ?? 1;
}

export function readingRightRoleId(dialogue: Dialogue): string {
  if (dialogue.roles.some((r) => r.id === 'mai')) {
    return 'mai';
  }
  return dialogue.roles[0]?.id ?? '';
}
