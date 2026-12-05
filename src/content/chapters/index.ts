import type { Chapter } from '../../engine/types';
import { rai0 } from './rai-0';
import { sora0 } from './sora-0';

export const CHAPTERS: Chapter[] = [rai0, sora0];
export const chapterById = (id: string) => CHAPTERS.find(c => c.id === id);
export const chaptersFor = (characterId: string) => CHAPTERS.filter(c => c.characterId === characterId);
