import type { IllustrationAsset } from '../types/index.ts';
import { validateIllustrationAsset } from './illustrations.ts';
import charactersData from '../data/n5/characters.json' with { type: 'json' };

export interface CharacterVoice {
  speaker: string;
  style: string;
}

export interface CharacterEntry {
  name: string;
  kind: 'main' | 'extra';
  roleVi: string;
  bioVi?: string;
  canon?: string[];
  voice: CharacterVoice;
  avatar: IllustrationAsset;
}

const characters = charactersData as unknown as Record<string, CharacterEntry>;

for (const [id, entry] of Object.entries(characters)) {
  if (!entry || typeof entry !== 'object' || !('avatar' in entry) || !entry.avatar) {
    throw new Error(`Dữ liệu nhân vật ${id} không có thông tin avatar hợp lệ.`);
  }
  validateIllustrationAsset(entry.avatar);
}

export const MAIN_CHARACTER_IDS: readonly string[] = Object.keys(characters).filter((id) => characters[id]!.kind === 'main');

export function getCharacter(id: string): CharacterEntry | undefined {
  return Object.hasOwn(characters, id) ? characters[id] : undefined;
}

export function getRoleAvatar(roleId: string): IllustrationAsset | undefined {
  return getCharacter(roleId)?.avatar;
}
